type Entry = { meaning: string; type?: string; form?: string; example?: unknown };
type Operator = Entry & { obvious?: true };
type Entries<T> = Map<string, T>;

// The compiler rejects a name that is missing from the vocabulary tables.
function table<T extends Entry>(entries: Record<string, T>): Entries<T> {
  return new Map(Object.entries(entries));
}

export const events = table({
  gap: { meaning: 'the log lost records; the line names no channel' },
  poll: { meaning: 'POLL line for one slot; it has no time' },
  broken: { meaning: 'line that starts with watch but cannot be read as another event; values that could not be read are 0 or null. A watch: dropped= line without a valid number is ignored instead' },
  silence: { meaning: 'RX line with len=0 and (무응답): the slot did not respond' },
  tx: { meaning: 'request frame sent, even if invalid' },
  rx: { meaning: 'response frame received, even if invalid' },
  frame: { meaning: 'tx or rx' },
});

export const eventValues = table<Entry & { type: 'bool' | 'u64' | 'text' }>({
  length: { type: 'u64', meaning: 'frame length in bytes from len=, CRC included; 0 if the line has none' },
  slot: { type: 'u64', meaning: 'slot number; 0 if the line has none' },
  time: { type: 'u64', meaning: 'ms since boot; 0 if the line has no time' },
  lost: { type: 'u64', meaning: 'number of records lost in a gap; 0 in other events' },
  invalid: { type: 'bool', meaning: 'true in tx or rx if length is outside 4 to 256 or the frame bytes do not match it; false in other events' },
  crcOk: { type: 'bool', meaning: 'true in tx or rx if the checksum graph returns 0 for the whole frame; false if invalid and in other events' },
  channel: { type: 'text', meaning: 'channel digits as text; null if the line has none; usable only as a table key' },
  bN: { type: 'u64', meaning: 'frame byte N, b0 to b255; 0 past the last byte read' },
});

export const actions = table({
  stop: { meaning: 'end the event; the default without then' },
  continue: { meaning: 'go on to later rules' },
  reset: { meaning: "end the event and set the channel's state to 0, or every channel's if the line has no channel" },
  diagnose: { meaning: 'end the event and write line, channel, slot and direction to stderr as a CRC error' },
});

export const operators = table<Operator>({
  add: { obvious: true, type: 'u64', form: '["add", u64, u64]', meaning: 'u64 addition; a result past 2^64-1 wraps to a small value' },
  sub: { type: 'u64', form: '["sub", u64, u64]', meaning: 'u64 subtraction; a result below 0 wraps to a large value' },
  mul: { obvious: true, type: 'u64', form: '["mul", u64, u64]', meaning: 'u64 multiplication; a result past 2^64-1 wraps' },
  max: { obvious: true, type: 'u64', form: '["max", u64, u64]', meaning: 'the larger value' },
  band: { type: 'u64', form: '["band", u64, u64]', meaning: 'bitwise AND' },
  eq: { obvious: true, type: 'bool', form: '["eq", u64, u64]', meaning: 'true if both values are equal' },
  ge: { obvious: true, type: 'bool', form: '["ge", u64, u64]', meaning: 'true if the first value is greater than or equal to the second; for "less than", negate it with not' },
  and: { obvious: true, type: 'bool', form: '["and", bool, bool, ...]', meaning: 'true if every value is true; takes two or more' },
  or: { obvious: true, type: 'bool', form: '["or", bool, bool, ...]', meaning: 'true if any value is true; takes two or more' },
  not: { obvious: true, type: 'bool', form: '["not", bool]', meaning: 'true if the value is false' },
});

export const reportOperators = table<Operator>({
  ratio: { form: '["ratio", u64, u64]', meaning: 'in a report: the first value divided by the second, with decimals; null if the second is 0' },
  when: { form: '["when", u64, u64]', meaning: 'in a report: the second value; null if the first is 0' },
  rows: { form: '["rows", TABLE, {FIELD: value, ...}]', meaning: 'in a report: an array with one object per table row' },
});

export const instructions = table<Operator>({
  u16: { obvious: true, type: 'u16', form: '["u16", INTEGER]', meaning: 'constant from 0 to 65535' },
  xor: { obvious: true, type: 'u16', form: '["xor", u16, u16]', meaning: 'bitwise XOR' },
  shr: { type: 'u16', form: '["shr", u16, INTEGER]', meaning: 'shift right by a constant 0 to 15 bits, filling with 0' },
  lsb: { type: 'bool', form: '["lsb", u16]', meaning: 'true if the lowest bit is 1' },
  select: { type: 'u16', form: '["select", bool, u16, u16]', meaning: 'the second operand if the first is true, otherwise the third' },
  fold: { type: 'u16', form: '["fold", bytes, u16, BLOCK]', meaning: 'run a body block once per input byte; acc starts as the second operand and then takes each result of the body; the last acc is the value' },
  repeat: { type: 'u16', form: '["repeat", INTEGER, u16, BLOCK]', meaning: 'run a body block a constant 0 to 65535 times; acc starts as the second operand and then takes each result of the body; the last acc is the value' },
});

export const graphValues = table<Entry & { type: 'bytes' | 'u16'; blocks: string[] }>({
  input: { type: 'bytes', blocks: ['main'], meaning: 'the bytes given to the program; readable only in main' },
  acc: { type: 'u16', blocks: ['fold', 'repeat'], meaning: 'value carried between iterations; readable only in the body of fold or repeat' },
  byte: { type: 'u16', blocks: ['fold'], meaning: 'input byte of this iteration; readable only in the body of fold' },
});

// A program may name its own part "bN", so only b0 to b255 refer to the frame.
export function eventValue(name: unknown): string | undefined {
  if (typeof name !== 'string' || name === 'bN') return undefined;
  const key = /^b(0|[1-9]\d*)$/.test(name) && Number(name.slice(1)) < 256 ? 'bN' : name;
  return eventValues.has(key) ? key : undefined;
}

