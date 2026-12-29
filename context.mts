import { isStream, object, parse } from './edit.mts';
import { actions, events, eventValue, eventValues, graphValues, instructions, machineOperators, operators, reportOperators } from './help.mts';
import { compileMachine, isMachine } from './machine.mts';
import type { Program } from './program.mts';
import { endingOf, findParts, headerOf, sourceOf, type Part as SourcePart } from './syntax.mts';

type Fields = Record<string, unknown>;
// `at` is the field of `from` that holds the reference, if it is not `from` itself.
type Edge = [from: string, to: string, write?: 'write', at?: string];
type Rule = { on: string; when: unknown; set: Fields; then?: string };
export type Part = { id: string; type?: string; instruction?: unknown; value?: unknown; result?: unknown };
// The checksum graph of a stream program, or a stream program that uses the queried graph.
export type Linked = { file: string; program: Fields };

function graphEdges(program: Fields): Edge[] {
  const edges: Edge[] = [];
  for (const [name, nodes] of Object.entries(program)) {
    for (const [key, node] of Object.entries(nodes as Fields)) {
      const [op, ...args] = node as unknown[];
      const from = name + '.' + key;
      const body = op === 'fold' || op === 'repeat' ? args.pop() : undefined;
      for (const arg of args) {
        if (typeof arg === 'string' && Object.hasOwn(nodes as Fields, arg)) edges.push([from, name + '.' + arg]);
      }
      if (body !== undefined) edges.push([from, String(body) + '.result']);
    }
  }
  return edges;
}

function streamEdges(program: Fields): Edge[] {
  const edges: Edge[] = [];
  const nodes = program.nodes as Fields;
  const tables = (program.tables ?? {}) as Record<string, { keys: Fields; values: string[] }>;
  const ids = new Map([['crcOk', 'checksum']]);
  for (const key of program.state as string[]) ids.set('state.' + key, 'state.' + key);
  for (const key of program.totals as string[]) ids.set(key, 'totals.' + key);
  for (const key of Object.keys(nodes)) ids.set(key, 'nodes.' + key);
  for (const [name, { keys, values }] of Object.entries(tables)) {
    for (const key of Object.keys(keys)) ids.set(name + '.' + key, 'tables.' + name + '.keys.' + key);
    for (const key of values) ids.set(name + '.' + key, 'tables.' + name + '.values.' + key);
  }

  function visit(from: string, value: unknown) {
    if (Array.isArray(value)) {
      for (const arg of value.slice(1)) visit(from, arg);
      return;
    }
    const to = typeof value === 'string' ? ids.get(value) : undefined;
    if (to) edges.push([from, to]);
  }

  for (const [key, value] of Object.entries(nodes)) visit('nodes.' + key, value);
  for (const [name, rule] of Object.entries(program.rules as Record<string, Fields>)) {
    visit('rules.' + name + '.when', rule.when);
    if (rule.then === 'reset') {
      for (const key of program.state as string[]) edges.push(['rules.' + name + '.then', 'state.' + key, 'write']);
    }
    for (const [key, value] of Object.entries(rule.set as Fields)) {
      const from = 'rules.' + name + '.set.' + key;
      if (!Object.hasOwn(tables, key)) {
        edges.push([from, ids.get(key)!, 'write']);
        visit(from, value);
        continue;
      }
      const update = value as { key: unknown[]; set: Fields };
      edges.push([from, 'tables.' + key, 'write']);
      for (const column of Object.keys(tables[key].keys)) edges.push([from + '.key', ids.get(key + '.' + column)!, 'write']);
      for (const item of update.key) visit(from + '.key', item);
      for (const [column, item] of Object.entries(update.set)) {
        edges.push([from + '.set.' + column, ids.get(key + '.' + column)!, 'write']);
        visit(from + '.set.' + column, item);
      }
    }
  }
  for (const [key, value] of Object.entries(program.report as Fields)) {
    const from = 'report.' + key;
    if (!Array.isArray(value) || value[0] !== 'rows' || !object(value[2])) {
      visit(from, value);
      continue;
    }
    edges.push([from, 'tables.' + value[1]]);
    for (const [column, item] of Object.entries(value[2])) visit(from + '.' + column, item);
  }
  return edges;
}

