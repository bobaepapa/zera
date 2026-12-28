import { machineOperators } from './help.mts';

type Fields = Record<string, unknown>;
// Undefined fits any unit, like 0 and 1. Null is unknown because of a problem already reported, so nothing is checked against it.
type Unit = string | null | undefined;
type Range = { kind: 'int'; lo: number; hi: number; unit?: Unit };
type Type = Range | { kind: 'bool' } | { kind: 'enum'; name: string };
type Value = number | boolean;
type Frame = { now: number; state: Map<string, Value>; values: Map<string, Value>; arrays: Map<string, Value[]> };
type Expr = { type: Type; code: string; run: (frame: Frame) => Value };
type Scope = {
  names: Map<string, Expr & { id?: string }>;
  arrays: Map<string, { type: Type; size: number }>;
  // Every expression is pure and reads the values from the start of the event, so a fact can be keyed by its JSON text.
  facts: Map<string, [number, number]>;
};
type Param = { name: string; type: Type; id?: string };
type Case = { test?: Expr['run']; run: (frame: Frame, machine: Running) => void; branch: Branch };
type Branch = { id: string; problem: string; hit: boolean };
type Handler = { cases: Case[]; symbol: string };
type Wait = Handler & { due: (machine: Running) => number; code: string };
type Running = Frame & { mode: string; entered: number; fired: number; outputs: unknown[][] };
// `at` is the field of `from` that holds the reference, if it is not `from` itself.
type Edge = [from: string, to: string, write?: 'write', at?: string];
export type Problem = { id: string; problem: string };
export type Origin = { id: string; value?: number; range?: unknown; unit?: Unit; from?: unknown; assumed?: unknown; derived?: unknown };
export type Machine = { simulate: (steps: unknown) => { outputs: unknown[][]; input: string }; edges: Edge[]; code: string; driver: string; scenarios: { id: string; input: string; output: string }[]; incomplete: Problem[]; origins: Origin[]; results: Map<string, unknown> };

export class Problems extends Error {
  problems: Problem[];
  constructor(problems: Problem[]) {
    super(problems.length + (problems.length === 1 ? ' problem' : ' problems'));
    this.problems = problems;
  }
}

const maxTime = 2 ** 52;
const maxWord = 2 ** 32 - 1;

