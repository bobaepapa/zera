import { compileProgram, type Core, type Event, type Program, type RuleState, type State, type Step, type Stepper, type Table, type Value } from './program.mts';
import { editSource, type Item } from './syntax.mts';

// One thing that happens in a situation: time passes until `at`, and an event may come then. With `every`, the event comes again and again on the way instead.
type Input = { at: number; event?: string; value?: string; every?: number };
// `far` marks a wait that can take long and is worth it.
type Move = Input & { far?: boolean };
type Live = State & { stopped?: boolean };
// A program that runs step by step. `step` leaves the given state as it is, and returns undefined if the way is too long to follow.
type Side = { stepper: Stepper; begin(): Live; step(state: Live, input: Input, most?: number): Live | undefined; dues(state: Live): { at: number; rule: RuleState }[] };
// Exchanges a field with another value. Doing it twice gives back the first one.
type Patch = { of: Record<string, unknown>; key: string; value: unknown };
// One thing in the changed code made wrong on purpose. `at` are the steps and rules that must run before it matters; without them it can always matter.
type Place = { id: string; source: string; what: string; tried?: boolean };
type Slip = Place & { at?: object[]; side: Side; pair?: [RuleState, RuleState]; minor?: boolean; far?: (state: Live) => number };
// `parted` tells where the variables of the two programs first held something else.
type Node = { state: Live; other?: Live; from?: Node; input?: Input; size: number; last: (string | undefined)[]; sites: Set<object>; parted?: string };

const maxTime = 2 ** 42;
// What this comparison did so far: inputs that were sent, and rules that woke or ran for them.
let work = 0;
// How much each of these counts. It is more than 1 if compiling the two programs already took so long that less may follow.
let weight = 1;
// How often the rules can wake during one input. More is kept for the way to a changed rule, and to run what was found.
const shortWait = 2000;
const longWait = 60_000;
// About a million is done in a second. The search for slips ends first, then the search for other situations, then making them shorter.
const mostForVariants = 600_000;
const mostToExplore = 1_300_000;
const mostForSlips = 3_300_000;
const mostWork = 3_600_000;
const mostToShrink = 3_800_000;
const mostForLines = 800_000;
// For the rules that the search left out, which run by themselves for the lines.
const mostAlone = 4_000_000;
// More of the same if no difference could be shown yet. Together that is half an hour of a rule that runs every ms, in both programs.
const mostForOne = 3_400_000;
// So much compiling, in the same measure, still leaves time for the whole search.
const mostToCompile = 1_000_000;
// Compiling checks about six numbers or statements in the time of one step of a program.
const compiling = ({ stepper }: Program) => stepper.effort / 6;
// How often an event can come again on the way. More takes long, so it is kept for the changed rules.
const shortWay = 300;

const stops = 'stops with an error';

function numbers(seed: number) {
  const next = () => {
    seed = seed + 0x6D2B79F5 | 0;
    let value = Math.imul(seed ^ seed >>> 15, 1 | seed);
    value = value + Math.imul(value ^ value >>> 7, 61 | value) ^ value;
    return ((value ^ value >>> 14) >>> 0) / 2 ** 32;
  };
  const below = (n: number) => Math.floor(next() * n);
  return { below, pick: <T,>(list: T[]): T => list[below(list.length)] };
}

function swap(patches: Patch[]) {
  for (const patch of patches) [patch.of[patch.key], patch.value] = [patch.value, patch.of[patch.key]];
}

function sideOf(stepper: Stepper, translate: (event: string, value?: string) => [string, string?] | undefined, patches: Patch[] = [], loose = false): Side {
  function within<T>(work: () => T): T {
    if (loose) return stepper.unchecked(work);
    if (!patches.length) return work();
    swap(patches);
    try {
      return work();
    } finally {
      swap(patches);
    }
  }
  const stop = (state: Live) => {
    state.outputs.push([state.now, stops]);
    state.stopped = true;
    return state;
  };
  return {
    stepper,
    dues: state => within(() => {
      const list: { at: number; rule: RuleState }[] = [];
      if (!state.stopped) stepper.dues(state, (at, rule) => { if (at <= maxTime) list.push({ at, rule }); });
      return list;
    }),
    begin: () => within(() => {
      try {
        return stepper.begin(0) as Live;
      } catch {
        return stop({ now: 0, entered: 0, mode: 0, slots: [], totals: [], timers: [], runs: 0, outputs: [] });
      }
    }),
    step: (state, { at, event, value, every }, most = longWait) => within(() => {
      const times = every ? Math.floor((at - state.now) / every) : 0;
      const before = stepper.spent();
      const end = before + most;
      const next = stepper.copy(state) as Live;
      if (state.stopped) return next;
      const sent = event === undefined ? undefined : translate(event, value);
      try {
        if (every && sent) for (let time = state.now + every; time <= at; time += every) if (!stepper.step(next, time, end - stepper.spent(), ...sent)) return undefined;
        return stepper.step(next, at, end - stepper.spent(), ...(sent && !every ? sent : [])) ? next : undefined;
      } catch {
        return stop(next);
      } finally {
        work += weight * (1 + times + stepper.spent() - before);
      }
    }),
  };
}

function sameOutputs(a: Live, b: Live): boolean {
  if (a.outputs.length !== b.outputs.length) return false;
  for (let i = 0; i < a.outputs.length; i++) {
    const [x, y] = [a.outputs[i], b.outputs[i]];
    if (x.length !== y.length) return false;
    for (let j = 0; j < x.length; j++) if (x[j] !== y[j]) return false;
  }
  return true;
}

// Whether two states of programs with the same declarations hold the same.
function sameState(stepper: Stepper, a: Live, b: Live): boolean {
  if (a.mode !== b.mode || a.stopped !== b.stopped || a.entered !== b.entered) return false;
  for (let i = 0; i < a.timers.length; i++) if (a.timers[i] !== b.timers[i]) return false;
  for (let i = 0; i < a.totals.length; i++) if (a.totals[i] !== b.totals[i]) return false;
  for (const slot of stepper.slots.variables) if (a.slots[slot] !== b.slots[slot]) return false;
  for (const slot of stepper.slots.signals) {
    const [x, y] = [a.slots[slot], b.slots[slot]];
    if (Array.isArray(x) ? x.some((value, i) => value !== (y as Value[])[i]) : x !== y) return false;
  }
  return true;
}

function pathOf(node: Node): Input[] {
  const path: Input[] = [];
  for (let at: Node | undefined = node; at?.input; at = at.from) path.push(at.input);
  return path.reverse();
}

function runOn(side: Side, path: Input[], from = side.begin(), most?: number): Live[] | undefined {
  const states = [from];
  for (const input of path) {
    const next = side.step(states.at(-1)!, input, most);
    if (!next) return undefined;
    states.push(next);
  }
  return states;
}

// Whether two programs send something else on a path. Several inputs can come at one moment, and only all that is sent then counts.
function differ(a: Side, b: Side, path: Input[]): boolean {
  let [x, y]: (Live | undefined)[] = [a.begin(), b.begin()];
  let [one, two]: unknown[][][] = [[], []];
  for (let i = 0; ; i++) {
    if (one.length || two.length || !sameOutputs(x!, y!)) {
      [one, two] = [one.concat(x!.outputs), two.concat(y!.outputs)];
      let same = 0;
      while (one[same] && two[same] && one[same].join(' ') === two[same].join(' ')) same++;
      [one, two] = [one.slice(same), two.slice(same)];
      if (one.length && two.length) return true;
      const [rest] = one.concat(two);
      if (rest && (i === path.length || (rest[0] as number) < path[i].at)) return true;
    }
    if (i === path.length) return false;
    [x, y] = [a.step(x!, path[i]), b.step(y!, path[i])];
    if (!x || !y) return false;
  }
}

// The largest pleasant time that is not longer.
function pleasant(time: number): number {
  for (const unit of [3_600_000, 60_000, 1000, 1]) {
    if (time < unit) continue;
    const found = [30, 20, 15, 10, 5, 2, 1].find(n => n * unit <= time);
    if (found) return found * unit;
  }
  return 1;
}

// Everything that goes on in one search: what can be sent, and what is worth sending.
// `gone` are events that only the program before the edit has.
function searcher(main: Side, { tick, seed, focus, readers }: { tick: number; seed: number; focus: Set<object>; readers: Set<string> }, gone: Event[]) {
  const events = [...main.stepper.events, ...gone];
  const { below, pick } = numbers(seed);
  const pools = events.map(({ range }) => range && new Set([range.lo, range.hi]));
  const wordsOf = (event: Event) => (event.type as { set: { words: string[] } }).set.words;
  const quieter = new Map<RuleState, number>();
  let longWays = 100_000;
  let farWork = 300_000;

  function duesOf(states: [Side, Live][]): { at: number; rule: RuleState }[] {
    const list: { at: number; rule: RuleState }[] = [];
    for (const [side, state] of states) {
      for (const due of side.dues(state)) if (!list.some(({ at, rule }) => at === due.at && rule.part.id === due.rule.part.id)) list.push(due);
    }
    return list.sort((a, b) => a.at - b.at);
  }

  // The values of an event next to which a comparison changes its result now.
  function critical([side, state]: [Side, Live], node: Node, at: number, index: number): number[] {
    const event = events[index];
    const { lo, hi } = event.range!;
    const pool = pools[index]!;
    const last = node.last[index];
    const base = last !== undefined && below(2) ? Math.min(hi, Math.max(lo, Number(last) + below(2))) : pick([...pool]);
    const other = base < hi ? base + 1 : base - 1;
    if (other < lo) return [];
    // Also what a rule that is due later finds then.
    const dues = below(2) ? duesOf([[side, state]]).filter(due => due.at > at) : [];
    const later = dues.length ? pick(dues).at : undefined;
    const run = (value: number) => {
      const found = new Map<Core, number>();
      side.stepper.watch({ rule() {}, step() {}, compare(core, a, b) { if (!found.has(core)) found.set(core, a - b); } });
      const next = side.step(state, { at, event: event.name, value: String(value) }, shortWait);
      if (next && later !== undefined) side.step(next, { at: later }, shortWait);
      side.stepper.watch(undefined);
      return found;
    };
    const [x, y] = [run(base), run(other)];
    const roots = new Set<number>();
    for (const [core, d] of x) {
      const slope = ((y.get(core) ?? d) - d) / (other - base);
      if (!slope) continue;
      const root = base - d / slope;
      for (const value of [Math.floor(root) - 1, Math.floor(root), Math.ceil(root), Math.ceil(root) + 1]) {
        if (value < lo || value > hi) continue;
        roots.add(value);
        if (pool.size < 80) pool.add(value);
      }
    }
    return [...roots];
  }

  // Waits until `until` while an event that came before comes again and again, if that keeps the first due rule from running.
  function keeping(node: Node, until: number, important = false): Input | undefined {
    const { state } = node;
    const [first] = duesOf([[main, state]]);
    if (!first || first.at > until) return { at: until };
    const probe = state.now + tick;
    const known = quieter.get(first.rule);
    for (const index of known !== undefined ? [known] : events.keys()) {
      if (node.last[index] === undefined) continue;
      const input = { event: events[index].name, value: events[index].type && node.last[index] };
      const next = main.step(state, { at: probe, ...input }, shortWait);
      if (!next || next.outputs.length || next.mode !== state.mode) continue;
      const after = duesOf([[main, next]]).find(({ rule }) => rule === first.rule);
      if (after && after.at <= first.at) continue;
      quieter.set(first.rule, index);
      const every = pleasant(Math.min(first.at - state.now - 1, after ? after.at - probe : Infinity, until - state.now) * 3 / 4);
      const count = (until - state.now) / every;
      if (every < tick || (count > shortWay && (!important || (longWays -= count) < 0))) return undefined;
      return { at: until, ...input, every };
    }
    return undefined;
  }

  function move(node: Node, others: [Side, Live][], id?: string): Move | undefined {
    const { state } = node;
    const { now } = state;
    const dues = duesOf([[main, state], ...others]);
    const roll = below(20);
    let far = false;
    let at = now + (roll < 10 ? tick : pick([0, 5 * tick, 10 * tick]));
    if (dues.length && roll >= 12) {
      const { at: due, rule } = pick(dues);
      const own = focus.has(rule) || rule.part.id === id;
      const long = own || readers.has(rule.part.id);
      if (roll < 15) {
        const input = keeping(node, below(4) ? due : Math.max(now, due - tick), own);
        return input && { ...input, far: long };
      }
      far = long;
      at = below(4) ? due : Math.max(now, due - tick);
    }
    if (at > maxTime) return undefined;
    if (!events.length || below(4) === 0) return at > now ? { at, far } : undefined;
    const index = below(events.length);
    const place: [Side, Live] | undefined = index < main.stepper.events.length ? [main, state] : id === undefined ? others[0] : undefined;
    if (!place) return at > now ? { at, far } : undefined;
    const event = events[index];
    if (!event.type) return { at, far, event: event.name };
    if (!event.range) return { at, far, event: event.name, value: pick(wordsOf(event)) };
    const roots = below(3) === 0 ? critical(place, node, at, index) : [];
    if (roots.length) return { at, far, event: event.name, value: String(pick(roots)) };
    const last = node.last[index];
    if (last !== undefined && below(3) === 0) return { at, far, event: event.name, value: String(Math.min(event.range.hi, Math.max(event.range.lo, Number(last) + pick([1, -1, 2, -2, 5, -5])))) };
    return { at, far, event: event.name, value: String(pick([...pools[index]!])) };
  }

  function lastAfter(last: Node['last'], { event, value }: Input): Node['last'] {
    if (event === undefined) return last;
    const next = last.slice();
    next[events.findIndex(({ name }) => name === event)] = value ?? '';
    return next;
  }

  // Sends the input to both programs. Only a wait for a rule that matters can take long, and not too often.
  function both(input: Move, [one, state]: [Side, Live], [two, other]: [Side, Live | undefined]): [Live, Live | undefined] | undefined {
    const most = input.far && farWork > 0 ? longWait : shortWait;
    const before = work;
    const next = one.step(state, input, most);
    const second = next && other && two.step(other, input, most);
    if (work - before > shortWait) farWork -= work - before;
    return next && (!other || second) ? [next, second] : undefined;
  }

  return { below, pick, move, both, keeping, duesOf, lastAfter, wordsOf, allowLong: (count: number, wakes: number) => { [longWays, farWork] = [count, wakes]; } };
}

