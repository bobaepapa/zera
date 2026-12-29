import { syntaxUnits } from './help.mts';
import { Problems, type Machine, type Problem } from './machine.mts';
import { parseProgram, readTree, reasonOf, unitsIn, type Domain, type Expr, type Item, type Part, type Rule, type Statement, type Unit } from './syntax.mts';

// An exact scale. A number at run time is an integer times a scale that is fixed here. The base units are ms, mm and dL.
type Ratio = [top: bigint, bottom: bigint];
// `ids` are the numbers of the words at run time. Tables and modes count their own from 0, all other words share one numbering.
type Words = { name?: string; words: string[]; ids: number[] };
type Open = { k: 'open'; words: string[]; unknown: boolean; to?: Type };
type Type = { k: 'number'; dim: string } | { k: 'bool' } | { k: 'words'; set: Words } | Open;
// Undefined is the scale of a value that is always 0, which fits every scale.
type Holder = { scale?: Ratio };
type Local = Holder & { name: string; type: Type; slot: number };
type Scope = Map<string, Local>;
type Info = { type: Type; value?: Ratio; local?: Local };
type Kind<K extends Item['k']> = Item & { k: K };
export type Formula = { part: Part; item: Kind<'formula'>; type?: Type; busy?: boolean; core?: Lowered };
export type Variable = Holder & { part: Part; item: Kind<'var'>; type: Type; slot: number };
type Signal = { part: Part; slot: number; name: string; set: Words; table?: Table; first: number };
type Column = Holder & { name: string; type: Type; cores: Core[] };
export type Table = { part: Part; name: string; set: Words; columns: Column[]; rows: { part: Part; cells: Expr[] }[]; typed?: boolean; busy?: boolean };
type Range = { lo: number; hi: number; dim: string; size: Ratio };
export type Event = { part: Part; name: string; type?: Type; range?: Range };
type Output = { part: Part; name: string; types: Type[]; sizes: (Ratio | undefined)[] };
export type Def = { part: Part; item: Kind<'def'>; params: Local[]; body: Step[] };
export type RuleState = { part: Part; item: Rule; modes?: Set<number>; number: number; param?: Local; test?: Core; time: number; body: Step[] };

export type Core = { unknown?: boolean } & (
  | { k: 'number' | 'word' | 'bool'; n: number; name?: string }
  | { k: 'unknown' }
  | { k: 'now' | 'entered' | 'mode' }
  | { k: 'slot'; slot: number }
  | { k: 'element'; slot: number; index: Core }
  | { k: 'total'; index: number }
  | { k: 'add' | 'sub' | 'mul' | 'and' | 'or'; a: Core; b: Core }
  | { k: 'neg' | 'abs' | 'not'; a: Core }
  | { k: 'floor' | 'ceil'; a: Core; by: number }
  | { k: 'clamp' | 'choice'; a: Core; b: Core; c: Core }
  | { k: 'cell'; table: Table; column: number; row: Core }
  | { k: 'formula'; name: string; a: Core }
  | { k: 'any'; local: Local; table: Table; a: Core }
  // `due` is the time in ms from which now >= X is true.
  | { k: 'compare'; op: '==' | '<' | '<='; a: Core; b: Core; due?: Core });
type Lowered = { core: Core; scale?: Ratio; value?: Ratio };
type Site = { id: string; source: string };
export type Step = Site & (
  | { k: 'if'; test: Core; then: Step[]; else: Step[] }
  | { k: 'for'; local: Local; table: Table; body: Step[] }
  | { k: 'return' }
  | { k: 'go'; mode: number }
  | { k: 'set'; variable: Variable; value: Core }
  | { k: 'signal'; signal: Signal; index?: Core; value: Core }
  | { k: 'call'; def: Def; args: Core[] }
  | { k: 'output'; output: Output; args: Core[] });

// What a value can be: `some` is a range of numbers or a set of words or truth values. It is left out if the value is never known.
type Span = { lo: number; hi: number };
type Known = { unknown: boolean; some?: Span | Set<number> };
type Env = (Known | undefined)[];
type States = Map<number, Env>;
export type Value = number | boolean | null;
export type State = { now: number; entered: number; mode: number; slots: (Value | Value[])[]; totals: number[]; timers: number[]; runs: number; outputs: unknown[][] };

type Ignored = { event: string; modes: string[] };
export type Program = Machine & { parts: Part[]; ranges: Map<string, string | Record<string, string>>; ignored: Ignored[]; stepper: Stepper };
// Called while a program runs.
export type Watch = { rule(rule: RuleState): void; step(step: Step, yes?: boolean): void; compare(core: Core, a: number, b: number): void };
// What compare.mts needs to run a program step by step, and to change it for a moment. Such a change replaces fields of these objects, never a core.
export type Stepper = {
  modes: string[]; rules: RuleState[]; defs: Def[]; start: { body: Step[] }; first: { variable: Variable; value: Core }[]; totals: { core: Core }[]; formulas: Formula[]; tables: Table[]; variables: Variable[]; events: Event[];
  // The named rules in the order in which they run, each with its place in `timers`.
  turns: [number, RuleState][];
  slots: { variables: number[]; signals: number[] };
  begin(now: number): State;
  copy(state: State): State;
  // False if the rules would wake more than `most` times on the way.
  step(state: State, now: number, most: number, event?: string, value?: string): boolean;
  // How often the rules woke or ran so far, in all steps.
  spent(): number;
  // How many numbers and statements the compiler went through to find the ranges.
  effort: number;
  active(rule: RuleState, mode: number): boolean;
  value(core: Core, state: State): Value;
  dues(state: State, add: (due: number, rule: RuleState) => void): void;
  watch(watch: Watch | undefined): void;
  // A changed program can leave the ranges that were found for it.
  unchecked<T>(work: () => T): T;
};

// 2^42 ms are 139 years. 2^53 leaves room for sums over that time.
const maxTime = 2 ** 42;
const maxRuns = 1000;
// Limits of the compiler itself, far above what a program needs.
const maxRounds = 3000;
const maxWork = 20_000_000;
const maxExampleSteps = 200_000;
const none = -1;

function fail(problem: string): never {
  throw Error(problem);
}

function gcd(a: bigint, b: bigint): bigint {
  while (b) [a, b] = [b, a % b];
  return a < 0n ? -a : a;
}

function ratio(top: bigint, bottom = 1n): Ratio {
  const shared = gcd(top, bottom) || 1n;
  return [top / shared, bottom / shared];
}

function times(a: Ratio, b: Ratio): Ratio {
  return ratio(a[0] * b[0], a[1] * b[1]);
}

function over(a: Ratio, b: Ratio): Ratio {
  return b[0] < 0n ? ratio(-a[0] * b[1], a[1] * -b[0]) : ratio(a[0] * b[1], a[1] * b[0]);
}