function object(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(problem: string): never {
  throw Error(problem);
}

function shape(value: unknown, required: string[], optional: string[] = []): Fields {
  if (!object(value)) fail('expected an object with ' + required.join(', '));
  const missing = required.filter(key => !Object.hasOwn(value, key));
  if (missing.length) fail('missing: ' + missing.join(', '));
  const unknown = Object.keys(value).filter(key => !required.includes(key) && !optional.includes(key));
  if (unknown.length) fail('unknown field: ' + unknown.join(', '));
  return value;
}

function checkName(name: string) {
  if (!/^[a-zA-Z_]\w*$/.test(name)) fail('invalid name: ' + name);
  if (machineOperators.has(name) || ['now', 'bool', 'ignore', 'stay', 'use'].includes(name)) fail('reserved name: ' + name);
}

function sentence(value: unknown, what: string): string {
  if (typeof value !== 'string' || !value.trim()) fail(what + ' must be a nonempty sentence, got ' + (JSON.stringify(value) ?? 'nothing').slice(0, 80));
  return value;
}

function unitText(value: unknown): string {
  const unit = sentence(value, 'unit');
  const sides = unit.split(' per ');
  if (sides.length > 2 || !sides.every(side => side.trim())) fail('unit: ' + JSON.stringify(unit) + ' must have at most one " per ", with text on both sides');
  return unit;
}

function wayOut(from: string, to: string): string {
  if (from === 'none') return `; if the value with "none" is in ${JSON.stringify(to)}, write ["as", ${JSON.stringify(to)}, value]`;
  if (to === 'none') return '; to take the unit off, write ["as", "none", value]';
  if ([from, to].some(unit => unit.includes(' per '))) return '; convert the value, or take the unit off with ["as", "none", value] and put the other on with a second as';
  return `; convert with mul and a setting in ${JSON.stringify(to + ' per ' + from)} or div and one in ${JSON.stringify(from + ' per ' + to)}, or write both units the same if they are the same`;
}

function takes(from: Type, to: Type, value: unknown, target: string, note = '') {
  if (from.kind !== 'int' || to.kind !== 'int' || from.unit == null || to.unit == null || from.unit === to.unit) return;
  fail(JSON.stringify(value) + ' has the unit ' + JSON.stringify(from.unit) + ', but ' + target + ' has ' + JSON.stringify(to.unit) + wayOut(from.unit, to.unit) + note);
}

function sameUnit(op: string, a: Range, b: Range, values: unknown[]): Unit {
  if (a.unit === null || b.unit === null) return null;
  if (a.unit !== undefined && b.unit !== undefined && a.unit !== b.unit) {
    fail(op + ' needs one unit, but ' + JSON.stringify(values[0]) + ' has ' + JSON.stringify(a.unit) + ' and ' + JSON.stringify(values[1]) + ' has ' + JSON.stringify(b.unit) + (b.unit === 'none' ? wayOut(b.unit, a.unit) : wayOut(a.unit, b.unit)));
  }
  return a.unit ?? b.unit;
}

function resultUnit(op: string, a: Range, b: Range, values: unknown[]): Unit {
  if (op === 'shl' || op === 'shr') return a.unit;
  if (op !== 'mul' && op !== 'div') return sameUnit(op, a, b, values);
  if (a.unit === null || b.unit === null) return null;
  if (a.unit === undefined && b.unit === undefined) return undefined;
  const { unit: x = 'none' } = a;
  const { unit: y = 'none' } = b;
  if (y === 'none') return x;
  const [top, bottom] = y.split(' per ');
  const operands = JSON.stringify(values[0]) + ' has the unit ' + JSON.stringify(x) + ' and ' + JSON.stringify(values[1]) + ' has ' + JSON.stringify(y);
  const free = '; take units off with ["as", "none", value] and put one on the result with as';
  if (op === 'mul') {
    if (x === 'none') return y;
    if (bottom === x) return top;
    const [first, second] = x.split(' per ');
    if (second === y) return first;
    fail('mul needs "none" on one side, or a unit A and a unit "B per A", but ' + operands + free);
  }
  if (x === y) return 'none';
  if (bottom !== undefined && top === x) return bottom;
  if (x === 'none' || [x, y].some(unit => unit.includes(' per '))) fail('div has no unit for its result: ' + operands + free);
  return x + ' per ' + y;
}

function relabel(text: unknown, type: Range, value: unknown, note = ''): Range {
  const unit = unitText(text);
  const { unit: from } = type;
  if (from === null) return type;
  if (from !== undefined && (from === unit || (from !== 'none' && unit !== 'none'))) {
    fail('as changes "none" to a unit or a unit to "none", but ' + JSON.stringify(value) + ' has the unit ' + JSON.stringify(from) + ' and as gives ' + JSON.stringify(unit) +
      (from === unit ? '; remove as' : wayOut(from, unit) + note));
  }
  return { ...type, unit };
}

// `as` does not change a value, so what is known about a value holds with and without it.
function bare(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value[0] === 'as' && value.length === 3 ? bare(value[2]) : value.map(bare);
}

function show(type: Type): string {
  return type.kind === 'int' ? type.lo + '..' + type.hi : type.kind === 'enum' ? type.name : 'bool';
}

function range(lo: number, hi: number): Range {
  if (lo < Number.MIN_SAFE_INTEGER || hi > Number.MAX_SAFE_INTEGER) fail('result can be ' + lo + '..' + hi + ', outside the 53-bit integer limit');
  return { kind: 'int', lo, hi };
}

function single(value: number, unit?: Unit): Range {
  return { kind: 'int', lo: value, hi: value, unit };
}

function fits(from: Type, to: Type): boolean {
  if (from.kind === 'int' && to.kind === 'int') return from.lo >= to.lo && from.hi <= to.hi;
  return from.kind === to.kind && (from.kind !== 'enum' || from.name === (to as { name: string }).name);
}

function storage(type: Type): string {
  if (type.kind === 'bool') return 'bool';
  if (type.kind === 'enum') return 'uint16_t';
  const sizes = [8, 16, 32];
  if (type.lo >= 0) return 'uint' + (sizes.find(bits => type.hi < 2 ** bits) ?? 64) + '_t';
  return 'int' + (sizes.find(bits => type.lo >= -(2 ** (bits - 1)) && type.hi < 2 ** (bits - 1)) ?? 64) + '_t';
}

const arithmetic: Record<string, { type: (a: Range, b: Range) => Range; run: (a: number, b: number) => number; code: (a: string, b: string) => string }> = {
  add: { type: (a, b) => range(a.lo + b.lo, a.hi + b.hi), run: (a, b) => a + b, code: (a, b) => `(${a} + ${b})` },
  sub: { type: (a, b) => range(a.lo - b.hi, a.hi - b.lo), run: (a, b) => a - b, code: (a, b) => `(${a} - ${b})` },
  mul: {
    type(a, b) {
      const corners = [a.lo * b.lo, a.lo * b.hi, a.hi * b.lo, a.hi * b.hi];
      return range(Math.min(...corners), Math.max(...corners));
    },
    run: (a, b) => a * b, code: (a, b) => `(${a} * ${b})`,
  },
  div: {
    type(a, b) {
      divisible(a, b);
      return range(quotient(a.lo, b.hi), quotient(a.hi, b.lo));
    },
    run: quotient, code: (a, b) => `(${a} / ${b})`,
  },
  mod: {
    type(a, b) {
      divisible(a, b);
      return range(0, Math.min(a.hi, b.hi - 1));
    },
    run: (a, b) => a % b, code: (a, b) => `(${a} % ${b})`,
  },
  min: { type: (a, b) => range(Math.min(a.lo, b.lo), Math.min(a.hi, b.hi)), run: Math.min, code: (a, b) => `({ int64_t a = ${a}, b = ${b}; a < b ? a : b; })` },
  max: { type: (a, b) => range(Math.max(a.lo, b.lo), Math.max(a.hi, b.hi)), run: Math.max, code: (a, b) => `({ int64_t a = ${a}, b = ${b}; a > b ? a : b; })` },
  band: {
    type(a, b) {
      words(a, b);
      return range(0, Math.min(a.hi, b.hi));
    },
    run: (a, b) => (a & b) >>> 0, code: (a, b) => `(${a} & ${b})`,
  },
  bor: {
    type(a, b) {
      words(a, b);
      return range(Math.max(a.lo, b.lo), mask(Math.max(a.hi, b.hi)));
    },
    run: (a, b) => (a | b) >>> 0, code: (a, b) => `(${a} | ${b})`,
  },
  xor: {
    type(a, b) {
      words(a, b);
      return range(0, mask(Math.max(a.hi, b.hi)));
    },
    run: (a, b) => (a ^ b) >>> 0, code: (a, b) => `(${a} ^ ${b})`,
  },
  shl: {
    type(a, b) {
      shiftable(a, b);
      return range(a.lo * 2 ** b.lo, a.hi * 2 ** b.hi);
    },
    run: (a, b) => a * 2 ** b, code: (a, b) => `(${a} << ${b})`,
  },
  shr: {
    type(a, b) {
      shiftable(a, b);
      return range(Math.floor(a.lo / 2 ** b.hi), Math.floor(a.hi / 2 ** b.lo));
    },
    run: (a, b) => Math.floor(a / 2 ** b), code: (a, b) => `(${a} >> ${b})`,
  },
};

const comparisons: Record<string, { run: (a: Value, b: Value) => boolean; symbol: string }> = {
  eq: { run: (a, b) => a === b, symbol: '==' },
  lt: { run: (a, b) => a < b, symbol: '<' },
  le: { run: (a, b) => a <= b, symbol: '<=' },
};

// Math.floor(a / b) can round up to the next integer when a is near 2^53.
function quotient(a: number, b: number) {
  return (a - a % b) / b;
}

function mask(value: number) {
  return value === 0 ? 0 : 2 ** (Math.floor(Math.log2(value)) + 1) - 1;
}

function signatureOf(params: Param[]): string {
  return params.map(param => ', int64_t v_' + param.name).join('');
}

function divisible(a: Range, b: Range) {
  if (a.lo < 0) fail('the first operand can be negative: ' + show(a));
  if (b.lo < 1) fail('the divisor can be less than 1: ' + show(b));
}

function words(a: Range, b: Range) {
  for (const operand of [a, b]) {
    if (operand.lo < 0 || operand.hi > maxWord) fail('a bitwise operand must be in 0..' + maxWord + ', but can be ' + show(operand));
  }
}

function shiftable(a: Range, b: Range) {
  if (a.lo < 0) fail('the shifted value can be negative: ' + show(a));
  if (b.lo < 0 || b.hi > 52) fail('the shift must be in 0..52, but can be ' + show(b));
}

export function isMachine(program: Fields): boolean {
  // A block of a graph program can be named machine, and its value is an object of nodes.
  return Object.hasOwn(program, 'machine') && !object(program.machine);
}

// A draft may leave parts that no example or scenario runs. They are listed in `incomplete`.
export function compileMachine(program: Fields, draft = false): Machine {
  const problems: Problem[] = [];
  const edges: Edge[] = [];
  const branches: Branch[] = [];
  const assignments: string[] = [];
  const origins: Origin[] = [];
  const results = new Map<string, unknown>();
  let skipped: string | undefined;
  let location = 'machine';

  function part<T>(id: string, work: () => T): T | undefined {
    const caller = location;
    location = id;
    try {
      return work();
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      problems.push({ id, problem: error.message });
      return undefined;
    } finally {
      location = caller;
    }
  }
  function link(to: string, field: string) {
    edges.push([location, to, undefined, location + '.' + field]);
  }
  function finish() {
    if (problems.length) throw new Problems(problems);
  }
  function section(name: string): [string, unknown][] {
    const value = program[name] ?? {};
    if (!object(value)) {
      problems.push({ id: name, problem: 'expected an object of named parts' });
      return [];
    }
    return Object.entries(value).filter(([key]) => part(name + '.' + key, () => {
      checkName(key);
      return true;
    }));
  }
  function branch(id: string, problem: string): Branch {
    const result = { id, problem, hit: false };
    branches.push(result);
    return result;
  }

  part('machine', () => {
    shape(program, ['machine', 'requirements', 'events', 'outputs', 'first', 'modes', 'scenarios'], ['settings', 'types', 'state', 'functions', 'handlers']);
    if (typeof program.machine !== 'string') fail('expected a name');
    checkName(program.machine);
    // Local variables in the generated C start with v_, and name tables in the driver with names_. C itself has va_start and names with __.
    if (/^((v|names)(_|$)|va$|__)/.test(program.machine)) fail('reserved name: ' + program.machine + '; C or the generated code uses it');
  });
  finish();
  const prefix = program.machine + '_';
  const cNames = new Map<string, string>();
  function claim(name: string, id: string) {
    const other = cNames.get(name);
    if (other !== undefined) problems.push({ id, problem: 'the generated C would use the name ' + name + ' for both this and ' + other + '; rename one of them' });
    else cNames.set(name, id);
  }

  const requirements = new Set<string>();
  for (const [name, value] of section('requirements')) {
    part('requirements.' + name, () => {
      requirements.add(name);
      sentence(value, 'a requirement');
    });
  }
  function origin(value: unknown, shown: Omit<Origin, 'id'> = {}) {
    const { from, assumed }: Fields = object(value) ? value : {};
    if ((from === undefined) === (assumed === undefined)) {
      fail('say where this comes from: {"from": "requirements.NAME"}, or {"assumed": REASON} if no requirement says it');
    }
    if (assumed !== undefined) {
      origins.push({ id: location, ...shown, assumed: sentence(assumed, 'assumed: the reason') });
      return;
    }
    const name = typeof from === 'string' && from.startsWith('requirements.') ? from.slice('requirements.'.length) : '';
    if (!requirements.has(name)) fail('from: expected "requirements.NAME" with the name of a requirement, got ' + JSON.stringify(from));
    link('requirements.' + name, 'from');
    origins.push({ id: location, ...shown, from });
  }

  // A wrong unit in a declaration is reported there. The part is kept with an unknown unit, so that its users are not reported too.
  const settings = new Map<string, { value: number; unit: Unit }>();
  const pending = new Map(section('settings'));
  const deriving = new Set<string>();
  // Settings can be derived from each other in any order.
  function setting(name: unknown): { value: number; unit: Unit } | undefined {
    if (typeof name !== 'string') return undefined;
    if (deriving.has(name)) fail('derived from itself through ' + name);
    if (pending.has(name)) define(name, pending.get(name));
    return settings.get(name);
  }
  function checked(work: () => Unit): Unit {
    let unit: Unit = null;
    part(location, () => { unit = work(); });
    return unit;
  }
  // Only a calculation is accepted, so a chosen value cannot be passed off as derived.
  function derive(formula: unknown, unit: Unit): Range {
    const before = edges.length;
    function calculate(value: unknown): Range {
      if (typeof value === 'string' && value === 'maxTime') return single(maxTime, 'ms');
      if (typeof value === 'string' || (typeof value === 'number' && Number.isSafeInteger(value))) return fixed(value, 'an operand', 'derived');
      if (Array.isArray(value) && value[0] === 'as') return changeUnit(value, calculate);
      if (!Array.isArray(value) || value.length !== 3 || !Object.hasOwn(arithmetic, value[0])) {
        fail('derived: expected a calculation such as ["add", "SETTING", 1] with ' + Object.keys(arithmetic).join(', ') + ', or ["as", "UNIT", CALCULATION]');
      }
      const [op, ...args] = value;
      const [a, b] = args.map(calculate);
      const unit = checked(() => resultUnit(op, a, b, args));
      arithmetic[op].type(a, b);
      return single(arithmetic[op].run(a.lo, b.lo), unit);
    }
    const result = calculate(formula);
    const values = bare(formula);
    if (typeof values !== 'number' && edges.length === before && !JSON.stringify(values).includes('"maxTime"')) fail('derived: the calculation must read a setting');
    return declared(result, unit, formula);
  }
  function declared(known: Range, unit: Unit, value: unknown, note = ''): Range {
    const agrees = part(location, () => {
      takes(known, single(0, unit), value, location, note);
      return true;
    });
    return single(known.lo, agrees ? unit : null);
  }
  function define(name: string, item: unknown) {
    pending.delete(name);
    deriving.add(name);
    part('settings.' + name, () => {
      if (object(item) && Object.hasOwn(item, 'derived')) {
        const { derived, unit: text } = shape(item, ['derived', 'unit']);
        if (typeof bare(derived) === 'number') fail('derived: the calculation must read a setting');
        const { lo: value, unit } = derive(derived, checked(() => unitText(text)));
        settings.set(name, { value, unit });
        results.set(location, value);
        origins.push({ id: location, value, unit, derived });
        return;
      }
      const fields = shape(item, ['value', 'unit'], ['from', 'assumed']);
      const { value } = fields;
      if (typeof value !== 'number' || !Number.isSafeInteger(value)) fail('value: expected an integer of at most 53 bits');
      const unit = checked(() => unitText(fields.unit));
      settings.set(name, { value, unit });
      origin(fields, { value, unit });
    });
    deriving.delete(name);
  }
  for (const [name, item] of [...pending]) if (pending.has(name)) define(name, item);
  // Reports the number and goes on, so that every number without a name is listed at once.
  function plain(value: number): number {
    const problem = value + ' needs a name; add it to settings with its unit and where it comes from, and write the name here';
    if (value !== 0 && value !== 1 && !problems.some(item => item.id === location && item.problem === problem)) problems.push({ id: location, problem });
    return value;
  }
  function fixed(value: unknown, what: string, field?: string): Range {
    if (typeof value === 'number' && Number.isSafeInteger(value)) return single(plain(value));
    const known = setting(value);
    if (!known) fail(what + ' must be 0, 1 or the name of a setting, got ' + JSON.stringify(value) + (Array.isArray(value) ? '; a calculation goes in a derived setting' : ''));
    if (field === undefined) edges.push([location, 'settings.' + value]);
    else link('settings.' + value, field);
    return single(known.value, known.unit);
  }
  function changeUnit(value: unknown[], read: (value: unknown) => Range, note = ''): Range {
    if (value.length !== 3) fail('expected ' + machineOperators.get('as')!.form);
    const inner = read(value[2]);
    return part(location, () => relabel(value[1], inner, value[2], note)) ?? single(inner.lo, null);
  }
  function limitOf(value: unknown): Range {
    if (Array.isArray(value) && value[0] === 'as') return changeUnit(value, limitOf, '; range cannot calculate, so do it in derived');
    if (!Number.isSafeInteger(value) && !setting(value)) {
      fail('a limit must be an integer, the name of a setting or ["as", "UNIT", limit], got ' + JSON.stringify(value) + '; a calculation goes in derived');
    }
    return fixed(value, 'a limit', 'range');
  }

  const enums = new Map<string, string[]>();
  const types = new Map<string, Type>();
  function typeOf(value: unknown, field?: string, user = location): Type {
    if (value === 'bool') return { kind: 'bool' };
    const known = typeof value === 'string' ? types.get(value) : undefined;
    if (!known) fail('unknown type: ' + JSON.stringify(value) + '; expected "bool" or the name of a type, which has the range and unit of a number');
    if (field === undefined) edges.push([user, 'types.' + value]);
    else link('types.' + value, field);
    return known;
  }
  function constant(value: unknown, type: Type): Value {
    if (type.kind === 'bool' && typeof value === 'boolean') return value;
    if (type.kind === 'int' && Number.isSafeInteger(value) && Number(value) >= type.lo && Number(value) <= type.hi) return Number(value);
    const index = type.kind === 'enum' ? enums.get(type.name)!.indexOf(value as string) : -1;
    if (index < 0) fail(JSON.stringify(value) + ' is not in ' + show(type));
    return index;
  }
  function external(value: Value, type: Type): unknown {
    return type.kind === 'enum' ? enums.get(type.name)![Number(value)] : value;
  }

  for (const [name, value] of section('types')) {
    part('types.' + name, () => {
      if (object(value)) {
        const calculated = Object.hasOwn(value, 'derived');
        const fields = calculated ? shape(value, ['derived', 'unit']) : shape(value, ['range', 'unit'], ['from', 'assumed']);
        const range = calculated ? fields.derived : fields.range;
        if (!Array.isArray(range) || range.length !== 2) fail((calculated ? 'derived' : 'range') + ': expected [LOWEST, HIGHEST]');
        const text = checked(() => unitText(fields.unit));
        if (calculated && range.every(limit => typeof bare(limit) === 'number')) fail('derived: a limit must read a setting');
        // A range is written with its unit and origin, so its limits need no other name.
        const limits = range.map(limit => {
          if (calculated) return derive(limit, text);
          if (typeof limit === 'number' && Number.isSafeInteger(limit)) return single(limit, text);
          const known = limitOf(limit);
          return declared(known, text, limit, known.unit === 'none' || text === 'none' ? '' : '; range cannot calculate, so do it in derived');
        });
        const [lo, hi] = limits.map(limit => limit.lo);
        const unit = limits.every(limit => limit.unit !== null) ? text : null;
        if (lo > hi) fail('the lower limit is above the upper limit');
        types.set(name, { kind: 'int', lo, hi, unit });
        if (calculated) {
          results.set(location, [lo, hi]);
          origins.push({ id: location, range: [lo, hi], unit, derived: range });
        } else {
          origin(fields, { range: [lo, hi], unit });
        }
        return;
      }
      if (!Array.isArray(value) || !value.length || value.length > 65535 || new Set(value).size !== value.length ||
        !value.every(item => typeof item === 'string' && /^[a-zA-Z_]\w*$/.test(item))) {
        fail('expected {"range": [LOWEST, HIGHEST], "unit": UNIT, "from" or "assumed": ...}, {"derived": [LOWEST, HIGHEST], "unit": UNIT} or a list of different names');
      }
      enums.set(name, value);
      types.set(name, { kind: 'enum', name });
    });
  }

  function params(value: unknown, owner?: string): Param[] {
    if (!object(value)) fail('expected an object of names and types');
    return Object.entries(value).map(([name, type]) => {
      checkName(name);
      if (owner === undefined) return { name, type: typeOf(type, name) };
      const id = owner + '.' + name;
      return { name, type: typeOf(type, undefined, id), id };
    });
  }

  const states = new Map<string, { type: Type; size?: number; start: Value }>();
  for (const [name, value] of section('state')) {
    part('state.' + name, () => {
      const { type: declared, start, size } = shape(value, ['type', 'start'], ['size']);
      if (settings.has(name)) fail(name + ' is also the name of a setting');
      const count = size === undefined ? {} : { size: fixed(size, 'size', 'size').lo };
      if (count.size !== undefined && (count.size < 1 || count.size > 65535)) fail('size must be 1..65535');
      const type = typeOf(declared, 'type');
      let first = start;
      if (type.kind === 'int') {
        const known = fixed(start, 'start', 'start');
        takes(known, type, start, location, '; start cannot calculate, so do it in a derived setting');
        first = known.lo;
      }
      states.set(name, { type, start: constant(first, type), ...count });
    });
  }
  function signatures(name: string) {
    const result = new Map<string, Param[]>();
    for (const [key, value] of section(name)) {
      const list = part(name + '.' + key, () => params(value, name === 'events' ? name + '.' + key : undefined));
      if (list) result.set(key, list);
    }
    return result;
  }
  const events = signatures('events');
  const outputs = signatures('outputs');
  for (const [name, list] of events) {
    const taken = list.find(param => states.has(param.name) || settings.has(param.name));
    if (taken) problems.push({ id: 'events.' + name, problem: taken.name + ' is also the name of a ' + (states.has(taken.name) ? 'state value' : 'setting') });
    if (name === 'timeout') problems.push({ id: 'events.timeout', problem: 'reserved name: timeout' });
  }
  const functions = new Map<string, { params: Param[]; out: Type; body: unknown; examples?: unknown[]; run?: Expr['run']; code?: string }>();
  for (const [name, value] of section('functions')) {
    part('functions.' + name, () => {
      const { in: input, out, is, examples } = shape(value, ['in', 'out', 'is'], ['examples']);
      if (examples !== undefined && (!Array.isArray(examples) || !examples.length)) fail('examples: expected at least one [[ARGUMENT, ...], RESULT]');
      const list = params(input, 'functions.' + name + '.in');
      functions.set(name, { params: list, out: typeOf(out, 'out'), body: is, ...(examples === undefined ? {} : { examples }) });
    });
  }
  const modes = new Map<string, Fields>();
  for (const [name, value] of section('modes')) {
    part('modes.' + name, () => modes.set(name, shape(value, ['wait', 'on'])));
  }
  part('first', () => {
    if (typeof program.first !== 'string' || !modes.has(program.first)) fail('expected the name of a mode');
    edges.push(['first', 'modes.' + program.first]);
  });
  if (!modes.size && !problems.length) problems.push({ id: 'modes', problem: 'expected at least one mode' });
  if (modes.size > 65535) problems.push({ id: 'modes', problem: 'expected at most 65535 modes, got ' + modes.size });
  finish();

  function int(expr: Expr, value: unknown): Range {
    if (expr.type.kind !== 'int') fail(JSON.stringify(value) + ' is ' + show(expr.type) + ', not an integer');
    return expr.type;
  }
  function typed(value: unknown, type: Type, scope: Scope, target: string): Expr {
    const expr = expression(value, scope);
    takes(expr.type, type, value, target);
    if (!fits(expr.type, type)) {
      fail(JSON.stringify(value) + ' can be ' + show(expr.type) + ', but ' + target + ' takes ' + show(type));
    }
    return expr;
  }
  function condition(value: unknown, scope: Scope): Expr {
    return typed(value, { kind: 'bool' }, scope, 'a condition');
  }
  function expression(value: unknown, scope: Scope): Expr {
    const expr = operation(value, scope);
    const fact = expr.type.kind === 'int' ? scope.facts.get(JSON.stringify(bare(value))) : undefined;
    if (!fact || expr.type.kind !== 'int') return expr;
    return { ...expr, type: { ...expr.type, lo: Math.max(expr.type.lo, fact[0]), hi: Math.min(expr.type.hi, fact[1]) } };
  }
  function exact(value: number, unit?: Unit): Expr {
    return { type: single(value, unit), code: value < 0 ? `(-INT64_C(${-value}))` : `INT64_C(${value})`, run: () => value };
  }
  function operation(value: unknown, scope: Scope): Expr {
    if (typeof value === 'boolean') return { type: { kind: 'bool' }, code: String(value), run: () => value };
    if (typeof value === 'number') {
      if (!Number.isSafeInteger(value)) fail('expected an integer of at most 53 bits: ' + value);
      return exact(plain(value));
    }
    if (typeof value === 'string') return reference(value, scope);
    if (!Array.isArray(value) || typeof value[0] !== 'string' || !machineOperators.has(value[0])) {
      fail('expected an expression: ' + JSON.stringify(value));
    }
    const [op, ...args] = value;
    const form = machineOperators.get(op)!.form!;
    function arity(valid: boolean) {
      if (!valid) fail('expected ' + form);
    }
    if (Object.hasOwn(arithmetic, op)) {
      arity(args.length === 2);
      const { type, run, code } = arithmetic[op];
      const a = expression(args[0], scope);
      const b = expression(args[1], scope);
      const x = int(a, args[0]);
      const y = int(b, args[1]);
      const unit = resultUnit(op, x, y, args);
      return {
        type: { ...type(x, y), unit }, code: code(a.code, b.code),
        run: frame => run(Number(a.run(frame)), Number(b.run(frame))),
      };
    }
    if (Object.hasOwn(comparisons, op)) {
      arity(args.length === 2);
      const { run, symbol } = comparisons[op];
      const a = expression(args[0], scope);
      const b = expression(args[1], scope);
      const same = a.type.kind === b.type.kind && (a.type.kind !== 'enum' || fits(a.type, b.type));
      if (!same || (op !== 'eq' && a.type.kind !== 'int')) fail('cannot compare ' + show(a.type) + ' with ' + show(b.type));
      if (a.type.kind === 'int' && b.type.kind === 'int') sameUnit(op, a.type, b.type, args);
      return { type: { kind: 'bool' }, code: `(${a.code} ${symbol} ${b.code})`, run: frame => run(a.run(frame), b.run(frame)) };
    }
    switch (op) {
      case 'not': {
        arity(args.length === 1);
        const a = condition(args[0], scope);
        return { type: a.type, code: `(!${a.code})`, run: frame => !a.run(frame) };
      }
      case 'and':
      case 'or': {
        arity(args.length >= 2);
        const parts: Expr[] = [];
        let inner = scope;
        for (const [i, arg] of args.entries()) {
          parts.push(condition(arg, inner));
          if (i < args.length - 1) inner = refine(arg, op === 'and', inner);
        }
        return {
          type: { kind: 'bool' }, code: '(' + parts.map(({ code }) => code).join(op === 'and' ? ' && ' : ' || ') + ')',
          run: frame => op === 'and' ? parts.every(({ run }) => run(frame)) : parts.some(({ run }) => run(frame)),
        };
      }
      case 'if': {
        arity(args.length === 3);
        const test = condition(args[0], scope);
        const text = JSON.stringify(args[0]);
        const yes = branch(location, 'no example or scenario runs this with ' + text + ' true');
        const no = branch(location, 'no example or scenario runs this with ' + text + ' false');
        const a = expression(args[1], refine(args[0], true, scope));
        const b = expression(args[2], refine(args[0], false, scope));
        const both = a.type.kind === 'int' && b.type.kind === 'int';
        if (!both && !fits(a.type, b.type)) fail('the two results of if differ: ' + show(a.type) + ' and ' + show(b.type));
        const type = a.type.kind === 'int' && b.type.kind === 'int'
          ? { ...range(Math.min(a.type.lo, b.type.lo), Math.max(a.type.hi, b.type.hi)), unit: sameUnit('if', a.type, b.type, args.slice(1)) } : a.type;
        return {
          type, code: `(${test.code} ? ${a.code} : ${b.code})`,
          run(frame) {
            const result = test.run(frame);
            (result ? yes : no).hit = true;
            return (result ? a : b).run(frame);
          },
        };
      }
      case 'as': {
        arity(args.length === 2);
        const inner = expression(args[1], scope);
        return { ...inner, type: relabel(args[0], int(inner, args[1]), args[1]) };
      }
      case 'at': {
        arity(args.length === 2 && typeof args[0] === 'string');
        const array = scope.arrays.get(args[0]);
        if (!array) fail('unknown array: ' + args[0]);
        edges.push([location, 'state.' + args[0]]);
        const index = typed(args[1], { kind: 'int', lo: 0, hi: array.size - 1 }, scope, 'an index of ' + args[0]);
        return {
          type: array.type, code: read(array.type, `m->s_${args[0]}[${index.code}]`),
          run: frame => frame.arrays.get(args[0])![Number(index.run(frame))],
        };
      }
      case 'call': {
        const target = functions.get(args[0]);
        if (!target) fail('unknown function: ' + JSON.stringify(args[0]));
        edges.push([location, 'functions.' + args[0]]);
        if (args.length - 1 !== target.params.length) fail(args[0] + ' takes ' + target.params.length + ' arguments');
        const given = target.params.map((param, i) => typed(args[i + 1], param.type, scope, args[0] + '.' + param.name));
        return {
          type: target.out, code: `${prefix}f_${args[0]}(${['m', ...given.map(({ code }) => code)].join(', ')})`,
          run: frame => call(args[0], given.map(({ run }) => run(frame)), frame),
        };
      }
      case 'each': fail('each is only allowed as the whole value of an array in set');
      case 'let': {
        arity(args.length === 3 && typeof args[0] === 'string');
        const [name, value, body] = args;
        newName(name, scope);
        const given = expression(value, scope);
        const result = expression(body, { ...scope, names: new Map(scope.names).set(name, variable(name, given.type)) });
        return {
          type: result.type,
          code: `({ const ${given.type.kind === 'bool' ? 'bool' : 'int64_t'} v_${name} = ${given.code}; (void)v_${name}; ${result.code}; })`,
          run(frame) {
            frame.values.set(name, given.run(frame));
            return result.run(frame);
          },
        };
      }
      default: {
        arity(args.length === 6 && typeof args[0] === 'string' && typeof args[2] === 'string' && args[0] !== args[2]);
        const [index, rounds, carried, declared, start, body] = args;
        for (const name of [index, carried]) newName(name, scope);
        const count = fixed(rounds, 'the number of rounds').lo;
        if (count < 1 || count > 65535) fail('the number of rounds must be 1..65535');
        const type = typeOf(declared);
        const first = typed(start, type, scope, carried);
        const names = new Map(scope.names).set(index, variable(index, { kind: 'int', lo: 0, hi: count - 1 })).set(carried, variable(carried, type));
        const next = typed(body, type, { ...scope, names }, carried);
        const kind = type.kind === 'bool' ? 'bool' : 'int64_t';
        return {
          type,
          code: `({ ${kind} v_${carried} = ${first.code}; for (int64_t v_${index} = 0; v_${index} < ${count}; v_${index}++) v_${carried} = ${next.code}; v_${carried}; })`,
          run(frame) {
            let result = first.run(frame);
            for (let i = 0; i < count; i++) {
              frame.values.set(index, i).set(carried, result);
              result = next.run(frame);
            }
            return result;
          },
        };
      }
    }
  }
  function newName(name: unknown, scope: Scope): asserts name is string {
    if (typeof name !== 'string') fail('expected a name, got ' + JSON.stringify(name));
    checkName(name);
    if (scope.names.has(name) || scope.arrays.has(name)) fail(name + ' already has a meaning here');
  }
  function variable(name: string, type: Type): Expr {
    return { type, code: 'v_' + name, run: frame => frame.values.get(name)! };
  }
  function read(type: Type, code: string): string {
    return type.kind === 'bool' ? code : `((int64_t)${code})`;
  }
  function reference(name: string, scope: Scope): Expr {
    const known = scope.names.get(name);
    if (known) {
      if (known.id) edges.push([location, known.id]);
      return known;
    }
    if (scope.arrays.has(name)) fail(name + ' is an array; read one element with ["at", "' + name + '", INDEX]');
    const [type, item] = name.split('.');
    const index = item === undefined ? -1 : enums.get(type)?.indexOf(item) ?? -1;
    if (index < 0) fail('unknown name: ' + name);
    edges.push([location, 'types.' + type]);
    return { type: { kind: 'enum', name: type }, code: `INT64_C(${index})`, run: () => index };
  }
  function call(name: string, args: Value[], { state, arrays }: Pick<Frame, 'state' | 'arrays'>): Value {
    const target = functions.get(name)!;
    return target.run!({ now: 0, state, arrays, values: new Map(target.params.map((param, i) => [param.name, args[i]])) });
  }

  // Returns the scope in which `value` is known to be `truth`.
  function refine(value: unknown, truth: boolean, scope: Scope): Scope {
    if (value === !truth) fail('this can never run: the condition is always ' + value);
    if (!Array.isArray(value)) return scope;
    const [op, ...args] = value;
    if (op === 'not') return refine(args[0], !truth, scope);
    if (op === (truth ? 'and' : 'or')) return args.reduce((inner: Scope, arg) => refine(arg, truth, inner), scope);
    if (!Object.hasOwn(comparisons, op)) return scope;
    const recorded = branches.length;
    const sides = args.map(arg => expression(arg, scope).type);
    branches.length = recorded;
    const [a, b] = sides;
    const [left, right] = args.map(bare);
    if (a.kind !== 'int' || b.kind !== 'int') return scope;
    const x: [number, number] = [a.lo, a.hi];
    const y: [number, number] = [b.lo, b.hi];
    const facts = new Map(scope.facts);
    function below(low: [number, number], high: [number, number], gap: number) {
      low[1] = Math.min(low[1], high[1] - gap);
      high[0] = Math.max(high[0], low[0] + gap);
      const difference = JSON.stringify(['sub', ...(low === x ? [right, left] : [left, right])]);
      const [lo, hi] = facts.get(difference) ?? [-Infinity, Infinity];
      facts.set(difference, [Math.max(lo, gap), hi]);
    }
    function exclude(from: [number, number], other: [number, number]) {
      if (other[0] !== other[1]) return;
      const [item] = other;
      if (from[0] === item) from[0]++;
      else if (from[1] === item) from[1]--;
    }
    if (op === 'eq' && truth) {
      x[0] = y[0] = Math.max(x[0], y[0]);
      x[1] = y[1] = Math.min(x[1], y[1]);
    } else if (op === 'eq') {
      const before: [number, number] = [...x];
      exclude(x, y);
      exclude(y, before);
    } else if (truth) {
      below(x, y, op === 'lt' ? 1 : 0);
    } else {
      below(y, x, op === 'lt' ? 0 : 1);
    }
    if (x[0] > x[1] || y[0] > y[1]) fail('this can never run: ' + JSON.stringify(value) + ' is always ' + !truth);
    if (typeof left !== 'number') facts.set(JSON.stringify(left), x);
    if (typeof right !== 'number') facts.set(JSON.stringify(right), y);
    return { ...scope, facts };
  }

  const arrays: Scope['arrays'] = new Map();
  const readable: Scope['names'] = new Map([...settings].map(([name, { value, unit }]) => [name, { ...exact(value, unit), id: 'settings.' + name }]));
  readable.set('maxTime', exact(maxTime, 'ms'));
  for (const [name, { type, size }] of states) {
    if (size !== undefined) arrays.set(name, { type, size });
    else readable.set(name, { type, code: read(type, 'm->s_' + name), run: frame => frame.state.get(name)!, id: 'state.' + name });
  }
  const base: Scope['names'] = new Map(readable).set('now', { type: { kind: 'int', lo: 0, hi: maxTime, unit: 'ms' }, code: 'now', run: frame => frame.now });

  for (const [name, target] of functions) {
    part('functions.' + name + '.is', () => {
      const names = new Map(readable);
      const visible = new Map(arrays);
      for (const param of target.params) {
        names.set(param.name, { ...variable(param.name, param.type), id: param.id });
        visible.delete(param.name);
      }
      const { run, code } = typed(target.body, target.out, { names, arrays: visible, facts: new Map() }, name);
      target.run = run;
      target.code = code;
    });
  }
  const calls = (name: string) => edges.filter(([from, to]) => from === 'functions.' + name + '.is' && to.startsWith('functions.'))
    .map(([, to]) => to.slice('functions.'.length));
  for (const name of functions.keys()) {
    const reached = new Set(calls(name));
    for (const next of reached) for (const target of calls(next)) reached.add(target);
    if (reached.has(name)) problems.push({ id: 'functions.' + name, problem: 'recursion is not allowed; use loop' });
    const readsState = [name, ...reached].some(item => edges.some(([from, to]) => from === 'functions.' + item + '.is' && to.startsWith('state.')));
    const { examples } = functions.get(name)!;
    if (!readsState && !examples) problems.push({ id: 'functions.' + name, problem: 'missing: examples' });
    if (readsState && examples) problems.push({ id: 'functions.' + name + '.examples', problem: 'a function that reads state has no examples; scenarios must run it' });
  }

  const code: string[] = [];

  function compileCases(id: string, value: unknown, list: Param[], symbol: string, timeout: boolean, until?: unknown): Handler {
    if (!object(value) || !Object.keys(value).length) fail('expected named cases');
    const names = new Map(base);
    for (const { name, type, id } of list) names.set(name, { ...variable(name, type), id });
    let scope: Scope | undefined = { names, arrays, facts: new Map() };
    if (until !== undefined) scope = refine(['le', until, 'now'], true, scope);
    claim(symbol, id);
    const lines = [`static void ${symbol}(${prefix}Machine *m, int64_t now${signatureOf(list)}) {`,
      '  (void)now;', ...list.map(param => `  (void)v_${param.name};`)];
    const cases: Case[] = [];
    const entries = Object.entries(value);
    for (const [i, [name, item]] of entries.entries()) {
      const caseId = id + '.' + name;
      const last = i === entries.length - 1;
      part(caseId, () => {
        checkName(name);
        const fields = shape(item, last ? ['go'] : ['if', 'go'], last ? ['if', 'set', 'emit'] : ['set', 'emit']);
        if (last && Object.hasOwn(fields, 'if')) fail('the last case must have no if, so that every situation is handled');
        const ran = branch(caseId, 'no scenario runs this case');
        if (!scope) return;
        const outer: Scope = scope;
        let test: Expr | undefined;
        let inner: Scope | undefined = outer;
        if (!last) {
          test = part(caseId + '.if', () => condition(fields.if, outer));
          inner = test && part(caseId + '.if', () => refine(fields.if, true, outer));
          scope = test && part(caseId + '.if', () => refine(fields.if, false, outer));
        }
        if (!inner) return;
        const { run, code: body } = compileCase(caseId, fields, inner, timeout && until === undefined);
        cases.push({ branch: ran, run, ...(test ? { test: test.run } : {}) });
        lines.push(test ? `  if (${test.code}) {` : '  {', ...body.map(line => '    ' + line), '    return;', '  }');
      });
    }
    code.push(lines.join('\n') + '\n}');
    return { cases, symbol };
  }

  function compileCase(id: string, fields: Fields, scope: Scope, leave: boolean) {
    const compute: string[] = [];
    const store: string[] = [];
    const send: string[] = [];
    const writes: { id: string; run: (frame: Frame) => () => void }[] = [];
    const emits: { name: string; list: Param[]; args: Expr[] }[] = [];
    let count = 0;
    function local(expr: Expr): string {
      const name = 'n' + count++;
      compute.push(`const ${expr.type.kind === 'bool' ? 'bool' : 'int64_t'} ${name} = ${expr.code};`);
      return name;
    }
    const { set = {}, emit = [], go } = fields;
    if (!object(set)) fail('set: expected an object');
    if (!Array.isArray(emit)) fail('emit: expected a list of [OUTPUT, value, ...]');
    for (const [name, value] of Object.entries(set)) {
      part(id + '.set.' + name, () => {
        const target = states.get(name);
        if (!target) fail('unknown state value');
        edges.push([location, 'state.' + name, 'write']);
        assignments.push(location);
        const cast = '(' + storage(target.type) + ')';
        if (target.size === undefined) {
          const expr = typed(value, target.type, scope, name);
          store.push(`m->s_${name} = ${cast}${local(expr)};`);
          writes.push({
            id: location,
            run(frame) {
              const result = expr.run(frame);
              return () => frame.state.set(name, result);
            },
          });
          return;
        }
        if (Array.isArray(value) && value[0] === 'each') {
          if (value.length !== 3) fail('expected ' + machineOperators.get('each')!.form);
          const [, index, item] = value;
          newName(index, scope);
          const { size } = target;
          const names = new Map(scope.names).set(index, variable(index, { kind: 'int', lo: 0, hi: size - 1 }));
          const expr = typed(item, target.type, { ...scope, names }, name);
          const copy = 'n' + count++;
          compute.push(`${storage(target.type)} ${copy}[${size}];`,
            `for (int64_t v_${index} = 0; v_${index} < ${size}; v_${index}++) ${copy}[v_${index}] = ${cast}${expr.code};`);
          store.push(`for (int64_t i = 0; i < ${size}; i++) m->s_${name}[i] = ${copy}[i];`);
          writes.push({
            id: location,
            run(frame) {
              const result = Array.from({ length: size }, (_, i) => {
                frame.values.set(index, i);
                return expr.run(frame);
              });
              return () => frame.arrays.set(name, result);
            },
          });
          return;
        }
        if (!Array.isArray(value) || !value.length || !value.every(pair => Array.isArray(pair) && pair.length === 2)) {
          fail(name + ' is an array; expected [[INDEX, value], ...] or ["each", "INDEX", value]');
        }
        for (const [at, item] of value) {
          const index = typed(at, { kind: 'int', lo: 0, hi: target.size - 1 }, scope, 'an index of ' + name);
          const expr = typed(item, target.type, scope, name);
          store.push(`m->s_${name}[${local(index)}] = ${cast}${local(expr)};`);
          writes.push({
            id: location,
            run(frame) {
              const position = Number(index.run(frame));
              const result = expr.run(frame);
              return () => {
                frame.arrays.get(name)![position] = result;
              };
            },
          });
        }
      });
    }
    for (const [i, value] of emit.entries()) {
      part(id + '.emit', () => {
        const [name, ...args] = Array.isArray(value) ? value : [];
        const list = outputs.get(name);
        if (!list) fail('emit ' + i + ': unknown output: ' + JSON.stringify(name));
        edges.push([location, 'outputs.' + name]);
        if (args.length !== list.length) fail('emit ' + i + ': ' + name + ' takes ' + list.length + ' values');
        const given = list.map((param, j) => typed(args[j], param.type, scope, name + '.' + param.name));
        emits.push({ name, list, args: given });
        send.push(`${prefix}output_${name}(m->host, now${given.map(expr => ', ' + local(expr)).join('')});`);
      });
    }
    part(id + '.go', () => {
      if (go === 'stay') {
        if (leave) fail('this timeout must go to a mode; name the current mode to wait again');
        return;
      }
      if (typeof go !== 'string' || !modes.has(go)) fail('expected the name of a mode or "stay"');
      edges.push([location, 'modes.' + go]);
      store.push(`m->mode = ${prefix}mode_${go};`, 'm->entered = now;');
    });
    function run(frame: Frame, machine: Running) {
      const applied = writes.filter(write => write.id !== skipped).map(write => write.run(frame));
      const sent = emits.map(({ name, list, args }) =>
        [frame.now, name, ...args.map((arg, i) => external(arg.run(frame), list[i].type))]);
      for (const apply of applied) apply();
      if (go !== 'stay') {
        machine.mode = String(go);
        machine.entered = frame.now;
      }
      machine.outputs.push(...sent);
    }
    // Outputs come last, so a host that calls the machine back from an output sees the finished state.
    return { run, code: [...compute, ...store, ...send] };
  }

  const shared = new Map<string, Handler & { on: string }>();
  for (const [name, value] of section('handlers')) {
    const id = 'handlers.' + name;
    part(id, () => {
      const { on, cases } = shape(value, ['on', 'cases']);
      const list = on === 'timeout' ? [] : events.get(on as string);
      if (!list) fail('on: expected an event or "timeout", got ' + JSON.stringify(on));
      if (on !== 'timeout') link('events.' + on, 'on');
      const handler = part(id + '.cases', () => compileCases(id + '.cases', cases, list, prefix + 'handler_' + name, on === 'timeout'));
      if (handler) shared.set(name, { ...handler, on: String(on) });
    });
  }
  function handle(id: string, value: unknown, on: string, compile: () => Handler): Handler | undefined {
    if (!object(value) || !Object.hasOwn(value, 'use')) return compile();
    const { use } = shape(value, ['use']);
    if (!object(program.handlers) || !Object.hasOwn(program.handlers, String(use))) fail('unknown handler: ' + JSON.stringify(use));
    edges.push([id, 'handlers.' + use, undefined, id + '.use']);
    const handler = shared.get(String(use));
    if (handler && handler.on !== on) fail(use + ' handles ' + handler.on + ', not ' + on);
    return handler;
  }

  const waits = new Map<string, Wait>();
  const handlers = new Map<string, Map<string, Handler>>();
  const handled = new Set<string>();
  for (const [mode, { wait, on }] of modes) {
    const id = 'modes.' + mode;
    part(id + '.wait', () => {
      if (object(wait) && Object.hasOwn(wait, 'forever')) {
        const { forever } = shape(wait, ['forever']);
        part(id + '.wait.forever', () => origin(forever));
        return;
      }
      const compile = (until?: unknown) => part(id + '.wait.then', () => handle(id + '.wait.then', (wait as Fields).then, 'timeout',
        () => compileCases(id + '.wait.then', (wait as Fields).then, [], prefix + 'timeout_' + mode, true, until)));
      if (object(wait) && Object.hasOwn(wait, 'until')) {
        const { until } = shape(wait, ['until', 'then']);
        const time = part(id + '.wait.until', () => {
          const expr = expression(until, { names: readable, arrays, facts: new Map() });
          takes(int(expr, until), single(0, 'ms'), until, 'until');
          return expr;
        });
        const handler = time && compile(until);
        // At most one timeout per millisecond, so a time in the past cannot keep the machine busy forever.
        if (handler) {
          waits.set(mode, {
            ...handler, due: machine => Math.max(Number(time.run(machine)), machine.now, machine.fired + 1),
            code: `{
      int64_t due = ${time.code};
      if (due < m->now) due = m->now;
      if (due <= m->fired) due = m->fired + 1;
      return due <= INT64_C(${maxTime}) ? due : -1;
    }`,
          });
        }
        return;
      }
      const { ms: limit } = shape(wait, ['ms', 'then']);
      const ms = part(id + '.wait.ms', () => {
        const known = setting(limit);
        if (!known) fail('expected the name of a setting, which says where the time comes from, got ' + JSON.stringify(limit) + '; calculate a length of time in a derived setting, and use until only for a point in time');
        edges.push([location, 'settings.' + limit]);
        if (known.unit !== 'ms') fail(limit + ' has the unit ' + JSON.stringify(known.unit) + ', not "ms"; convert it in a derived setting');
        if (known.value < 1 || known.value > 2 ** 31) fail(limit + ' must be 1..' + 2 ** 31);
        return known.value;
      });
      const handler = compile();
      if (handler && ms !== undefined) waits.set(mode, { ...handler, due: machine => machine.entered + ms, code: `return m->entered <= INT64_C(${maxTime - ms}) ? m->entered + ${ms} : -1;` });
    });
    const known = new Map<string, Handler>();
    handlers.set(mode, known);
    part(id + '.on', () => {
      if (!object(on)) fail('expected an object with every event');
      const missing = [...events.keys()].filter(event => !Object.hasOwn(on, event));
      for (const event of missing) problems.push({ id: id + '.on.' + event, problem: 'missing: say what this event does in this mode, or {"ignore": {"from" or "assumed": ...}}' });
      for (const [event, value] of Object.entries(on)) {
        const target = id + '.on.' + event;
        part(target, () => {
          const list = events.get(event);
          if (!list) fail('unknown event');
          edges.push([target, 'events.' + event]);
          if (object(value) && Object.hasOwn(value, 'ignore')) {
            const { ignore } = shape(value, ['ignore']);
            part(target + '.ignore', () => origin(ignore));
            return;
          }
          handled.add(event);
          const handler = handle(target, value, event, () => compileCases(target, value, list, prefix + 'on_' + mode + '_' + event, false));
          if (handler) known.set(event, handler);
        });
      }
    });
  }
  const used = new Set(edges.filter(([, , write]) => !write).map(([, to]) => to));
  function unused(name: string, keys: Iterable<string>, problem: string) {
    for (const key of keys) if (!used.has(name + '.' + key)) problems.push({ id: name + '.' + key, problem });
  }
  // A part that failed did not record its references, so unused parts are only reported for a program that is otherwise valid.
  if (!problems.length) {
    unused('settings', settings.keys(), 'unused setting');
    unused('types', types.keys(), 'unused type');
    unused('state', states.keys(), 'nothing reads this value');
    unused('functions', functions.keys(), 'nothing calls this function');
    unused('handlers', shared.keys(), 'no mode uses this handler');
    unused('outputs', outputs.keys(), 'nothing emits this output');
    for (const event of events.keys()) if (!handled.has(event)) problems.push({ id: 'events.' + event, problem: 'every mode ignores this event' });
  }
  for (const mode of modes.keys()) claim(prefix + 'mode_' + mode, 'modes.' + mode);
  for (const [name, items] of enums) for (const item of items) claim(prefix + name + '_' + item, 'types.' + name);
  for (const name of functions.keys()) claim(prefix + 'f_' + name, 'functions.' + name);
  for (const name of outputs.keys()) claim(prefix + 'output_' + name, 'outputs.' + name);
  for (const name of events.keys()) claim(prefix + 'event_' + name, 'events.' + name);
  finish();

  function step(machine: Running, list: Case[]) {
    const chosen = list.find(({ test }) => !test || test(machine))!;
    chosen.branch.hit = true;
    chosen.run(machine, machine);
  }
  function advance(machine: Running, now: number) {
    while (true) {
      const wait = waits.get(machine.mode);
      const due = wait?.due(machine);
      if (!wait || due === undefined || due > now) break;
      machine.now = machine.fired = due;
      step(machine, wait.cases);
    }
    machine.now = now;
  }
  function simulate(steps: unknown): { outputs: unknown[][]; input: string } {
    if (!Array.isArray(steps) || !steps.length || !steps.every(item => Array.isArray(item) && item.length)) {
      fail('steps: expected [[TIME, EVENT, value, ...], ...]');
    }
    const begin = steps[0][0];
    const machine: Running = { now: begin, entered: begin, fired: -1, mode: String(program.first), outputs: [], state: new Map(), values: new Map(), arrays: new Map() };
    for (const [name, { size, start }] of states) {
      if (size === undefined) machine.state.set(name, start);
      else machine.arrays.set(name, Array(size).fill(start));
    }
    for (const [i, [time, event, ...args]] of steps.entries()) {
      const at = 'steps ' + i + ': ';
      if (!Number.isInteger(time) || time < 0 || time > maxTime || time < machine.now) fail(at + 'time must be an integer that does not go back');
      const list = event === undefined ? [] : events.get(event);
      if (!list) fail(at + 'unknown event: ' + JSON.stringify(event));
      if (args.length !== list.length) fail(at + event + ' takes ' + list.length + ' values');
      const values = (args as unknown[]).map((arg, j) => constant(arg, list[j].type));
      advance(machine, time);
      const handler = event === undefined ? undefined : handlers.get(machine.mode)!.get(event);
      if (!handler) continue;
      for (const [j, param] of list.entries()) machine.values.set(param.name, values[j]);
      step(machine, handler.cases);
    }
    return { outputs: machine.outputs, input: lines(steps) };
  }
  function lines(rows: unknown[][]): string {
    return rows.map(row => row.join(' ') + '\n').join('');
  }

  for (const [name, target] of functions) {
    for (const [i, example] of (target.examples ?? []).entries()) {
      part('functions.' + name + '.examples', () => {
        if (!Array.isArray(example) || example.length !== 2 || !Array.isArray(example[0]) || example[0].length !== target.params.length) {
          fail('example ' + i + ': expected [[ARGUMENT, ...], RESULT]');
        }
        const result = external(call(name, (example[0] as unknown[]).map((arg, j) => constant(arg, target.params[j].type)), { state: new Map(), arrays: new Map() }), target.out);
        if (result !== example[1]) fail('example ' + i + ': expected ' + JSON.stringify(example[1]) + ', got ' + JSON.stringify(result));
      });
    }
  }
  const scenarios: Machine['scenarios'] = [];
  for (const [name, value] of section('scenarios')) {
    const id = 'scenarios.' + name;
    part(id, () => {
      const { steps, expect, ...source } = shape(value, ['steps', 'expect'], ['from', 'assumed']);
      origin(source);
      const { outputs: actual, input } = simulate(steps);
      if (JSON.stringify(actual) !== JSON.stringify(expect)) fail('expected ' + JSON.stringify(expect) + ', got ' + JSON.stringify(actual));
      for (const [, event] of steps as unknown[][]) if (event !== undefined) link('events.' + event, 'steps');
      for (const [, output] of actual) link('outputs.' + output, 'expect');
      scenarios.push({ id, input, output: lines(actual) });
    });
  }
  finish();
  const recorded = section('scenarios').map(([, value]) => value as { steps: unknown; expect: unknown });
  const hits = branches.map(({ hit }) => hit);
  for (const id of assignments) {
    skipped = id;
    // Without the assignment the machine can differ, so this run must not count as coverage.
    if (recorded.every(({ steps, expect }) => JSON.stringify(simulate(steps).outputs) === JSON.stringify(expect))) {
      problems.push({ id, problem: 'every scenario passes without this assignment; add a scenario that needs it, or remove it' });
    }
  }
  skipped = undefined;
  for (const [i, item] of branches.entries()) item.hit = hits[i];
  problems.push(...branches.filter(({ hit }) => !hit).map(({ id, problem }) => ({ id, problem })));
  const covered = new Set(edges.filter(([from]) => from.startsWith('scenarios.')).map(([, to]) => to));
  for (const name of requirements) {
    if (!covered.has('requirements.' + name)) problems.push({ id: 'requirements.' + name, problem: 'no scenario comes from this requirement' });
  }
  if (!draft) finish();

  const machineType = prefix + 'Machine';
  const signature = (name: string, target: { params: Param[]; out: Type }) =>
    `static ${target.out.kind === 'bool' ? 'bool' : 'int64_t'} ${prefix}f_${name}(const ${machineType} *m${signatureOf(target.params)})`;
  const limits = (items: Param[]) => items.flatMap(({ name, type }) => {
    const [lo, hi] = type.kind === 'int' ? [type.lo, type.hi] : [0, type.kind === 'bool' ? 1 : enums.get(type.name)!.length - 1];
    return [`v_${name} < ${literal(lo)}`, `v_${name} > ${literal(hi)}`];
  });
  const literal = (value: number) => value < 0 ? `-INT64_C(${-value})` : `INT64_C(${value})`;
  const source = [
    `// Generated by zera from machine "${program.machine}". Edit the .zr file instead.
// Call ${prefix}start once, then one ${prefix}event_ function per event and ${prefix}advance when ${prefix}deadline is reached.
// Times are milliseconds that never go back. Functions return false and change nothing if a time or value is out of range.
#include <stdbool.h>
#include <stdint.h>`,
    `typedef struct {
  void *host;
  int64_t now;
  int64_t entered;
  int64_t fired;
  uint16_t mode;
${[...states].map(([name, { type, size }]) => `  ${storage(type)} s_${name}${size === undefined ? '' : `[${size}]`};\n`).join('')}} ${machineType};`,
    `enum { ${[...modes.keys()].map(mode => prefix + 'mode_' + mode).join(', ')} };`,
    ...[...enums].map(([name, items]) => `enum { ${items.map(item => prefix + name + '_' + item).join(', ')} };`),
    `// The host defines these.\n` + [...outputs].map(([name, items]) => `void ${prefix}output_${name}(void *host, int64_t now${signatureOf(items)});`).join('\n'),
    ...[...functions].map(([name, target]) => signature(name, target) + ';'),
    ...[...functions].map(([name, target]) => signature(name, target) + ' {\n  (void)m;\n' + target.params.map(param => `  (void)v_${param.name};\n`).join('') +
      '  return ' + target.code + ';\n}'),
    ...code,
    `bool ${prefix}start(${machineType} *m, int64_t now, void *host) {
  if (now < 0 || now > INT64_C(${maxTime})) return false;
  *m = (${machineType}){.host = host, .now = now, .entered = now, .fired = -1, .mode = ${prefix}mode_${program.first}};
${[...states].map(([name, { size, start }]) => size === undefined ? `  m->s_${name} = ${start};\n`
    : `  for (int64_t i = 0; i < ${size}; i++) m->s_${name}[i] = ${start};\n`).join('')}  return true;
}`,
    `// Returns the time at which ${prefix}advance has work to do, or -1 if there is none up to the largest time.
int64_t ${prefix}deadline(const ${machineType} *m) {
  switch (m->mode) {
${[...waits].map(([mode, { code }]) => `    case ${prefix}mode_${mode}: ${code}\n`).join('')}    default: return -1;
  }
}`,
    `bool ${prefix}advance(${machineType} *m, int64_t now) {
  if (now < m->now || now > INT64_C(${maxTime})) return false;
  for (int64_t due = ${prefix}deadline(m); due >= 0 && due <= now; due = ${prefix}deadline(m)) {
    m->now = m->fired = due;
    switch (m->mode) {
${[...waits].map(([mode, { symbol }]) => `      case ${prefix}mode_${mode}: ${symbol}(m, due); break;\n`).join('')}      default: break;
    }
  }
  m->now = now;
  return true;
}`,
    ...[...events].map(([name, items]) => `bool ${prefix}event_${name}(${machineType} *m, int64_t now${signatureOf(items)}) {
${items.length ? `  if (${limits(items).join(' || ')}) return false;\n` : ''}  if (!${prefix}advance(m, now)) return false;
  switch (m->mode) {
${[...handlers].filter(([, known]) => known.has(name)).map(([mode, known]) =>
    `    case ${prefix}mode_${mode}: ${known.get(name)!.symbol}(m, now${items.map(param => ', v_' + param.name).join('')}); break;\n`).join('')}    default: break;
  }
  return true;
}`),
  ].join('\n\n') + '\n';

  function tableOf(type: Type): string {
    return type.kind === 'enum' ? 'names_' + type.name : type.kind === 'bool' ? 'names_bool' : 'NULL';
  }
  const width = (type: Type) => type.kind === 'int' ? Math.max(String(type.lo).length, String(type.hi).length)
    : type.kind === 'bool' ? 'false'.length : Math.max(...enums.get(type.name)!.map(item => item.length));
  const inputs = [...events].map(([name, items]) => ({ count: items.length, length: items.reduce((sum, { type }) => sum + width(type) + 1, name.length) }));
  const driver = [
    '#include "machine.h"',
    'static const char *const names_bool[] __attribute__((unused)) = {"false", "true", NULL};',
    ...[...enums].map(([name, items]) => `static const char *const names_${name}[] __attribute__((unused)) = {${items.map(item => JSON.stringify(item)).join(', ')}, NULL};`),
    ...[...outputs].map(([name, items]) => `void ${prefix}output_${name}(void *host, int64_t now${signatureOf(items)}) {
  (void)host;
  printf("%" PRId64 " ${name}", now);
${items.map(param => `  print_value(v_${param.name}, ${tableOf(param.type)});\n`).join('')}  putchar('\\n');
}`),
    `static ${machineType} machine;
static void start(int64_t now) { ${prefix}start(&machine, now, NULL); }
static bool handle(int64_t now, char **words, int count) {
  if (count == 0) return ${prefix}advance(&machine, now);
${[...events].map(([name, items]) => `  if (count == ${items.length + 1} && strcmp(words[0], "${name}") == 0) {
    int64_t values[${items.length || 1}] = {0};
    (void)values;
${items.map((param, i) => `    if (!read_value(words[${i + 1}], ${tableOf(param.type)}, &values[${i}])) return false;\n`).join('')}    return ${prefix}event_${name}(&machine, now${items.map((_, i) => `, values[${i}]`).join('')});
  }\n`).join('')}  return false;
}
// A line has a time, an event and its values. One more word shows that there are too many, and 1024 leaves room for the time and extra spaces.
int main(int argc, char **argv) {
  static char line[${1024 + Math.max(0, ...inputs.map(({ length }) => length))}];
  static char *words[${3 + Math.max(0, ...inputs.map(({ count }) => count))}];
  return run_lines(argc, argv, start, handle, line, sizeof line, words, sizeof words / sizeof *words);
}`,
  ].join('\n\n') + '\n';
  return { simulate, edges, code: source, driver, scenarios, incomplete: problems, origins, results };
}