export function programEdges(program: Fields): Edge[] {
  if (isMachine(program)) return compileMachine(program).edges;
  return isStream(program) ? streamEdges(program) : graphEdges(program);
}

function contains(program: Fields, id: string, part: string): boolean {
  const other = parse(program, part);
  return parse(program, id).every((key, depth) => key === other[depth]);
}

// Requires a program that has passed every check. References to other files are left to context().
export function references(program: Fields, id: string, edges = programEdges(program)): { uses: string[]; usedBy: string[] } {
  const inside = (part: string) => contains(program, id, part);
  const uses = edges.filter(([from, to, , at = from]) => inside(at) && !inside(to)).map(([, to]) => to);
  const usedBy = edges.filter(([from, to]) => inside(to) && !inside(from)).map(([from]) => from);
  if (isMachine(program)) {
    // A use of a definition depends on each of its fields.
    for (const [from, to] of edges) {
      if (/^(settings|types|state|outputs|functions|handlers)\./.test(to) && id.startsWith(to + '.') && !from.startsWith(to + '.')) usedBy.push(from);
    }
  }
  return { uses: [...new Set(uses)], usedBy: [...new Set(usedBy)] };
}

function reach(edges: Edge[], starts: string[], passes: (part: string) => boolean): Set<string> {
  const reached = new Set(starts);
  for (const part of reached) {
    for (const [from, to, write] of edges) {
      if (write && from === part && passes(to)) reached.add(to);
      if (!write && to === part && passes(part)) reached.add(from);
    }
  }
  return reached;
}

function streamEffects(edges: Edge[], starts: string[]): string[] {
  const passes = (part: string) => part === 'checksum' || /^(nodes|totals)\.|^tables\.\w+\.values\./.test(part);
  const reached = reach(edges, starts, passes);
  return [...new Set(edges.map(([from]) => from).filter(from => reached.has(from) && !passes(from)))];
}

export function sameEvent(a: string, b: string): boolean {
  return a === b || (a === 'frame' && ['tx', 'rx'].includes(b)) || (b === 'frame' && ['tx', 'rx'].includes(a));
}

function neighbors(program: Fields, id: string) {
  const [section, name] = parse(program, id);
  if (!isStream(program) || section !== 'rules' || name === undefined) return { before: [], after: [] };
  const rules = Object.entries(program.rules as Record<string, Rule>);
  const index = rules.findIndex(([key]) => key === name);
  const kind = rules[index][1].on;
  const overlaps = ([, { on }]: [string, Rule]) => sameEvent(on, kind);
  return {
    before: rules.slice(0, index).filter(overlaps).map(([key, { on, when, then }]) =>
      ({ id: 'rules.' + key, on, when, ...(then === undefined ? {} : { then }) })),
    after: rules.slice(index + 1).filter(overlaps).map(([key]) => 'rules.' + key),
  };
}

type Entry = { meaning: string; obvious?: true };
type Look = (table: Map<string, Entry>, name: string | undefined, written?: string) => void;

// Names are explained by position, because a total, node, table or block can have the name of an event, action or operator.
function streamNames(look: Look, path: string[], value: unknown) {
  const [section, , field, , key] = path;
  if (!['nodes', 'rules', 'report'].includes(section)) return;
  function expression(item: unknown) {
    look(eventValues, eventValue(item), item as string);
    if (object(item)) Object.values(item).forEach(expression);
    if (!Array.isArray(item)) return;
    const [op, ...args] = item;
    look(operators, op);
    look(reportOperators, op);
    args.forEach(expression);
  }
  if (object(value)) {
    for (const [name, item] of Object.entries(value)) streamNames(look, [...path, name], item);
  } else if (section === 'rules' && path.length === 3 && field === 'on') {
    look(events, value as string);
  } else if (section === 'rules' && path.length === 3 && field === 'then') {
    look(actions, value as string);
  } else if (section === 'rules' && path.length === 5 && key === 'key') {
    (value as unknown[]).forEach(expression);
  } else {
    expression(value);
  }
}