function mixed(hash: number, value: number): number {
  return Math.imul(hash ^ value, 0x01000193) ^ hash >>> 15;
}

// States with the same number are alike: the same mode, words and truth values, and the same results of the conditions of the mode, at about the same distance from their limits.
function likeness(stepper: Stepper) {
  let [low, high] = [0, 0];
  const add = (value: number) => {
    low = mixed(low, value);
    high = mixed(high, value ^ 0x5bd1e995);
  };
  const watch = {
    rule() {}, step() {},
    compare(core: Core, a: number, b: number) {
      const d = a - b;
      add((core as { due?: Core }).due ? Number(d >= 0) : d === 0 ? 0 : (1 + Math.ceil(Math.log2(Math.abs(d)) / 2)) * (d < 0 ? 1 : -1));
    },
  };
  const tests = stepper.modes.map((_, mode) => stepper.rules.filter(rule => rule.test && stepper.active(rule, mode)).map(rule => rule.test!));
  const signals = new Set(stepper.slots.signals);
  return (state: Live, extra: number): number => {
    [low, high] = [extra, ~extra];
    add(state.mode);
    for (const slot of stepper.slots.variables) {
      const value = state.slots[slot] as Value;
      add(typeof value === 'number' ? (Math.abs(value) <= 4 ? value : value < 0 ? 5 : 6) : value === null ? 7 : value ? 8 : 9);
    }
    for (const slot of signals) {
      const value = state.slots[slot];
      if (Array.isArray(value)) for (const one of value) add(one as number);
      else add(value as number);
    }
    stepper.watch(watch);
    for (const test of tests[state.mode] ?? []) add(Number(stepper.value(test, state)));
    stepper.watch(undefined);
    return (low >>> 0) * 2 ** 20 + (high >>> 12);
  };
}

type Cell = { node: Node; visits: number; far: number };

// How far a condition is from being `wanted`: 0 if it is, and about 1 for every part that is not.
function distance(stepper: Stepper, core: Core, wanted: boolean, state: Live): number {
  switch (core.k) {
    case 'formula': return distance(stepper, core.a, wanted, state);
    case 'not': return distance(stepper, core.a, !wanted, state);
    case 'and': case 'or': {
      const [x, y] = [distance(stepper, core.a, wanted, state), distance(stepper, core.b, wanted, state)];
      return (core.k === 'and') === wanted ? x + y : Math.min(x, y);
    }
    case 'compare': {
      if (stepper.value(core, state) === wanted) return 0;
      if (core.due) return 0.1;
      const [x, y] = [stepper.value(core.a, state), stepper.value(core.b, state)];
      if (typeof x !== 'number' || typeof y !== 'number' || core.a.k === 'word' || core.b.k === 'word') return 1;
      const size = Math.log2(1 + Math.abs(x - y));
      return 0.1 + 0.9 * size / (4 + size);
    }
    default: return Number(stepper.value(core, state) !== wanted);
  }
}

// Picks where to go on: every mode has its turn, and in a mode the states that were left alone so far and are quick to reach.
// `far` tells how much is missing to what is looked for.
function chooser(pick: <T>(list: T[]) => T, groupOf: (node: Node) => number, far = (_: Live) => 0) {
  const groups = new Map<number, Cell[]>();
  const list: Cell[][] = [];
  return {
    add(node: Node): Cell {
      const cell = { node, visits: 0, far: far(node.state) };
      const key = groupOf(node);
      const group = groups.get(key);
      if (group) group.push(cell);
      else {
        groups.set(key, [cell]);
        list.push(groups.get(key)!);
      }
      return cell;
    },
    next(): Node {
      const group = pick(list);
      let best = pick(group);
      const rank = ({ visits, node, far }: Cell) => (1 + visits) * (4 + node.size) * (1 + 4 * far);
      for (let i = 0; i < 5; i++) {
        const other = pick(group);
        if (rank(other) < rank(best)) best = other;
      }
      best.visits++;
      return best.node;
    },
  };
}

const longest = 40;

// Finds what can happen in the new program, and where the old one does something else.
function explore(before: Side, after: Side, gone: Event[], alikeOld: (old: Live, now: Live) => boolean, changed: Set<object>, options: { tick: number; seed: number; steps: number; readers: Set<string> }) {
  const { stepper } = after;
  const search = searcher(after, { ...options, focus: changed }, gone);
  const start = work;
  const alike = likeness(stepper);
  const ids = new Map<object, number>();
  const seen = new Set<number>();
  const cells = new Map<number, Cell>();
  const nodes: Node[] = [];
  const depth = new Map<Node, number>();
  const choose = chooser(search.pick, node => node.state.mode * 8 + depth.get(node)! * 2 + Number(!node.other));
  const differences = new Map<string, Node>();
  let [sites, fresh, mode, last]: [Set<object>, boolean, number, number] = [new Set(), false, 0, 0];
  const note = (site: object, outcome: number) => {
    let id = ids.get(site);
    if (id === undefined) ids.set(site, id = ids.size + 1);
    sites.add(site);
    const now = id * 3 + outcome;
    for (const feature of [mode * 2 ** 16 + now, 2 ** 40 + last * 2 ** 16 + now]) if (!seen.has(feature)) {
      seen.add(feature);
      fresh = true;
    }
    last = now;
  };
  // How near the two sides of a comparison came to each other: the smallest distance below and above.
  const gaps = new Map<Core, [below: number, above: number]>();
  const watch = {
    rule: (rule: RuleState) => note(rule, 0), step: (step: Step, yes?: boolean) => note(step, yes ? 1 : 0),
    compare(core: Core, a: number, b: number) {
      let gap = gaps.get(core);
      if (!gap) gaps.set(core, gap = [Infinity, Infinity]);
      if (a < b) gap[0] = Math.min(gap[0], b - a);
      else if (a > b) gap[1] = Math.min(gap[1], a - b);
    },
  };
  function arrive(node: Node) {
    const touches = Math.min(3, (node.from ? depth.get(node.from)! : 0) + Number([...node.sites].some(site => changed.has(site))));
    depth.set(node, touches);
    const key = alike(node.state, touches * 2 + Number(!node.other));
    const cell = cells.get(key);
    if (!cell || fresh) {
      nodes.push(node);
      const added = choose.add(node);
      if (!cell) cells.set(key, added);
    } else if (cell.node.size > node.size && cell.node.from) {
      // The shorter way takes the place of the longer one.
      cell.node = node;
      nodes.push(node);
    }
  }
  stepper.watch(watch);
  const root: Node = { state: after.begin(), other: before.begin(), size: 0, last: [], sites };
  stepper.watch(undefined);
  if (!sameOutputs(root.state, root.other!)) {
    differences.set('start', root);
    root.other = undefined;
  }
  arrive(root);
  let inputs = 0;
  for (let i = 0; i < options.steps && work - start < mostToExplore; i++) {
    const from = choose.next();
    if (from.size >= longest || from.state.stopped) continue;
    const found = search.move(from, from.other ? [[before, from.other]] : []);
    if (!found) continue;
    [sites, fresh, mode, last] = [new Set(), false, from.state.mode, 0];
    stepper.watch(watch);
    const states = search.both(found, [after, from.state], [before, from.other]);
    stepper.watch(undefined);
    if (!states) continue;
    inputs++;
    const [state, other] = states;
    const { far, ...input } = found;
    const node: Node = { state, other, from, input, size: from.size + 1, last: search.lastAfter(from.last, input), sites, parted: from.parted };
    if (other && !sameOutputs(state, other)) {
      const key = groupOf(node, other);
      const old = differences.get(key);
      if (!old || old.size > node.size) differences.set(key, node);
      node.other = undefined;
    } else if (other && !node.parted && !alikeOld(other, state)) node.parted = placeOf(stepper, from.state, input);
    arrive(node);
  }
  return { nodes, differences, search, gaps, inputs };

  function groupOf(node: Node, other: Live): string {
    return kindOfParting(parting(stepper.modes[node.from!.state.mode], other.outputs, node.state.outputs), node.from!.parted);
  }
}

const placeOf = ({ modes }: Stepper, { mode }: Live, { event = 'time' }: Input) => event + ' in ' + modes[mode];

// Whether the variables and signals that two programs share hold the same. Numbers can have another scale.
function comparing(before: Program, after: Program): (old: Live, now: Live) => boolean {
  const pairs = pairsOf(before, after);
  return (old, now) => pairs.every(({ same }) => same(old, now));
}

function pairsOf(before: Program, after: Program): { name: string; same: (old: Live, now: Live) => boolean }[] {
  const names = new Map(before.stepper.variables.map(variable => [variable.item.name, variable]));
  const factor = ({ scale = [1n, 1n] }: { scale?: [bigint, bigint] }) => Number(scale[0]) / Number(scale[1]);
  return after.stepper.variables.flatMap(variable => {
    const old = names.get(variable.item.name);
    if (!old || kindOf(old.type) !== kindOf(variable.type)) return [];
    const number = kindOf(variable.type) === 'number';
    // The words of two programs can have other numbers.
    if (kindOf(variable.type) === 'words' && wordsIn(old.type) !== wordsIn(variable.type)) return [];
    const [a, b] = number ? [factor(old), factor(variable)] : [1, 1];
    return [{
      name: variable.item.name, same: (was: Live, is: Live) => {
        const [p, q] = [was.slots[old.slot], is.slots[variable.slot]];
        return typeof p === 'number' && typeof q === 'number' ? Math.abs(p * a - q * b) < 1e-6 * (1 + Math.abs(p * a)) : p === q;
      },
    }];
  });
}

const wordsIn = (type: any): string => setOf(type).words.map((word, i) => word + setOf(type).ids[i]).join('|');

// An output without its numbers.
const plain = (output: string) => output.replace(/-?\b\d+\b/g, 'N');

const sentAt = (at: number, outputs: unknown[][]) => outputs.filter(([time]) => time === at).map(([, ...output]) => output.join(' '));

// The first moment at which two lists of outputs part, and what each says from there until that moment ends.
function parting(mode: string, old: unknown[][], now: unknown[][]): { at: number; mode: string; outs: [string[], string[]] } {
  let k = 0;
  while (old[k] && now[k] && old[k].join(' ') === now[k].join(' ')) {
    if (now[k][1] === 'mode') mode = String(now[k][2]);
    k++;
  }
  const at = Math.min((old[k]?.[0] ?? Infinity) as number, (now[k]?.[0] ?? Infinity) as number);
  return { at, mode, outs: [sentAt(at, old.slice(k)), sentAt(at, now.slice(k))] };
}

// The first output of both that is not the same names a kind of difference. That one of them stops is a kind of its own.
function kindOfParting({ mode, outs }: ReturnType<typeof parting>, parted?: string): string {
  const [old, now] = outs.map(list => list.includes(stops));
  return [old === now ? mode : mode + (now ? ' now ' : ' ') + stops, ...outs.map(list => plain(list[0] ?? '')), parted].join('|');
}

// What an edit changed: steps and rules that are new or have another text, and the parts that are.
type Change = { steps: Set<Step>; rules: Set<RuleState>; parts: Set<string>; removed: RuleState[] };
const spaced = (text: string) => text.replace(/\s+/g, ' ');