const streamParts = table({
  stream: { form: '"watch"', meaning: 'marks a stream program, which reads a watch log one line at a time as events and prints one JSON report at the end; a program without it is a graph program' },
  checksum: { form: '"FILE.zr"', meaning: 'graph program in the same directory that decides crcOk' },
  state: {
    form: '["NAME", ...]', example: [['add', 'state.lastSlot'], ['add', 'rules.request.set.state.lastSlot', 'slot']],
    meaning: 'list of u64 values kept per channel, 0 at the start; lines without a channel share one set. Read and assign one as state.NAME. Add one with ["add", "state.NAME"]. The report cannot read state. The list cannot be empty',
  },
  totals: {
    form: '["NAME", ...]',
    example: [['add', 'totals.lastPolled'], ['add', 'rules.poll.set.lastPolled', 'slot'], ['add', 'report.lastPolled', 'lastPolled']],
    meaning: 'list of u64 values kept for the whole log, 0 at the start; read and assign one as NAME, without a prefix. Add one with ["add", "totals.NAME"], assign it in a rule and print it with a report field. A total that nothing reads gives a compiler warning in build. The list cannot be empty',
  },
  tables: {
    form: '{"NAME": {"keys": {"COLUMN": "u64" or "text", ...}, "values": ["COLUMN", ...], "limit": ROWS}, ...}',
    example: [
      ['add', 'tables.functions', { keys: { code: 'u64' }, values: ['requests'], limit: 256 }],
      ['add', 'rules.request.set.functions', { key: ['b1'], set: { requests: ['add', 'functions.requests', 1] } }],
      ['add', 'report.byFunction', ['rows', 'functions', { code: 'functions.code', requests: 'functions.requests' }]],
    ],
    meaning: 'optional; u64 values kept per key for the whole log. A rule updates one row with "NAME": {"key": [one value per key column], "set": {"COLUMN": u64, ...}} in its set, which creates the row with 0 values if it is new. TABLE.COLUMN reads the selected row, only inside that inner set and in the fields of rows. reset does not clear tables. Rows print sorted by key',
  },
  nodes: {
    form: '{"NAME": expression, ...}',
    example: [['add', 'nodes.idle', ['not', 'paired']], ['set', 'rules.silence.when', 'idle']],
    meaning: 'named expressions of type u64 or bool; read one as NAME, without a prefix, in rules and other nodes. Order does not matter. Cycles and nodes that nothing uses are rejected, so add a node and its first use in one edit. There must be at least one node',
  },
  rules: {
    form: '{"NAME": {"on": event, "when": bool, "set": {TARGET: u64, ...}, "then": action}, ...}',
    example: [['add', 'rules.ignoreBroadcast', { on: 'tx', when: ['eq', 'b0', 0], set: {} }, 'request']],
    meaning: 'checked from top to bottom for each event. The first rule whose on and when match runs and ends the event, unless its then is continue. Order matters: a new rule goes last unless you name the rule to insert it before. context shows the rules before and after one. There must be at least one rule',
  },
  report: {
    form: '{"FIELD": value, ...}', example: [['add', 'report.discarded', ['add', 'malformed', 'dropped']]],
    meaning: 'JSON object printed at the end of the log. A value is a u64 expression over totals and numbers, or ratio, when or rows, which cannot be nested in an expression. It cannot read nodes, state or event values. There must be at least one field',
  },
});

const ruleFields = table({
  on: { form: '"EVENT"', meaning: 'event kind the rule handles: ' + [...events.keys()].join(', ') },
  when: { form: 'bool expression', meaning: 'condition of the rule; true to match every event of its kind' },
  set: { form: '{"TOTAL": u64, "state.NAME": u64, "TABLE": {"key": [...], "set": {...}}}', meaning: 'values to change; {} for none. Every expression reads the values from the start of the event, even after a continue rule, so the last assignment to a name in an event wins' },
  then: { form: '"ACTION"', meaning: 'optional; what happens after set: ' + [...actions.keys()].join(', ') },
});

const tableFields = table({
  keys: { form: '{"COLUMN": "u64" or "text", ...}', meaning: 'key columns in sort order; the only value a text column takes is channel' },
  values: { form: '["COLUMN", ...]', meaning: 'u64 columns, 0 in a new row; add one with ["add", "tables.TABLE.values.COLUMN"]' },
  limit: { form: 'INTEGER', meaning: 'maximum number of rows, 1 to 65535; one more row stops the program with exit code 2 and no report' },
  key: { form: '[value, ...]', meaning: 'in a table update of a rule: one value per key column, in order; cannot read tables' },
});

const graphParts = table({
  block: {
    form: '{"NODE": instruction, ..., "result": instruction}',
    example: [
      ['add', 'flip', { mask: ['u16', 1], result: ['xor', 'acc', 'mask'] }],
      ['add', 'main.crc', ['fold', 'input', 'seed', 'update']],
      ['set', 'main.result', ['repeat', 1, 'crc', 'flip']],
    ],
    meaning: 'a graph program is an object of named blocks. main is the program; every other block is the body of exactly one fold or repeat. A block returns its result node, which must be u16',
  },
  node: {
    form: '["INSTRUCTION", operand, ...]', example: [['add', 'main.zero', ['u16', 0]], ['set', 'main.result', ['fold', 'input', 'zero', 'update']], ['remove', 'main.seed']],
    meaning: 'one instruction, with the ID BLOCK.NODE. An operand is the name of a node in the same block or a built-in value; a constant operand needs its own u16 node. Order does not matter. Cycles and unused nodes are rejected',
  },
});