function graphNames(look: Look, program: Fields, path: string[], value: unknown) {
  if (object(value)) {
    for (const [name, item] of Object.entries(value)) graphNames(look, program, [...path, name], item);
    return;
  }
  const [op, ...args] = value as unknown[];
  look(instructions, op as string);
  if (op === 'fold' || op === 'repeat') args.pop();
  for (const arg of args) {
    if (typeof arg === 'string' && !Object.hasOwn(program[path[0]] as Fields, arg)) look(graphValues, arg);
  }
}

function machineNames(look: Look, path: string[], value: unknown) {
  if (!['settings', 'types', 'modes', 'functions', 'handlers'].includes(path[0])) return;
  if (object(value)) {
    for (const [name, item] of Object.entries(value)) machineNames(look, [...path, name], item);
    return;
  }
  if (path[0] === 'functions' && path[2] !== 'is') return;
  if (['settings', 'types'].includes(path[0]) && !['derived', 'range'].includes(path[2])) return;
  if (value === 'now' || value === 'maxTime') look(machineOperators, value);
  if (!Array.isArray(value)) return;
  look(machineOperators, value[0]);
  // The unit of `as` is text and can look like a name.
  for (const item of value[0] === 'as' ? value.slice(2) : value) machineNames(look, path, item);
}

// `written` is the name as it appears in the program, such as b1 for the entry bN.
export function builtInNames(program: Fields, id: string, value: unknown, visit: (name: string, entry: Entry, written: string) => void) {
  const look: Look = (table, name, written = name) => {
    const entry = name === undefined ? undefined : table.get(name);
    if (entry) visit(name!, entry, written!);
  };
  const path = parse(program, id);
  if (isMachine(program)) machineNames(look, path, value);
  else if (isStream(program)) streamNames(look, path, value);
  else graphNames(look, program, path, value);
}

function present(fields: Record<string, unknown[]>) {
  return Object.fromEntries(Object.entries(fields).filter(([, items]) => items.length));
}