function kidsOf(step: Step): [key: string, steps: Step[]][] {
  return step.k === 'if' ? [['then', step.then], ['else', step.else]] : step.k === 'for' ? [['body', step.body]] : [];
}

function changeOf(before: Program, after: Program, origins: Map<string, string | undefined>): Change {
  const from = (id: string) => origins.has(id) ? origins.get(id) : id;
  const words = ({ parts }: Program) => new Map(parts.map(({ id, node, item }) => [id, item.k === 'modes' || item.k === 'table' ? spaced(node.text) : spaced([node.text, ...linesOf(node.kids)].join('\n'))]));
  const [old, now] = [words(before), words(after)];
  const parts = new Set([...now.keys()].filter(id => old.get(from(id) ?? '') !== now.get(id)));
  const kept = new Set([...now.keys()].map(from));
  const removed = before.stepper.rules.filter(({ part }) => !kept.has(part.id));
  const bodies = ({ stepper }: Program) => new Map([...stepper.rules, ...stepper.defs].map(({ part, body }) => [part.id, body]));
  const oldBodies = bodies(before);
  const oldRules = new Map(before.stepper.rules.map(rule => [rule.part.id, rule]));
  const steps = new Set<Step>();
  // A step is known by its text and by the conditions around it.
  const walk = (body: Step[], path: string, visit: (key: string, step: Step) => void) => {
    for (const step of body) {
      const key = path + '\n' + spaced(step.source);
      visit(key, step);
      for (const [name, kids] of kidsOf(step)) walk(kids, key + ' ' + name, visit);
    }
  };
  const compareBodies = (id: string, body: Step[], oldBody: Step[] | undefined) => {
    if (!parts.has(id)) return;
    const known = new Set<string>();
    walk(oldBody ?? [], '', key => known.add(key));
    const [found, all]: [Step[], Step[]] = [[], []];
    walk(body, '', (key, step) => {
      all.push(step);
      if (!known.has(key)) found.push(step);
    });
    for (const step of found.length ? found : all) steps.add(step);
  };
  for (const [id, body] of bodies(after)) compareBodies(id, body, oldBodies.get(from(id) ?? ''));
  const start = (program: Program) => program.parts.find(({ item }) => item.k === 'start')!.id;
  compareBodies(start(after), after.stepper.start.body, before.stepper.start.body);
  const header = (rule: RuleState) => spaced(rule.part.node.text.slice(0, rule.part.node.kids.some(({ text }) => text) ? undefined : rule.part.node.text.lastIndexOf(':')));
  const rules = new Set(after.stepper.rules.filter(rule => {
    const other = oldRules.get(from(rule.part.id) ?? '');
    return parts.has(rule.part.id) && (!other || header(other) !== header(rule));
  }));
  return { steps, rules, parts, removed };
}

function linesOf(nodes: { text: string; kids: any[] }[]): string[] {
  return nodes.flatMap(({ text, kids }) => [...(text ? [text] : []), ...linesOf(kids)]);
}

type Root = { of: Record<string, unknown>; key: string; core: Core; owner?: string };

// The places outside of other calculations where the program keeps one.
function rootsOf({ stepper }: Program): Root[] {
  const roots: Root[] = [];
  let owner: string | undefined;
  const add = (of: object, key: string) => {
    const core = (of as Record<string, unknown>)[key] as Core | undefined;
    if (core) roots.push({ of: of as Record<string, unknown>, key, core, owner });
  };
  const walk = (steps: Step[]) => {
    for (const step of steps) {
      if (step.k === 'if') add(step, 'test');
      if (step.k === 'set' || step.k === 'signal') add(step, 'value');
      if (step.k === 'signal') add(step, 'index');
      if (step.k === 'call' || step.k === 'output') for (const i of step.args.keys()) add(step.args, String(i));
      for (const [, kids] of kidsOf(step)) walk(kids);
    }
  };
  walk(stepper.start.body);
  for (const { part, body } of [...stepper.defs, ...stepper.rules]) {
    owner = part.id;
    walk(body);
  }
  for (const rule of stepper.rules) {
    owner = rule.part.id;
    add(rule, 'test');
  }
  owner = undefined;
  for (const item of [...stepper.first]) add(item, 'value');
  for (const item of stepper.totals) add(item, 'core');
  return roots;
}

const children = ['a', 'b', 'c', 'row', 'index', 'due'] as const;

// The same calculation with some of its parts replaced. A table with such a part in a cell is replaced too.
function replacer(replace: (core: Core) => Core | undefined, tables = new Map<Table, Table>()) {
  const known = new Map<Core, Core>();
  function tableOf(table: Table): Table {
    let found = tables.get(table);
    if (!found) {
      tables.set(table, table);
      const columns = table.columns.map(column => ({ ...column, cores: column.cores.map(run) }));
      const same = columns.every(({ cores }, i) => cores.every((core, row) => core === table.columns[i].cores[row]));
      tables.set(table, found = same ? table : { ...table, columns });
    }
    return found;
  }
  function run(core: Core): Core {
    const had = known.get(core);
    if (had) return had;
    let result = replace(core);
    if (!result) {
      const next = { ...core } as Record<string, unknown>;
      let same = true;
      for (const key of children) {
        if (!next[key]) continue;
        const kid = run(next[key] as Core);
        same &&= kid === next[key];
        next[key] = kid;
      }
      if (core.k === 'cell' || core.k === 'any') {
        next.table = tableOf(core.table);
        same &&= next.table === core.table;
      }
      result = same ? core : next as Core;
    }
    known.set(core, result);
    return result;
  }
  return run;
}