export const machineOperators = table<Operator>({
  ...Object.fromEntries(Object.entries({
    add: 'sum', sub: 'difference; can be negative', min: 'the smaller value', max: 'the larger value',
  }).map(([name, meaning]) => [name, { obvious: true, type: 'integer', form: '["' + name + '", integer, integer]', meaning }])),
  mul: { type: 'integer', form: '["mul", integer, integer]', meaning: 'product. Units: "none" on one side keeps the unit of the other, and A times "B per A" gives B; other units are refused' },
  div: { type: 'integer', form: '["div", integer, integer]', meaning: 'quotient without the fraction; the first operand must be 0 or more and the second 1 or more. Units: A / none = A, A / A = none, B / "B per A" = A, otherwise A / B = "A per B"; none / B and a second " per " are refused' },
  mod: { type: 'integer', form: '["mod", integer, integer]', meaning: 'remainder; the first operand must be 0 or more and the second 1 or more' },
  band: { type: 'integer', form: '["band", integer, integer]', meaning: 'bitwise AND of values in 0..4294967295' },
  bor: { type: 'integer', form: '["bor", integer, integer]', meaning: 'bitwise OR of values in 0..4294967295' },
  xor: { type: 'integer', form: '["xor", integer, integer]', meaning: 'bitwise XOR of values in 0..4294967295' },
  shl: { type: 'integer', form: '["shl", integer, integer]', meaning: 'shift left by 0 to 52 bits; no bit is lost, so use band first to keep only the low bits. The unit is that of the first operand' },
  shr: { type: 'integer', form: '["shr", integer, integer]', meaning: 'shift a value of 0 or more right by 0 to 52 bits. The unit is that of the first operand' },
  as: { type: 'integer', form: '["as", "UNIT", integer]', meaning: 'the same value with another unit, for the compiler only: puts UNIT on a value of "none", or takes the unit off if UNIT is "none". It never converts, so a change from one unit to another is a mul or div with a " per " setting. Nothing checks that UNIT is right' },
  eq: { obvious: true, type: 'bool', form: '["eq", value, value]', meaning: 'true if two integers, bools or names of one type are equal' },
  lt: { obvious: true, type: 'bool', form: '["lt", integer, integer]', meaning: 'true if the first value is less than the second' },
  le: { obvious: true, type: 'bool', form: '["le", integer, integer]', meaning: 'true if the first value is less than or equal to the second' },
  not: { obvious: true, type: 'bool', form: '["not", bool]', meaning: 'true if the value is false' },
  and: { obvious: true, type: 'bool', form: '["and", bool, bool, ...]', meaning: 'true if every value is true; later values are checked knowing that earlier ones are true' },
  or: { obvious: true, type: 'bool', form: '["or", bool, bool, ...]', meaning: 'true if any value is true; later values are checked knowing that earlier ones are false' },
  if: { form: '["if", bool, value, value]', meaning: 'the second operand if the first is true, otherwise the third. Examples or scenarios must run both sides' },
  at: { form: '["at", "ARRAY", integer]', meaning: 'one element of a state value with a size; the index must be provably inside it' },
  loop: { form: '["loop", "INDEX", ROUNDS, "ACC", type, START, NEXT]', meaning: 'ACC starts as START and becomes NEXT in each round, while INDEX counts from 0. ROUNDS is 1 or the name of a setting, at most 65535. INDEX fits any unit. The last ACC is the value' },
  let: { form: '["let", "NAME", value, RESULT]', meaning: 'gives a value a name inside RESULT, which is the value of the whole expression. The name must be new' },
  each: { form: '["each", "INDEX", value]', meaning: 'only in set, as the whole value of an array: the new value of every element, with INDEX counting from 0 and fitting any unit. The generated C keeps a copy of the array on the stack' },
  call: { form: '["call", "FUNCTION", value, ...]', meaning: 'result of a function' },
  now: { type: 'integer', form: '"now"', meaning: 'time of this event or timeout in ms, 0..4503599627370496' },
  maxTime: { type: 'integer', form: '"maxTime"', meaning: 'the largest value of now, 4503599627370496' },
});