export function context(program: Fields, id: string, describe: (id: string, linked?: Linked) => Part, files: Linked[]) {
  const stream = isStream(program);
  const machine = isMachine(program);
  const edges = programEdges(program);
  const direct = references(program, id, edges);
  const { usedBy } = direct;
  // An event is listed with its values, so a value in it is not listed again.
  const uses = direct.uses.filter(part => !machine || !direct.uses.some(other => part.startsWith(other + '.')));
  const { before, after } = neighbors(program, id);
  const [section, name] = parse(program, id);
  const reads = new Set(edges.filter(([from, , write]) => !write && contains(program, id, from)).map(([, to]) => to));
  const indirect: string[] = [];

  function follow(source: string) {
    for (const [from, to] of edges) {
      const inputs = source.startsWith('functions.') ? source + '.in.' : source + '.';
      const value = machine && /^(events|functions)\./.test(source) && from.startsWith(inputs);
      if ((from !== source && !value) || (!stream && !machine && !to.startsWith(section + '.'))) continue;
      reads.add(to);
      if (uses.includes(to) || indirect.includes(to)) continue;
      indirect.push(to);
      followNode(to);
    }
  }
  function followNode(part: string) {
    if (machine ? /^(settings|types)\./.test(part) : part.startsWith((stream ? 'nodes' : section) + '.')) follow(part);
  }
  for (const part of uses) {
    // The type of a value gives its range and unit. The parts that a function calls are not followed.
    if (machine && /^(state|events|outputs|functions)\./.test(part)) follow(part);
    else followNode(part);
  }
  for (const rule of before) follow(rule.id + '.when');

  const owner = stream && section === 'rules' && name !== undefined ? 'rules.' + name : id;
  const terms = new Map<string, string>();
  function explain(source: Fields, part: string, value: unknown) {
    builtInNames(source, part, value, (name, { meaning, obvious }) => {
      if (!obvious) terms.set(name, meaning);
    });
  }
  function define(part: string, linked?: Linked) {
    const description = describe(part, linked);
    const { value, instruction = value } = description;
    const source = linked?.program ?? program;
    if (instruction !== undefined) explain(source, part, instruction);
    if (linked) return { ...description, id: linked.file + ':' + part };
    const setBy = stream && part.startsWith('state.') && reads.has(part)
      ? edges.filter(([from, to, write]) => write && to === part && !contains(program, owner, from)).map(([from]) => from) : [];
    return { ...description, ...present({ setBy }) };
  }

  const part = define(id);
  const used = uses.map(target => define(target));
  if (id === 'checksum' && stream) used.push(...files.map(linked => define('main.result', linked)));
  const followed = indirect.map(target => define(target));
  for (const { id: rule, ...fields } of before) explain(program, rule, fields);

  const users = [...usedBy];
  const affects: string[] = [];
  if (machine) {
    const bodies = Object.keys((program.functions ?? {}) as Fields).flatMap((key): Edge[] => {
      const id = 'functions.' + key;
      const inputs = Object.keys(((program.functions as Fields)[key] as Fields).in as Fields);
      return [[id, id + '.is'], ...inputs.map((name): Edge => [id, id + '.in.' + name])];
    });
    affects.push(...[...reach([...edges, ...bodies], usedBy, part => /^(functions|settings|types)\./.test(part))]
      .filter(from => !usedBy.includes(from) && !contains(program, id, from)));
  } else if (stream) {
    affects.push(...streamEffects(edges, usedBy).filter(from => !usedBy.includes(from) && !contains(program, id, from)));
  } else {
    const queried = contains(program, id, 'main.result');
    if (queried) users.push(...files.map(({ file }) => file + ':checksum'));
    if (queried || reach(edges, usedBy, () => true).has('main.result')) {
      if (!queried && !usedBy.includes('main.result')) affects.push('main.result');
      for (const { file, program: user } of files) {
        affects.push(...streamEffects(streamEdges(user), ['checksum']).map(from => file + ':' + from));
      }
    }
  }
  return {
    ...part, uses: used, ...present({ indirect: followed, before, after }), usedBy: users, ...present({ affects }),
    ...(terms.size ? { terms: Object.fromEntries(terms) } : {}),
  };
}

// The parts that belong to a table or block, and the part itself.
function members(parts: SourcePart[], { id, block }: SourcePart): Set<string> {
  return new Set([id, ...parts.filter(part => part.where && part.where === block).map(part => part.id)]);
}

// Reading a column of a table reads all its rows.
function readersOf({ parts, edges }: Program, part: SourcePart): string[] {
  const inside = members(parts, part);
  const wanted = new Set(part.item.k === 'row' ? [...inside, 'table ' + part.where] : inside);
  return [...new Set(edges.filter(([from, to]) => wanted.has(to) && !inside.has(from)).map(([from]) => from))];
}

function reachedFrom(program: Program, starts: string[]): string[] {
  const { parts } = program;
  const kinds = new Map(parts.map(part => [part.id, part]));
  const reached = new Set(starts);
  for (const id of reached) {
    const part = kinds.get(id)!;
    if (['formula', 'def', 'row'].includes(part.item.k)) for (const user of readersOf(program, part)) reached.add(user);
  }
  return [...reached].filter(id => !['order', 'example'].includes(kinds.get(id)!.item.k));
}