// The changed code with one thing after another made wrong.
function slipsOf(before: Program, after: Program, change: Change, gaps: Map<Core, [below: number, above: number]>): Slip[] {
  const { stepper } = after;
  const roots = rootsOf(after);
  const list: Slip[] = [];
  const isBool = (core: Core): boolean => ['bool', 'not', 'and', 'or', 'any', 'compare'].includes(core.k)
    || (core.k === 'formula' && isBool(core.a)) || (core.k === 'choice' && isBool(core.b))
    || (core.k === 'cell' && (kindOf(core.table.columns[core.column].type) === 'bool'))
    || (core.k === 'slot' && stepper.variables.some(({ slot, type }) => slot === core.slot && kindOf(type) === 'bool'));
  const truth = (yes: boolean): Core => ({ k: 'bool', n: Number(yes) });
  const nought: Core = { k: 'number', n: 0 };
  type Site = { id: string; source: string };
  const add = (site: Site, what: string, patches: Patch[], rest: Partial<Slip> = {}) => {
    if (patches.length) list.push({ id: site.id, source: spaced(site.source), what, side: sideOf(stepper, (event, value) => [event, value], patches), ...rest });
  };
  const put = (of: object, key: string, value: unknown): Patch => ({ of: of as Record<string, unknown>, key, value });
  // One calculation replaced everywhere it is used, or only below `within`.
  const exchange = (site: Site, what: string, core: Core, other: Core, within: Root[] | undefined, at?: object[]) => {
    const run = replacer(one => one === core ? other : undefined);
    const patches = (within ?? roots).flatMap(root => {
      const next = run(root.core);
      return next === root.core ? [] : [put(root.of, root.key, next)];
    });
    add(site, what, patches, { at });
  };
  // Wrong variants of the parts of one calculation. `whole` leaves out what the caller already does with the whole.
  function vary(site: Site, core: Core, within: Root[] | undefined, at: object[] | undefined, output: boolean, whole = true) {
    const change = (what: string, other: Core) => exchange(site, what, core, other, within, at);
    const kids = () => { for (const key of children) if (key !== 'due' && (core as Record<string, unknown>)[key]) vary(site, (core as Record<string, unknown>)[key] as Core, within, at, output); };
    if (isBool(core)) {
      const both = whole && (core.k !== 'compare' || core.op === '==' || Boolean(core.due)) && !['bool', 'and', 'or', 'not'].includes(core.k);
      if (both) for (const yes of [true, false]) change('always ' + yes, truth(yes));
      if (core.k === 'compare' && core.op !== '==' && !core.due) {
        change('at the limit', { ...core, op: core.op === '<' ? '<=' : '<' });
        const [below, above] = gaps.get(core) ?? [Infinity, Infinity];
        const near = (a: Core, b: Core, by: number): Core => ({ k: 'compare', op: '==', a: { k: 'add', a, b: { k: 'number', n: by } }, b });
        if (core.op === '<' && below < Infinity) change('next to the limit', { k: 'and', a: core, b: { k: 'not', a: near(core.a, core.b, below) } });
        if (core.op === '<=' && above < Infinity) change('next to the limit', { k: 'or', a: core, b: near(core.b, core.a, above) });
      }
      if (core.k === 'compare') {
        if (core.due) for (const leaf of leavesOf(core.due)) for (const [what, other] of others(leaf)) exchange(site, what + ' for ' + nameOf(leaf), leaf, other, within, at);
        else for (const side of [core.a, core.b]) if (['add', 'sub', 'choice', 'clamp', 'abs'].includes(side.k)) vary(site, side, within, at, false);
        return;
      }
      if (core.k !== 'formula' && core.k !== 'cell') kids();
      return;
    }
    switch (core.k) {
      case 'number': if (core.n) change('without ' + core.n, nought); break;
      case 'slot': case 'total': case 'formula':
        if (isNumber(core)) change(nameOf(core) + ' left out', nought);
        others(core).forEach(([what, other]) => change(what + ' for ' + nameOf(core), other));
        break;
      case 'entered': others(core).forEach(([what, other]) => change(what + ' for entered', other)); break;
      case 'floor': change('rounded to the nearest', { ...core, a: { k: 'add', a: core.a, b: { k: 'number', n: Math.floor(core.by / 2) } } }); vary(site, core.a, within, at, output); break;
      case 'clamp': change('without the low limit', { ...core, b: { k: 'number', n: Number.MIN_SAFE_INTEGER } }); change('without the high limit', { ...core, c: { k: 'number', n: Number.MAX_SAFE_INTEGER } }); break;
      case 'abs': change('without abs', core.a); break;
      case 'choice':
        change('always the first value', core.b);
        change('always the second value', core.c);
        vary(site, core.a, within, at, false, false);
        for (const kid of [core.b, core.c]) vary(site, kid, within, at, output);
        break;
      case 'mul': if (core.b.k === 'number') vary(site, core.a, within, at, output); else kids(); break;
      case 'add': case 'sub': case 'neg': kids();
    }
  }
  const variableOf = (core: Core) => core.k === 'slot' ? stepper.variables.find(({ slot }) => slot === core.slot) : undefined;
  const nameOf = (core: Core): string => core.k === 'slot' ? variableOf(core)?.item.name ?? 'the value' : core.k === 'formula' ? core.name : core.k;
  const measureOf = ({ type, scale }: { type: unknown; scale?: [bigint, bigint] }) => kindOf(type as { k: string }) === 'number' ? dimOf(type) + ' ' + (scale ?? []).join('/') : undefined;
  // Variables of the same kind, which could be meant instead.
  const others = (core: Core): [string, Core][] => {
    const own = core.k === 'entered' ? 'time 1/1' : variableOf(core) && measureOf(variableOf(core)!);
    if (own === undefined) return [];
    const found: [string, Core][] = stepper.variables.filter(variable => measureOf(variable) === own && variable !== variableOf(core)).slice(0, 4).map(({ item, slot }) => [item.name, { k: 'slot', slot }]);
    return own === 'time 1/1' && core.k !== 'entered' ? [...found, ['entered', { k: 'entered' }]] : found;
  };
  const leavesOf = (core: Core): Core[] => core.k === 'slot' || core.k === 'entered' ? [core] : children.flatMap(key => key !== 'due' && (core as Record<string, unknown>)[key] ? leavesOf((core as Record<string, unknown>)[key] as Core) : []);
  const isNumber = (core: Core): boolean => core.k === 'total' || (core.k === 'slot' ? !stepper.variables.some(({ slot, type }) => slot === core.slot && kindOf(type) !== 'number') && !stepper.slots.signals.includes(core.slot) && !paramWords.has(core.slot)
    : core.k === 'formula' ? isNumber(core.a) : core.k === 'cell' ? kindOf(core.table.columns[core.column].type) === 'number' : ['add', 'sub', 'mul', 'neg', 'abs', 'clamp', 'number', 'now', 'entered'].includes(core.k) || (core.k === 'choice' && isNumber(core.b)));
  const paramWords = new Set([...stepper.defs.flatMap(({ params }) => params), ...stepper.rules.flatMap(({ param }) => param ?? [])].filter(({ type }) => kindOf(type) !== 'number').map(({ slot }) => slot));

  const callers = callersOf(stepper);
  function visit(body: Step[], owner: { of: object; key: string; def?: unknown }) {
    for (const [i, step] of body.entries()) {
      for (const [key, kids] of kidsOf(step)) visit(kids, { of: step, key, def: owner.def });
      if (!change.steps.has(step)) continue;
      const mine = roots.filter(({ of }) => of === step as unknown || ((step.k === 'call' || step.k === 'output') && of === step.args as unknown));
      if (step.k === 'if') {
        for (const yes of [true, false]) add(step, 'always ' + yes, [put(step, 'test', truth(yes))], { at: [step] });
        vary(step, step.test, mine, [step], false, false);
        continue;
      }
      if (step.k === 'for') continue;
      const without = body.toSpliced(i, 1);
      add(step, 'left out', [put(owner.of, owner.key, without)], { at: [step] });
      const rules = callers.get(owner.def);
      if (rules && rules.size > 1) for (const rule of rules) add(step, 'left out in ' + rule.part.id, [put(rule, 'body', skipping(rule.body, body, step))], { at: [step], minor: true });
      if (step.k === 'set') {
        if (isBool(step.value)) {
          for (const yes of [true, false]) if (step.value.k !== 'bool') add(step, 'always ' + yes, [put(step, 'value', truth(yes))], { at: [step] });
          vary(step, step.value, mine, [step], false, false);
        } else if (step.value.k !== 'number' && step.value.k !== 'slot' && step.value.k !== 'total') vary(step, step.value, mine, [step], false);
      }
      if (step.k === 'output' || step.k === 'call') for (const arg of step.args) if (isBool(arg) || isNumber(arg) || arg.k === 'floor') vary(step, arg, mine, [step], step.k === 'output');
    }
  }
  visit(stepper.start.body, { of: stepper.start, key: 'body' });
  for (const rule of stepper.rules) {
    visit(rule.body, { of: rule, key: 'body' });
    if (!change.rules.has(rule)) continue;
    const site = { id: rule.part.id, source: rule.part.node.text };
    if (rule.test) {
      if (rule.test.k === 'formula') vary(site, rule.test, [{ of: rule as unknown as Root['of'], key: 'test', core: rule.test }], undefined, false);
      else vary(site, rule.test, [{ of: rule as unknown as Root['of'], key: 'test', core: rule.test }], undefined, false, false);
    }
    if (rule.time) for (const by of [1, -1]) {
      const time = rule.time + by * pleasant(Math.ceil(rule.time / 10));
      if (time > 0) add(site, by > 0 ? 'a longer time' : 'a shorter time', [put(rule, 'time', time)]);
    }
    const modes = rule.modes ?? new Set(stepper.modes.keys());
    if (modes.size > 1) for (const mode of modes) {
      add(site, 'not in ' + stepper.modes[mode], [put(rule, 'modes', new Set([...modes].filter(other => other !== mode)))], { at: [rule] });
    }
  }
  for (const def of stepper.defs) visit(def.body, { of: def, key: 'body', def });
  for (const { part, core } of stepper.formulas) {
    if (!change.parts.has(part.id) || !core || core.value || core.core.k !== 'formula') continue;
    const site = { id: part.id, source: part.node.text };
    vary(site, core.core.a, undefined, undefined, false);
    // Right in one place that uses the formula, it can be wrong in another.
    const uses = Map.groupBy(roots.filter(root => root.owner && replacer(one => one === core.core ? nought : undefined)(root.core) !== root.core), ({ owner }) => owner!);
    if (uses.size > 1) for (const [owner, within] of uses) {
      const known = list.length;
      vary(site, core.core.a, within, undefined, false);
      for (const slip of list.slice(known)) Object.assign(slip, { what: slip.what + ' in ' + owner, minor: true });
    }
  }
  for (const table of stepper.tables) {
    for (const [row, { part }] of table.rows.entries()) {
      if (!change.parts.has(part.id)) continue;
      const site = { id: part.id, source: part.node.text };
      for (const [column, { name, type, cores }] of table.columns.entries()) {
        const kind = kindOf(type);
        if (kind !== 'bool' && kind !== 'number') continue;
        for (const other of kind === 'bool' ? [truth(true), truth(false)] : [{ k: 'add', a: cores[row], b: { k: 'number', n: 1 } } as Core]) {
          if (other.k === 'bool' && cores[row].k === 'bool' && (cores[row] as { n: number }).n === other.n) continue;
          const wrong = { ...table, columns: table.columns.with(column, { ...table.columns[column], cores: cores.with(row, other) }) };
          const run = replacer(() => undefined, new Map([[table, wrong]]));
          add(site, 'column ' + name + (other.k === 'bool' ? ' always ' + Boolean(other.n) : ' greater'), roots.flatMap(root => {
            const next = run(root.core);
            return next === root.core ? [] : [put(root.of, root.key, next)];
          }));
        }
      }
      const loops = [stepper.start, ...stepper.rules, ...stepper.defs].flatMap(({ body }) => stepsIn(body)).filter(step => step.k === 'for' && step.table === table);
      for (const other of [row - 1, row + 1]) {
        if (!table.rows[other] || !loops.length) continue;
        const places = [...table.rows.keys()];
        [places[row], places[other]] = [other, row];
        const rows = Object.assign([...table.rows], { keys: () => places.values() });
        add(site, 'its place next to ' + table.rows[other].part.id, loops.map(step => put(step, 'table', { ...table, rows })), { far: bothRows(loops, [row, other]) });
      }
    }
  }
  // The order of two rows shows when a loop does something for both.
  function bothRows(loops: Step[], rows: number[]) {
    return (state: Live) => Math.min(...loops.map(loop => {
      if (loop.k !== 'for') return 0;
      const [first] = loop.body;
      if (loop.body.length !== 1 || first.k !== 'if') return 0;
      const before = state.slots[loop.local.slot];
      const missing = rows.map(row => {
        state.slots[loop.local.slot] = row;
        return distance(stepper, first.test, true, state);
      });
      state.slots[loop.local.slot] = before;
      return missing[0] + missing[1];
    }));
  }
  for (const item of stepper.first) {
    const { part } = item.variable;
    if (!change.parts.has(part.id)) continue;
    const site = { id: part.id, source: part.node.text };
    if (item.value.k === 'bool') add(site, 'the first value ' + !item.value.n, [put(item, 'value', truth(!item.value.n))]);
    else if (item.value.k === 'number' && item.value.n) add(site, 'the first value 0', [put(item, 'value', nought)]);
  }
  const place = new Map(before.stepper.turns.map(([, { part }], i) => [part.id, i]));
  const common = stepper.turns.filter(([, { part }]) => place.has(part.id)).map(([, { part }]) => place.get(part.id)!);
  const moved = common.some((at, i) => i > 0 && at < common[i - 1]);
  for (let i = 0; i + 1 < stepper.turns.length; i++) {
    const [one, two] = [stepper.turns[i], stepper.turns[i + 1]];
    if (!moved && [one, two].every(([, { part }]) => place.has(part.id))) continue;
    // A silenced rule has no modes here, but the program runs it in every mode.
    if (one[1].modes?.size && two[1].modes?.size && one[1].modes.isDisjointFrom(two[1].modes)) continue;
    const order = after.parts.find(({ item }) => item.k === 'order')!;
    add({ id: order.id, source: order.node.text }, one[1].part.id + ' before ' + two[1].part.id, [put(stepper.turns, String(i), two), put(stepper.turns, String(i + 1), one)], { pair: [one[1], two[1]] });
  }
  return list;
}

// Every changed step left out in one mode, or while one variable has one value. This shows what the changed code does when things are so, and that a condition is missing.
function contextsOf({ stepper }: Program, change: Change): Slip[] {
  const list: Slip[] = [];
  const conditions: { what: string; test: Core }[] = [];
  for (const { item, slot, type } of stepper.variables) {
    const core: Core = { k: 'slot', slot };
    if (kindOf(type) === 'bool') for (const yes of [true, false]) conditions.push({ what: item.name + ' is ' + yes, test: yes ? core : { k: 'not', a: core } });
    if (kindOf(type) === 'words') {
      const { words, ids } = setOf(type);
      if (words.length <= 4) for (const [i, word] of words.entries()) conditions.push({ what: item.name + ' is ' + word, test: { k: 'compare', op: '==', a: core, b: { k: 'word', n: ids[i] } } });
    }
  }
  const visit = (body: Step[], of: object, key: string, modes: number[]) => {
    for (const [i, step] of body.entries()) {
      if (!change.steps.has(step)) {
        for (const [key, kids] of kidsOf(step)) visit(kids, step, key, modes);
        continue;
      }
      if (step.k === 'return') continue;
      const all = [...conditions, ...(modes.length > 1 ? modes.map(mode => ({ what: 'the mode is ' + stepper.modes[mode], test: { k: 'compare', op: '==', a: { k: 'mode' }, b: { k: 'word', n: mode } } as Core })) : [])];
      for (const { what, test } of all) {
        const other: Step = { k: 'if', id: step.id, source: step.source, test, then: [], else: [step] };
        list.push({ id: step.id, source: step.source, what: 'left out while ' + what, at: [step], side: sideOf(stepper, (event, value) => [event, value], [{ of: of as Patch['of'], key, value: body.with(i, other) }]) });
      }
    }
  };
  const callers = callersOf(stepper);
  const every = [...stepper.modes.keys()];
  for (const rule of stepper.rules) visit(rule.body, rule, 'body', rule.modes ? [...rule.modes] : every);
  for (const def of stepper.defs) visit(def.body, def, 'body', [...new Set([...callers.get(def) ?? []].flatMap(rule => rule.modes ? [...rule.modes] : every))]);
  return list;
}

const dimOf = (type: any): string => type.k === 'open' ? dimOf(type.to) : type.dim;
const setOf = (type: any): { words: string[]; ids: number[] } => type.k === 'open' ? setOf(type.to) : type.set;

function kindOf(type: { k: string; to?: any }): string {
  while (type.k === 'open' && type.to) type = type.to;
  return type.k;
}

function stepsIn(steps: Step[]): Step[] {
  return steps.flatMap(step => [step, ...kidsOf(step).flatMap(([, kids]) => stepsIn(kids))]);
}

// The rules from which each function is reached.
function callersOf(stepper: Stepper): Map<unknown, Set<RuleState>> {
  const found = new Map<unknown, Set<RuleState>>();
  const walk = (rule: RuleState, steps: Step[]) => {
    for (const step of steps) {
      if (step.k === 'call') {
        const rules = found.get(step.def) ?? new Set();
        found.set(step.def, rules);
        if (!rules.has(rule)) {
          rules.add(rule);
          walk(rule, step.def.body);
        }
      }
      for (const [, kids] of kidsOf(step)) walk(rule, kids);
    }
  };
  for (const rule of stepper.rules) walk(rule, rule.body);
  return found;
}

// The steps of a rule, with copies of the functions they call in which `step` of `body` is left out.
function skipping(steps: Step[], body: Step[], step: Step): Step[] {
  const known = new Map<Step[], Step[]>();
  const run = (list: Step[]): Step[] => {
    const had = known.get(list);
    if (had) return had;
    const result = list.filter(one => list !== body || one !== step).map((one): Step => {
      if (one.k === 'call') return { ...one, def: { ...one.def, body: run(one.def.body) } };
      if (one.k === 'if') return { ...one, then: run(one.then), else: run(one.else) };
      return one.k === 'for' ? { ...one, body: run(one.body) } : one;
    });
    known.set(list, result);
    return result;
  };
  return run(steps);
}

type Explored = ReturnType<typeof explore>;