const machineParts = table({
  machine: { form: '"NAME"', meaning: 'marks a machine: a program that reacts to events, changes its state and emits outputs. NAME starts every name in the generated C. It cannot be v, names or va, or start with v_, names_ or __. Two parts that would get the same C name are refused, such as a mode idle and an item idle of a type mode. All expressions of one event read the values from its start. Every integer operation must be proven to stay in range, and conditions of earlier cases, if, and, or count as proof; after ["le", A, B], ["sub", B, A] is known to be 0 or more. Problems are reported together as {"id", "problem"}; some appear only after others are fixed. The only numbers an expression, start or size may contain are 0 and 1; every other number is a setting, so that its unit and origin are known' },
  requirements: { form: '{"NAME": SENTENCE, ...}', example: { retry: 'A silent device is asked again before it is reported.' }, meaning: 'what the program was asked to do, in plain words, for a person to approve. Write only what was asked; what you decided yourself is assumed. At least one scenario must come from each requirement' },
  settings: { form: '{"NAME": {"value": INTEGER, "unit": UNIT, origin} or {"derived": CALCULATION, "unit": UNIT}, ...}', example: { devices: { value: 4, unit: 'devices', from: 'requirements.poll' }, allDevices: { derived: ['sub', ['shl', 1, 'devices'], 1], unit: 'bit mask' }, replyTimeout: { value: 200, unit: 'ms', assumed: 'no requirement gives a time; 200 ms was chosen' } }, meaning: 'optional named numbers; read one as NAME in an expression, a range, a start, a size, the rounds of loop or ms of a wait. A setting cannot have the name of a state or event value' },
  derived: { form: '"derived": CALCULATION in a setting, or "derived": [LOWEST, HIGHEST] in a type', example: { count: { derived: [0, 'devices'], unit: 'devices' }, time: { derived: [0, 'maxTime'], unit: 'ms' } }, meaning: 'instead of a value or range and its origin: the compiler calculates it from other settings, so it is not a decision. A calculation is 0, 1, the name of a setting, maxTime or an operator with two calculations: ' + ['add', 'sub', 'mul', 'div', 'mod', 'min', 'max', 'band', 'bor', 'xor', 'shl', 'shr'].join(', ') + ', or ["as", UNIT, calculation], which only changes the unit. It must read a setting or maxTime, and its result must have the unit written next to it' },
  unit: { form: '"unit": "TEXT", "unit": "A per B" or "unit": "none"', example: { voltage: { range: [0, 65535], unit: '0.1 V', from: 'requirements.read' }, mvPerStep: { value: 100, unit: 'mV per 0.1 V', from: 'requirements.scale' } }, meaning: 'what a number of a setting or type counts. Two units are equal only if the text is identical, and nothing is converted automatically. add, sub, min, max, mod, band, bor, xor, eq, lt, le and the two results of if need one unit, and a value must have the unit of the state value, input, output, function result, loop or limit it goes to. The literals 0 and 1 and the INDEX of loop and each fit any unit. mul and div explain how they combine units: with the settings in the example, ["mul", "voltage", "mvPerStep"] is in mV. "none" is a unit of its own: write ["as", "0.1 V", value] to store a raw value in 0.1 V. now and maxTime are in ms. The unit of an array index, a size, ROUNDS and a shift amount is ignored, and examples and scenarios are not checked. At most one " per " is allowed' },
  origin: { form: '"from": "requirements.NAME" or "assumed": REASON', meaning: 'where a setting, a type with a range, a scenario, an ignored event or a wait without an end comes from; exactly one of the two. Use assumed for anything no requirement says, and give the reason instead of guessing silently. zera assumptions lists them for a person to approve' },
  types: { form: '{"NAME": {"range": [LOWEST, HIGHEST], "unit": UNIT, origin} , {"derived": [LOWEST, HIGHEST], "unit": UNIT} or ["ITEM", ...], ...}', example: { voltage: { range: [0, 65535], unit: '0.1 V', from: 'requirements.read' }, tries: { derived: [0, 'maxTries'], unit: 'times' }, reason: ['timeout', 'badReply'] }, meaning: 'optional named types; everywhere else a type is one of these names or "bool". A limit is an integer, or the name of a setting in the same unit, which as can change. zera help unit explains how units are compared. Write an item as "TYPE.ITEM" in an expression and as "ITEM" in start, steps, expect and examples' },
  state: { form: '{"NAME": {"type": type, "start": value, "size": COUNT}, ...}', example: { tries: { type: 'tries', start: 0 }, buffer: { type: 'byte', start: 0, size: 'bufferSize' } }, meaning: 'optional values kept between events. start and size are 0, 1 or the name of a setting, except that start of a bool or named type is one of its values. size makes an array of 1 to 65535 elements. Every value must be read somewhere' },
  events: { form: '{"NAME": {"VALUE": type, ...}, ...}', meaning: 'what the outside can send. A value outside its type is refused before the machine sees it' },
  outputs: { form: '{"NAME": {"VALUE": type, ...}, ...}', meaning: 'everything the machine can do to the outside' },
  functions: { form: '{"NAME": {"in": {"VALUE": type, ...}, "out": type, "is": expression, "examples": [[[ARGUMENT, ...], RESULT], ...]}, ...}', meaning: 'optional functions. They can read state and arrays, but not now or event values, so pass those. A value of in hides a state value or setting with the same name. Examples run at every check; they are required unless the function reads state, and then they are not allowed. Recursion is not allowed' },
  handlers: { form: '{"NAME": {"on": EVENT or "timeout", "cases": cases}, ...}', meaning: 'optional cases that several modes share. Write {"use": "NAME"} in place of the cases of an event or of then. In a shared timeout, go cannot be stay' },
  first: { form: '"MODE"', meaning: 'mode in which the machine starts' },
  modes: { form: '{"NAME": {"wait": wait, "on": {EVENT: cases, {"use": HANDLER} or {"ignore": {origin}}, ...}}, ...}', meaning: 'the machine is in one mode at a time, and has at most 65535. Every mode must say what each event does and how long it may wait' },
  scenarios: { form: '{"NAME": {origin, "steps": [[TIME, EVENT, value, ...], ...], "expect": [[TIME, OUTPUT, value, ...], ...]}, ...}', meaning: 'exact runs that show a requirement, or behavior you assumed. They run at every check, and every case and both sides of every if must run in at least one. Each assignment in set must matter: at least one scenario must fail without it. Names cannot be an operator, now, bool, ignore, stay or use. The first TIME starts the machine; [TIME] alone only lets time pass' },
});

const modeFields = table({
  wait: { form: '{"ms": "SETTING", "then": cases}, {"until": TIME, "then": cases} or {"forever": {origin}}', meaning: 'when the cases in then run, before an event with the same time. ms is a setting with the unit "ms", 1 to 2147483648, counted from the last go, and its cases must go to a mode. until is an integer expression in ms over state, worked out again after every event, for computed deadlines such as the earliest of several; its cases may stay. A time in the past runs at once, but at most once per ms' },
  on: { form: '{EVENT: cases, {"use": HANDLER} or {"ignore": {origin}}, ...}', meaning: 'must contain every event' },
  cases: { form: '{"NAME": {"if": bool, "set": {STATE: value}, "emit": [[OUTPUT, value, ...], ...], "go": MODE or "stay"}, ..., "LAST": {...}}', meaning: 'the first case whose if is true runs. The last case has no if. set and emit are optional' },
  set: { form: '{"NAME": value, "ARRAY": [[INDEX, value], ...] or ["each", "INDEX", value]}', meaning: 'new state values; a value that is not named keeps its value' },
  go: { form: '"MODE" or "stay"', meaning: 'next mode. A mode name restarts its wait, even for the current mode; stay does not' },
});

// The new syntax. The compiler takes its units, functions and values from these tables, and `zera help syntax` prints the page.
export const syntaxUnits = table<Entry & { kind: 'time' | 'length' | 'volume'; size: number }>({
  ms: { kind: 'time', size: 1, meaning: 'millisecond' },
  s: { kind: 'time', size: 1000, meaning: 'second' },
  min: { kind: 'time', size: 60_000, meaning: 'minute' },
  h: { kind: 'time', size: 3_600_000, meaning: 'hour' },
  mm: { kind: 'length', size: 1, meaning: 'millimetre' },
  cm: { kind: 'length', size: 10, meaning: 'centimetre' },
  dL: { kind: 'volume', size: 1, meaning: 'decilitre' },
  L: { kind: 'volume', size: 10, meaning: 'litre' },
});