// `context` for a program in the new syntax. What several parts use is described once, below them.
export function programContext(program: Program, names: string[]) {
  const asked = [...new Set(names.flatMap(name => findParts(program.parts, name)))];
  const contexts = asked.map(part => partContext(program, part));
  if (contexts.length === 1) return contexts[0];
  const shown = new Set(asked.map(({ id }) => id));
  const used = new Map(contexts.flatMap(({ uses, indirect = [] }) => [...uses, ...indirect]).filter(({ id }) => !shown.has(id)).map(part => [part.id, part]));
  const idsOf = (list: { id: string }[]) => list.map(({ id }) => id);
  return {
    parts: contexts.map(({ uses, indirect, ...rest }) => ({ ...rest, uses: idsOf(uses), ...(indirect ? { indirect: idsOf(indirect) } : {}) })),
    ...present({ used: [...used.values()] }),
  };
}

type PartContext = Definition & { uses: Definition[]; indirect?: Definition[]; usedBy: string[]; affects?: string[] };
type Definition = { id: string; source?: string; range?: unknown; value?: unknown; ignoredIn?: string[] };

function partContext(program: Program, part: SourcePart): PartContext {
  const { parts, edges, ranges, results, ignored } = program;
  const inside = members(parts, part);
  const byId = new Map(parts.map(part => [part.id, part]));
  const targets = (from: Set<string>) => [...new Set(edges.filter(([a, b]) => from.has(a) && !inside.has(b)).map(([, to]) => to))];
  function define(id: string): Definition {
    const { item, node, own } = byId.get(id)!;
    const event = item.k === 'event' ? ignored.find(({ event }) => 'event ' + event === own) : undefined;
    return {
      id, ...(['modes', 'on', 'when', 'every', 'start', 'order', 'example'].includes(item.k) && id !== part.id ? {} : { source: sourceOf(node) }),
      ...(ranges.has(id) ? { range: ranges.get(id) } : {}), ...(results.has(id) ? { value: results.get(id) } : {}), ...(event ? { ignoredIn: event.modes } : {}),
    };
  }
  const direct = targets(inside);
  const uses = direct.filter(id => !direct.includes('table ' + byId.get(id)!.where));
  const seen = new Set(uses);
  for (const id of seen) if (byId.get(id)!.item.k === 'formula') for (const next of targets(new Set([id]))) seen.add(next);
  const usedBy = readersOf(program, part);
  return {
    ...define(part.id), uses: uses.map(define), ...present({ indirect: [...seen].slice(uses.length).map(define) }), usedBy,
    ...present({ affects: reachedFrom(program, usedBy).filter(id => !usedBy.includes(id) && !inside.has(id)) }),
  };
}

// What an edit changed, and the parts whose behavior can follow from it. `origins` comes from editSource.
export function affectedParts(before: SourcePart[], program: Program, origins: Map<string, string | undefined>) {
  const textOf = (part: SourcePart) => [part.above, headerOf(part), endingOf(part)].join('\n');
  const old = new Map(before.map(part => [part.id, textOf(part)]));
  const from = new Map(program.parts.map(({ id }) => [id, origins.has(id) ? origins.get(id) : id]));
  const kept = new Set(from.values());
  const changedParts = program.parts.filter(part => old.get(from.get(part.id) ?? '') !== textOf(part));
  const changed = changedParts.map(({ id }) => id);
  const removed = [...old.keys()].filter(id => !kept.has(id));
  const renumbered = [...from].filter(([id, was]) => was !== undefined && was !== id).map(([id, was]) => [was, id]);
  const starts = changedParts.flatMap(part => readersOf(program, part));
  return {
    changed, ...present({ removed }), ...(renumbered.length ? { renumbered: Object.fromEntries(renumbered) } : {}),
    affects: reachedFrom(program, starts).filter(id => !changed.includes(id)),
  };
}