// Looks for a situation in which the wrong variant sends something else.
function hunter(after: Side, { nodes, search }: Explored) {
  const { stepper } = after;
  const alike = likeness(stepper);
  const visitors = new Map<object, Node[]>();
  for (const node of nodes) for (const site of node.sites) {
    const list = visitors.get(site);
    if (list) list.push(node);
    else visitors.set(site, [node]);
  }
  const shorter = (a: Node | undefined, b: Node) => a && a.size <= b.size ? a : b;

  // Where the variant holds something else at the places that were reached already, or the shortest way on which it sends something else.
  function replay({ side, at }: Slip): { found?: Node; pool: Node[] } {
    const touched = at && new Set(at.flatMap(site => visitors.get(site) ?? []));
    const states = new Map<Node, Live>();
    let found: Node | undefined;
    const pool: Node[] = [];
    for (const node of nodes) {
      if (work > mostToShrink) break;
      const { from, input } = node;
      const was = from && states.get(from);
      if (from && found && node.size >= found.size) continue;
      if (from && !was && touched && !touched.has(node)) continue;
      const other = from ? side.step(was ?? from.state, input!) : side.begin();
      if (!other) continue;
      if (!sameOutputs(node.state, other)) found = shorter(found, node);
      else if (!sameState(stepper, node.state, other)) {
        states.set(node, other);
        pool.push({ ...node, other });
      }
    }
    return { found, pool };
  }

  let pending: Map<string, Map<number, { node: Node; at: number }[]>> | undefined;
  const starts = new Map<string, { input: Input; need: number; mode: number }[]>();
  // Which states wait for each named rule, and which events make it wait.
  function plan() {
    if (pending) return pending;
    pending = new Map();
    for (const node of nodes) {
      if (node.state.stopped) continue;
      const { state, from, input } = node;
      const was = input?.event !== undefined && !input.every ? new Set(search.duesOf([[after, from!.state]]).map(({ at, rule }) => rule.part.id + at)) : undefined;
      for (const { at, rule } of search.duesOf([[after, state]])) {
        const { id } = rule.part;
        const modes = pending.get(id) ?? new Map<number, { node: Node; at: number }[]>();
        pending.set(id, modes);
        const list = modes.get(state.mode) ?? [];
        modes.set(state.mode, list);
        list.push({ node, at });
        if (!was || was.has(id + at)) continue;
        const ways = starts.get(id) ?? [];
        starts.set(id, ways);
        if (ways.length < 400) ways.push({ input: input!, need: at - state.now, mode: from!.state.mode });
      }
    }
    return pending;
  }
  function go(from: Node, input: Input | undefined): Node | undefined {
    if (!input) return undefined;
    const state = after.step(from.state, input);
    return state && !state.stopped ? { state, from, input, size: from.size + 1, last: search.lastAfter(from.last, input), sites: new Set() } : undefined;
  }
  // Waits until the first rule has as much time left as the second needs, and then starts the second.
  function startLate(one: string, two: string): { node: Node; at: number } | undefined {
    const [modes, ways] = [plan().get(one), starts.get(two)];
    if (!modes || !ways) return undefined;
    const { node, at } = search.pick(search.pick([...modes.values()]));
    const near = ways.filter(({ mode }) => mode === node.state.mode);
    const { input, need } = search.pick(near.length && search.below(4) ? near : ways);
    const start = at - need;
    if (start < node.state.now) return undefined;
    const last = go(node, { ...input, at: start });
    if (last && isDue(last, one, at) && isDue(last, two, at)) return { node: last, at };
    const kept = start > node.state.now ? go(node, search.keeping(node, start)) : undefined;
    const late = kept && go(kept, { ...input, at: start });
    return late && { node: late, at };
  }
  // In a state in which both rules wait, puts the missing time in at an earlier place of its path, so that only the rule that started after it moves.
  function putIn(one: string, two: string): { node: Node; at: number } | undefined {
    const modes = plan().get(two);
    if (!modes) return undefined;
    const { node, at: early } = search.pick(search.pick([...modes.values()]));
    const at = search.duesOf([[after, node.state]]).find(({ rule, at }) => rule.part.id === one && at > early)?.at;
    if (at === undefined || !node.size) return undefined;
    const later: Input[] = [];
    let place = node;
    for (let back = 1 + search.below(Math.min(6, node.size)); back > 0 && place.from; back--) {
      later.unshift(place.input!);
      place = place.from;
    }
    const by = at - early;
    let next = go(place, search.below(3) ? search.keeping(place, place.state.now + by) : { at: place.state.now + by });
    for (const input of later) next = next && go(next, { ...input, at: input.at + by });
    return next && { node: next, at };
  }
  const isDue = (node: Node, id: string, at: number) => search.duesOf([[after, node.state]]).some(due => due.at === at && due.rule.part.id === id);
  // Situations in which two named rules are due at the same moment.
  function meet({ side, pair }: Slip, tries: number): { found?: Node; pool: Node[] } {
    const pool: Node[] = [];
    let found: Node | undefined;
    for (let i = 0; i < tries && work < mostForSlips; i++) {
      const [one, two] = (i % 2 ? pair! : pair!.toReversed()).map(({ part }) => part.id);
      const met = i % 4 < 2 ? startLate(one, two) : putIn(one, two);
      if (!met || met.node.size >= longest || !isDue(met.node, one, met.at) || !isDue(met.node, two, met.at)) continue;
      for (const input of [{ at: met.at }, search.keeping(met.node, met.at)]) {
        const last = go(met.node, input);
        const other = last && side.step(met.node.state, input!);
        if (!last || !other || (found && found.size <= last.size)) continue;
        if (!sameOutputs(last.state, other)) found = last;
        else if (!sameState(stepper, last.state, other)) pool.push({ ...last, other });
      }
    }
    return { found, pool };
  }

  return function hunt(slip: Slip, steps: number): Input[] | undefined {
    const first = replay(slip);
    search.allowLong(60_000, 60_000);
    if (first.found) return pathOf(first.found);
    let { pool } = first;
    if (slip.pair) {
      const met = meet(slip, 3000);
      if (met.found) return pathOf(met.found);
      pool = pool.concat(met.pool);
    }
    const cells = new Set<number>();
    // The variant can also hold the same and only be due at another time.
    const alikeStill = (state: Live, other: Live) => {
      if (!sameState(stepper, state, other)) return false;
      if (slip.at) return true;
      const [mine, others] = [after.dues(state), slip.side.dues(other)];
      return mine.length === others.length && mine.every(({ at }, i) => at === others[i].at);
    };
    const choose = chooser(search.pick, ({ state, other }) => state.mode * 2 + Number(alikeStill(state, other!)), slip.far);
    let size = 0;
    const arrive = (node: Node) => {
      if (node.state.stopped || node.size >= longest) return;
      const same = alikeStill(node.state, node.other!);
      const key = alike(node.state, Number(same));
      if (cells.has(key)) return;
      cells.add(key);
      choose.add(node);
      size++;
    };
    for (const node of pool) arrive(node);
    if (!size) for (const node of slip.at?.flatMap(site => visitors.get(site) ?? []).map(({ from }) => from!).filter(from => from) ?? nodes) arrive({ ...node, other: node.state });
    if (!size) for (const node of nodes) arrive({ ...node, other: node.state });
    const start = work;
    for (let i = 0; i < steps && work - start < 10 * steps; i++) {
      const from = choose.next();
      const move = search.move(from, [[slip.side, from.other!]], slip.id);
      const states = move && search.both(move, [after, from.state], [slip.side, from.other]);
      if (!states) continue;
      const { far, ...input } = move;
      const [state, other] = [states[0], states[1]!];
      const node: Node = { state, other, from, input, size: from.size + 1, last: search.lastAfter(from.last, input), sites: from.sites };
      if (!sameOutputs(state, other)) return pathOf(node);
      arrive(node);
    }
    return undefined;
  };
}

type Situation = { path: Input[]; why: string[] };
// What follows an event: the way to it, and the event with the wait for its result.
type Followed = { path: Input[]; tail: Input[]; rank: number };
type Parting = { key: string; path: Input[] };

// The path up to the moment at which the two programs part, and the kind of this difference.
function partingOf(before: Side, after: Side, path: Input[], alikeOld?: (old: Live, now: Live) => boolean): Parting | undefined {
  let parted: string | undefined;
  let [old, now]: (Live | undefined)[] = [before.begin(), after.begin()];
  const { modes } = after.stepper;
  for (let i = -1; i < path.length; i++) {
    const mode = i < 0 ? '' : modes[now!.mode];
    const was = now!;
    if (i >= 0) {
      [old, now] = [before.step(old!, path[i]), after.step(now!, path[i])];
      if (!old || !now) return undefined;
    }
    if (sameOutputs(old!, now!)) {
      if (alikeOld && !parted && i >= 0 && !alikeOld(old!, now!)) parted = placeOf(after.stepper, was, path[i]);
      continue;
    }
    const found = parting(mode, old!.outputs, now!.outputs);
    const cut = path.slice(0, i + 1);
    const last = cut.at(-1);
    if (last && found.at < last.at) cut[i] = last.every ? { ...last, at: found.at } : { at: found.at };
    return { key: kindOfParting(found, parted), path: cut };
  }
  return undefined;
}

// Leaves out and simplifies what `holds` does not need.
function shrink(path: Input[], tick: number, holds: (path: Input[]) => boolean): Input[] {
  const attempt = (next: Input[]) => {
    if (work > mostToShrink || !holds(next)) return false;
    path = next;
    return true;
  };
  const sooner = (list: Input[], from: number, by: number) => list.map((input, i) => i < from ? input : { ...input, at: input.at - by });
  for (let round = 0, before: Input[] = []; round < 4 && before !== path; round++) {
    before = path;
    for (let length = Math.max(1, path.length >> 1); length >= 1; length >>= 1) {
      for (let i = path.length - length; i >= 0; i--) {
        if (i + length > path.length) continue;
        const rest = path.toSpliced(i, length);
        const by = (path[i + length]?.at ?? 0) - path[i].at;
        // Without the time it took, too.
        if (!attempt(rest) && by > 0) attempt(sooner(rest, i, by));
      }
    }
    for (let i = 0; i < path.length; i++) {
      const { every, ...plain } = path[i];
      if (every) attempt(path.with(i, { at: plain.at }));
      const gap = path[i].at - (path[i - 1]?.at ?? 0);
      if (gap > tick && !path[i].every) attempt(sooner(path, i, gap - tick));
    }
  }
  const last = new Map<string, number>();
  for (let i = 0; i < path.length; i++) {
    const { event, value } = path[i];
    if (value === undefined || !/^-?\d+$/.test(value)) continue;
    const from = last.get(event!);
    let now = Number(value);
    if (from !== undefined) for (let by = now - from; by; by = Math.trunc(by / 2)) while (by && Math.abs(now - by - from) < Math.abs(now - from) && attempt(path.with(i, { ...path[i], value: String(now - by) }))) now -= by;
    last.set(event!, now);
  }
  return path;
}

type Comparison = { ran: { inputs: number; modes: number }; situations: Situation[]; more: number; open: Place[]; old: Side; now: Side };