// The signs that the compiler reads.
export const syntaxSigns = table({
  '==': { form: 'A == B', meaning: 'true if both are the same. unknown == unknown is true' },
  '!=': { form: 'A != B', meaning: 'true if they differ. level != unknown is the check before a value that can be unknown is used' },
  '<': { form: 'A < B', meaning: 'less than. false if one of them is unknown, like <=, > and >=. Units of one kind are converted first' },
  '<=': { form: 'A <= B', meaning: 'less than or equal' },
  '>': { form: 'A > B', meaning: 'greater than' },
  '>=': { form: 'A >= B', meaning: 'greater than or equal. now >= X in the condition of a rule wakes the program at X' },
  '+': { form: 'A + B', meaning: 'adds two values of one kind. A moment plus a length of time is a moment' },
  '-': { form: 'A - B or -A', meaning: 'subtracts two values of one kind, or changes the sign. A moment minus a moment is a length of time' },
  '*': { form: 'A * B', meaning: 'multiplies and works out the unit: 50dL/min * 2min is 100dL. There is no division' },
  '=': { form: 'NAME = VALUE', meaning: 'a formula, a first value, or a statement that sets a variable or signal. It compares nothing; that is ==' },
  '->': { form: 'TIME EVENT VALUE -> OUTPUT, OUTPUT', meaning: 'in a line of an example: before it the input, after it all outputs of that moment' },
  '..': { form: 'event level(0..400cm)', meaning: 'the lowest and highest value of an event, both included. The unit is written once, after the second' },
  '|': { form: 'open|close', meaning: 'separates the words that a value can have' },
  '/': { form: '50dL/min', meaning: 'one unit per another. There is no division of values' },
  '.': { form: 'a.cause, Alarm.leak or mode.idle', meaning: 'the cell of a row in a column, or a word of a table or of mode' },
  ':': { form: 'HEAD: STATEMENT, NAME: when ..., var NAME: TYPE = VALUE or table NAME: COLUMNS', meaning: 'what follows belongs to the words before it, on the same line or indented below it' },
  ',': { form: 'mode opening, filling: or report(level, volume)', meaning: 'separates names, values or outputs' },
  '(': { form: 'NAME(VALUE, ...) or (A + B) * C', meaning: 'begins the values of an event, output or function, or the part that is calculated first' },
  ')': { form: 'NAME(VALUE, ...) or (A + B) * C', meaning: 'ends what ( began' },
  '[': { form: 'alarm[ROW] or signal alarm[Alarm]: ...', meaning: 'begins the row of a signal that has one value for each row of a table' },
  ']': { form: 'alarm[ROW]', meaning: 'ends what [ began' },
  '#': { form: '# TEXT or # chosen: REASON', meaning: 'a comment up to the end of the line. chosen marks a value or decision that no requirement gives' },
});

const syntaxValues = table({
  now: { meaning: 'the present time. In the condition of a rule only as now >= X' },
  entered: { meaning: 'the time at which the present mode was entered' },
  mode: { meaning: 'the present mode' },
  unknown: { meaning: 'no value. Test it with == or !=; other comparisons with it are false, and a calculation with it is unknown' },
  true: { meaning: 'true' },
  false: { meaning: 'false' },
});

const syntaxFunctions = table({
  clamp: { form: 'clamp(x, low, high)', meaning: 'x, but at least low and at most high' },
  total: { form: 'total(rate)', meaning: 'the value of a variable or formula times the time it had that value, added up since the start and never set back' },
  abs: { form: 'abs(x)', meaning: 'x without its sign' },
  any: { form: 'any(CONDITION for a in Alarm)', meaning: 'whether the condition is true for at least one row, in the order of the table' },
});

const syntaxForms = table<Entry & { form: string }>({
  formula: { form: 'rest_time = 3 * travel_limit', meaning: 'At the top level: a formula, always up to date. In a rule or function: sets a variable or signal' },
  var: { form: 'var level: cm or unknown = unknown', meaning: 'A variable and its first value. The type (a unit, `count`, words or a table) is needed only if the value does not show it. `unknown` is no value: test it with `==`; other comparisons with it are false. A number that can grow without a limit is refused: use `clamp` or a condition' },
  number: { form: '90s`, `50dL/min', meaning: '`ms s min h`, `mm cm`, `dL L`, one per another, or none for a count. Units of one kind convert, other kinds are refused, `*` works out the unit, a time minus a time is a time. Values are exact; an output rounds down' },
  word: { form: 'open|close`, `Alarm.leak', meaning: 'Words. Write the table (or `mode`) in front if a value has the same name' },
  'event part': { form: 'event leak(wet|dry)`, `event level(0..400cm)`, `event ack', meaning: 'An input with a word, a number or nothing' },
  output: { form: 'output valve(open|close)`, `output report(cm, L)', meaning: 'An output of words or numbers. `valve(open)` or `report(level, volume)` sends it' },
  signal: { form: 'signal horn: on|off = off`, `signal alarm[Alarm]: ...`, `signal mode', meaning: 'Output when it changes: one value, one per row (`alarm[a] = on`), or the mode' },
  table: { form: 'table Alarm:  stops  cause` `  leak        true   leaking', meaning: 'A set of words with columns, two or more spaces apart. `a.cause` is calculated when read' },
  def: { form: 'def send(command): ...`, `on start: ...', meaning: 'A function. What to do first; it must use `go`' },
  go: { form: 'go idle', meaning: 'Changes the mode at once; the rest of the rule still runs. No effect if already there' },
  block: { form: 'every mode:`, `mode opening, filling:', meaning: 'The rules of all or some modes. `mode fault` has none of its own' },
  'on rule': { form: 'on level(new): ...', meaning: 'Runs at an event. Without a rule in the mode, it does nothing; two rules are refused' },
  'unnamed when': { form: 'when closed: ...', meaning: 'Runs after every event and named rule, as long as it is true. It must make it false or leave the mode. `every mode` comes first, then the order of the file. 1000 runs without an end stop the program' },
  'named when': { form: 'stuck: when not done and now >= sent + 20s: ...', meaning: 'A named rule runs once each time its condition becomes true. Entering the mode counts as new, except in `every mode`. A condition uses `now` only as `now >= X`' },
  'when for': { form: 'dry: when rate < 50dL/min for 15s: ...', meaning: 'The same, once it has been true for 15s without a break' },
  'every rule': { form: 'flat: every 450s: ...', meaning: 'Again and again, counted from entering the mode, or from the start in `every mode`' },
  order: { form: 'order: silent, stuck, dry', meaning: 'All named rules. The first one due runs, then the list is checked again. Events of that moment come later' },
  values: { form: 'now`, `entered`, `mode`, `clamp(x, low, high)`, `total(rate)', meaning: 'The time, when the mode was entered, the mode, x within limits, rate times time since the start' },
  example: { form: 'example "name":` `  60s level 120 -> valve open, mode opening', meaning: 'Time from the start, event if any, and all outputs of that moment, in the declared units' },
});

