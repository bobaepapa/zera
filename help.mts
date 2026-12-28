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
  build: { form: 'build file -o output', meaning: 'compile to a native binary; it takes the hex, log or events argument of run. For a machine, an output that ends with .c is C source to include in another program' },
  run: { form: 'run file hex', meaning: 'run a graph program on bytes written in hex and print its u16 result; for a stream program, give a log path instead of hex to print the report; for a machine, give a file with one TIME EVENT value... per line to print its outputs. A machine can run before scenarios cover all of it' },
  analyze: { form: 'analyze file log', meaning: 'print the report of the built-in TypeScript analyzer, with a graph program as the checksum; to test a stream program, use run' },
  check: { form: 'check file', meaning: 'check the whole program; prints nothing if it is valid. set and edit do this before saving' },
  get: { form: 'get file [id]', meaning: 'list the names in each section in order, or print one part or a whole section' },
  find: { form: 'find file word...', example: 'zera find program.zr rx malformed', meaning: 'print the parts that match every word, as get prints them. If you do not know an ID, start here, then look at the ID with context. A word matches the name of a section or block, text inside the name of a part in any case, the exact name of a part it reads or changes, a column of a table, a field of rows, or a built-in name it uses, such as rx, b1, reset or add. A word with a dot, such as rules.crc, is looked up in the whole ID. If more than 20 parts match, only their IDs are printed; add a word to narrow them' },
  assumptions: { form: 'assumptions file [all]', meaning: 'list everything in a machine that no requirement says and the agent decided, with the reasons, for a person to approve. all also lists what comes from requirements and what is derived' },
  context: { form: 'context file id', meaning: 'print one part with what it uses, what uses it, which rules run before and after it and what its built-in names mean' },
  set: { form: 'set file id value', example: `zera set program.zr nodes.exception '["ge","b1",128]'`, meaning: 'replace one part; the value is JSON, so quote it for the shell, and a name is \'"NAME"\'. Prints nothing if it succeeds' },
  edit: { form: 'edit file changes|-', example: `zera edit program.zr '[["add","state.lastSlot"],["add","rules.request.set.state.lastSlot","slot"]]'`, meaning: 'apply a JSON list of changes, or read it from stdin with -. Prints nothing if it succeeds' },
  help: { form: 'help [name...]', meaning: 'list every name, or explain one or more; the name of a kind, such as "rule field", explains everything in it' },
});

const contextFields = table({
  uses: { meaning: 'definitions of the parts it refers to directly' },
  indirect: { meaning: 'definitions reached through the nodes, settings and types in uses and the conditions in before. In a machine also the types of the state values, event values, outputs and functions in uses, which give their ranges and units' },
  setBy: { meaning: 'on a state value that is read: the other rule parts that change it' },
  before: { meaning: 'rules that check the same event earlier, in order; one without continue ends the event if it matches' },
  after: { meaning: 'rules that check the same event later' },
  usedBy: { meaning: 'IDs of the parts that read or change it directly' },
  affects: { meaning: 'IDs of rule parts, report fields and main.result reached from usedBy through nodes, totals, table values, and the functions, settings and types of a machine, across files; it stops at state and at the when of a rule or the key of a table update' },
  terms: { meaning: 'meaning of the built-in names in the output' },
  unread: { meaning: 'files that could not be read or checked and directories that could not be listed (. is the directory of the queried file), so parts that use this one may be missing' },
});

const groups: Record<string, Entries<Entry>> = {
  command: commands, writing, change: changes,
  'stream program': streamParts, 'rule field': ruleFields, 'table field': tableFields,
  event: events, 'event value': eventValues, action: actions, operator: operators, 'report operator': reportOperators,
  'graph program': graphParts, instruction: instructions, 'graph value': graphValues,
  'machine program': machineParts, 'mode field': modeFields, 'machine operator': machineOperators,
  'context field': contextFields,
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
      return { kind: name, names: Object.fromEntries([...groups[name]].map(([key, entry]) => [key, describe(entry)])) };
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
  return { type, form, meaning, example };
}