function compareSides(before: Program, after: Program, change: Change, variants: Slip[], background: Set<string>, origins: Map<string, string | undefined>, options: { tick: number; seed: number; explore: number; hunt: number }): Comparison {
  const has = new Map(before.stepper.events.map(event => [event.name, event]));
  const now = new Map(after.stepper.events.map(event => [event.name, event]));
  // An input as the program before the edit takes it, if it does.
  const translate = (name: string, value?: string): [string, string?] | undefined => {
    const [event, other] = [has.get(name), now.get(name)];
    if (event && !other) return [name, value];
    if (!event || !other || (event.type === undefined) !== (other.type === undefined) || (event.range === undefined) !== (other.range === undefined)) return undefined;
    if (event.range && other.range) {
      if (event.range.dim !== other.range.dim) return undefined;
      const [top, bottom] = [BigInt(value!) * other.range.size[0] * event.range.size[1], other.range.size[1] * event.range.size[0]];
      const number = (top - ((top % bottom) + bottom) % bottom) / bottom;
      return number < event.range.lo || number > event.range.hi ? undefined : [name, String(number)];
    }
    if (event.type && !(event.type as unknown as { set: { words: string[] } }).set.words.includes(value!)) return undefined;
    return [name, value];
  };
  const old = sideOf(before.stepper, translate);
  const side = sideOf(after.stepper, (event, value) => now.has(event) ? [event, value] : undefined);
  const gone = before.stepper.events.filter(({ name }) => !now.has(name));
  const { tick } = options;
  const alikeOld = comparing(before, after);
  const touched = new Set<object>([...change.steps, ...change.rules]);
  const explored = explore(old, side, gone, alikeOld, touched, { ...options, steps: options.explore, readers: readersOf(after, change) });
  const { nodes, differences, search } = explored;
  const situations: Situation[] = [];
  const show = (path: Input[], why: string) => {
    const key = JSON.stringify(path);
    const same = situations.find(({ path }) => JSON.stringify(path) === key);
    if (same) same.why.push(why);
    else situations.push({ path, why: [why] });
  };
  const { stepper } = after;
  const { modes } = stepper;
  // The state at the end of an input after which something is sent, if the mode stays until then.
  const reaches = (state: Live, input: Input): Live | undefined => {
    const next = side.step(state, input);
    if (!next?.outputs.some(([time]) => time === input.at)) return undefined;
    return input.at - 1 <= state.now || side.step(state, { ...input, at: input.at - 1 })?.mode === state.mode ? next : undefined;
  };
  const lastOn = (path: Input[]) => path.reduce(search.lastAfter, [] as Node['last']);
  // The next moment at which something is sent that `fits`.
  function awaited(state: Live, last: Node['last'], fits: (next: Live, at: number) => boolean): Input | undefined {
    const node: Node = { state, size: 0, last, sites: new Set() };
    for (const at of new Set(search.duesOf([[side, state]]).map(({ at }) => at).slice(0, 4))) {
      for (const input of [{ at }, search.keeping(node, at)]) {
        if (!input) continue;
        const next = reaches(state, input);
        if (next && fits(next, at)) return input;
      }
    }
    return undefined;
  }
  // Whether changed code runs on the way from a state.
  function touches(state: Live, input: Input): boolean {
    let found = false;
    const look = (site: Step | RuleState) => { found ||= touched.has(site); };
    stepper.watch({ rule: look, step: look, compare() {} });
    side.step(state, input);
    stepper.watch(undefined);
    return found;
  }
  // Goes on to what the end of the path leads to: the output that the other program sent there and the new one did not, or the next one of the changed code.
  function onward(path: Input[], other: Side): Input[] {
    const [state, former] = [runOn(side, path)?.at(-1), runOn(other, path)?.at(-1)];
    if (!state || !former || state.stopped) return path;
    const last = lastOn(path);
    if (former.outputs.length && !state.outputs.some(([time]) => time === state.now)) {
      const text = (outputs: unknown[][]) => plain(outputs[0].slice(1).join(' '));
      const next = awaited(state, last, ({ outputs }, at) => text(outputs.filter(([time]) => time === at)) === text(former.outputs));
      if (next) return [...path, next];
    }
    if (other !== old && other.stepper === stepper && sameState(stepper, state, former)) return path;
    const next = awaited(state, last, (_, at) => touches(state, { at }));
    return next ? [...path, next] : path;
  }
  const kinds = new Map<string, Input[]>();
  for (const node of [...differences.values()].sort((a, b) => a.size - b.size)) {
    const found = partingOf(old, side, pathOf(node), alikeOld);
    if (found && !kinds.has(found.key)) kinds.set(found.key, found.path);
  }
  // The rule at which only the new program stops.
  const endlessOn = (path: Input[]): string | undefined => {
    let ran = '';
    stepper.watch({ rule: ({ part }) => { ran = part.id; }, step() {}, compare() {} });
    const state = runOn(side, path)?.at(-1);
    stepper.watch(undefined);
    return state?.stopped && runOn(old, path)?.at(-1)!.stopped === undefined ? ran : undefined;
  };
  // One situation for every rule at which it stops, if possible without an earlier difference.
  const endless = new Set<string>();
  for (const node of nodes.filter(({ state }) => state.stopped).sort((a, b) => Number(!a.from?.other) - Number(!b.from?.other) || a.size - b.size).slice(0, 40)) {
    const id = endlessOn(pathOf(node));
    if (id === undefined || endless.has(id)) continue;
    endless.add(id);
    show(shrink(pathOf(node), tick, path => endlessOn(path) === id), 'difference');
  }
  // First one of each kind of difference in any mode, then the same in the other modes.
  const pairs = new Set<string>();
  const [first, others]: [string[], string[]] = [[], []];
  for (const key of kinds.keys()) {
    const pair = key.slice(key.indexOf('|')).replace(/ in \w+$/, '');
    (pairs.has(pair) ? others : first).push(key);
    pairs.add(pair);
  }
  const showKind = (key: string) => {
    const path = shrink(kinds.get(key)!, tick, path => partingOf(old, side, path, alikeOld)?.key === key);
    show(onward(partingOf(old, side, path)!.path, old), 'difference');
  };
  const all = [...first, ...others];
  for (const key of all.slice(0, 8)) showKind(key);
  const open: Place[] = [];
  const hunt = hunter(side, explored);
  const slips = [...slipsOf(before, after, change, explored.gaps), ...variants];
  const tryAll = (slips: Slip[], steps: number) => slips.filter(slip => {
    if (work > mostForSlips || slip.pair?.some(({ part }) => background.has(part.id))) return true;
    if (situations.some(({ path }) => differ(side, slip.side, path))) return false;
    slip.tried = true;
    const path = hunt(slip, slip.minor ? Math.floor(steps / 6) : steps);
    if (!path) return true;
    const short = shrink(path, tick, path => differ(side, slip.side, path));
    show(onward(partingOf(slip.side, side, short)!.path, slip.side), slip.id + ': ' + slip.what);
    return false;
  });
  const each = Math.floor(options.hunt / 14);
  const left = tryAll(slips, each);
  const major = left.filter(({ minor }) => !minor);
  const spare = options.hunt - each * slips.filter(({ minor }) => !minor).length;
  open.push(...left.filter(({ minor }) => minor), ...tryAll(major, Math.min(4 * each, Math.floor(Math.max(spare, 4 * each) / major.length))));
  for (const step of change.steps) {
    if (step.k !== 'output' || !step.args.length || work > mostWork) continue;
    const path = busiest(step);
    if (path) show(path, step.id + ': ' + step.source);
  }
  const cost = (node: Node) => node.size + 3 * Number(node.other === undefined) - Number(node.last.some(value => value));
  const cheap = nodes.filter(({ state, size }) => !state.stopped && size < longest).sort((a, b) => cost(a) - cost(b));
  const startsIn = modes.map((_, mode) => cheap.filter(({ state }) => state.mode === mode).slice(0, 40));
  for (const event of stepper.events) {
    if (has.has(event.name) || work > mostWork) continue;
    const values = !event.type ? [undefined] : event.range ? [String(event.range.hi)] : search.wordsOf(event);
    const best = (starts: Node[], value: string | undefined, again: boolean) => {
      let best: Followed | undefined;
      for (const start of starts) {
        if (work > mostWork) break;
        const found = follow(start, { at: start.state.now + tick, event: event.name, ...(value === undefined ? {} : { value }) }, again);
        if (found && (!best || found.rank < best.rank)) best = found;
        if (best?.rank === 0) break;
      }
      return best;
    };
    for (const starts of startsIn) for (const value of values) {
      const found = best(starts, value, false);
      if (found) show(brief(found, starts[0].state.mode), event.name + ' in ' + modes[starts[0].state.mode]);
    }
    for (const value of values) {
      const found = startsIn.map(starts => best(starts, value, true)).filter(found => found !== undefined).sort((a, b) => a.rank - b.rank || a.path.length - b.path.length)[0];
      if (found) show(brief(found, runOn(side, found.path)!.at(-1)!.mode), event.name + ' twice');
    }
  }
  // From one end of an event to the other and back, for every event with changed code.
  for (const event of stepper.events) {
    if (work > mostWork || !event.type || !stepper.rules.some(rule => rule.item.k === 'on' && rule.item.event === event.name && (touched.has(rule) || stepsIn(rule.body).some(step => touched.has(step))))) continue;
    const ends = event.range ? [event.range.hi, event.range.lo].map(String) : search.wordsOf(event);
    for (const [i, value] of ends.entries()) {
      const other = ends[(i + 1) % ends.length];
      if (other === value) continue;
      let found: Followed | undefined;
      let from = 0;
      for (const start of startsIn.flat()) {
        if (work > mostWork) break;
        const { now, mode } = start.state;
        const input = { at: now + tick, event: event.name, value };
        if (side.step(start.state, { at: now + tick })?.outputs.length || !touches(start.state, input)) continue;
        const tail = [input, { ...input, value: other, at: now + 2 * tick }];
        const state = runOn(side, tail, start.state)?.at(-1);
        const next = state && awaited(state, lastOn([...pathOf(start), ...tail]), (_, at) => touches(state, { at }));
        if (!found || next) [found, from] = [{ path: pathOf(start), tail: next ? [...tail, next] : tail, rank: 0 }, mode];
        if (next) break;
      }
      if (found) show(brief(found, from), event.name + ' ' + value + ' and ' + other);
    }
  }
  // The situation in which most inputs have a part in the numbers of a changed output, so that a number that takes in too much shows.
  function busiest(step: Step): Input[] | undefined {
    const { name } = (step as Step & { k: 'output' }).output;
    const sent = (path: Input[]) => runOn(side, path)?.at(-1)?.outputs.findLast(output => output[1] === name)?.slice(2).join(' ');
    const parts = (path: Input[]) => {
      const whole = sent(path);
      if (whole === undefined) return 0;
      return path.filter(({ at, event }, i) => {
        const other = event !== undefined && i < path.length - 1 ? sent(path.with(i, { at })) : undefined;
        return other !== undefined && other !== whole;
      }).length;
    };
    let [best, most]: [Input[] | undefined, number] = [undefined, 0];
    for (const node of nodes.filter(({ sites, state }) => sites.has(step) && !state.stopped).slice(0, 400)) {
      if (work > mostWork) break;
      const path = pathOf(node);
      const found = parts(path);
      if (found > most || (found === most && best && path.length < best.length)) [best, most] = [path, found];
    }
    return best && shrink(best, tick, path => parts(path) >= most);
  }
  // An event in a mode and what comes of it: at once, at a time that it set, or when the next rule of the mode is due.
  function follow(start: Node, input: Input, again = false): Followed | undefined {
    const [state, without] = [side.step(start.state, input), side.step(start.state, { at: input.at })];
    if (!state || !without || without.outputs.length || without.mode !== start.state.mode) return undefined;
    const path = pathOf(start);
    const node: Node = { state, from: start, input, size: start.size + 1, last: search.lastAfter(start.last, input), sites: new Set() };
    if (again) {
      const second = { ...input, at: input.at + tick };
      const next = side.step(state, second);
      if (!next) return undefined;
      const later = awaited(next, node.last, (_, at) => touches(next, { at }));
      return { path, tail: [input, second, ...(later ? [later] : [])], rank: later || next.outputs.length ? 0 : 1 };
    }
    if (state.outputs.length) {
      const later = awaited(state, node.last, (_, at) => touches(state, { at }));
      return { path, tail: [input, ...(later ? [later] : [])], rank: 0 };
    }
    const known = new Set(search.duesOf([[side, without]]).map(({ at, rule }) => rule.part.id + at));
    const dues = search.duesOf([[side, state]]);
    const own = dues.find(({ at, rule }) => !known.has(rule.part.id + at)) ?? dues.find(({ rule }) => rule.modes);
    if (!own) return { path, tail: [input], rank: 1 };
    for (const next of [{ at: own.at }, search.keeping(node, own.at)]) {
      if (next && reaches(state, next)) return { path, tail: [input, next!], rank: 0 };
    }
    return { path, tail: [input], rank: 1 };
  }
  // The shortest way to the mode after which the event has the same result.
  function brief({ path, tail }: Followed, mode: number): Input[] {
    const start = path.at(-1)?.at ?? 0;
    const whole = (path: Input[]) => [...path, ...tail.map(input => ({ ...input, at: input.at - start + (path.at(-1)?.at ?? 0) }))];
    const result = (path: Input[]) => {
      const states = runOn(side, whole(path));
      if (!states || states[path.length].mode !== mode) return undefined;
      const { at } = whole(path)[path.length];
      const quiet = side.step(states[path.length], { at });
      if (!quiet || quiet.outputs.length) return undefined;
      return states.slice(path.length + 1).map(({ outputs }) => outputs.map(output => plain(output.slice(1).join(' '))).join('\n')).join('\n\n');
    };
    const wanted = result(path);
    return wanted === undefined ? whole(path) : whole(shrink(path, tick, path => result(path) === wanted));
  }
  for (const slip of contextsOf(after, change)) {
    if (work > mostWork) break;
    if (situations.some(({ path }) => differ(side, slip.side, path))) continue;
    const path = hunt(slip, 0);
    if (path) show(onward(partingOf(slip.side, side, shrink(path, tick, path => differ(side, slip.side, path)))!.path, slip.side), slip.id + ': ' + slip.what);
  }
  const rest = all.slice(8);
  while (rest.length && work < mostToShrink) showKind(rest.shift()!);
  // A rule that is gone shows if it ran in the old program where the new one does something else.
  if (change.removed.length) {
    const seen = new Set<object>();
    before.stepper.watch({ rule: rule => { seen.add(rule); }, step() {}, compare() {} });
    for (const { path } of situations) {
      const ran = new Set(seen);
      if (differ(old, side, path)) continue;
      seen.clear();
      for (const rule of ran) seen.add(rule);
    }
    before.stepper.watch(undefined);
    open.unshift(...change.removed.filter(rule => !seen.has(rule)).map(({ part }) => ({ id: part.id, source: part.node.text, what: 'removed', tried: true })));
  }
  const named = new Set([...slips, ...open].map(({ id }) => id));
  open.push(...declared(before, after, change, origins, named, translate, situations.map(({ path }) => ({ path, was: runOn(old, path)!, is: runOn(side, path)! })).filter(({ was, is }) => was && is)));
  return { ran: { inputs: explored.inputs, modes: new Set(nodes.map(({ state }) => state.mode)).size }, situations, more: rest.length, open, old, now: side };
}

// What a declaration says, whatever the order of its words.
function meaningOf(item: Item): string {
  const words = (domain: object | undefined) => domain && 'words' in domain ? { words: [...domain.words as string[]].sort() } : domain;
  if (item.k === 'output') return JSON.stringify(item.domains.map(words));
  if (item.k === 'signal') return JSON.stringify([item.table, [...item.words].sort(), item.first]);
  return item.k === 'event' ? JSON.stringify(words(item.domain)) : '';
}