// The words of the new syntax that the page explains only within a form.
const syntaxNames = table({
  if: { form: 'if CONDITION: ... or X if CONDITION else Y', meaning: 'the statements below it run, or X is the value, when the condition is true' },
  elif: { form: 'elif CONDITION: ...', meaning: 'tested when the conditions of the if and elif above it are false' },
  else: { form: 'else: ... or X if CONDITION else Y', meaning: 'what runs, or the value, when no condition above or before it is true' },
  for: { form: 'for a in Alarm: ..., any(CONDITION for a in Alarm) or NAME: when CONDITION for 15s: ...', meaning: 'goes through the rows of a table from top to bottom; in a named rule, how long the condition must have been true' },
  in: { form: 'for a in Alarm or, in an edit, add in WHERE: PART', meaning: 'names the table to go through, or the block of a part' },
  and: { form: 'A and B', meaning: 'true if both are true. B is only calculated if A is true, so level != unknown and level > goal is safe' },
  or: { form: 'A or B or var NAME: TYPE or unknown = VALUE', meaning: 'true if one is true. B is only calculated if A is false. In the type of a variable, it allows unknown' },
  not: { form: 'not A', meaning: 'true if A is false' },
  return: { form: 'return', meaning: 'ends the function or rule; it gives no value' },
  start: { form: 'on start: ...', meaning: 'what the program does first; it must use go' },
  every: { form: 'every mode: ... or NAME: every TIME: ...', meaning: 'the block of rules for all modes, or a named rule that runs again and again' },
  when: { form: 'when CONDITION: ..., NAME: when CONDITION: ... or NAME: when CONDITION for TIME: ...', meaning: 'a rule with a condition. Without a name it runs as long as the condition is true, with a name once each time the condition becomes true' },
  on: { form: 'on EVENT: ..., on EVENT(NAME): ... or on start: ...', meaning: 'the rule of an event, whose value gets the name in brackets' },
  count: { form: 'output pressed(count) or var n: count or unknown = unknown', meaning: 'the type of a number without a unit' },
  chosen: { form: '# chosen: REASON', meaning: 'a comment that marks a value or decision that no requirement gives. zera assumptions lists it, and an edit that removes it names the part in chosenRemoved' },
  add: { form: 'add in WHERE after ID: PART', meaning: 'an edit that adds one or more parts' },
  set: { form: 'set in WHERE: PART', meaning: 'an edit that replaces the part with that ID' },
  after: { form: 'add in WHERE after ID: PART', meaning: 'in an edit, the part that comes before the new one. Without it, the new part comes last' },
  to: { form: 'append to ID in WHERE: ...', meaning: 'in an edit, names the function or on rule that gets the statements' },
  append: { form: 'append to ID in WHERE: ...', meaning: 'an edit that adds statements to a function or an on rule' },
  remove: { form: 'remove ID in WHERE', meaning: 'an edit that removes a part. Comment lines above the part stay' },
});

const syntaxEdits = table<Entry & { form: string }>({
  'add part': { form: 'add in WHERE after ID: PART', meaning: 'Adds one or more parts, at the end without `after`. A new list of modes makes a new block' },
  'set part': { form: 'set in WHERE: PART`, `set when 1 in WHERE: PART', meaning: 'Replaces the part with that ID, which can also stand after `set`' },
  'append to': { form: 'append to ID in WHERE: ...', meaning: 'Adds statements to a function or an `on` rule' },
  'remove part': { form: 'remove ID in WHERE', meaning: 'Removes a part' },
});

function bullets(entries: Entries<Entry & { form: string }>): string {
  return [...entries.values()].map(({ form, meaning }) => '- `' + form + '`: ' + meaning).join('\n');
}

export const syntaxPage = `As in Python: indentation, \`if elif else\`, \`x if c else y\`, \`for a in Alarm\`, \`any(... for a in Alarm)\`, \`and or not\`, \`== != < <= > >=\`, \`+ - *\`, \`abs(x)\`, \`return\`, \`#\`. Write \`# chosen: reason\` after a value or decision that no requirement gives.

${bullets(syntaxForms)}

**Edits name parts by ID**: the words a part begins with, up to its name, such as \`var level\`, \`on level\` or \`example "name"\`. Formulas, rows, named rules and \`order\` have only a name, and unnamed \`when\` rules a number that one edit keeps, \`when 1\`. The name alone is enough where it is the only one. WHERE is a table, \`every mode\` or a list of modes as written; leave out \`in WHERE\` at the top level. Several edits can go in one text; all or none are saved.

${bullets(syntaxEdits)}`;

// Names with a meaning of their own, which a program cannot use for its parts.
export const syntaxWords = new Set([...syntaxValues.keys(), ...syntaxFunctions.keys(),
  'var', 'event', 'output', 'signal', 'table', 'def', 'example', 'order', 'every', 'when', 'start',
  'if', 'elif', 'else', 'for', 'in', 'and', 'or', 'not', 'return', 'go']);