function plus(a: Ratio, b: Ratio): Ratio {
  return ratio(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
}

function less(a: Ratio, b: Ratio): boolean {
  return a[0] * b[1] < b[0] * a[1];
}

// The largest scale in which both values are whole numbers.
function shared(a: Ratio | undefined, b: Ratio | undefined): Ratio | undefined {
  if (!a || !b) return a ?? b;
  return ratio(gcd(a[0] * b[1], b[0] * a[1]), a[1] * b[1]);
}

function measure(unit: Unit): { dim: string; size: Ratio } {
  const [top, bottom] = unit.map(name => syntaxUnits.get(name)!);
  if (!top) return { dim: '', size: [1n, 1n] };
  if (!bottom) return { dim: top.kind, size: [BigInt(top.size), 1n] };
  return { dim: top.kind + '/' + bottom.kind, size: ratio(BigInt(top.size), BigInt(bottom.size)) };
}

function product(a: string, b: string): string {
  const [tops, bottoms] = [0, 1].map(side => [a, b].map(dim => dim.split('/')[side]).filter(kind => kind));
  for (const kind of [...tops]) {
    if (!bottoms.includes(kind)) continue;
    tops.splice(tops.indexOf(kind), 1);
    bottoms.splice(bottoms.indexOf(kind), 1);
  }
  if (tops.length > 1 || bottoms.length > 1) fail('there is no unit for ' + kindName(a) + ' times ' + kindName(b));
  return tops.concat(bottoms).join('/');
}

function kindName(dim: string): string {
  return dim ? 'a ' + dim.replace('/', ' per ') : 'a count';
}

const time: Type = { k: 'number', dim: 'time' };
const bool: Type = { k: 'bool' };

function known(type: Type): Type {
  while (type.k === 'open' && type.to) type = type.to;
  return type;
}

function show(type: Type): string {
  const { k, ...rest } = known(type) as { k: string; dim?: string; set?: Words; words?: string[] };
  if (k === 'number') return kindName(rest.dim!);
  if (k === 'bool') return 'true or false';
  if (k === 'words') return rest.set!.name === 'mode' ? 'a mode' : rest.set!.name ?? rest.set!.words.join('|');
  return rest.words!.join(', ') || 'unknown';
}

function unify(first: Type, second: Type): Type {
  const [a, b] = [known(first), known(second)];
  if (a === b) return a;
  if (a.k !== 'open' && b.k === 'open') return unify(b, a);
  if (a.k === 'open') {
    if (b.k === 'open') {
      b.words = [...new Set([...a.words, ...b.words])];
      b.unknown ||= a.unknown;
    } else if (b.k === 'words') {
      const wrong = a.words.find(word => !b.set.words.includes(word));
      if (wrong !== undefined) fail(wrong + ' is not one of ' + (b.set.name ? b.set.name + ': ' : '') + b.set.words.join('|'));
    } else {
      if (a.words.length) fail(a.words[0] + ' is a word, but ' + show(b) + ' is needed here');
      if (b.k === 'bool' && a.unknown) fail('true or false cannot be unknown');
    }
    a.to = b;
    return b;
  }
  if ((a.k === 'number' && b.k === 'number' && a.dim === b.dim) || (a.k === 'bool' && b.k === 'bool') || (a.k === 'words' && b.k === 'words' && a.set === b.set)) return a;
  fail(show(a) + ' and ' + show(b) + ' do not fit together');
}

function floorBy(value: number, by: number): number {
  if (!Number.isFinite(value)) return value;
  // Math.floor(value / by) can round up when value is near 2^53.
  return (value - ((value % by) + by) % by) / by;
}

function ceilBy(value: number, by: number): number {
  return 0 - floorBy(0 - value, by);
}

function multiply(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : a * b;
}

function rangeOf({ some }: Known): Span | undefined {
  return some instanceof Set ? undefined : some;
}

function choicesOf({ some }: Known): Set<number> {
  return some instanceof Set ? some : new Set();
}

function held(unknown: boolean, some: Span | Set<number> | undefined): Known {
  const none = !some || (some instanceof Set ? !some.size : some.lo > some.hi);
  return none ? { unknown } : { unknown, some };
}

// A number that could leave the 53-bit integers counts as without a limit.
function between(lo: number, hi: number, unknown = false): Known {
  return held(unknown, { lo: lo < Number.MIN_SAFE_INTEGER ? -Infinity : lo, hi: hi > Number.MAX_SAFE_INTEGER ? Infinity : hi });
}

function scaleBy(core: Core, by: number): Core {
  return by === 1 ? core : by === -1 ? { k: 'neg', a: core } : { k: 'mul', a: core, b: { k: 'number', n: by } };
}

function empty(value: Known): boolean {
  return !value.unknown && !value.some;
}

// The types keep numbers apart from words and truth values.
function sameKind<T>(a: Span | Set<number>, b: Span | Set<number>, sets: (a: Set<number>, b: Set<number>) => T, ranges: (a: Span, b: Span) => T): T {
  if (a instanceof Set && b instanceof Set) return sets(a, b);
  if (a instanceof Set || b instanceof Set) throw Error('a number met a word; this is a compiler bug');
  return ranges(a, b);
}

function join(a: Known | undefined, b: Known | undefined): Known | undefined {
  if (!a || !b) return a ?? b;
  const some = a.some && b.some ? sameKind<Span | Set<number>>(a.some, b.some, (a, b) => a.union(b), (a, b) => ({ lo: Math.min(a.lo, b.lo), hi: Math.max(a.hi, b.hi) })) : a.some ?? b.some;
  return held(a.unknown || b.unknown, some);
}

function meet(a: Known, b: Known): Known {
  const some = a.some && b.some && sameKind<Span | Set<number>>(a.some, b.some, (a, b) => a.intersection(b), (a, b) => ({ lo: Math.max(a.lo, b.lo), hi: Math.min(a.hi, b.hi) }));
  return held(a.unknown && b.unknown, some);
}

function inside(a: Known | undefined, b: Known | undefined): boolean {
  if (!a) return true;
  if (!b || (a.unknown && !b.unknown)) return false;
  if (!a.some) return true;
  return b.some !== undefined && sameKind(a.some, b.some, (a, b) => a.isSubsetOf(b), (a, b) => a.lo >= b.lo && a.hi <= b.hi);
}

function joinEnv(a: Env | undefined, b: Env): Env {
  return a ? Array.from({ length: Math.max(a.length, b.length) }, (_, i) => join(a[i], b[i])) : b;
}

// `file` is the path of the program. Only its last name is used, for the names in the generated C.
export function compileProgram(source: string, file: string): Program {
  const failure: { site?: Site } = {};
  try {
    return compile(source, file, failure);
  } catch (error) {
    if (error instanceof Problems) throw error;
    throw new Problems([{ ...(failure.site ?? { id: 'line 1', source: '' }), problem: reasonOf(error) }]);
  }
}

// `failure` gets the part where an error that nothing caught began.
function compile(source: string, file: string, failure: { site?: Site }): Program {
  const parts = parseProgram(readTree(source));
  const unitsWritten = [...new Set(parts.flatMap(({ node }) => unitsIn(node.text)))];
  const problems: (Problem & { source: string })[] = [];
  const edges: Machine['edges'] = [];
  const infos = new Map<Expr, Info>();
  const reads = new Set<string>();
  let site: Site = { id: '', source: '' };
  // The first look at the functions only collects the types of their parameters.
  let quiet = false;
  let target: Variable | undefined;

  function at<T>(where: Site, work: () => T): T {
    const caller = site;
    site = where;
    try {
      return work();
    } catch (error) {
      failure.site ??= { id: where.id, source: where.source };
      throw error;
    } finally {
      site = caller;
    }
  }
  function attempt(where: Site, work: () => void) {
    at(where, () => {
      try {
        work();
      } catch (error) {
        failure.site = undefined;
        if (error !== reported) report(reasonOf(error));
      }
    });
  }
  function report(problem: string) {
    if (!quiet && !problems.some(item => item.id === site.id && item.problem === problem && item.source === site.source)) problems.push({ id: site.id, problem, source: site.source });
  }
  // Thrown where a part depends on another one whose problem is reported there.
  const reported = Error('reported');
  function siteOf(part: Part): Site {
    return { id: part.id, source: part.node.text };
  }
  function finish() {
    if (problems.length) throw new Problems(problems);
  }
  function link(to: string, write?: 'write') {
    if (quiet) return;
    if (!edges.some(([a, b, c]) => a === site.id && b === to && c === write)) edges.push(write ? [site.id, to, write] : [site.id, to]);
    if (!write && target?.part.id !== to) reads.add(to);
  }

  // Declarations
  const formulas = new Map<string, Formula>();
  const variables = new Map<string, Variable>();
  const signals = new Map<string, Signal>();
  const tables = new Map<string, Table>();
  const events = new Map<string, Event>();
  const outputs = new Map<string, Output>();
  const defs = new Map<string, Def>();
  const rules: RuleState[] = [];
  const blocks: { part: Part; modes: number[] }[] = [];
  const loose: Words = { words: [], ids: [] };
  const sets = new Map<string, Words>();
  const modeSet: Words = { name: 'mode', words: [], ids: [] };
  const modeType: Type = { k: 'words', set: modeSet };
  let modeSignal: Part | undefined;
  let start: { part: Part; body: Step[] } | undefined;
  let slots = 0;

  function words(list: string[]): Words {
    const key = [...list].sort().join('|');
    const found = sets.get(key);
    if (found) return found;
    for (const word of list) if (!loose.words.includes(word)) loose.words.push(word);
    const set = { words: list, ids: list.map(word => loose.words.indexOf(word)) };
    sets.set(key, set);
    return set;
  }
  function typeOf(domain: Domain): { type: Type; size?: Ratio } {
    if ('words' in domain) return { type: { k: 'words', set: words(domain.words) } };
    if (domain.name === 'count') return { type: { k: 'number', dim: '' }, size: [1n, 1n] };
    const table = tables.get(domain.name);
    if (table) {
      link(table.part.id);
      return { type: { k: 'words', set: table.set } };
    }
    const names = domain.name.split('/');
    if (!names.every(name => syntaxUnits.has(name))) fail('expected a unit, count, a table or words such as on|off, found ' + domain.name);
    if (names.length === 2 && syntaxUnits.get(names[0])!.kind === syntaxUnits.get(names[1])!.kind) fail(domain.name + ' divides two units of one kind; use count');
    const { dim, size } = measure(names);
    return { type: { k: 'number', dim }, size };
  }
  function all<K extends Item['k']>(k: K): { part: Part; item: Kind<K> }[] {
    return parts.filter(({ item }) => item.k === k).map(part => ({ part, item: part.item as Kind<K> }));
  }
  function local(name: string, type: Type): Local {
    return { name, type, slot: slots++ };
  }

  for (const { part, item } of all('table')) {
    const rows = all('row').filter(row => row.part.where === item.name);
    const names = rows.map(row => row.item.name);
    tables.set(item.name, {
      part, name: item.name, set: { name: item.name, words: names, ids: names.map((_, i) => i) },
      columns: item.columns.map(name => ({ name, type: { k: 'open', words: [], unknown: false }, cores: [] })), rows: rows.map(row => ({ part: row.part, cells: row.item.cells })),
    });
  }
  for (const { part, item } of all('modes')) {
    for (const name of item.names) if (!modeSet.words.includes(name)) modeSet.ids.push(modeSet.words.push(name) - 1);
    if (item.names.length) blocks.push({ part, modes: item.names.map(name => modeSet.words.indexOf(name)) });
  }
  for (const { part, item } of all('var')) {
    attempt(siteOf(part), () => {
      const type: Type = item.domain ? typeOf(item.domain).type : { k: 'open', words: [], unknown: false };
      variables.set(item.name, { part, item, type, slot: slots++ });
    });
  }
  for (const { part, item } of all('signal')) {
    attempt(siteOf(part), () => {
      if (item.name === 'mode') {
        modeSignal = part;
        return;
      }
      const table = item.table === undefined ? undefined : tables.get(item.table);
      if (item.table !== undefined && !table) fail('there is no table ' + item.table);
      if (table) link(table.part.id);
      const set = words(item.words);
      signals.set(item.name, { part, name: item.name, slot: slots++, set, table, first: loose.words.indexOf(item.first) });
    });
  }
  const values = slots;
  for (const { part, item } of all('formula')) formulas.set(item.name, { part, item });
  for (const { part, item } of all('event')) {
    attempt(siteOf(part), () => {
      if (!item.domain) events.set(item.name, { part, name: item.name });
      else if ('lo' in item.domain) {
        const { dim, size } = measure(item.domain.unit);
        events.set(item.name, { part, name: item.name, type: { k: 'number', dim }, range: { lo: item.domain.lo, hi: item.domain.hi, dim, size } });
      } else {
        const { type } = typeOf(item.domain);
        if (type.k !== 'words') fail('a number needs its range, such as 0..400cm');
        events.set(item.name, { part, name: item.name, type });
      }
    });
  }
  for (const { part, item } of all('output')) {
    attempt(siteOf(part), () => {
      const domains = item.domains.map(typeOf);
      outputs.set(item.name, { part, name: item.name, types: domains.map(({ type }) => type), sizes: domains.map(({ size }) => size) });
    });
  }
  for (const { part, item } of all('def')) defs.set(item.name, { part, item, params: [], body: [] });
  for (const { part } of all('start')) start = { part, body: [] };
  for (const kind of ['on', 'when', 'every'] as const) {
    for (const { part, item } of all(kind)) {
      const modes = part.where === 'every mode' ? undefined : new Set(part.where.split(', ').map(name => modeSet.words.indexOf(name)));
      rules.push({ part, item, modes, number: 0, time: 0, body: [] });
    }
  }
  // Rules of every mode come first, then the order of the file.
  rules.sort((a, b) => Number(a.modes !== undefined) - Number(b.modes !== undefined) || parts.indexOf(a.part) - parts.indexOf(b.part));
  for (const [i, rule] of rules.entries()) rule.number = i + 1;

  const owners = new Map<string, string>();
  function own(name: string, part: Part, note = '') {
    const other = owners.get(note + name);
    if (other !== undefined) attempt(siteOf(part), () => fail(name + ' is also the name of ' + other + '; rename one of them'));
    else owners.set(note + name, part.id);
  }
  for (const group of [tables, formulas, variables, signals]) for (const [name, { part }] of group) own(name, part);
  for (const group of [defs, outputs]) for (const [name, { part }] of group) own(name, part, '()');
  for (const [name, { part }] of signals) if (outputs.has(name)) attempt(siteOf(part), () => fail(name + ' is also the name of ' + outputs.get(name)!.part.id + '; rename one of them'));
  for (const rule of rules) if (rule.item.k !== 'on' && rule.item.name) own(rule.item.name, rule.part, 'rule ');
  function clash(name: string) {
    const set = [...sets.values()].find(({ words }) => words.includes(name));
    if (set) fail(name + ' is also one of the words ' + set.words.join('|') + '; rename one of them');
  }
  for (const group of [formulas, variables, signals]) for (const [name, { part }] of group) attempt(siteOf(part), () => clash(name));

  // Types
  function newLocal(name: string, type: Type, scope: Scope): Local {
    if (scope.has(name) || formulas.has(name) || variables.has(name) || signals.has(name) || tables.has(name)) fail(name + ' already has another meaning here; choose another name');
    clash(name);
    return local(name, type);
  }
  const wordUses: { site: Site; type: Type; word: string }[] = [];
  function word(name: string): Type {
    const type: Type = { k: 'open', words: [name], unknown: false };
    if (!quiet) wordUses.push({ site, type, word: name });
    return type;
  }
  function numeric(type: Type): string {
    const found = known(type);
    if (found.k === 'open' && !found.words.length) fail('the unit of this value cannot be told; give the variable a type');
    if (found.k !== 'number') fail('expected a number, found ' + show(found));
    return found.dim;
  }
  function wordSets(): Words[] {
    return [...[...tables.values()].map(({ set }) => set), modeSet, ...sets.values()];
  }
  function typeFormula(formula: Formula): { type: Type; value?: Ratio } {
    if (formula.busy) fail(formula.item.name + ' depends on itself');
    if (!formula.type) {
      formula.busy = true;
      const [wasQuiet, outer] = [quiet, target];
      quiet = false;
      target = undefined;
      attempt(siteOf(formula.part), () => { formula.type = infer(formula.item.value, new Map()); });
      quiet = wasQuiet;
      target = outer;
      formula.busy = false;
    }
    if (!formula.type) throw reported;
    return { type: formula.type, value: infos.get(formula.item.value)!.value };
  }
  function typeTable(table: Table) {
    if (table.busy) fail(table.name + ' depends on itself');
    if (table.typed) return;
    table.busy = true;
    const [wasQuiet, outer] = [quiet, target];
    quiet = false;
    target = undefined;
    for (const { part, cells } of table.rows) {
      for (const [i, cell] of cells.entries()) attempt(siteOf(part), () => { unify(table.columns[i].type, infer(cell, new Map())); });
    }
    quiet = wasQuiet;
    target = outer;
    table.busy = false;
    table.typed = true;
  }
  function infer(expr: Expr, scope: Scope): Type {
    const info: Info = { type: bool };
    infos.set(expr, info);
    const value = (e: Expr) => infos.get(e)!.value;
    const need = (e: Expr, type: Type) => unify(infer(e, scope), type);
    switch (expr.k) {
      case 'number': {
        const { dim, size } = measure(expr.unit);
        info.type = { k: 'number', dim };
        info.value = times([BigInt(expr.value), 1n], size);
        break;
      }
      case 'name': {
        const { name } = expr;
        const found = scope.get(name);
        const variable = variables.get(name);
        const formula = formulas.get(name);
        const signal = signals.get(name);
        if (found) {
          info.local = found;
          info.type = found.type;
        } else if (variable) {
          link(variable.part.id);
          info.type = variable.type;
        } else if (formula) {
          link(formula.part.id);
          Object.assign(info, typeFormula(formula));
        } else if (signal) {
          if (signal.table) fail('write which one: ' + name + '[ROW of ' + signal.table.name + ']');
          link(signal.part.id);
          info.type = { k: 'words', set: signal.set };
        } else if (name === 'now' || name === 'entered') info.type = time;
        else if (name === 'mode') {
          if (modeSignal) link(modeSignal.id);
          info.type = modeType;
        } else if (name === 'unknown') info.type = { k: 'open', words: [], unknown: true };
        else if (name !== 'true' && name !== 'false') {
          if (!wordSets().some(({ words }) => words.includes(name))) fail('unknown name: ' + name);
          info.type = word(name);
        }
        break;
      }
      case 'dot': {
        const { base, name } = expr;
        const set = scope.has(base.name) ? undefined : base.name === 'mode' ? modeSet : tables.get(base.name)?.set;
        if (set) {
          infos.set(base, { type: { k: 'words', set } });
          info.type = unify(word(name), { k: 'words', set });
          break;
        }
        const type = known(infer(base, scope));
        if (type.k === 'open') {
          const near = [...tables.values()].filter(({ set, columns }) => columns.some(column => column.name === name) && type.words.every(word => set.words.includes(word)));
          if (near.length !== 1) fail('it is not clear which table ' + base.name + ' belongs to');
          unify(type, { k: 'words', set: near[0].set });
        }
        const found = known(type);
        const table = found.k === 'words' ? [...tables.values()].find(({ set }) => set === found.set) : undefined;
        const column = table?.columns.find(column => column.name === name);
        if (!table || !column) fail(show(found) + ' has no column ' + name);
        link(table.part.id);
        typeTable(table);
        info.type = column.type;
        break;
      }
      case 'index': {
        const signal = signals.get(expr.name);
        if (!signal?.table) fail(expr.name + ' is not a signal with a table');
        link(signal.part.id);
        need(expr.index, { k: 'words', set: signal.table.set });
        info.type = { k: 'words', set: signal.set };
        break;
      }
      case 'call': {
        const { name, args } = expr;
        const count = name === 'clamp' ? 3 : name === 'abs' || name === 'total' ? 1 : undefined;
        if (count === undefined) fail(defs.has(name) || outputs.has(name) ? name + ' gives no value; call it on a line of its own' : 'unknown function: ' + name);
        if (args.length !== count) fail(name + ' takes ' + count + (count === 1 ? ' value' : ' values'));
        const types = args.map(arg => infer(arg, scope));
        const type = types.reduce(unify);
        const dim = numeric(type);
        info.type = type;
        const fixed = args.map(value);
        if (name === 'total') {
          const [arg] = args;
          if (arg.k !== 'name' || (!variables.has(arg.name) && !formulas.has(arg.name))) fail('total takes the name of a variable or formula');
          if (passes(arg)) fail('total cannot take a value that changes with time by itself');
          info.type = { k: 'number', dim: product(dim, 'time') };
        } else if (fixed.every(item => item !== undefined)) {
          const [x, low, high] = fixed;
          if (name === 'abs') info.value = x[0] < 0n ? [-x[0], x[1]] : x;
          else {
            const raised = less(x, low) ? low : x;
            info.value = less(high, raised) ? high : raised;
          }
        }
        break;
      }
      case 'any': {
        const table = tableOf(expr.table);
        info.local = newLocal(expr.local, { k: 'words', set: table.set }, scope);
        unify(infer(expr.body, new Map(scope).set(expr.local, info.local)), bool);
        break;
      }
      case 'neg': {
        info.type = infer(expr.a, scope);
        numeric(info.type);
        const a = value(expr.a);
        if (a) info.value = [-a[0], a[1]];
        break;
      }
      case 'not': need(expr.a, bool); break;
      case 'choice': {
        need(expr.test, bool);
        info.type = unify(infer(expr.a, scope), infer(expr.b, scope));
        break;
      }
      case 'binary': {
        const { op } = expr;
        if (op === 'and' || op === 'or') {
          need(expr.a, bool);
          need(expr.b, bool);
          break;
        }
        const [first, second] = [infer(expr.a, scope), infer(expr.b, scope)];
        if (op === '*') info.type = { k: 'number', dim: product(numeric(first), numeric(second)) };
        else {
          const type = hinted(expr, first, second);
          if (op !== '==' && op !== '!=') numeric(type);
          if (op === '+' || op === '-') info.type = type;
        }
        const [a, b] = [value(expr.a), value(expr.b)];
        if (a && b && op === '*') info.value = times(a, b);
        if (a && b && op === '+') info.value = plus(a, b);
        if (a && b && op === '-') info.value = plus(a, [-b[0], b[1]]);
        break;
      }
    }
    return info.type;
  }
  // A value can have the name of a word, as low_level and Alarm.low_level do.
  function hint(expr: Expr, type: Type): string {
    const wanted = known(type);
    if (expr.k !== 'name' || wanted.k !== 'words' || !wanted.set.name || !wanted.set.words.includes(expr.name)) return '';
    return '; ' + expr.name + ' is a value here, and the word is ' + wanted.set.name + '.' + expr.name;
  }
  function hinted(expr: Expr & { k: 'binary' }, first: Type, second: Type): Type {
    try {
      return unify(first, second);
    } catch (error) {
      fail((error as Error).message + (hint(expr.a, second) || hint(expr.b, first)));
    }
  }
  function assignable(value: Expr, scope: Scope, type: Type) {
    const found = infer(value, scope);
    try {
      unify(found, type);
    } catch (error) {
      fail((error as Error).message + hint(value, type));
    }
  }
  function tableOf(name: string): Table {
    const table = tables.get(name);
    if (!table) fail('there is no table ' + name);
    link(table.part.id);
    return table;
  }
  // Whether the value changes while time passes and nothing else happens.
  const passing = new Map<Expr, boolean>();
  function passes(expr: Expr): boolean {
    const known = passing.get(expr);
    if (known !== undefined) return known;
    const result = passesNow(expr);
    if (!quiet) passing.set(expr, result);
    return result;
  }
  function passesNow(expr: Expr): boolean {
    switch (expr.k) {
      case 'number': return false;
      case 'name': return expr.name === 'now' || (!infos.get(expr)?.local && formulas.has(expr.name) && passes(formulas.get(expr.name)!.item.value));
      case 'dot': return cellsOf(expr).some(passes);
      case 'index': return passes(expr.index);
      case 'call': return expr.name === 'total' || expr.args.some(passes);
      case 'any': return passes(expr.body);
      case 'neg': case 'not': return passes(expr.a);
      case 'choice': return passes(expr.test) || passes(expr.a) || passes(expr.b);
      default: return passes(expr.a) || passes(expr.b);
    }
  }
  function cellsOf(expr: Expr & { k: 'dot' }): Expr[] {
    const base = infos.get(expr.base);
    if (!base) return [];
    const type = known(base.type);
    const table = type.k === 'words' && infos.has(expr) ? [...tables.values()].find(({ set, columns }) => set === type.set && columns.some(({ name }) => name === expr.name)) : undefined;
    const isWord = tables.has(expr.base.name) && !base.local;
    if (!table || isWord) return [];
    const column = table.columns.findIndex(({ name }) => name === expr.name);
    return table.rows.map(({ cells }) => cells[column]);
  }
  // The compiler can only wake the program for now >= X, where X stays the same while time passes.
  const timeChecked = new Set<Expr>();
  function checkTime(expr: Expr) {
    if (timeChecked.has(expr)) return;
    checkTimeOf(expr);
    timeChecked.add(expr);
  }
  function checkTimeOf(expr: Expr) {
    const why = 'a condition can use now only as now >= X, because the compiler has to know when it becomes true';
    if (!passes(expr)) return;
    switch (expr.k) {
      case 'name': {
        if (expr.name === 'now') fail(why);
        checkTime(formulas.get(expr.name)!.item.value);
        return;
      }
      case 'dot': fail('a condition cannot read the time through a table; write now >= X in the rule');
      case 'call': fail(expr.name === 'total' ? 'a condition cannot use total, because the compiler does not know when it reaches a value; use every' : why);
      case 'any': return checkTime(expr.body);
      case 'not': return checkTime(expr.a);
      case 'choice': return [expr.test, expr.a, expr.b].forEach(checkTime);
      case 'binary': {
        if (expr.op === '>=' && expr.a.k === 'name' && expr.a.name === 'now') {
          if (passes(expr.b)) fail(why + '; X itself changes with time here');
          return;
        }
        if (expr.op === 'and' || expr.op === 'or') return [expr.a, expr.b].forEach(checkTime);
        for (const side of [expr.a, expr.b]) if (side.k === 'call') checkTime(side);
        fail(why + (expr.op === '<' ? '; write not now >= X instead of now < X' : ''));
      }
      default: fail(why);
    }
  }

  const scopes = new Map<Statement[], Scope>();
  function check(body: Statement[], id: string, scope: Scope) {
    scopes.set(body, scope);
    for (const statement of body) {
      attempt({ id, source: statement.line.text }, () => {
        if (statement.k === 'if') {
          attempt(site, () => { unify(infer(statement.test, scope), bool); });
          check(statement.then, id, scope);
          check(statement.else, id, scope);
        } else if (statement.k === 'for') {
          const table = tableOf(statement.table);
          check(statement.body, id, new Map(scope).set(statement.local, newLocal(statement.local, { k: 'words', set: table.set }, scope)));
        } else if (statement.k === 'go') {
          goTo(statement.mode);
        } else if (statement.k === 'set') {
          checkSet(statement, scope);
        } else if (statement.k === 'call') {
          const { name, args } = statement;
          const def = defs.get(name);
          const output = outputs.get(name);
          if (!def && !output) fail(signals.has(name) ? name + ' is a signal; set it with ' + name + ' = WORD' : 'there is no function or output ' + name);
          link((def ?? output)!.part.id, output ? 'write' : undefined);
          const types = def ? def.params.map(({ type }) => type) : output!.types;
          if (args.length !== types.length) fail(name + ' takes ' + types.length + (types.length === 1 ? ' value' : ' values') + ', found ' + args.length);
          for (const [i, arg] of args.entries()) assignable(arg, scope, types[i]);
        }
      });
    }
  }
  function goTo(name: string) {
    const mode = modeSet.words.indexOf(name);
    if (mode < 0) fail('there is no mode ' + name + '; add it with a block such as mode ' + name);
    for (const block of blocks) if (block.modes.includes(mode)) link(block.part.id, 'write');
    if (modeSignal) link(modeSignal.id, 'write');
  }
  function checkSet({ name, index, value }: Statement & { k: 'set' }, scope: Scope) {
    if (scope.has(name)) fail(name + ' is given to this rule or function and cannot be changed');
    const variable = variables.get(name);
    const signal = signals.get(name);
    if (name === 'mode') fail('use go to change the mode');
    if (formulas.has(name)) fail(name + ' is a formula and follows the values it uses; use var for a value that is set');
    if (!variable && !signal) fail('there is no variable or signal ' + name);
    link((variable ?? signal)!.part.id, 'write');
    if (signal ? !signal.table !== !index : index) fail(signal?.table ? 'write which one: ' + name + '[ROW] = ...' : name + ' has no rows');
    if (index) assignable(index, scope, { k: 'words', set: signal!.table!.set });
    const outer = target;
    target = variable;
    try {
      assignable(value, scope, variable ? variable.type : { k: 'words', set: signal!.set });
    } finally {
      target = outer;
    }
  }

  function calls(body: Statement[]): Def[] {
    return body.flatMap(statement => statement.k === 'if' ? [...calls(statement.then), ...calls(statement.else)]
      : statement.k === 'for' ? calls(statement.body) : statement.k === 'call' && defs.has(statement.name) ? [defs.get(statement.name)!] : []);
  }
  // Called functions come before their callers.
  const sorted: Def[] = [];
  const visiting = new Set<Def>();
  function visit(def: Def) {
    if (sorted.includes(def)) return;
    if (visiting.has(def)) fail(def.item.name + ' calls itself, directly or through another function');
    visiting.add(def);
    for (const next of calls(def.item.body)) visit(next);
    sorted.push(def);
  }
  for (const def of defs.values()) attempt(siteOf(def.part), () => visit(def));
  finish();

  function checkVariables() {
    for (const variable of variables.values()) {
      attempt(siteOf(variable.part), () => {
        const checkReading = () => { if (reading(variable.item.value)) fail('a first value cannot read a variable or signal'); };
        checkReading();
        assignable(variable.item.value, new Map(), variable.type);
        // Only the types show which cells of a table it reads.
        readingKnown.clear();
        checkReading();
        const type = known(variable.type);
        if (type.k === 'open' && !type.words.length) fail('the value does not show the type; write it, such as var ' + variable.item.name + ': cm or unknown = unknown');
        if (type.k === 'open' && !quiet) resolveWords(type);
      });
    }
  }
  const readingKnown = new Map<Expr, boolean>();
  function reading(expr: Expr): boolean {
    const known = readingKnown.get(expr);
    if (known !== undefined) return known;
    const result = readingNow(expr);
    if (!quiet) readingKnown.set(expr, result);
    return result;
  }
  function readingNow(expr: Expr): boolean {
    if (expr.k === 'name') return variables.has(expr.name) || signals.has(expr.name) || expr.name === 'mode' || (formulas.has(expr.name) && reading(formulas.get(expr.name)!.item.value));
    if (expr.k === 'index' || expr.k === 'any') return true;
    if (expr.k === 'dot') return (!tables.has(expr.base.name) && expr.base.name !== 'mode' && reading(expr.base)) || cellsOf(expr).some(reading);
    if (expr.k === 'call') return expr.name === 'total' || expr.args.some(reading);
    return Object.values(expr).some(item => typeof item === 'object' && 'k' in item && reading(item as Expr));
  }
  function resolveWords(type: Open) {
    const near = wordSets().filter(({ words }) => type.words.every(word => words.includes(word)));
    if (near.length !== 1) fail(near.length ? type.words.join(', ') + ' belongs to several sets: ' + near.map(set => show({ k: 'words', set })).join(', ') : type.words.join(', ') + ' do not belong to one set of words');
    unify(type, { k: 'words', set: near[0] });
  }

  // First look: what the bodies say about the parameters, so that a wrong value is reported at the call.
  quiet = true;
  checkVariables();
  for (const def of sorted) {
    def.params = def.item.params.map(name => local(name, { k: 'open', words: [], unknown: false }));
    check(def.item.body, def.part.id, new Map(def.params.map(param => [param.name, param])));
  }
  for (const def of sorted) {
    for (const param of def.params) {
      const type = known(param.type);
      param.type = type.k === 'open' ? { k: 'open', words: [], unknown: false } : type;
    }
  }
  quiet = false;
  checkVariables();
  for (const formula of formulas.values()) attempt(siteOf(formula.part), () => { typeFormula(formula); });
  for (const table of tables.values()) attempt(siteOf(table.part), () => typeTable(table));
  if (start) check((start.part.item as Kind<'start'>).body, start.part.id, new Map());
  for (const rule of rules) {
    const { item, part } = rule;
    const scope: Scope = new Map();
    attempt(siteOf(part), () => {
      if (item.k === 'on') {
        const event = events.get(item.event);
        if (!event) fail('there is no event ' + item.event);
        link(event.part.id);
        if (item.param !== undefined) {
          if (!event.type) fail(item.event + ' has no value');
          rule.param = newLocal(item.param, event.type, scope);
          scope.set(item.param, rule.param);
        }
        return;
      }
      if (item.k === 'when') {
        unify(infer(item.test, scope), bool);
        if (!item.name && passes(item.test)) fail('a rule that uses time needs a name, and a place in order');
        checkTime(item.test);
      }
      if (item.time) {
        unify(infer(item.time, scope), time);
        const length = infos.get(item.time)!.value;
        if (!length) fail('the time of a rule must be fixed; for a time that changes, use now >= X');
        if (length[1] !== 1n || length[0] < 1n || length[0] > BigInt(maxTime)) fail('the time of a rule must be a whole number of ms from 1 to ' + maxTime);
        rule.time = Number(length[0]);
      }
    });
    check(item.body, part.id, scope);
  }
  // Callers first, so that the units of the values they pass are known.
  for (const def of [...sorted].reverse()) {
    check(def.item.body, def.part.id, new Map(def.params.map(param => [param.name, param])));
    for (const param of def.params) {
      attempt(siteOf(def.part), () => {
        for (const other of [formulas, variables, signals, tables]) if (other.has(param.name)) fail(param.name + ' is also the name of ' + other.get(param.name)!.part.id + '; choose another name');
        clash(param.name);
      });
    }
  }
  for (const use of wordUses) {
    attempt(use.site, () => {
      const type = known(use.type);
      if (type.k === 'open') resolveWords(type);
      linkWord(type, use.word);
    });
  }
  // The row of a table or the blocks of a mode.
  function linkWord(type: Type, word: string) {
    const found = known(type);
    if (found.k !== 'words' || !found.set.words.includes(word)) return;
    const table = [...tables.values()].find(({ set }) => set === found.set);
    if (table) link(word + ' in ' + table.name);
    if (found.set === modeSet) for (const block of blocks) if (block.modes.includes(modeSet.words.indexOf(word))) link(block.part.id);
  }
  // Nothing uses such a parameter, so any type fits.
  for (const { params } of sorted) for (const { type } of params) if (known(type).k === 'open') unify(type, { k: 'number', dim: '' });

  // Structure
  if (!start) problems.push({ id: 'on start', problem: 'missing: add on start: with the first actions and a go', source: '' });
  const named = rules.filter(({ item }) => item.k !== 'on' && item.name !== undefined);
  const order = all('order')[0];
  const nameOf = (rule: RuleState) => (rule.item as { name: string }).name;
  if (named.length && !order) problems.push({ id: 'order', problem: 'missing: add order: ' + named.map(nameOf).join(', '), source: '' });
  if (order) {
    attempt(siteOf(order.part), () => {
      const { names } = order.item;
      for (const name of names) {
        const rule = named.find(rule => nameOf(rule) === name);
        if (rule) link(rule.part.id);
        else report('there is no named rule ' + name);
      }
      for (const [i, name] of names.entries()) if (names.indexOf(name) !== i) report(name + ' is listed twice');
      for (const rule of named) if (!names.includes(nameOf(rule))) report(nameOf(rule) + ' is missing; it is in ' + rule.part.where);
    });
  }
  const timed = order ? order.item.names.flatMap(name => named.filter(rule => nameOf(rule) === name)) : [];
  const unnamed = rules.filter(({ item }) => item.k === 'when' && item.name === undefined);
  const active = (rule: RuleState, mode: number) => !rule.modes || rule.modes.has(mode);
  const handlers = rules.filter(({ item }) => item.k === 'on');
  const handles = (rule: RuleState, event: string) => (rule.item as { event: string }).event === event;
  for (const [i, rule] of handlers.entries()) {
    const other = handlers.slice(0, i).find(other => handles(other, (rule.item as { event: string }).event) && (!other.modes || !rule.modes || !rule.modes.isDisjointFrom(other.modes)));
    if (other) attempt(siteOf(rule.part), () => fail('a mode cannot have two rules for one event; the other one is ' + other.part.id));
  }

  // Examples
  const steps = new Map<Part, unknown[][]>();
  for (const { part, item } of all('example')) {
    const list: unknown[][] = [[0]];
    for (const { time, event: name, value, line } of item.lines) {
      attempt({ id: part.id, source: line.text }, () => {
        if (time > maxTime) fail('the time is past the limit of ' + maxTime + 'ms');
        if (time < (list.at(-1)![0] as number)) fail('time goes back');
        if (name === undefined) {
          list.push([time]);
          return;
        }
        const event = events.get(name);
        if (!event) fail('there is no event ' + name);
        link(event.part.id);
        list.push([time, name, ...(value === undefined ? [] : [value])]);
        input(event, value === undefined ? [] : [value]);
        if (event.type && value !== undefined) linkWord(event.type, value);
      });
    }
    steps.set(part, list);
    at(siteOf(part), () => {
      for (const { outputs: expected } of item.lines) {
        for (const text of expected) {
          const [name, ...values] = text.split(' ');
          const signal = signals.get(name);
          const output = outputs.get(name);
          const found = name === 'mode' ? modeSignal : (output ?? signal)?.part;
          if (found) link(found.id);
          const types = name === 'mode' ? [modeType] : signal ? [...(signal.table ? [{ k: 'words', set: signal.table.set } as Type] : []), { k: 'words', set: signal.set } as Type] : output?.types ?? [];
          for (const [i, value] of values.entries()) if (types[i]) linkWord(types[i], value);
        }
      }
    });
  }
  function input(event: Event, args: unknown[]): number | undefined {
    if (args.length !== (event.type ? 1 : 0)) fail(event.name + ' takes ' + (event.type ? 'one value' : 'no value'));
    const { type, range } = event;
    if (!type) return undefined;
    const text = String(args[0]);
    if (type.k === 'words') {
      const index = type.set.words.indexOf(text);
      if (index < 0) fail(text + ' is not one of ' + type.set.words.join('|'));
      return type.set.ids[index];
    }
    const number = /^-?\d+$/.test(text) ? Number(text) : NaN;
    if (!(number >= range!.lo && number <= range!.hi)) fail(text + ' is not in ' + range!.lo + '..' + range!.hi);
    return number;
  }
  finish();
  for (const { part } of variables.values()) if (!reads.has(part.id)) attempt(siteOf(part), () => fail('nothing reads this variable'));
  const linked = new Set(edges.map(([, to]) => to));
  const writtenTo = new Set(edges.filter(([, , write]) => write).map(([, to]) => to));
  for (const [group, problem] of [[formulas, 'nothing uses this formula'], [defs, 'nothing calls this function'], [tables, 'nothing uses this table']] as const) {
    for (const { part } of group.values()) if (!linked.has(part.id)) attempt(siteOf(part), () => fail(problem));
  }
  for (const { part } of outputs.values()) if (!writtenTo.has(part.id)) attempt(siteOf(part), () => fail('nothing sends this output'));
  for (const { part } of signals.values()) if (!writtenTo.has(part.id)) attempt(siteOf(part), () => fail('nothing sets this signal'));
  for (const [name, { part }] of events) if (!handlers.some(rule => handles(rule, name))) attempt(siteOf(part), () => fail('no mode has a rule for this event'));
  finish();

  // Scales and lowering. Every pass lowers the whole program, until no variable needs a finer scale.
  let changed = false;
  let finer = new Set<Site>();
  const totals: { core: Core; name: string; site: Site }[] = [];
  function hold(holder: Holder, scale: Ratio | undefined) {
    const next = shared(holder.scale, scale);
    if (next && (!holder.scale || next[0] !== holder.scale[0] || next[1] !== holder.scale[1])) {
      holder.scale = next;
      changed = true;
      finer.add(site);
    }
  }
  function whole(value: Ratio): number {
    const result = Number(value[0]);
    if (value[1] !== 1n || !Number.isSafeInteger(result)) fail('this needs numbers finer than 53 bits can hold');
    return result;
  }
  function scaled({ core, scale, value }: Lowered, wanted: Ratio | undefined): Core {
    if (value) return { k: 'number', n: value[0] === 0n ? 0 : whole(over(value, wanted!)) };
    if (!scale || !wanted) return core;
    return scaleBy(core, whole(over(scale, wanted)));
  }
  function lower(expr: Expr, scope: Scope): Lowered {
    const info = infos.get(expr)!;
    const type = known(info.type);
    if (info.value) return { core: { k: 'number', n: 0 }, value: info.value, scale: info.value[0] === 0n ? undefined : [info.value[0] < 0n ? -info.value[0] : info.value[0], info.value[1]] };
    const bare = (e: Expr) => lower(e, scope).core;
    const constant = (name: string): Lowered => {
      const { set } = type as { set: Words };
      return { core: { k: 'word', n: set.ids[set.words.indexOf(name)], name: (set.name ?? 'word') + '_' + name } };
    };
    switch (expr.k) {
      case 'name': {
        const { name } = expr;
        const found = scope.get(name) ?? variables.get(name);
        if (found) return { core: { k: 'slot', slot: found.slot }, scale: found.scale };
        const formula = formulas.get(name);
        if (formula) {
          formula.core ??= at(siteOf(formula.part), () => {
            const { core, scale } = lower(formula.item.value, new Map());
            return { core: { k: 'formula', name, a: core }, scale };
          });
          return formula.core;
        }
        if (signals.has(name)) return { core: { k: 'slot', slot: signals.get(name)!.slot } };
        if (name === 'now' || name === 'entered') return { core: { k: name }, scale: [1n, 1n] };
        if (name === 'mode') return { core: { k: name } };
        if (name === 'unknown') return { core: { k: name } };
        if (name === 'true' || name === 'false') return { core: { k: 'bool', n: Number(name === 'true') } };
        return constant(name);
      }
      case 'dot': {
        const base = known(infos.get(expr.base)!.type) as { set: Words };
        if (!scope.has(expr.base.name) && (expr.base.name === 'mode' || tables.has(expr.base.name))) return constant(expr.name);
        const table = [...tables.values()].find(({ set }) => set === base.set)!;
        const column = table.columns.findIndex(({ name }) => name === expr.name);
        return { core: { k: 'cell', table, column, row: bare(expr.base) }, scale: table.columns[column].scale };
      }
      case 'index': return { core: { k: 'element', slot: signals.get(expr.name)!.slot, index: bare(expr.index) } };
      case 'any': {
        const { local } = info as { local: Local };
        return { core: { k: 'any', local, table: tables.get(expr.table)!, a: lower(expr.body, new Map(scope).set(expr.local, local)).core } };
      }
      case 'not': return { core: { k: 'not', a: bare(expr.a) } };
      case 'neg': {
        const { core, scale } = lower(expr.a, scope);
        return { core: { k: 'neg', a: core }, scale };
      }
      case 'call': {
        const args = expr.args.map(arg => lower(arg, scope));
        if (expr.name === 'total') {
          const { name } = expr.args[0] as { name: string };
          let index = totals.findIndex(total => total.name === name);
          const core = scaled(args[0], args[0].scale);
          if (index < 0) index = totals.push({ core, name, site }) - 1;
          totals[index].core = core;
          return { core: { k: 'total', index }, scale: args[0].scale };
        }
        const scale = args.map(({ scale }) => scale).reduce(shared);
        const [a, b, c] = args.map(arg => scaled(arg, scale));
        return { core: expr.name === 'abs' ? { k: 'abs', a } : { k: 'clamp', a, b, c }, scale };
      }
      case 'choice': {
        const [a, b] = [lower(expr.a, scope), lower(expr.b, scope)];
        const scale = shared(a.scale, b.scale);
        return { core: { k: 'choice', a: bare(expr.test), b: scaled(a, scale), c: scaled(b, scale) }, scale };
      }
      case 'binary': {
        const { op } = expr;
        if (op === 'and' || op === 'or') return { core: { k: op, a: bare(expr.a), b: bare(expr.b) } };
        const [a, b] = [lower(expr.a, scope), lower(expr.b, scope)];
        if (op === '*') {
          if (!a.scale || !b.scale) return { core: { k: 'mul', a: a.value ? { k: 'number', n: 0 } : a.core, b: b.value ? { k: 'number', n: 0 } : b.core } };
          const [x, y] = [scaled(a, a.scale), scaled(b, b.scale)];
          return { core: x.k === 'number' ? scaleBy(y, x.n) : y.k === 'number' ? scaleBy(x, y.n) : { k: 'mul', a: x, b: y }, scale: times(a.scale, b.scale) };
        }
        const scale = shared(a.scale, b.scale);
        const [x, y] = [scaled(a, scale), scaled(b, scale)];
        if (op === '+' || op === '-') return { core: { k: op === '+' ? 'add' : 'sub', a: x, b: y }, scale };
        const same: Core = { k: 'compare', op: '==', a: x, b: y };
        if (op === '==') return { core: same };
        if (op === '!=') return { core: { k: 'not', a: same } };
        const swap = op === '>' || op === '>=';
        const result: Core = { k: 'compare', op: op.length === 2 ? '<=' : '<', a: swap ? y : x, b: swap ? x : y };
        if (op === '>=' && expr.a.k === 'name' && expr.a.name === 'now') {
          const size = b.scale ?? [1n, 1n];
          const top = scaleBy(scaled(b, size), whole([size[0], 1n]));
          result.due = size[1] === 1n ? top : { k: 'ceil', a: top, by: whole([size[1], 1n]) };
        }
        return { core: result };
      }
      default: throw Error('unreachable');
    }
  }
  function store(holder: Holder, value: Lowered): Core {
    hold(holder, value.scale);
    return scaled(value, holder.scale);
  }
  function lowerBody(body: Statement[], id: string): Step[] {
    const scope = scopes.get(body)!;
    return body.map((statement): Step => {
      const where: Site = { id, source: statement.line.text };
      return at(where, () => {
        try {
          return { ...where, ...lowerStatement(statement, scope, id) } as Step;
        } catch (error) {
          report(reasonOf(error));
          return { ...where, k: 'return' };
        }
      });
    });
  }
  function lowerStatement(statement: Statement, scope: Scope, id: string): object {
    switch (statement.k) {
      case 'if': return { k: 'if', test: lower(statement.test, scope).core, then: lowerBody(statement.then, id), else: lowerBody(statement.else, id) };
      case 'for': return { k: 'for', local: scopes.get(statement.body)!.get(statement.local), table: tables.get(statement.table), body: lowerBody(statement.body, id) };
      case 'return': return { k: 'return' };
      case 'go': return { k: 'go', mode: modeSet.words.indexOf(statement.mode) };
      case 'set': {
        const variable = variables.get(statement.name);
        const value = lower(statement.value, scope);
        if (variable) return { k: 'set', variable, value: store(variable, value) };
        return { k: 'signal', signal: signals.get(statement.name), index: statement.index && lower(statement.index, scope).core, value: value.core };
      }
      case 'call': {
        const def = defs.get(statement.name);
        const args = statement.args.map(arg => lower(arg, scope));
        if (def) return { k: 'call', def, args: args.map((arg, i) => store(def.params[i], arg)) };
        const output = outputs.get(statement.name)!;
        return { k: 'output', output, args: args.map((arg, i) => shown(arg, output.sizes[i])) };
      }
    }
  }
  function shown(value: Lowered, size: Ratio | undefined): Core {
    if (!size) return value.core;
    const scale = value.scale ?? size;
    const by = over(scale, size);
    const top = scaleBy(scaled(value, scale), whole([by[0], 1n]));
    return by[1] === 1n ? top : { k: 'floor', a: top, by: whole([by[1], 1n]) };
  }
  const first: { variable: Variable; value: Core }[] = [];
  function lowerProgram() {
    first.length = 0;
    for (const formula of formulas.values()) formula.core = undefined;
    for (const event of events.values()) for (const rule of handlers) if (event.range && rule.param && handles(rule, event.name)) at(siteOf(rule.part), () => hold(rule.param!, event.range!.size));
    for (const variable of variables.values()) attempt(siteOf(variable.part), () => { first.push({ variable, value: store(variable, lower(variable.item.value, new Map())) }); });
    for (const table of tables.values()) {
      for (const [i, column] of table.columns.entries()) {
        column.cores = [];
        for (const { part, cells } of table.rows) attempt(siteOf(part), () => { column.cores.push(store(column, lower(cells[i], new Map()))); });
      }
    }
    if (start) start.body = lowerBody((start.part.item as Kind<'start'>).body, start.part.id);
    for (const rule of rules) {
      const { item } = rule;
      if (item.k === 'when') attempt(siteOf(rule.part), () => { rule.test = lower(item.test, new Map()).core; });
      rule.body = lowerBody(item.body, rule.part.id);
    }
    for (const def of defs.values()) def.body = lowerBody(def.item.body, def.part.id);
  }
  for (let round = 0; ; round++) {
    changed = false;
    finer = new Set();
    lowerProgram();
    finish();
    if (!changed) break;
    if (round === 100) {
      for (const where of finer) at(where, () => report('this value gets finer each time it is calculated and cannot be kept exactly'));
      finish();
    }
  }

  // Ranges. Every rule runs on what its mode can hold until nothing new appears.
  let recording = false;
  // Everything that the last round stored in each variable, in any mode.
  let assigned: Env = [];
  // While a rule runs, its env holds here what the rule last stored in each variable. Only that is left when the rule ends.
  const lastStored = slots;
  const entered = new Set<number>();
  let totalRanges: Known[] = totals.map(() => between(0, 0));
  const only = (n: number): Known => ({ unknown: false, some: new Set([n]) });
  const nothing: Known = { unknown: true };
  function arithmetic(list: Known[], work: (...ranges: Span[]) => [number, number]): Known {
    const ranges = list.map(rangeOf).filter(range => range !== undefined);
    if (ranges.length < list.length) return nothing;
    return between(...work(...ranges), list.some(({ unknown }) => unknown));
  }
  // The calculation is repeated for every way to reach a part, which can be endless in practice for functions that call functions.
  let work = 0;
  function count() {
    if (++work > maxWork) fail('there are too many ways to get here to check them all; use fewer nested functions, formulas or conditions');
  }
  function evaluate(core: Core, env: Env, mode: number): Known {
    count();
    const result = evaluateCore(core, env, mode);
    if (recording) {
      core.unknown ||= result.unknown;
      if (unlimited(result)) report('a number here can leave the 53-bit integers; keep the values smaller with clamp or a condition');
    }
    return result;
  }
  function unlimited(value: Known): boolean {
    const range = rangeOf(value);
    return range !== undefined && !(Number.isFinite(range.lo) && Number.isFinite(range.hi));
  }
  // The truth values that a condition can have. The types refuse an unknown one.
  function truths(core: Core, env: Env, mode: number): Set<number> {
    return choicesOf(evaluate(core, env, mode));
  }
  function evaluateCore(core: Core, env: Env, mode: number): Known {
    const value = (item: Core) => evaluate(item, env, mode);
    switch (core.k) {
      case 'number': return between(core.n, core.n);
      case 'word': case 'bool': return only(core.n);
      case 'unknown': return nothing;
      case 'now': case 'entered': return between(0, maxTime);
      case 'mode': return only(mode);
      case 'slot': return env[core.slot]!;
      case 'element': {
        certain(value(core.index), 'the row');
        return env[core.slot]!;
      }
      case 'total': return totalRanges[core.index];
      case 'add': case 'sub': case 'mul': return arithmetic([value(core.a), value(core.b)], (a, b) => {
        if (core.k === 'add') return [a.lo + b.lo, a.hi + b.hi];
        if (core.k === 'sub') return [a.lo - b.hi, a.hi - b.lo];
        const corners = [multiply(a.lo, b.lo), multiply(a.lo, b.hi), multiply(a.hi, b.lo), multiply(a.hi, b.hi)];
        return [Math.min(...corners), Math.max(...corners)];
      });
      case 'neg': return arithmetic([value(core.a)], a => [0 - a.hi, 0 - a.lo]);
      case 'abs': return arithmetic([value(core.a)], a => [a.lo > 0 ? a.lo : a.hi < 0 ? -a.hi : 0, Math.max(-a.lo, a.hi)]);
      case 'floor': return arithmetic([value(core.a)], a => [floorBy(a.lo, core.by), floorBy(a.hi, core.by)]);
      case 'ceil': return arithmetic([value(core.a)], a => [ceilBy(a.lo, core.by), ceilBy(a.hi, core.by)]);
      case 'clamp': return arithmetic([value(core.a), value(core.b), value(core.c)], (a, b, c) => [Math.min(Math.max(a.lo, b.lo), c.lo), Math.min(Math.max(a.hi, b.hi), c.hi)]);
      case 'choice': {
        truths(core.a, env, mode);
        const [no, yes] = split(core.a, env, mode);
        return join(yes && evaluate(core.b, yes, mode), no && evaluate(core.c, no, mode)) ?? nothing;
      }
      case 'cell': {
        const row = value(core.row);
        certain(row, 'the row');
        const { cores } = core.table.columns[core.column];
        const cell = (i: number) => at(siteOf(core.table.rows[i].part), () => evaluate(cores[i], env, mode));
        return [...choicesOf(row)].map(cell).reduce<Known | undefined>(join, undefined) ?? nothing;
      }
      case 'formula': return at(siteOf(formulas.get(core.name)!.part), () => value(core.a));
      case 'not': return { unknown: false, some: new Set([...truths(core.a, env, mode)].map(n => 1 - n)) };
      case 'and': case 'or': {
        const stop = Number(core.k === 'or');
        const result = new Set(truths(core.a, env, mode));
        const next = split(core.a, env, mode)[1 - stop];
        if (!next) return { unknown: false, some: result };
        result.delete(1 - stop);
        return { unknown: false, some: result.union(truths(core.b, next, mode)) };
      }
      case 'any': {
        const found = core.table.rows.map((_, i) => truths(core.a, withSlot(env, core.local.slot, only(i)), mode));
        const set = new Set<number>();
        if (found.every(item => item.has(0))) set.add(0);
        if (found.some(item => item.has(1))) set.add(1);
        return { unknown: false, some: set };
      }
      case 'compare': {
        if (core.due) value(core.due);
        const [a, b] = [value(core.a), value(core.b)];
        const set = new Set<number>();
        if (core.op === '==') {
          const both = meet(a, b);
          if (!empty(both)) set.add(1);
          if (!inside(a, both) || !inside(b, both) || !single(a) || !single(b)) set.add(0);
        } else {
          const [x, y] = [rangeOf(a), rangeOf(b)];
          if (a.unknown || b.unknown || !x || !y) set.add(0);
          if (x && y) {
            if (core.op === '<' ? x.lo < y.hi : x.lo <= y.hi) set.add(1);
            if (core.op === '<' ? x.hi >= y.lo : x.hi > y.lo) set.add(0);
          }
        }
        return { unknown: false, some: set };
      }
    }
  }
  function single(value: Known): boolean {
    const { some } = value;
    const count = !some ? 0 : some instanceof Set ? some.size : some.lo === some.hi ? 1 : 2;
    return count + Number(value.unknown) === 1;
  }
  function certain(value: Known, what: string) {
    if (recording && value.unknown) report(what + ' can be unknown here; check it with != unknown first');
  }
  function withSlot(env: Env, slot: number, value: Known): Env {
    const next = [...env];
    next[slot] = value;
    return next;
  }
  // What is left of `env` if the condition is false and if it is true, each undefined if it cannot be.
  type Split = [Env | undefined, Env | undefined];
  function split(core: Core, env: Env, mode: number): Split {
    const was = recording;
    recording = false;
    try {
      return splitCore(core, env, mode);
    } finally {
      recording = was;
    }
  }
  function either(a: Env | undefined, b: Env | undefined): Env | undefined {
    return a && b ? joinEnv(a, b) : a ?? b;
  }
  function eitherOf(list: Split[]): Split {
    return [list.map(([no]) => no).reduce(either, undefined), list.map(([, yes]) => yes).reduce(either, undefined)];
  }
  function splitCore(core: Core, env: Env, mode: number): Split {
    const under = (item: Core, env: Env | undefined): Split => env ? splitCore(item, env, mode) : [undefined, undefined];
    switch (core.k) {
      case 'formula': return splitCore(core.a, env, mode);
      case 'not': {
        const [no, yes] = splitCore(core.a, env, mode);
        return [yes, no];
      }
      case 'and': {
        const [no, yes] = splitCore(core.a, env, mode);
        const [no2, yes2] = under(core.b, yes);
        return [either(no, no2), yes2];
      }
      case 'or': {
        const [no, yes] = splitCore(core.a, env, mode);
        const [no2, yes2] = under(core.b, no);
        return [no2, either(yes, yes2)];
      }
      case 'choice': {
        const [no, yes] = splitCore(core.a, env, mode);
        return eitherOf([under(core.b, yes), under(core.c, no)]);
      }
      case 'cell': {
        const { cores } = core.table.columns[core.column];
        const { row } = core;
        return eitherOf([...choicesOf(evaluate(row, env, mode))].map(i => splitCore(cores[i], row.k === 'slot' ? withSlot(env, row.slot, only(i)) : env, mode)));
      }
      case 'any': {
        let left: Env | undefined = env;
        let found: Env | undefined;
        for (const i of core.table.rows.keys()) {
          const [no, yes]: Split = under(core.a, left && withSlot(left, core.local.slot, only(i)));
          found = either(found, yes);
          left = no;
        }
        return [left, found];
      }
      default: {
        const found = truths(core, env, mode);
        const side = (truth: number) => !found.has(truth) ? undefined : core.k === 'slot' ? withSlot(env, core.slot, only(truth)) : core.k === 'compare' ? refineCompare(core, truth === 1, env, mode) : env;
        return [side(0), side(1)];
      }
    }
  }
  function refineCompare({ op, a, b }: Core & { k: 'compare' }, truth: boolean, env: Env, mode: number): Env | undefined {
    const [x, y] = [evaluate(a, env, mode), evaluate(b, env, mode)];
    const next = (first: Known | undefined, second: Known | undefined) => {
      const left = first ? narrow(a, first, env, mode) : env;
      return left && second ? narrow(b, second, left, mode) : left;
    };
    if (op === '==') {
      if (truth) {
        const both = meet(x, y);
        return next(both, both);
      }
      // Only for the limits that narrow notes.
      if (single(y)) narrow(a, y, env, mode);
      if (single(x)) narrow(b, x, env, mode);
      return next(without(x, y), without(y, x));
    }
    if (!truth && (x.unknown || y.unknown)) return env;
    const [p, q] = [rangeOf(x), rangeOf(y)];
    if (!p || !q) return truth ? undefined : env;
    const strict = Number((op === '<') === truth);
    const atMost = (hi: number) => held(false, { lo: -Infinity, hi });
    const atLeast = (lo: number) => held(false, { lo, hi: Infinity });
    return truth ? next(atMost(q.hi - strict), atLeast(p.lo + strict)) : next(atLeast(q.lo + strict), atMost(p.hi - strict));
  }
  // What `value` can be if it differs from `other`.
  function without(value: Known, other: Known): Known | undefined {
    if (!single(other)) return undefined;
    if (!value.some || !other.some) return other.unknown ? held(false, value.some) : value;
    return held(value.unknown, sameKind<Span | Set<number>>(value.some, other.some, (a, b) => a.difference(b), (a, { lo }) => ({ lo: a.lo === lo ? lo + 1 : a.lo, hi: a.hi === lo ? lo - 1 : a.hi })));
  }
  // The limits that conditions set for a variable, in its own scale. A growing range is likely to stop there.
  const stops = new Map<number, Set<number>>();
  function stop(slot: number, limit: number) {
    if (!Number.isSafeInteger(limit)) return;
    let list = stops.get(slot);
    if (!list) stops.set(slot, list = new Set());
    // A limit that grows itself would add points forever.
    if (list.size < 1000) for (const step of [-2, -1, 0, 1, 2]) list.add(limit + step);
  }
  // Limits the variables in `core` to what makes its value fit `wanted`.
  function narrow(core: Core, wanted: Known, env: Env, mode: number): Env | undefined {
    const value = evaluate(core, env, mode);
    const left = meet(value, wanted);
    const range = rangeOf(wanted);
    if (core.k === 'slot' && range) for (const limit of [range.lo, range.hi]) stop(core.slot, limit);
    // An impossible value still says where the limit is.
    const result = narrowInside(core, left, wanted, env, mode);
    return empty(left) ? undefined : result;
  }
  function narrowInside(core: Core, left: Known, wanted: Known, env: Env, mode: number): Env | undefined {
    if (core.k === 'slot') return withSlot(env, core.slot, left);
    if (core.k === 'formula') return narrow(core.a, wanted, env, mode);
    if (core.k === 'cell') {
      const { row } = core;
      const { cores } = core.table.columns[core.column];
      return [...choicesOf(evaluate(row, env, mode))].map(i => narrow(cores[i], wanted, row.k === 'slot' ? withSlot(env, row.slot, only(i)) : env, mode)).reduce(either, undefined);
    }
    const range = rangeOf(wanted);
    if (!range || left.unknown) return env;
    const { lo, hi } = range;
    const within = (item: Core, lo: number, hi: number, env: Env) => narrow(item, held(false, { lo, hi }), env, mode);
    switch (core.k) {
      case 'neg': return within(core.a, 0 - hi, 0 - lo, env);
      case 'abs': return within(core.a, -hi, hi, env);
      case 'mul': {
        if (core.b.k !== 'number' || !core.b.n) return env;
        const by = Math.abs(core.b.n);
        return core.b.n > 0 ? within(core.a, ceilBy(lo, by), floorBy(hi, by), env) : within(core.a, ceilBy(0 - hi, by), floorBy(0 - lo, by), env);
      }
      case 'add': case 'sub': {
        const [a, b] = [rangeOf(evaluate(core.a, env, mode)), rangeOf(evaluate(core.b, env, mode))];
        if (!a || !b) return env;
        const add = core.k === 'add';
        const next = add ? within(core.a, lo - b.hi, hi - b.lo, env) : within(core.a, lo + b.lo, hi + b.hi, env);
        return next && (add ? within(core.b, lo - a.hi, hi - a.lo, next) : within(core.b, a.lo - hi, a.hi - lo, next));
      }
      default: return env;
    }
  }

  // Runs the steps on every mode the program can be in. `done` is where a return ends them.
  function execute(steps: Step[], states: States): { next: States; done: States } {
    const done: States = new Map();
    let next = states;
    for (const step of steps) {
      const from = next;
      next = new Map();
      at(step, () => { for (const [mode, env] of from) executeStep(step, mode, env, next, done); });
    }
    return { next, done };
  }
  function merge(into: States, from: States) {
    for (const [mode, env] of from) into.set(mode, joinEnv(into.get(mode), env));
  }
  function executeStep(step: Step, mode: number, env: Env, next: States, done: States) {
    count();
    const flow = (steps: Step[], env: Env | undefined) => {
      if (!env) return;
      const result = execute(steps, new Map([[mode, env]]));
      merge(next, result.next);
      merge(done, result.done);
    };
    const value = (core: Core) => evaluate(core, env, mode);
    switch (step.k) {
      case 'return': merge(done, new Map([[mode, env]])); break;
      case 'go': entered.add(step.mode); merge(next, new Map([[step.mode, env]])); break;
      case 'if': {
        truths(step.test, env, mode);
        const [no, yes] = split(step.test, env, mode);
        flow(step.then, yes);
        flow(step.else, no);
        break;
      }
      case 'for': {
        let states: States = new Map([[mode, env]]);
        for (const i of step.table.rows.keys()) {
          const result = execute(step.body, new Map([...states].map(([mode, env]) => [mode, withSlot(env, step.local.slot, only(i))])));
          merge(done, result.done);
          states = result.next;
        }
        merge(next, states);
        break;
      }
      case 'set': {
        const { variable } = step;
        let result = value(step.value);
        if (result.unknown && !variable.item.unknown) {
          if (recording) report('the value can be unknown, but ' + variable.item.name + ' cannot; check it with != unknown first, or declare ' + variable.item.name + ' with or unknown');
          // Goes on as if the value had been checked, so that only this place is reported.
          result = result.some ? { ...result, unknown: false } : env[variable.slot]!;
        }
        merge(next, new Map([[mode, withSlot(withSlot(env, variable.slot, result), lastStored + variable.slot, result)]]));
        break;
      }
      case 'signal': {
        const { signal } = step;
        if (step.index) certain(value(step.index), 'the row');
        const result = value(step.value);
        certain(result, 'the value');
        merge(next, new Map([[mode, withSlot(env, signal.slot, signal.table ? join(env[signal.slot], result)! : result)]]));
        break;
      }
      case 'call': {
        const inner = [...env];
        for (const [i, arg] of step.args.entries()) inner[step.def.params[i].slot] = value(arg);
        const result = execute(step.def.body, new Map([[mode, inner]]));
        merge(next, result.next);
        merge(next, result.done);
        break;
      }
      case 'output': {
        for (const arg of step.args) certain(value(arg), 'the value');
        merge(next, new Map([[mode, env]]));
      }
    }
  }

  function initial(): States {
    const env: Env = Array(values);
    for (const { variable, value } of first) {
      at(siteOf(variable.part), () => {
        const result = evaluate(value, [], none);
        if (recording && result.unknown && !variable.item.unknown) report('the first value is unknown; declare the variable with or unknown');
        env[variable.slot] = env[lastStored + variable.slot] = result;
      });
    }
    for (const signal of signals.values()) env[signal.slot] = only(signal.first);
    const { next, done } = execute(start!.body, new Map([[none, env]]));
    merge(next, done);
    keep(next);
    return next;
  }
  function keep(states: States) {
    for (const env of states.values()) for (let slot = 0; slot < values; slot++) assigned[slot] = join(assigned[slot], env[lastStored + slot]);
  }
  // One round: what every mode can hold after the start or after one rule. Events and named rules run only when no unnamed rule is left to run.
  function round(from: States): States {
    assigned = [];
    entered.clear();
    const result = initial();
    if (result.delete(none) && recording) at(siteOf(start!.part), () => report('can end without go; the program needs a first mode'));
    const run = (rule: RuleState, mode: number, env: Env) => {
      const { next, done } = execute(rule.body, new Map([[mode, env]]));
      for (const states of [next, done]) {
        keep(states);
        merge(result, states);
      }
    };
    const reach = totals.map((): Known | undefined => undefined);
    for (const [mode, env] of from) {
      // The time of `for` is tracked before the unnamed rules have run.
      for (const { part, test } of timed.filter(rule => rule.item.k === 'when' && rule.time && active(rule, mode))) at(siteOf(part), () => truths(test!, env, mode));
      let settled: Env | undefined = env;
      for (const rule of unnamed.filter(rule => active(rule, mode))) {
        at(siteOf(rule.part), () => {
          truths(rule.test!, settled!, mode);
          const [no, yes] = split(rule.test!, settled!, mode);
          if (yes) run(rule, mode, yes);
          settled = no;
        });
        if (!settled) break;
      }
      if (!settled) continue;
      const quietEnv = settled;
      for (const [i, { core, site }] of totals.entries()) at(site, () => { reach[i] = join(reach[i], evaluate(core, quietEnv, mode)); });
      for (const rule of [...timed, ...handlers].filter(rule => active(rule, mode))) {
        at(siteOf(rule.part), () => {
          let env: Env | undefined = quietEnv;
          if (rule.test) {
            truths(rule.test, env, mode);
            env = split(rule.test, env, mode)[1];
          }
          const event = rule.item.k === 'on' ? events.get(rule.item.event)! : undefined;
          if (env && event && rule.param) {
            const type = known(event.type!);
            env = withSlot(env, rule.param.slot, event.range ? between(event.range.lo, event.range.hi) : { unknown: false, some: new Set((type as { set: Words }).set.ids) });
          }
          if (env) run(rule, mode, env);
        });
      }
    }
    totalRanges = reach.map((value, i) => {
      if (value?.unknown && recording) at(totals[i].site, () => report('total cannot take a value that can be unknown'));
      const { lo, hi } = (value && rangeOf(value)) ?? { lo: 0, hi: 0 };
      return between(multiply(Math.min(lo, 0), maxTime), multiply(Math.max(hi, 0), maxTime));
    });
    // The values given to rules and functions end with them.
    return new Map([...result].map(([mode, env]) => [mode, env.slice(0, values)]));
  }
  // Numbers from the program are where a growing range is likely to stop.
  function limitsOf(variable: Variable): number[] {
    const type = known(variable.type);
    if (type.k !== 'number' || !variable.scale) return [];
    const points = new Set([0]);
    const add = (value: Ratio) => {
      const [top, bottom] = over(value, variable.scale!);
      const near = Number(top / bottom);
      for (const step of [-2, -1, 0, 1, 2]) points.add(near + step);
    };
    for (const [expr, { value, type: other }] of infos) if (value && (expr.k !== 'name' || formulas.has(expr.name))) {
      const found = known(other);
      if (found.k === 'number' && found.dim === type.dim) add(value);
    }
    for (const { range } of events.values()) if (range?.dim === type.dim) for (const n of [range.lo, range.hi]) add(times([BigInt(n), 1n], range.size));
    return [...points];
  }
  const limits = [...variables.values()].map(variable => ({ slot: variable.slot, points: limitsOf(variable) }));
  // A limit that has moved many times in one mode goes to the next of these numbers. One that is only reached late keeps its exact value.
  const moves = new Map<string, number>();
  function widen(mode: number, before: Env, after: Env): Env {
    const next = [...after];
    const often = (side: string) => {
      const count = (moves.get(side) ?? 0) + 1;
      moves.set(side, count);
      return count > 8;
    };
    for (const { slot, points } of limits) {
      const [a, b] = [before[slot] && rangeOf(before[slot]), rangeOf(after[slot]!)];
      if (!a || !b) continue;
      const all = [...points, ...stops.get(slot) ?? []];
      next[slot] = held(after[slot]!.unknown, {
        lo: b.lo < a.lo && often(mode + ' low ' + slot) ? Math.max(-Infinity, ...all.filter(point => point <= b.lo)) : b.lo,
        hi: b.hi > a.hi && often(mode + ' high ' + slot) ? Math.min(Infinity, ...all.filter(point => point >= b.hi)) : b.hi,
      });
    }
    return next;
  }
  function same(a: States, b: States): boolean {
    return a.size === b.size && [...a].every(([mode, env]) => env.every((value, i) => inside(value, b.get(mode)?.[i]) && inside(b.get(mode)?.[i], value)));
  }
  // A variable holds only what was stored in it, so a limit that went too far comes back from there. A mode without a value left is never reached.
  function limited(states: States): States {
    const next: States = new Map();
    for (const [mode, env] of states) {
      const left = env.map((value, slot) => value && assigned[slot] ? meet(value, assigned[slot]) : value);
      if (left.every(value => !value || !empty(value))) next.set(mode, left);
    }
    return next;
  }
  let reached: States = new Map();
  for (let rounds = 0; ; rounds++) {
    const totalsBefore = JSON.stringify(totalRanges);
    const next = round(reached);
    for (const [mode, env] of reached) next.set(mode, joinEnv(next.get(mode), env));
    if (same(reached, next) && totalsBefore === JSON.stringify(totalRanges)) break;
    if (rounds === maxRounds) {
      const moving = [...variables.values()].filter(({ slot }) => [...next].some(([mode, env]) => !inside(env[slot], reached.get(mode)?.[slot])));
      for (const { part, item } of moving) at(siteOf(part), () => report('the range of ' + item.name + ' was still growing after ' + maxRounds + ' rounds; keep it within limits with clamp'));
      if (!moving.length) at(siteOf(start!.part), () => report('the ranges were still growing after ' + maxRounds + ' rounds; keep the values within limits with clamp'));
      finish();
    }
    for (const [mode, env] of reached) next.set(mode, widen(mode, env, next.get(mode)!));
    reached = next;
  }
  // Going on from ranges that are certainly wide enough can only make them narrower. One variable can wait for another, so the rounds grow with their number.
  for (let count = 0; count < 10 + variables.size; count++) {
    const next = limited(round(reached));
    if (same(reached, next)) break;
    reached = next;
  }
  for (const [i, range] of totalRanges.entries()) {
    if (unlimited(range)) at(totals[i].site, () => report('total(' + totals[i].name + ') can leave the 53-bit integers within the time limit of ' + maxTime + 'ms; keep ' + totals[i].name + ' within a smaller range'));
  }
  finish();
  const endless = [...variables.values()].filter(({ slot }) => [...reached.values()].some(env => unlimited(env[slot]!)));
  if (endless.length) {
    const writes = (body: Step[]): (Site & { variable: Variable; reads: string[] })[] => body.flatMap(step => step.k === 'if' ? [...writes(step.then), ...writes(step.else)]
      : step.k === 'for' ? writes(step.body) : step.k === 'set' && endless.includes(step.variable) ? [{ id: step.id, source: step.source, variable: step.variable, reads: readsOf(step.value) }] : []);
    const found = [start!.body, ...rules.map(({ body }) => body), ...[...defs.values()].map(({ body }) => body)].flatMap(writes);
    const itself = found.filter(({ variable, reads }) => reads.includes(variable.item.name));
    for (const write of itself.length ? itself : found) {
      const { name } = write.variable.item;
      at(write, () => report('no limit was found for ' + name + '; keep it within one with clamp(' + name + ' + ..., LOW, HIGH) or a condition with < or >='));
    }
    finish();
  }
  function readsOf(core: Core): string[] {
    if (core.k === 'slot') return [...variables.values()].filter(({ slot }) => slot === core.slot).map(({ item }) => item.name);
    return Object.values(core).flatMap(item => typeof item === 'object' && item !== null && 'k' in item ? readsOf(item as Core) : []);
  }
  recording = true;
  const last = round(reached);
  recording = false;
  for (const [mode, env] of last) if (!reached.has(mode) || !env.every((value, i) => inside(value, reached.get(mode)![i]))) throw Error('the ranges are not complete; this is a compiler bug');
  finish();
  for (const { part, modes } of blocks) {
    const missing = modes.filter(mode => !reached.has(mode));
    const names = (list: number[]) => list.map(mode => modeSet.words[mode]).join(', ');
    const never = missing.filter(mode => !entered.has(mode));
    const passed = missing.filter(mode => entered.has(mode));
    at(siteOf(part), () => {
      if (never.length) report('no rule goes to ' + names(never));
      if (passed.length && rules.some(rule => rule.part.where === part.block)) report('the program only passes through ' + names(passed) + ' within one rule, so the rules here never run there');
    });
  }
  finish();

  // Interpreter
  let watch: Watch | undefined;
  let checked = true;
  let spent = 0;
  const turns = [...timed.entries()];
  const closures = new Map<Core, (state: State) => Value>();
  function compiled(core: Core): (state: State) => Value {
    let run = closures.get(core);
    if (!run) closures.set(core, run = closure(core));
    return run;
  }
  function closure(core: Core): (state: State) => Value {
    const number = (list: Core[], work: (...values: number[]) => number) => {
      const runs = list.map(compiled);
      return (state: State) => {
        const values = runs.map(run => run(state));
        return values.includes(null) ? null : work(...values as number[]);
      };
    };
    switch (core.k) {
      case 'number': case 'word': return () => core.n;
      case 'bool': return () => core.n === 1;
      case 'unknown': return () => null;
      case 'now': case 'entered': case 'mode': return state => state[core.k];
      case 'slot': return state => state.slots[core.slot] as Value;
      case 'element': {
        const index = compiled(core.index);
        return state => (state.slots[core.slot] as Value[])[index(state) as number];
      }
      case 'total': return state => state.totals[core.index];
      case 'add': return number([core.a, core.b], (a, b) => a + b);
      case 'sub': return number([core.a, core.b], (a, b) => a - b);
      case 'mul': return number([core.a, core.b], multiply);
      case 'neg': return number([core.a], a => 0 - a);
      case 'abs': return number([core.a], Math.abs);
      case 'floor': return number([core.a], a => floorBy(a, core.by));
      case 'ceil': return number([core.a], a => ceilBy(a, core.by));
      case 'clamp': return number([core.a, core.b, core.c], (a, b, c) => Math.min(Math.max(a, b), c));
      case 'choice': {
        const [test, yes, no] = [core.a, core.b, core.c].map(compiled);
        return state => test(state) ? yes(state) : no(state);
      }
      case 'cell': {
        const row = compiled(core.row);
        const cells = core.table.columns[core.column].cores.map(compiled);
        return state => cells[row(state) as number](state);
      }
      case 'formula': return compiled(core.a);
      case 'not': {
        const a = compiled(core.a);
        return state => !a(state);
      }
      case 'and': case 'or': {
        const [a, b] = [compiled(core.a), compiled(core.b)];
        return core.k === 'and' ? state => a(state) && b(state) : state => a(state) || b(state);
      }
      case 'any': {
        const a = compiled(core.a);
        return state => core.table.rows.some((_, i) => {
          state.slots[core.local.slot] = i;
          return a(state);
        });
      }
      case 'compare': {
        const [a, b] = [compiled(core.a), compiled(core.b)];
        if (core.op === '==') {
          return state => {
            const [x, y] = [a(state), b(state)];
            if (watch && typeof x === 'number' && typeof y === 'number') watch.compare(core, x, y);
            return x === y;
          };
        }
        const less = core.op === '<' ? (x: number, y: number) => x < y : (x: number, y: number) => x <= y;
        return state => {
          const [x, y] = [a(state), b(state)];
          if (watch && x !== null && y !== null) watch.compare(core, x as number, y as number);
          return x !== null && y !== null && less(x as number, y as number);
        };
      }
    }
  }
  // The times at which now >= X in `core` becomes true. As when the condition itself is calculated, X is only calculated where the parts before it lead there.
  function alarms(core: Core, state: State, add: (due: number) => void) {
    switch (core.k) {
      case 'compare': if (core.due) add(compiled(core.due)(state) as number ?? 0); break;
      case 'formula': case 'not': alarms(core.a, state, add); break;
      case 'and': case 'or': {
        alarms(core.a, state, add);
        if (compiled(core.a)(state) === (core.k === 'and')) alarms(core.b, state, add);
        break;
      }
      case 'choice': {
        alarms(core.a, state, add);
        alarms(compiled(core.a)(state) ? core.b : core.c, state, add);
        break;
      }
      case 'any': {
        for (const row of core.table.rows.keys()) {
          state.slots[core.local.slot] = row;
          alarms(core.a, state, add);
        }
      }
    }
  }
  function say(state: State, name: string, ...args: unknown[]) {
    state.outputs.push([state.now, name, ...args]);
  }
  function textOf(type: Type, value: Value): unknown {
    const found = known(type);
    return found.k === 'words' ? found.set.words[found.set.ids.indexOf(value as number)] : value;
  }
  const stopped = Symbol('return');
  function act(steps: Step[], state: State): typeof stopped | undefined {
    for (const step of steps) {
      if (watch && step.k !== 'if') watch.step(step);
      switch (step.k) {
        case 'return': return stopped;
        case 'if': {
          const yes = compiled(step.test)(state) as boolean;
          watch?.step(step, yes);
          if (act(yes ? step.then : step.else, state)) return stopped;
          break;
        }
        case 'for': {
          for (const i of step.table.rows.keys()) {
            state.slots[step.local.slot] = i;
            if (act(step.body, state)) return stopped;
          }
          break;
        }
        case 'go': {
          if (state.mode === step.mode) break;
          state.mode = step.mode;
          state.entered = state.now;
          for (const [i, rule] of timed.entries()) if (rule.modes) state.timers[i] = resting(rule, state.now);
          if (modeSignal) say(state, 'mode', modeSet.words[step.mode]);
          break;
        }
        case 'set': state.slots[step.variable.slot] = compiled(step.value)(state); break;
        case 'signal': {
          const { signal } = step;
          const value = compiled(step.value)(state);
          const word = textOf({ k: 'words', set: signal.set }, value);
          if (step.index) {
            const row = compiled(step.index)(state) as number;
            const list = state.slots[signal.slot] as Value[];
            if (list[row] === value) break;
            list[row] = value;
            say(state, signal.name, signal.table!.set.words[row], word);
          } else {
            if (state.slots[signal.slot] === value) break;
            state.slots[signal.slot] = value;
            say(state, signal.name, word);
          }
          break;
        }
        case 'call': {
          const args = step.args.map(arg => compiled(arg)(state));
          for (const [i, arg] of args.entries()) state.slots[step.def.params[i].slot] = arg;
          act(step.def.body, state);
          break;
        }
        case 'output': say(state, step.output.name, ...step.args.map((arg, i) => textOf(step.output.types[i], compiled(arg)(state)))); break;
      }
    }
    return undefined;
  }
  // Timers: 0 or 1 for a condition that has run its rule, the start of a condition with `for` (-1 none, -2 already run), and the start of an `every`.
  function resting(rule: RuleState, now: number): number {
    return rule.item.k === 'every' ? now : rule.time ? -1 : 0;
  }
  function run(rule: RuleState, state: State) {
    spent++;
    if (++state.runs > maxRuns) fail('at ' + state.now + 'ms the rules ran ' + maxRuns + ' times without an end; the next one is ' + rule.part.id);
    watch?.rule(rule);
    act(rule.body, state);
    if (!checked) return;
    for (const variable of variables.values()) {
      const value = state.slots[variable.slot] as Value;
      const found = value === null ? nothing : known(variable.type).k === 'number' ? between(value as number, value as number) : only(Number(value));
      if (!inside(found, reached.get(state.mode)?.[variable.slot])) throw Error(variable.item.name + ' left its range; this is a compiler bug');
    }
  }
  function track(state: State) {
    for (const [i, rule] of timed.entries()) {
      if (rule.item.k !== 'when' || !rule.time || !active(rule, state.mode)) continue;
      if (!compiled(rule.test!)(state)) state.timers[i] = -1;
      else if (state.timers[i] === -1) state.timers[i] = state.now;
    }
  }
  function settle(state: State) {
    while (true) {
      track(state);
      const rule = unnamed.find(rule => active(rule, state.mode) && compiled(rule.test!)(state));
      if (!rule) return;
      run(rule, state);
    }
  }
  function turn(state: State): boolean {
    for (const [i, rule] of turns) {
      const { timers, now } = state;
      const on = active(rule, state.mode);
      if (rule.item.k === 'every') {
        if (!on || now < timers[i] + rule.time) continue;
        timers[i] = now;
      } else if (rule.time) {
        if (!on || timers[i] < 0 || now < timers[i] + rule.time) continue;
        timers[i] = -2;
      } else {
        const was = timers[i];
        timers[i] = Number(on && compiled(rule.test!)(state));
        if (was || !timers[i]) continue;
      }
      run(rule, state);
      return true;
    }
    return false;
  }
  function follow(state: State) {
    settle(state);
    while (turn(state)) settle(state);
  }
  function dues(state: State, add: (due: number, rule: RuleState) => void) {
    for (const [i, rule] of timed.entries()) {
      if (!active(rule, state.mode)) continue;
      const later = (due: number) => { if (due > state.now) add(due, rule); };
      if (rule.time && state.timers[i] >= 0) later(state.timers[i] + rule.time);
      if (rule.test) alarms(rule.test, state, later);
    }
  }
  function deadline(state: State): number {
    let next = Infinity;
    dues(state, due => { if (due < next) next = due; });
    return next;
  }
  function move(state: State, now: number) {
    for (const [i, { core }] of totals.entries()) state.totals[i] += multiply(compiled(core)(state) as number, now - state.now);
    state.now = now;
    state.runs = 0;
  }
  function begin(now: number): State {
    const state: State = { now, entered: now, mode: none, slots: [], totals: totals.map(() => 0), timers: timed.map(rule => resting(rule, now)), runs: 0, outputs: [] };
    for (const { variable, value } of first) state.slots[variable.slot] = compiled(value)(state);
    for (const { slot, table, first } of signals.values()) state.slots[slot] = table ? table.rows.map(() => first) : first;
    act(start!.body, state);
    follow(state);
    return state;
  }
  // Returns how many times the rules woke. It gives up after more than `most`.
  function pass(state: State, now: number, most: number): number {
    let wakes = 0;
    for (let due = deadline(state); due <= now; due = deadline(state)) {
      if (++wakes > most) return wakes;
      spent++;
      move(state, due);
      track(state);
      while (turn(state)) settle(state);
    }
    move(state, now);
    return wakes;
  }
  function receive(state: State, event: Event, value: number | undefined) {
    const rule = handlers.find(rule => handles(rule, event.name) && active(rule, state.mode));
    if (!rule) return;
    if (rule.param) state.slots[rule.param.slot] = value!;
    run(rule, state);
    follow(state);
  }
  function simulate(steps: unknown, most = Infinity): { outputs: unknown[][]; input: string } {
    if (!Array.isArray(steps) || !steps.every(item => Array.isArray(item) && item.length)) fail('expected [[TIME, EVENT, value], ...]');
    let state: State | undefined;
    let wakes = 0;
    for (const [now, name, ...args] of steps as [unknown, ...unknown[]][]) {
      if (typeof now !== 'number' || !Number.isInteger(now) || now < (state?.now ?? 0) || now > maxTime) fail('the time must be a whole number of ms up to ' + maxTime + ' and cannot go back: ' + now);
      state ??= begin(now);
      const event = name === undefined ? undefined : events.get(String(name));
      if (name !== undefined && !event) fail('there is no event ' + name);
      const value = event && input(event, args);
      wakes += pass(state, now, most - wakes);
      if (wakes > most) fail('an example can wake the rules ' + most + ' times; use shorter times');
      if (event) receive(state, event, value);
    }
    return { outputs: state?.outputs ?? [], input: lines(steps) };
  }
  function lines(rows: unknown[][]): string {
    return rows.map(row => row.join(' ') + '\n').join('');
  }

  const scenarios: Machine['scenarios'] = [];
  for (const { part, item } of all('example')) {
    attempt(siteOf(part), () => {
      const { outputs, input } = simulate(steps.get(part), maxExampleSteps);
      const left = outputs.map(([time, ...output]) => ({ time: time as number, text: output.join(' ') }));
      const wanted = item.lines.flatMap(({ time, outputs, line }) => outputs.map(text => ({ time, text, source: line.text })));
      for (let i = 0; i < Math.max(left.length, wanted.length); i++) {
        const [got, expected] = [left[i], wanted[i]];
        if (got && expected && got.time === expected.time && got.text === expected.text) continue;
        const what = (output: { time: number; text: string } | undefined) => output ? JSON.stringify(output.text) + ' at ' + spanOf(output.time) : 'nothing more';
        if (expected) site = { id: part.id, source: expected.source };
        fail('expected ' + what(expected) + ', got ' + what(got));
      }
      scenarios.push({ id: part.id, input, output: lines(outputs) });
    });
  }
  finish();
  function spanOf(ms: number): string {
    return ms % 1000 ? ms + 'ms' : ms / 1000 + 's';
  }

  const stepper: Stepper = {
    modes: modeSet.words, rules, defs: [...defs.values()], start: start!, first, totals, formulas: [...formulas.values()], tables: [...tables.values()], variables: [...variables.values()], events: [...events.values()], turns,
    slots: { variables: [...variables.values()].map(({ slot }) => slot), signals: [...signals.values()].map(({ slot }) => slot) },
    begin, active, dues,
    copy: state => ({ ...state, slots: state.slots.map(value => Array.isArray(value) ? value.slice() : value), totals: state.totals.slice(), timers: state.timers.slice(), outputs: [] }),
    step(state, now, most, name, value) {
      const event = name === undefined ? undefined : events.get(name)!;
      const number = event && input(event, value === undefined ? [] : [value]);
      if (pass(state, now, most) > most) return false;
      if (event) receive(state, event, number);
      return true;
    },
    spent: () => spent,
    effort: work,
    value: (core, state) => compiled(core)(state),
    watch(next) { watch = next; },
    unchecked(work) {
      checked = false;
      try {
        return work();
      } finally {
        checked = true;
      }
    },
  };

  const ranges: Program['ranges'] = new Map();
  for (const variable of variables.values()) {
    const texts = [...reached].map(([mode, env]) => [modeSet.words[mode], rangeText(env[variable.slot]!, variable)]);
    const groups = Map.groupBy(texts, ([, text]) => text);
    ranges.set(variable.part.id, groups.size === 1 ? texts[0][1] : Object.fromEntries([...groups].map(([text, modes]) => [modes.map(([mode]) => mode).join(', '), text])));
  }
  const results = new Map<string, unknown>();
  for (const { part, item } of formulas.values()) {
    const { value, type } = infos.get(item.value)!;
    if (value) results.set(part.id, amountText(value, value, (known(type) as { dim: string }).dim, part));
  }
  function rangeText(value: Known, { type, scale: size = [1n, 1n], part }: Variable): string {
    const tail = value.unknown ? ['unknown'] : [];
    const found = known(type);
    if (!value.some) return 'unknown';
    if (value.some instanceof Set) {
      const names = [...value.some].sort((a, b) => a - b).map(n => found.k === 'bool' ? String(n === 1) : String(textOf(found, n)));
      return [...names, ...tail].join('|');
    }
    const { dim } = found as { dim: string };
    const [low, high] = [value.some.lo, value.some.hi].map(n => times([BigInt(n), 1n], size));
    return [dim === 'time' && !less(high, [BigInt(maxTime), 1n]) ? 'any time' : amountText(low, high, dim, part), ...tail].join(' or ');
  }
  function amountText(low: Ratio, high: Ratio, dim: string, part: Part): string {
    // The first unit written in the part, then the other units that the program uses.
    const used = [...unitsIn(part.node.text), ...unitsWritten];
    const all = unitsOf(dim);
    const units = [...used, ...all].filter(name => all.includes(name));
    const exact = units.find(name => [low, high].every(end => over(end, sizeOf(name))[1] === 1n));
    const unit = exact ?? units.at(0) ?? '';
    const [from, to] = [low, high].map(end => over(end, sizeOf(unit)));
    const text = floorRatio(from) + (from[0] === to[0] && from[1] === to[1] ? '' : '..' + -floorRatio([-to[0], to[1]])) + unit;
    return (exact || !unit ? '' : 'about ') + text;
  }
  function floorRatio([top, bottom]: Ratio): bigint {
    return (top - ((top % bottom) + bottom) % bottom) / bottom;
  }
  function sizeOf(unit: string): Ratio {
    return unit ? measure(unit.split('/')).size : [1n, 1n];
  }
  // The units of a dimension, the largest first.
  function unitsOf(dim: string): string[] {
    const [top, bottom] = dim.split('/').map(kind => [...syntaxUnits].filter(([, unit]) => unit.kind === kind).map(([name]) => name).reverse());
    return bottom ? top.flatMap(a => bottom.map(b => a + '/' + b)) : top;
  }

  const ignored = [...events].map(([event]) => ({
    event, modes: modeSet.words.filter((_, mode) => !handlers.some(rule => handles(rule, event) && active(rule, mode))),
  })).filter(({ modes }) => modes.length);

  // C
  const prefix = file.replace(/^.*[/\\]/, '').replace(/\.zr$/, '').replace(/\W/g, '_').replace(/^(?=[\d_]|va$|$)/, 'z') + '_';
  const type = prefix + 'Machine';
  const claimed = new Map<string, string>();
  function claim(name: string, part: Part | undefined, what: string) {
    const other = claimed.get(name);
    if (other !== undefined) attempt(part ? siteOf(part) : { id: what, source: '' }, () => fail('the generated C would use one name for ' + what + ' and ' + other + '; rename one of them'));
    else claimed.set(name, what);
  }
  for (const name of ['Machine', 'start', 'advance', 'deadline', 'known_add', 'known_sub', 'known_mul', 'known_neg', 'known_abs', 'known_clamp', 'known_less', 'known_most', 'begin', 'round', 'round_up', 'go', 'count', 'track', 'settle', 'turn', 'follow', 'move', 'sooner']) claim(name, undefined, 'a function of its own');
  for (const word of loose.words) claim('word_' + word, undefined, 'the word ' + word);
  for (const word of modeSet.words) claim('mode_' + word, blocks.find(({ modes }) => modes.includes(modeSet.words.indexOf(word)))?.part, 'the mode ' + word);
  for (const table of tables.values()) {
    for (const { part } of table.rows) claim(table.name + '_' + part.own, part, 'the row ' + part.id);
    for (const { name } of table.columns) claim('cell_' + table.name + '_' + name, table.part, 'the column ' + name + ' of ' + table.name);
  }
  for (const [name, { part }] of events) claim('event_' + name, part, part.id);
  for (const [name, { part }] of [...outputs, ...signals]) claim('output_' + name, part, part.id);
  if (modeSignal) claim('output_mode', modeSignal, modeSignal.id);
  for (const [name, { part }] of defs) claim('def_' + name, part, part.id);
  for (const [name, { part }] of signals) claim('set_' + name, part, part.id);
  for (const [name, { part }] of formulas) claim('value_' + name, part, part.id);
  for (const { number, part } of rules) claim('rule_' + number, part, part.id);
  finish();

  const helpers = new Map<string, string>();
  const literal = (n: number) => n < 0 ? `-INT64_C(${-n})` : `INT64_C(${n})`;
  const unknownText = 'INT64_MIN';
  function helper(name: string, params: string[], body: string): string {
    helpers.set(name, `static int64_t ${prefix}${name}(${params.map(param => 'int64_t ' + param).join(', ')}) { ${body} }`);
    return prefix + name;
  }
  const isKnown = (names: string[]) => names.map(name => `${name} != ${unknownText}`).join(' && ');
  const names = new Map([...variables.values()].map(({ slot, item }) => [slot, 's_' + item.name]));
  for (const { slot, name } of signals.values()) names.set(slot, 's_' + name);
  const place = (slot: number) => names.has(slot) ? 'm->' + names.get(slot) : 'x' + slot;
  // `unknown` is INT64_MIN in the generated C. Only values that can be unknown pay for the check.
  function code(core: Core): string {
    const loose = (...list: Core[]) => list.some(item => item.unknown !== false);
    switch (core.k) {
      case 'number': return core.n < 0 ? `(${literal(core.n)})` : literal(core.n);
      case 'word': return prefix + core.name;
      case 'bool': return core.n ? 'true' : 'false';
      case 'unknown': return unknownText;
      case 'now': case 'entered': return 'm->' + core.k;
      case 'mode': return 'm->mode';
      case 'slot': return place(core.slot);
      case 'element': return `${place(core.slot)}[${code(core.index)}]`;
      case 'total': return 'm->total_' + core.index;
      case 'add': case 'sub': case 'mul': {
        const sign = { add: '+', sub: '-', mul: '*' }[core.k];
        const [a, b] = [wide(core.a), wide(core.b)];
        if (!loose(core.a, core.b)) return `(${a} ${sign} ${b})`;
        return `${helper('known_' + core.k, ['a', 'b'], `return ${isKnown(['a', 'b'])} ? a ${sign} b : ${unknownText};`)}(${a}, ${b})`;
      }
      case 'neg': return loose(core.a) ? `${helper('known_neg', ['a'], `return ${isKnown(['a'])} ? -a : ${unknownText};`)}(${code(core.a)})` : `(-${wide(core.a)})`;
      case 'abs': return `${helper('known_abs', ['a'], `return ${isKnown(['a'])} && a < 0 ? -a : a;`)}(${code(core.a)})`;
      case 'floor': return `${helper('round', ['a', 'by'], 'return a / by - (a % by < 0);')}(${code(core.a)}, ${literal(core.by)})`;
      // Unknown becomes a time that has passed, so it wakes nothing.
      case 'ceil': return `${helper('round_up', ['a', 'by'], 'return a / by + (a % by > 0);')}(${code(core.a)}, ${literal(core.by)})`;
      case 'clamp': return `${helper('known_clamp', ['a', 'low', 'high'], `if (!(${isKnown(['a', 'low', 'high'])})) return ${unknownText}; if (a < low) a = low; return a > high ? high : a;`)}(${[core.a, core.b, core.c].map(code).join(', ')})`;
      case 'choice': return `(${test(core.a)} ? ${code(core.b)} : ${code(core.c)})`;
      case 'cell': {
        const name = `${prefix}cell_${core.table.name}_${core.table.columns[core.column].name}`;
        if (!functions.has(name)) {
          functions.set(name, '');
          const { cores } = core.table.columns[core.column];
          functions.set(name, `static int64_t ${name}(const ${type} *m, int64_t row) {\n  (void)m;\n  switch (row) {\n${cores.map((cell, i) => `    case ${prefix}${core.table.name}_${core.table.set.words[i]}: return ${code(cell)};\n`).join('')}    default: return 0;\n  }\n}`);
        }
        return `${name}(m, ${code(core.row)})`;
      }
      case 'formula': {
        const name = prefix + 'value_' + core.name;
        if (!functions.has(name)) {
          functions.set(name, '');
          functions.set(name, `static int64_t ${name}(const ${type} *m) {\n  (void)m;\n  return ${code(core.a)};\n}`);
        }
        return name + '(m)';
      }
      case 'not': return `!(${code(core.a)})`;
      case 'and': return `(${code(core.a)} && ${code(core.b)})`;
      case 'or': return `(${code(core.a)} || ${code(core.b)})`;
      case 'any': {
        const row = 'x' + core.local.slot;
        const found = 'found' + core.local.slot;
        return `({ bool ${found} = false; for (int64_t ${row} = 0; ${row} < ${core.table.rows.length} && !${found}; ${row}++) ${found} = ${code(core.a)}; ${found}; })`;
      }
      case 'compare': {
        const [a, b] = [wide(core.a), wide(core.b)];
        if (core.op === '==') return `(${a} == ${b})`;
        if (!loose(core.a, core.b)) return `(${a} ${core.op} ${b})`;
        const name = core.op === '<' ? 'known_less' : 'known_most';
        return `${helper(name, ['a', 'b'], `return ${isKnown(['a', 'b'])} && a ${core.op} b;`)}(${a}, ${b})`;
      }
    }
  }
  // Calculates in 64 bits, and keeps clang from warning about comparisons that a small type already decides.
  function wide(core: Core): string {
    return (/^(?:number|word|bool|unknown)$/.test(core.k) ? '' : '(int64_t)') + code(core);
  }
  // Without the outer brackets, which clang takes for a mistake around ==.
  function test(core: Core): string {
    const text = code(core);
    return core.k === 'compare' && text.startsWith('(') ? text.slice(1, -1) : text;
  }
  // The cast keeps clang from warning about a branch that never runs.
  function stored(variable: Variable, value: Core): string {
    return `${place(variable.slot)} = (${storage(variable)})${code(value)};`;
  }
  const functions = new Map<string, string>();
  function codeOf(steps: Step[], indent: string): string {
    return steps.map(step => indent + codeOfStep(step, indent) + '\n').join('');
  }
  function codeOfStep(step: Step, indent: string): string {
    switch (step.k) {
      case 'return': return 'return;';
      case 'if': {
        const other = step.else.length ? ` else {\n${codeOf(step.else, indent + '  ')}${indent}}` : '';
        return `if (${test(step.test)}) {\n${codeOf(step.then, indent + '  ')}${indent}}${other}`;
      }
      case 'for': {
        const row = 'x' + step.local.slot;
        return `for (int64_t ${row} = 0; ${row} < ${step.table.rows.length}; ${row}++) {\n${codeOf(step.body, indent + '  ')}${indent}}`;
      }
      case 'go': return `${prefix}go(m, ${prefix}mode_${modeSet.words[step.mode]});`;
      case 'set': return stored(step.variable, step.value);
      case 'signal': return `${prefix}set_${step.signal.name}(m, ${step.index ? code(step.index) + ', ' : ''}${code(step.value)});`;
      case 'call': return `${prefix}def_${step.def.item.name}(${['m', ...step.args.map(code)].join(', ')});`;
      case 'output': return `${prefix}output_${step.output.name}(${['m->host', 'm->now', ...step.args.map(code)].join(', ')});`;
    }
  }
  return emit();

  // The ranges hold only between two rules, and within one a variable can go past them.
  function storage({ type }: Variable): string {
    return known(type).k === 'bool' ? 'bool' : 'int64_t';
  }
  function on(rule: RuleState, condition = ''): string {
    const modes = rule.modes && [...rule.modes].map(mode => `m->mode == ${prefix}mode_${modeSet.words[mode]}`).join(' || ');
    if (!modes) return condition || 'true';
    return condition ? `(${modes}) && ${condition}` : modes;
  }
  function emit(): Program {
    const machine = `${type} *m`;
    const ruleCode = (rule: RuleState) => `static void ${prefix}rule_${rule.number}(${machine}${rule.param ? `, int64_t x${rule.param.slot}` : ''}) {
  (void)m;
${rule.param ? `  (void)x${rule.param.slot};\n` : ''}${codeOf(rule.body, '  ')}}`;
    const runs = (rule: RuleState, value = '') => `if (${prefix}count(m, ${rule.number})) ${prefix}rule_${rule.number}(m${value});`;
    const signature = (def: Def) => `static void ${prefix}def_${def.item.name}(${[machine, ...def.params.map(({ slot }) => `int64_t x${slot}`)].join(', ')})`;
    const startCode = codeOf(start!.body, '  ');
    const setters = [...signals.values()].map(({ name, slot, table }) => {
      const field = place(slot) + (table ? '[row]' : '');
      return `static void ${prefix}set_${name}(${machine}, ${table ? 'int64_t row, ' : ''}int64_t value) {
  if (${field} == value) return;
  ${field} = value;
  ${prefix}output_${name}(m->host, m->now, ${table ? 'row, ' : ''}value);
}`;
    });
    const defCode = [...defs.values()].map(def => `${signature(def)} {
  (void)m;
${def.params.map(({ slot }) => `  (void)x${slot};\n`).join('')}${codeOf(def.body, '  ')}}`);
    const rulesCode = rules.map(ruleCode);
    const timerOf = (rule: RuleState) => `m->timer_${rule.number}`;
    const lasting = timed.filter(rule => rule.item.k === 'when' && rule.time);
    const trackCode = lasting.map(rule => `  if (!(${on(rule, `(${test(rule.test!)})`)})) ${timerOf(rule)} = -1;
  else if (${timerOf(rule)} == -1) ${timerOf(rule)} = m->now;\n`).join('');
    const settleCode = unnamed.map(rule => `    if (${on(rule, `(${test(rule.test!)})`)}) {
      ${runs(rule)}
      continue;
    }\n`).join('');
    const turnCode = timed.map(rule => {
      const timer = timerOf(rule);
      if (rule.item.k === 'every') return `  if (${on(rule, `m->now >= ${timer} + ${literal(rule.time)}`)}) {
    ${timer} = m->now;
    ${runs(rule)}
    return true;
  }\n`;
      if (rule.time) return `  if (${on(rule, `${timer} >= 0`)} && m->now >= ${timer} + ${literal(rule.time)}) {
    ${timer} = -2;
    ${runs(rule)}
    return true;
  }\n`;
      return `  if (!(${on(rule, `(${test(rule.test!)})`)})) ${timer} = 0;
  else if (!${timer}) {
    ${timer} = 1;
    ${runs(rule)}
    return true;
  }\n`;
    }).join('');
    const goCode = timed.filter(rule => rule.modes).map(rule => `  ${timerOf(rule)} = ${rule.item.k === 'every' ? 'm->now' : resting(rule, 0)};\n`).join('');
    const sooner = (time: string) => `next = ${prefix}sooner(m->now, next, ${time});`;
    // Like alarms.
    const alarmCode = (core: Core): string[] => {
      const inside = (head: string, list: string[]) => list.length ? [head + ' {', ...list.map(line => '  ' + line), '}'] : [];
      switch (core.k) {
        case 'compare': return core.due ? [sooner(code(core.due))] : [];
        case 'formula': case 'not': return alarmCode(core.a);
        case 'and': return [...alarmCode(core.a), ...inside(`if (${test(core.a)})`, alarmCode(core.b))];
        case 'or': return [...alarmCode(core.a), ...inside(`if (!(${test(core.a)}))`, alarmCode(core.b))];
        case 'choice': return [...alarmCode(core.a), ...inside(`if (${test(core.a)})`, alarmCode(core.b)), ...inside(`if (!(${test(core.a)}))`, alarmCode(core.c))];
        case 'any': {
          const row = 'x' + core.local.slot;
          return inside(`for (int64_t ${row} = 0; ${row} < ${core.table.rows.length}; ${row}++)`, alarmCode(core.a));
        }
        default: return [];
      }
    };
    const deadlineCode = timed.map(rule => {
      const list: string[] = [];
      if (rule.time) list.push(`${rule.item.k === 'every' ? '' : `if (${timerOf(rule)} >= 0) `}${sooner(`${timerOf(rule)} + ${literal(rule.time)}`)}`);
      if (rule.test) list.push(...alarmCode(rule.test));
      return list.length ? `  if (${on(rule)}) {\n${list.map(line => `    ${line}\n`).join('')}  }\n` : '';
    }).join('');
    const moveCode = totals.map(({ core }, i) => `  m->total_${i} += ${code(core)} * (now - m->now);\n`).join('');
    const firstCode = first.map(({ variable, value }) => `  ${stored(variable, value)}\n`).join('')
      + [...signals.values()].map(({ slot, table, first }) => table ? `  for (int64_t row = 0; row < ${table.rows.length}; row++) ${place(slot)}[row] = ${first};\n` : `  ${place(slot)} = ${first};\n`).join('');
    const params = (types: Type[]) => types.map((_, i) => `, int64_t value${i}`).join('');
    const sends = [
      ...[...outputs.values()].map(({ name, types }) => ({ name, types })),
      ...[...signals.values()].map(({ name, set, table }) => ({ name, types: [...(table ? [{ k: 'words', set: table.set } as Type] : []), { k: 'words', set } as Type] })),
      ...(modeSignal ? [{ name: 'mode', types: [modeType] }] : []),
    ];
    const refuses = (event: Event): string => {
      const { type, range } = event;
      if (!type) return '';
      if (range) return `  if (value0 < ${literal(range.lo)} || value0 > ${literal(range.hi)}) return false;\n`;
      const { set } = known(type) as { set: Words };
      return `  if (${set.words.map(word => `value0 != ${prefix}${set.name ?? 'word'}_${word}`).join(' && ')}) return false;\n`;
    };
    const eventCode = [...events.values()].map(event => {
      const mine = handlers.filter(rule => handles(rule, event.name));
      const calls = mine.map(rule => `  ${rule.modes ? `if (${on(rule)}) ` : ''}{ ${runs(rule, rule.param ? ', value0' : '')} }\n`);
      return `bool ${prefix}event_${event.name}(${machine}, int64_t now${event.type ? params([event.type]) : ''}) {
${refuses(event)}  if (!${prefix}advance(m, now)) return false;
${calls.join('  else ')}  ${prefix}follow(m);
  return !m->stopped;
}`.replaceAll('  else   if', '  else if');
    });
    const enumOf = (name: string, words: string[]) => words.length ? [`enum { ${words.map(word => `${prefix}${name}_${word}`).join(', ')} };`] : [];
    const source = [
      `// Generated by zera from ${file.replace(/^.*[/\\]/, '').replace(/[^\w.-]/g, '_')}. Edit the .zr file instead.
// Call ${prefix}start once, then one ${prefix}event_ function per event and ${prefix}advance when ${prefix}deadline is reached.
// Times are milliseconds from 0 to 2^42 that never go back. Functions return false and change nothing if a time or value is out of range.
// They also return false when the rules ran ${maxRuns} times at one moment without an end. Then \`stopped\` is the number of the next rule, and the machine does nothing more.
#include <stdbool.h>
#include <stdint.h>`,
      `typedef struct {
  void *host;
  int64_t now;
  int64_t entered;
  int32_t mode;
  int32_t runs;
  int32_t stopped;
${timed.map(rule => `  int64_t timer_${rule.number};\n`).join('')}${totals.map((_, i) => `  int64_t total_${i};\n`).join('')}${[...variables.values()].map(variable => `  ${storage(variable)} ${names.get(variable.slot)};\n`).join('')}${[...signals.values()].map(({ slot, table }) => `  int32_t ${names.get(slot)}${table ? `[${table.rows.length}]` : ''};\n`).join('')}} ${type};`,
      ...enumOf('mode', modeSet.words), ...enumOf('word', loose.words), ...[...tables.values()].flatMap(({ name, set }) => enumOf(name, set.words)),
      ...(sends.length ? [`// The host defines these.\n` + sends.map(({ name, types }) => `void ${prefix}output_${name}(void *host, int64_t now${params(types)});`).join('\n')] : []),
      ...helpers.values(),
      ...[...functions].map(([, text]) => text.slice(0, text.indexOf(' {\n')) + ';'),
      ...functions.values(),
      ...setters,
      `static void ${prefix}go(${machine}, int32_t mode) {
  if (m->mode == mode) return;
  m->mode = mode;
  m->entered = m->now;
${goCode}${modeSignal ? `  ${prefix}output_mode(m->host, m->now, mode);\n` : ''}}`,
      ...[...defs.values()].map(def => signature(def) + ';'), ...defCode, ...rulesCode,
      ...(rules.length ? [`static bool ${prefix}count(${machine}, int32_t rule) {
  if (++m->runs <= ${maxRuns}) return true;
  m->stopped = rule;
  return false;
}`] : []),
      `static void ${prefix}track(${machine}) {\n  (void)m;\n${trackCode}}`,
      `static void ${prefix}settle(${machine}) {
  while (!m->stopped) {
    ${prefix}track(m);
${settleCode}    return;
  }
}`,
      `// Runs the first named rule that is due.
static bool ${prefix}turn(${machine}) {\n  (void)m;\n${turnCode}  return false;\n}`,
      `static void ${prefix}follow(${machine}) {
  ${prefix}settle(m);
  while (!m->stopped && ${prefix}turn(m)) ${prefix}settle(m);
}`,
      `static void ${prefix}move(${machine}, int64_t now) {
${moveCode}  m->now = now;
  m->runs = 0;
}`,
      ...(deadlineCode ? [`static int64_t ${prefix}sooner(int64_t now, int64_t next, int64_t time) { return time > now && time < next ? time : next; }`] : []),
      `// Returns the time at which ${prefix}advance has work to do, or -1 if there is none up to the largest time.
int64_t ${prefix}deadline(const ${machine}) {
  // A program that stopped can hold values that no wake time was made for.
  if (m->stopped) return -1;
  int64_t next = INT64_MAX;
${deadlineCode}  return next > ${literal(maxTime)} ? -1 : next;
}`,
      `static void ${prefix}begin(${machine}) {\n  (void)m;\n${startCode}}`,
      `bool ${prefix}start(${machine}, int64_t now, void *host) {
  if (now < 0 || now > ${literal(maxTime)}) return false;
  *m = (${type}){.host = host, .now = now, .entered = now, .mode = -1};
${timed.map(rule => `  ${timerOf(rule)} = ${rule.item.k === 'every' ? 'now' : resting(rule, 0)};\n`).join('')}${firstCode}  ${prefix}begin(m);
  ${prefix}follow(m);
  return !m->stopped;
}`,
      `bool ${prefix}advance(${machine}, int64_t now) {
  if (m->stopped || now < m->now || now > ${literal(maxTime)}) return false;
  for (int64_t due = ${prefix}deadline(m); due >= 0 && due <= now; due = ${prefix}deadline(m)) {
    ${prefix}move(m, due);
    ${prefix}track(m);
    while (!m->stopped && ${prefix}turn(m)) ${prefix}settle(m);
  }
  if (m->stopped) return false;
  ${prefix}move(m, now);
  return true;
}`,
      ...eventCode,
    ];

    const tablesOfNames = [{ set: undefined, words: loose.words }, { set: modeSet, words: modeSet.words }, ...[...tables.values()].map(({ set }) => ({ set, words: set.words }))];
    const namesOf = (type: Type) => {
      const found = known(type);
      if (found.k !== 'words') return 'NULL';
      const index = tablesOfNames.findIndex(({ set }) => set === found.set);
      return 'names' + Math.max(index, 0);
    };
    const longest = Math.max(0, ...[...events.values()].map(({ name, type, range }) => name.length + 1 + (range ? 20 : type ? Math.max(...(known(type) as { set: Words }).set.words.map(word => word.length)) : 0)));
    const driver = [
      '#include "machine.h"',
      ...tablesOfNames.map(({ words }, i) => `static const char *const names${i}[] __attribute__((unused)) = {${[...words.map(word => JSON.stringify(word)), 'NULL'].join(', ')}};`),
      `static const char *const rules[] = {${['start', ...rules.map(({ part }) => part.id)].map(id => JSON.stringify(id)).join(', ')}};`,
      ...sends.map(({ name, types }) => `void ${prefix}output_${name}(void *host, int64_t now${params(types)}) {
  (void)host;
  printf("%" PRId64 " ${name}", now);
${types.map((type, i) => `  print_value(value${i}, ${namesOf(type)});\n`).join('')}  putchar('\\n');
}`),
      `static ${type} machine;
static void start(int64_t now) { ${prefix}start(&machine, now, NULL); }
static bool send(int64_t now, char **words, int count) {
  (void)words;
  if (count == 0) return ${prefix}advance(&machine, now);
${[...events.values()].map(({ name, type }) => `  if (count == ${type ? 2 : 1} && strcmp(words[0], "${name}") == 0) {
    int64_t value = 0;
    (void)value;
${type ? `    if (!read_value(words[1], ${namesOf(type)}, &value)) return false;\n` : ''}    return ${prefix}event_${name}(&machine, now${type ? ', value' : ''});
  }\n`).join('')}  return false;
}
static bool handle(int64_t now, char **words, int count) {
  bool done = send(now, words, count);
  if (!machine.stopped) return done;
  fflush(stdout);
  fprintf(stderr, "at %" PRId64 "ms the rules ran ${maxRuns} times without an end; the next one is %s\\n", machine.now, rules[machine.stopped]);
  exit(2);
}
// A line has a time, an event and at most one value. One more word shows that there are too many, and 1024 leaves room for the time and extra spaces.
int main(int argc, char **argv) {
  static char line[${1024 + longest}];
  static char *words[4];
  return run_lines(argc, argv, start, handle, line, sizeof line, words, sizeof words / sizeof *words);
}`,
    ].join('\n\n') + '\n';
    return { simulate, edges, code: source.join('\n\n') + '\n', driver, scenarios, incomplete: [], origins: [], results, parts, ranges, ignored, stepper };
  }
}