// Changed declarations of which no situation shows a difference. New ones are left out, as they only matter through the changed code that uses them, except for events, which come from outside.
function declared(before: Program, after: Program, change: Change, origins: Map<string, string | undefined>, named: Set<string>, translate: (name: string, value?: string) => [string, string?] | undefined, runs: { path: Input[]; was: Live[]; is: Live[] }[]): Place[] {
  const older = new Map(before.parts.map(part => [part.id, part.item]));
  const pairs = new Map(pairsOf(before, after).map(({ name, same }) => [name, same]));
  const sent = (states: Live[]) => states.flatMap(({ outputs }) => outputs);
  const partings = runs.map(run => ({ ...run, at: parting('', sent(run.was), sent(run.is)).at }));
  const apart = partings.filter(({ at }) => at < Infinity);
  return after.parts.flatMap(({ id, item, node }): Place[] => {
    if (!change.parts.has(id)) return [];
    const old = older.get((origins.has(id) ? origins.get(id) : id) ?? '');
    const place = (what: string, tried: boolean) => ({ id, source: node.text, what, tried });
    if (item.k === 'event') {
      const inputs = (runs: { path: Input[] }[]) => runs.flatMap(({ path }) => path).filter(({ event }) => event === item.name);
      if (old?.k !== 'event') return inputs(runs).length ? [] : [place('never sent', true)];
      if (meaningOf(old) === meaningOf(item)) return [];
      const other = inputs(apart).some(({ value }) => JSON.stringify(translate(item.name, value)) !== JSON.stringify([item.name, value]));
      return [...other ? [] : [place('another type', true)], ...losesValues(before, after, item.name) ? [place('the values that it no longer takes', false)] : []];
    }
    if (!old) return [];
    if (item.k === 'output' || item.k === 'signal') {
      const own = (states: Live[], at: number) => sent(states).filter(([time, name]) => time === at && name === item.name).join('\n');
      return meaningOf(old) === meaningOf(item) || apart.some(({ was, is, at }) => own(was, at) !== own(is, at)) ? [] : [place('another ' + (item.k === 'signal' ? 'declaration' : 'type'), true)];
    }
    if (item.k === 'var') {
      const same = pairs.get(item.name);
      return apart.some(({ was, is }) => !same || is.some((state, i) => !same(was[i], state))) ? [] : [place('another declaration', true)];
    }
    return item.k === 'formula' && !named.has(id) && !apart.length ? [place('another value', false)] : [];
  });
}

// Whether an event took values before the edit that it does not take now.
function losesValues(before: Program, after: Program, name: string): boolean {
  const [old, now] = [before, after].map(({ stepper }) => stepper.events.find(event => event.name === name)!);
  if (old.range && now.range) {
    const [a, b] = [old.range, now.range];
    if (a.dim !== b.dim) return true;
    const [top, bottom] = [a.size[0] * b.size[1], a.size[1] * b.size[0]];
    return BigInt(a.lo) * top < BigInt(b.lo) * bottom || BigInt(a.hi) * top > BigInt(b.hi) * bottom;
  }
  if (!old.type || !now.type) return Boolean(old.type);
  if (old.range || now.range) return true;
  const kept = new Set(setOf(now.type).words);
  return setOf(old.type).words.some(word => !kept.has(word));
}

const mostUnchecked = 1500;
const span = (ms: number) => ms % 1000 ? ms + 'ms' : ms / 1000 + 's';

// `times` are the moment at which the programs part and the later ones that the line tells about. `endless` is the rule at which only the new program stops.
type Described = { path: Input[]; when: string; times: number[]; differs: boolean; endless?: string };

// The start of the line for a situation: the mode, the time and the inputs before it.
function describe(old: Side, side: Side, path: Input[]): Described | undefined {
  const { modes } = side.stepper;
  const states = [side.begin()];
  let ran = '';
  // Only where a rule changes the mode does it matter what happens between the inputs.
  const moving = path.map(input => {
    let moves = false;
    side.stepper.watch({ rule: ({ part }) => { ran = part.id; }, step: step => { moves ||= step.k === 'go'; }, compare() {} });
    const next = side.step(states.at(-1)!, input);
    side.stepper.watch(undefined);
    if (next) states.push(next);
    return moves;
  });
  const former = runOn(old, path);
  if (states.length <= path.length || !former) return undefined;
  const end = path.at(-1)?.at ?? 0;
  const [was, is] = [former, states].map(list => list.flatMap(({ outputs }) => outputs));
  const { at: first } = parting('', was, is);
  const differs = first < Infinity;
  const at = differs ? first : end;
  const inputs: string[] = [];
  let shown = modes[states[0].mode];
  let last = shown;
  // Follows the program from one wake to the next, to see every change of the mode.
  for (const [i, input] of path.entries()) {
    const sent = input.event === undefined ? undefined : input.event + (input.value === undefined ? '' : ' ' + input.value);
    if (input.every) inputs.push(sent + ' every ' + span(input.every) + ' from ' + span(states[i].now + input.every) + ' until ' + span(input.at));
    const times = new Set<number>(!moving[i] ? [] : expand([{ ...input, at: input.at - states[i].now }]).slice(1).map(([time]) => time + states[i].now));
    let state = states[i];
    let moved = '';
    for (const time of [...times].sort((a, b) => a - b)) {
      while (state.now < time || time === states[i].now) {
        let due = time;
        side.stepper.dues(state, at => { due = Math.min(due, at); });
        const repeated = input.every && due > states[i].now && (due - states[i].now) % input.every === 0;
        const own = input.every ? repeated : due === input.at;
        const next = side.step(state, { at: due, ...(own && input.event !== undefined ? { event: input.event, value: input.value } : {}) });
        if (!next) break;
        state = next;
        if (due < at) last = modes[state.mode];
        if (modes[state.mode] !== shown) {
          shown = modes[state.mode];
          // The outputs of the line have it if it is sent then.
          const told = due === at && state.outputs.some(([time, name, word]) => time === at && name === 'mode' && word === shown);
          if (!told && due === input.at) moved += ' [' + shown + ']';
          else if (!told) inputs.push(span(due) + ' [' + shown + ']');
        }
        // A program that stopped does not get to a later time.
        if (due === time || state.stopped) break;
      }
    }
    if (sent !== undefined && !input.every) inputs.push(span(input.at) + ' ' + sent + moved);
    else if (moved) inputs.push(span(input.at) + moved);
  }
  const final = states.at(-1)!;
  const endless = final.stopped && !former.at(-1)!.stopped ? ran : undefined;
  const later = path.filter((input, i) => input.at > at && (i === path.length - 1 || (input.event && !input.every))).map(({ at }) => at);
  if (endless !== undefined) later.push(final.now);
  const times = !differs ? [at] : [...new Set([at, ...later])].filter(time => endless === undefined || time <= final.now).sort((a, b) => a - b);
  return { path, times, differs, endless, when: last + ' ' + span(at) + (inputs.length ? ' (' + inputs.join(', ') + ')' : '') + ': ' };
}

// A program without the rules that the search left out, and these rules by themselves. As neither has a part in the other, they only have to run together at the moments that a line tells about.
function together(program: Program, side: Side, ids: string[], quiet: Patch[]) {
  const { stepper } = program;
  const own = new Set(ids);
  const others = silencing(program, stepper.rules.map(({ part }) => part.id).filter(id => !own.has(id)));
  const timers = stepper.turns.flatMap(([i, { part }]) => own.has(part.id) ? [i] : []);
  const ready = new Map<number, Live>();
  let alone: Live | undefined;
  const loud = <T,>(run: () => T): T => {
    swap(quiet);
    const result = run();
    swap(quiet);
    return result;
  };
  const closed = loud(() => closedRules(program));
  const slots = ids.flatMap(id => [...closed.get(id)!]);
  return {
    // Runs the rules that were left out until just before a time, which has to be later than the ones before.
    prepare(at: number, most: number): boolean {
      if (!ids.length || at === 0 || ready.has(at)) return true;
      return loud(() => {
        swap(others);
        alone ??= side.begin();
        const end = work + most;
        // In parts, so that what was done is kept if the rest is too much.
        while (alone.now < at - 1 && !alone.stopped && work < end) alone = side.step(alone, { at: Math.min(at - 1, alone.now + 60_000) }, Infinity)!;
        swap(others);
        const there = alone.stopped || alone.now === at - 1;
        if (there) ready.set(at, alone);
        return there;
      });
    },
    // What the program sends at each of the times, which go up. It gives up when the work reaches `end`.
    sent(path: Input[], times: number[], end: number): string[][] | undefined {
      const steps = expand(path);
      let state: Live | undefined = side.begin();
      let k = 1;
      const go = (at: number, event?: string, value?: string) => { state = state && work < end ? side.step(state, { at, event, value }, (end - work) / weight) : undefined; };
      const lists: string[][] = [];
      for (const at of times) {
        while (steps[k]?.[0] < at) go(...steps[k++]);
        if (state && state.now < at - 1) go(at - 1);
        const alone = ready.get(at);
        if (!state || (ids.length && at > 0 && (!alone || alone.stopped))) return undefined;
        let whole: Live | undefined = at === 0 ? loud(side.begin) : stepper.copy(state) as Live;
        if (alone) {
          for (const slot of slots) whole.slots[slot] = alone.slots[slot];
          for (const i of timers) whole.timers[i] = alone.timers[i];
        }
        const outputs = [...whole.outputs];
        const now = steps.slice(k).filter(([time]) => time === at);
        for (const [, event, value] of now.length ? now : [[at]] as typeof now) {
          whole = loud(() => side.step(whole!, { at, event, value }));
          if (!whole) return undefined;
          outputs.push(...whole.outputs);
        }
        lists.push(sentAt(at, outputs));
      }
      return lists;
    },
  };
}

// The rest of the line: what the programs send then.
function answerOf({ times, differs }: Described, was: string[], [is, ...later]: string[][]): string {
  if (!differs) return shortened(is);
  const place = Array.from({ length: is.length + 1 }).findIndex((_, i) => is[i] !== was[i]);
  return shortened(was, place) + ' -> ' + shortened(is, place) + later.map((list, i) => ', ' + span(times[i + 1]) + ' ' + shortened(list)).join('');
}

// What is sent again and again comes once with its number, and of many different outputs only the first, the last and those at `place`.
function shortened(list: string[], place = 0): string {
  const items: { text: string; from: number; to: number }[] = [];
  for (let i = 0; i < list.length;) {
    let [size, times] = [1, 1];
    for (let length = 1; length <= 4; length++) {
      let count = 1;
      while (i + (count + 1) * length <= list.length && list.slice(i, i + length).every((output, j) => output === list[i + count * length + j])) count++;
      if (count >= 4 && count * length > size * times) [size, times] = [length, count];
    }
    const text = list.slice(i, i + size).join(', ');
    items.push({ text: times === 1 ? text : times + ' times ' + (size === 1 ? text : '(' + text + ')'), from: i, to: i + size * times });
    i += size * times;
  }
  if (items.length <= 12) return items.map(({ text }) => text).join(', ') || 'nothing';
  const near = items.findIndex(({ to }) => to > place);
  const kept = items.filter((_, i) => i < 3 || i >= items.length - 2 || (near >= 0 && Math.abs(i - near) < 2));
  return kept.flatMap(({ text, from }, i) => {
    const left = from - (kept[i - 1]?.to ?? 0);
    return left ? [left + ' more outputs', text] : [text];
  }).join(', ');
}

// How far the comparison went, so that nobody has to repeat it.
function comparedOf(inputs: number, modes: number, all: number, differs: boolean): string {
  return 'the program was run before and after the edit on ' + inputs + ' inputs in ' + modes + ' of ' + all + ' modes, also around each changed limit. ' + (differs ? 'Every kind of difference found is in differs or counted in notShown' : 'No difference was found') + '. If the lines are what was asked, the edit is checked. Run it yourself only for what unchecked names or a requested case that no line shows';
}

type Report = { compared?: string; values?: string[]; differs?: string[]; does?: string[]; differsNotShown?: number; unchecked?: string[]; notShown?: number };
export const usual = { seed: 1, explore: 40_000, hunt: 170_000 };