const writing = table({
  expression: {
    form: 'INTEGER, true, false, "NAME" or ["OPERATOR", expression, ...]', example: ['and', ['ge', 'slot', 2], ['not', ['eq', 'state.pending', 0]]],
    meaning: 'used in nodes, rules and reports of a stream program. Integers are u64, from 0 to 2^53-1; true and false are bool. NAME is an event value, a total, a node or state.NAME. Operands must have the listed type, and u64 and bool do not convert. Every expression reads the values from the start of the event',
  },
  id: {
    example: ['nodes.paired', 'rules.request.when', 'rules.request.set.state.pending', 'totals.requests', 'report.requests', 'step.poly'],
    meaning: 'keys on the path to a part, joined by dots: SECTION, SECTION.NAME or deeper, and BLOCK or BLOCK.NODE in a graph program. A part inside an expression has no ID. A new name uses letters, digits and _ and does not start with a digit. A total, node or table cannot have the name of an event value, b with digits or the name of another total, node or table, and a table cannot be named state. A state value can, because it is always written state.NAME. FILE:ID in the output of context is a part of another file; to change it, pass that file and the ID',
  },
  changes: {
    form: '[change, ...]',
    example: [
      ['remove', 'rules.poll'],
      ['add', 'rules.poll', { on: 'poll', when: true, set: { 'state.pending': 0 } }, 'gap'],
    ],
    meaning: 'JSON list for zera edit, applied in order and checked once at the end, so parts that need each other go in one list. If anything fails, the file is unchanged. To move a part, remove it and add it again before a sibling, as in the example. There is no rename',
  },
});

const changes = table({
  set: { form: '["set", ID, value]', meaning: 'replace a part that exists' },
  add: { form: '["add", ID, value], ["add", ID, value, SIBLING] or, for a name in state, totals or the values of a table, ["add", ID]', meaning: 'create a part that does not exist, last in its section or before SIBLING, which is a name and not an ID, such as "request"' },
  remove: { form: '["remove", ID]', meaning: 'delete a part; nothing may still use it at the end of the edit' },
});

export const commands = table<Entry & { form: string }>({
  build: { form: 'build file -o output', meaning: 'compile to a native binary; it takes the hex, log or events argument of run. For a machine or a program in the new syntax, an output that ends with .c is C source to include in another program' },
  run: { form: 'run file hex', meaning: 'run a graph program on bytes written in hex and print its u16 result; for a stream program, give a log path instead of hex to print the report; for a machine or a program in the new syntax, give a file with one TIME EVENT value... per line to print its outputs. A machine can run before scenarios cover all of it' },
  analyze: { form: 'analyze file log', meaning: 'print the report of the built-in TypeScript analyzer, with a graph program as the checksum; to test a stream program, use run' },
  check: { form: 'check file', meaning: 'check the whole program; prints nothing if it is valid. set and edit do this before saving' },
  get: { form: 'get file [id]', meaning: 'list the names in each section in order, or print one part or a whole section. In the new syntax: list the IDs, or print the text of one part' },
  find: { form: 'find file word...', example: 'zera find program.zr rx malformed', meaning: 'print the parts that match every word, as get prints them. If you do not know an ID, start here, then look at the ID with context. A word matches the name of a section or block, text inside the name of a part in any case, the exact name of a part it reads or changes, a column of a table, a field of rows, or a built-in name it uses, such as rx, b1, reset or add. A word with a dot, such as rules.crc, is looked up in the whole ID. If more than 20 parts match, only their IDs are printed; add a word to narrow them' },
  assumptions: { form: 'assumptions file [all]', meaning: 'list everything in a machine that no requirement says and the agent decided, with the reasons, for a person to approve. all also lists what comes from requirements and what is derived. In the new syntax: the marks # chosen: reason, and the modes that ignore each event' },
  context: { form: 'context file id...', meaning: 'print one part with what it uses, what uses it, which rules run before and after it and what its built-in names mean. In the new syntax also the range of every variable, the value of every fixed formula and the modes that ignore an event. There it also takes several IDs, and a name that several parts have stands for all of them: parts then holds the parts, whose uses and indirect are only IDs, and used describes each part they use once' },
  set: { form: 'set file id value', example: `zera set program.zr nodes.exception '["ge","b1",128]'`, meaning: 'replace one part; the value is JSON, so quote it for the shell, and a name is \'"NAME"\'. Prints nothing if it succeeds. In the new syntax use edit' },
  edit: { form: 'edit file changes|-', example: `zera edit program.zr '[["add","state.lastSlot"],["add","rules.request.set.state.lastSlot","slot"]]'`, meaning: 'apply a JSON list of changes, or read it from stdin with -. Prints nothing if it succeeds. In the new syntax the changes are text, as in zera help syntax, and it prints what changed, also in the behavior of the program: see zera help "edit result". That takes some seconds, so {"saved": FILE} comes on stderr as soon as the file is saved' },
  help: { form: 'help [name...]', meaning: 'list every name, or explain one or more; the name of a kind, such as "rule field", explains everything in it. help syntax prints the whole new syntax on one page' },
});