// What an edit changed in the values and the behavior of a program. `room` is the number of bytes that the answer can take.
export function compareBehavior(before: Program, after: Program, text: string, file: string, origins: Map<string, string | undefined>, room: number, options = usual): Report {
  const report: Report = {};
  const values = [...after.results].flatMap(([id, value]) => {
    const old = before.results.get((origins.has(id) ? origins.get(id) : id) ?? '');
    return old === undefined || old === value ? [] : [id + ' ' + old + ' -> ' + value];
  });
  if (values.length) report.values = values;
  if (before.code === after.code) return report;
  const change = changeOf(before, after, origins);
  work = 0;
  // Its examples ran, too.
  const compiled = [before, after].reduce((sum, program) => sum + compiling(program) + program.stepper.spent(), 0);
  weight = mostToShrink / Math.max(mostToShrink / 10, mostToShrink - Math.max(0, compiled - mostToCompile));
  const apart = backgroundOf(before, after, change, origins);
  const result = before.stepper.unchecked(() => after.stepper.unchecked(() => {
    const quiet = [...silencing(before, apart.values()), ...silencing(after, apart.keys())];
    swap(quiet);
    const { variants, untried } = variantsOf(after, text, file, change, [...apart.keys()]);
    const { ran, situations, open, more, old, now } = compareSides(before, after, change, variants, new Set(apart.keys()), origins, { ...options, tick: tickOf(after) });
    const found = situations.flatMap(({ path }) => describe(old, now, path) ?? []);
    // First one for every rule at which only the new program stops. More of the same come last, so that they take no room from other differences.
    const firsts = [...new Map(found.filter(({ endless }) => endless !== undefined).reverse().map(one => [one.endless, one])).values()].reverse();
    const described = [...firsts, ...found.filter(({ endless }) => endless === undefined), ...found.filter(one => one.endless !== undefined && !firsts.includes(one))];
    const [was, is] = [together(before, old, [...apart.values()], quiet), together(after, now, [...apart.keys()], quiet)];
    const upTo = (some: Described[], most: number) => {
      const starts = new Set(some.flatMap(({ times, differs }) => differs ? [times[0]] : []));
      const end = work + most;
      for (const at of [...new Set(some.flatMap(({ times }) => times))].sort((a, b) => a - b)) {
        if (work >= end || !is.prepare(at, end - work) || (starts.has(at) && !was.prepare(at, end - work))) return;
      }
    };
    upTo(described, Math.max(mostAlone, mostToShrink - work));
    const lineOf = (one: Described, end: number) => {
      const old = one.differs ? was.sent(one.path, one.times.slice(0, 1), end) : [[]];
      const now = old && is.sent(one.path, one.times, end);
      return now ? [{ text: one.when + answerOf(one, old[0], now), differs: one.differs }] : [];
    };
    const end = Math.max(work + mostForLines, mostToShrink);
    const lines = described.flatMap(one => work < end ? lineOf(one, end) : []);
    const differing = described.filter(({ differs }) => differs);
    // Of the differences, one has to come if there is work left for it. It ends where the programs part.
    if (differing.length && !lines.some(({ differs }) => differs)) {
      const first = differing.reduce((a, b) => a.times[0] <= b.times[0] ? a : b);
      const one = describe(old, now, partingOf(old, now, first.path)!.path)!;
      upTo([one], mostForOne);
      lines.unshift(...lineOf(one, work + mostForLines));
    }
    swap(quiet);
    return { ran, lines, open: [...open, ...untried], hidden: more + situations.length - lines.length, differing: differing.length };
  }));
  const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
  const groups = Map.groupBy(result.open, ({ id, source }) => id + ': ' + source.split('\n')[0]);
  const unchecked = [...groups].map(([line, slips]) => line + ' | ' + slips.slice(0, 2).map(({ what, tried }) => what + (tried ? '' : ' (not tried)')).join('; ') + (slips.length > 2 ? '; ' + (slips.length - 2) + ' more' : ''));
  if (unchecked.length) report.unchecked = unchecked;
  report.compared = comparedOf(result.ran.inputs, result.ran.modes, after.stepper.modes.length, result.differing > 0);
  while (bytes(unchecked) > mostUnchecked) unchecked.pop();
  if (unchecked.length < groups.size) unchecked.push(groups.size - unchecked.length + ' more');
  let left = room - bytes(report) - 80;
  let { hidden } = result;
  const shown = new Set<string>();
  const add = ({ text, differs }: { text: string; differs: boolean }) => {
    left -= bytes(text) + 1;
    shown.add(text);
    (report[differs ? 'differs' : 'does'] ??= []).push(text);
  };
  for (const line of result.lines) {
    if (shown.has(line.text)) continue;
    if (bytes(line.text) + 1 <= left) add(line);
    else hidden++;
  }
  if (!report.differs) {
    const [least] = result.lines.filter(({ differs }) => differs).sort((a, b) => a.text.length - b.text.length);
    if (least) {
      add(least);
      hidden--;
    }
  }
  const { compared, unchecked: open, ...rest } = report;
  return { compared, ...rest, ...(result.differing && !report.differs ? { differsNotShown: result.differing } : {}), ...(open ? { unchecked: open } : {}), ...(hidden ? { notShown: hidden } : {}) };
}

// A step in time that is shorter than every time in the program.
function tickOf({ stepper }: Program): number {
  let least = Infinity;
  const visit = (core: Core | undefined) => {
    if (!core) return;
    if (core.k === 'number' && core.n > 0) least = Math.min(least, core.n);
    for (const key of children) visit((core as Record<string, unknown>)[key] as Core);
  };
  for (const { test, time, modes } of stepper.rules) {
    if (modes?.size === 0) continue;
    if (time) least = Math.min(least, time);
    if (test) for (const due of duesIn(test)) visit(due);
  }
  return [1000, 100, 10].find(tick => tick < least) ?? 1;
}

function duesIn(core: Core): Core[] {
  if (core.k === 'compare') return core.due ? [core.due] : [];
  return children.flatMap(key => (core as Record<string, unknown>)[key] ? duesIn((core as Record<string, unknown>)[key] as Core) : []);
}

// The program again with a changed constant that is one unit greater or smaller.
function variantsOf(after: Program, text: string, file: string, change: Change, background: string[]): { variants: Slip[]; untried: Place[] } {
  const examples = after.parts.filter(({ item }) => item.k === 'example').map(({ id }) => 'remove ' + id);
  const bare = examples.length ? editSource(text, examples.join('\n')) : text;
  const [variants, untried]: [Slip[], Place[]] = [[], []];
  for (const { id, item, node } of after.parts) {
    if (item.k !== 'formula' || !change.parts.has(id)) continue;
    const value = after.results.get(id);
    const unit = typeof value === 'string' && /^(?:about )?-?\d+(\D*)$/.exec(value)?.[1];
    if (unit === false || unit === undefined) continue;
    for (const sign of ['+', '-']) {
      const place = { id, source: node.text, what: sign + '1' + unit };
      const cost = weight * Math.max(3 * text.length, compiling(after));
      if (work > mostForVariants || cost > mostForVariants - work) {
        untried.push(place);
        continue;
      }
      work += cost;
      try {
        const program = compileProgram(editSource(bare, 'set: ' + id + ' = (' + node.text.replace(/^[^=]*=/, '').trim() + ') ' + sign + ' 1' + unit), file);
        swap(silencing(program, background));
        variants.push({ ...place, side: sideOf(program.stepper, (event, value) => program.stepper.events.some(({ name }) => name === event) ? [event, value] : undefined, [], true) });
      } catch {
        // Other values of the program do not allow this one.
      }
    }
  }
  return { variants, untried };
}

// The rules that read something changed, also through formulas, tables and functions.
function readersOf(after: Program, change: Change): Set<string> {
  const kinds = new Map(after.parts.map(({ id, item }) => [id, item.k]));
  const uses = Map.groupBy(after.edges, ([id]) => id);
  const reads = (id: string, seen: Set<string>): boolean => (uses.get(id) ?? []).some(([, to]) => {
    if (seen.has(to)) return false;
    seen.add(to);
    return change.parts.has(to) || (['formula', 'table', 'row', 'def'].includes(kinds.get(to)!) && reads(to, seen));
  });
  return new Set(after.stepper.rules.map(({ part }) => part.id).filter(id => reads(id, new Set())));
}

// Keeps rules from running.
function silencing({ stepper }: Program, ids: Iterable<string>): Patch[] {
  const wanted = new Set(ids);
  return stepper.rules.filter(({ part }) => wanted.has(part.id)).map(rule => ({ of: rule as unknown as Patch['of'], key: 'modes', value: new Set() }));
}

// Rules for all modes that the edit cannot touch and that touch nothing else, with their old IDs, such as a lamp that blinks.
// Both programs send the same there, so the search goes without them. A short time in such a rule would use up the work.
function backgroundOf(before: Program, after: Program, change: Change, origins: Map<string, string | undefined>): Map<string, string> {
  const from = (id: string) => origins.has(id) ? origins.get(id) : id;
  const uses = Map.groupBy(after.edges, ([id]) => id);
  const unchanged = (id: string, seen = new Set<string>()): boolean => {
    if (seen.has(id)) return true;
    seen.add(id);
    return !change.parts.has(id) && (uses.get(id) ?? []).every(([, to]) => unchanged(to, seen));
  };
  const place = new Map(before.stepper.turns.map(([, { part }], i) => [part.id, i]));
  const common = after.stepper.turns.flatMap(([, { part }]) => place.get(from(part.id) ?? '') ?? []);
  const inOrder = (at: number) => common.every((other, i) => (other < at) === (i < common.indexOf(at)));
  const [old, now] = [closedRules(before), closedRules(after)];
  return new Map([...now.keys()].flatMap((id): [string, string][] => {
    const was = from(id);
    return was !== undefined && old.has(was) && unchanged(id) && inOrder(place.get(was)!) ? [[id, was]] : [];
  }));
}

// The named rules for all modes whose variables and signals no other rule reads or sets, and that read nothing else. Each comes with the places of these.
function closedRules({ stepper }: Program): Map<string, Set<number>> {
  const shared = new Set([...stepper.slots.variables, ...stepper.slots.signals]);
  const looks = (cores: (Core | undefined)[], seen = new Set<unknown>()): { reads: Set<number>; other: boolean } => {
    const found = { reads: new Set<number>(), other: false };
    const visit = (core: Core | undefined) => {
      if (!core || seen.has(core)) return;
      seen.add(core);
      if (core.k === 'slot' && shared.has(core.slot)) found.reads.add(core.slot);
      if (core.k === 'mode' || core.k === 'entered' || core.k === 'total') found.other = true;
      if (core.k === 'cell' || core.k === 'any') for (const { cores } of core.table.columns) cores.forEach(visit);
      for (const key of children) visit((core as Record<string, unknown>)[key] as Core);
    };
    cores.forEach(visit);
    return found;
  };
  const traceOf = (body: Step[], tests: (Core | undefined)[]) => {
    const cores = [...tests];
    const writes = new Set<number>();
    let moves = false;
    const seen = new Set<unknown>();
    const visit = (steps: Step[]) => {
      for (const step of steps) {
        if (step.k === 'go') moves = true;
        if (step.k === 'if') cores.push(step.test);
        if (step.k === 'set') writes.add(step.variable.slot);
        if (step.k === 'signal') writes.add(step.signal.slot);
        if (step.k === 'set' || step.k === 'signal') cores.push(step.value);
        if (step.k === 'signal') cores.push(step.index);
        if (step.k === 'output' || step.k === 'call') cores.push(...step.args);
        if (step.k === 'call' && !seen.has(step.def)) {
          seen.add(step.def);
          visit(step.def.body);
        }
        for (const [, kids] of kidsOf(step)) visit(kids);
      }
    };
    visit(body);
    const { reads, other } = looks(cores);
    return { writes, touched: new Set([...reads, ...writes]), open: moves || other };
  };
  const named = new Set(stepper.turns.map(([, rule]) => rule));
  const traces = new Map(stepper.rules.map(rule => [rule, traceOf(rule.body, [rule.test])]));
  const outside = [traceOf(stepper.start.body, []), { writes: new Set<number>(), touched: looks(stepper.totals.map(({ core }) => core)).reads, open: true }];
  let closed = [...traces.keys()].filter(rule => named.has(rule) && !rule.modes && !traces.get(rule)!.open);
  while (true) {
    const rest = [...outside, ...[...traces].filter(([rule]) => !closed.includes(rule)).map(([, trace]) => trace)];
    const taken = new Set(rest.flatMap(({ touched }) => [...touched]));
    const left = closed.filter(rule => [...traces.get(rule)!.touched].every(slot => !taken.has(slot)));
    if (left.length === closed.length) return new Map(closed.map(rule => [rule.part.id, traces.get(rule)!.touched]));
    closed = left;
  }
}

// The inputs of a situation as `simulate` takes them.
function expand(path: Input[]): [number, ...string[]][] {
  let now = 0;
  const steps: [number, ...string[]][] = [[0]];
  for (const { at, event, value, every } of path) {
    const sent = event === undefined ? [] : value === undefined ? [event] : [event, value];
    if (every) for (let time = now + every; time <= at; time += every) steps.push([time, ...sent]);
    steps.push(every ? [at] : [at, ...sent]);
    now = at;
  }
  return steps;
}