const contextFields = table({
  parts: { meaning: 'in the new syntax: the parts, if there are several' },
  used: { meaning: 'in the new syntax: definitions of what these parts use, each once' },
  uses: { meaning: 'definitions of the parts it refers to directly; only their IDs if there are several parts' },
  indirect: { meaning: 'definitions reached through the nodes, settings and types in uses and the conditions in before. In a machine also the types of the state values, event values, outputs and functions in uses, which give their ranges and units' },
  setBy: { meaning: 'on a state value that is read: the other rule parts that change it' },
  before: { meaning: 'rules that check the same event earlier, in order; one without continue ends the event if it matches' },
  after: { meaning: 'rules that check the same event later' },
  usedBy: { meaning: 'IDs of the parts that read or change it directly' },
  affects: { meaning: 'IDs of rule parts, report fields and main.result reached from usedBy through nodes, totals, table values, and the functions, settings and types of a machine, across files; it stops at state and at the when of a rule or the key of a table update' },
  terms: { meaning: 'meaning of the built-in names in the output' },
  source: { meaning: 'in the new syntax: the text of the part. Rules, blocks and examples that the part uses are listed without it' },
  range: { meaning: 'in the new syntax: what a variable can hold between two rules, for each mode if that differs' },
  value: { meaning: 'in the new syntax: the value of a formula that never changes' },
  ignoredIn: { meaning: 'in the new syntax: the modes in which an event does nothing' },
  unread: { meaning: 'files that could not be read or checked and directories that could not be listed (. is the directory of the queried file), so parts that use this one may be missing' },
});

const editResult = table({
  changed: { meaning: 'IDs of the parts that are new or have another text' },
  removed: { meaning: 'IDs of the parts that are gone, with the numbers from before the edit' },
  renumbered: { meaning: 'the old and the new ID of every unnamed rule that only got another number' },
  affects: { meaning: 'IDs of the other parts whose behavior can follow from the change' },
  chosenRemoved: { meaning: 'the parts that lost a # chosen mark' },
  values: { meaning: 'the old and the new value of every formula that never changes while the program runs' },
  compared: { meaning: 'how many inputs both programs were run on after the edit, and in how many modes' },
  differs: { meaning: 'situations in which the program before the edit sends something else than the new one, one for each kind of difference' },
  does: { meaning: 'other situations that show what the changed code does. Both programs send the same there' },
  situation: {
    form: 'MODE TIME (INPUTS): OUTPUTS or MODE TIME (INPUTS): OLD -> NEW',
    example: 'idle 60s (1s level 95, 2s valve_closed [idle], 3s pause 1, 63s [opening]): valve open, mode opening -> nothing, 63s valve open, mode opening',
    meaning: 'one line of differs or does. MODE is the mode just before TIME. INPUTS are all events since the start at 0s, with the time of each. [idle] tells that the mode changed to idle then. If it changes at TIME and the program sends its mode, only the outputs have it. "level 200 every 60s from 120s until 600s" is the event again and again. Then come all outputs of that moment, or the word nothing, or "stops with an error" if the rules run without an end, and with -> those of the old and of the new program. Each time after NEW is a later moment and what the new program sends then. "5 times (a, b)" is a and b five times in turn, and "5 more outputs" stands for outputs that are left out there. An event that the edit removed still comes in the inputs, where the new program only waits. Outputs at other moments are left out, so an example made of the line needs them too',
  },
  differsNotShown: { meaning: 'comes instead of differs: in so many situations the program before the edit sends something else, but running up to them takes too much work to show even one, as with a long time next to a rule with a short time. The behavior did change' },
  unchecked: { meaning: 'changed lines for which no situation was found that shows what they do. After | is what was made wrong in the line without a visible difference, another type or declaration if only that changed and no situation shows it, removed for a rule that is gone and never ran in a line of differs, another value for some changed constants if the whole edit shows no difference, never sent if no situation has a new event, and (not tried) if the work ran out before: the edit is big, a rule runs again after a short time, or the program is slow to compile. Some things are never tried: the values that an event no longer takes, another value of a constant that is not a number, and a place in order next to an independent rule, such as a lamp that always blinks. If the list gets too long, its last item tells how many lines are missing. Check these yourself' },
  notShown: { meaning: 'the number of situations that were left out, because the answer would get too long or the work for them ran out, as with a long time next to a rule with a short time' },
  notCompared: { meaning: 'why the behavior was not compared. The edit is saved all the same' },
});

const groups: Record<string, Entries<Entry>> = {
  command: commands, writing, change: changes,
  'stream program': streamParts, 'rule field': ruleFields, 'table field': tableFields,
  event: events, 'event value': eventValues, action: actions, operator: operators, 'report operator': reportOperators,
  'graph program': graphParts, instruction: instructions, 'graph value': graphValues,
  'machine program': machineParts, 'mode field': modeFields, 'machine operator': machineOperators,
  'context field': contextFields, 'edit result': editResult,
  'syntax form': syntaxForms, 'syntax word': syntaxNames, 'syntax sign': syntaxSigns, 'syntax edit': syntaxEdits, 'syntax value': syntaxValues, 'syntax function': syntaxFunctions, 'syntax unit': syntaxUnits,
};

export function help(...names: string[]) {
  if (!names.length) {
    return {
      usage: Object.fromEntries([...commands].map(([key, { form }]) => [key, 'zera ' + form])),
      errors: 'a failed command prints {"error": reason} to stderr; an error while a stream program runs is plain text. Both exit with code 2',
      names: Object.fromEntries(Object.entries(groups).map(([group, entries]) => [group, [...entries.keys()]])),
    };
  }
  const unknown: string[] = [];
  const explained = names.map(name => {
    if (Object.hasOwn(groups, name)) {
      // A kind can also be a word of the new syntax, as event is.
      const part = syntaxForms.get(name + ' part');
      return {
        kind: name, names: Object.fromEntries([...groups[name]].map(([key, entry]) => [key, describe(entry)])),
        ...(part ? { meanings: [{ kind: 'syntax form', ...describe(part) }] } : {}),
      };
    }
    const key = eventValue(name) ?? name;
    const meanings = Object.entries(groups).flatMap(([kind, entries]) => {
      const entry = entries.get(key);
      return entry ? [{ kind, ...describe(entry) }] : [];
    });
    if (!meanings.length) unknown.push(name);
    return { name: key, meanings };
  });
  if (unknown.length) throw Error('Unknown name: ' + unknown.join(', ') + '. zera help lists every name');
  return names.length === 1 ? explained[0] : explained;
}

function describe({ meaning, type, form, example }: Entry) {
  // The page puts some forms side by side, each in its own marks.
  return { type, form: form?.replaceAll('`', ''), meaning, example };
}
