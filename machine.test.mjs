import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { help, machineOperators } from './help.mts';
import { compileMachine, Problems } from './machine.mts';
import { buildMachine } from './native.mts';

const source = readFileSync(new URL('rtu.zr', import.meta.url), 'utf8');

function zera(...args) {
  return spawnSync('./zera', args, { cwd: import.meta.dirname, encoding: 'utf8' });
}

function directory(t) {
  const dir = mkdtempSync(join(tmpdir(), 'zera-machine-'));
  t.after(() => rmSync(dir, { recursive: true }));
  return dir;
}

function problems(program) {
  try {
    compileMachine(program);
    return [];
  } catch (error) {
    if (!(error instanceof Problems)) throw error;
    return error.problems;
  }
}

function broken(change) {
  const program = JSON.parse(source);
  change(program);
  return problems(program);
}

function rejects(id, pattern, change) {
  const found = broken(change);
  assert.ok(found.some(item => item.id === id && pattern.test(item.problem)), id + ' ' + JSON.stringify(found));
}

// Gives every number and range in a program a name, so that tests can write them in place.
function named(program) {
  const settings = {};
  const types = {};
  const longest = 2 ** 52;
  const origin = time => ({ unit: time ? 'ms' : 'none', assumed: 'test' });
  function type(range) {
    const name = 'type_' + range.join('_').replaceAll('-', 'm');
    types[name] = { range, ...origin(range[1] === longest) };
    return name;
  }
  function walk(value, time = false) {
    if (Array.isArray(value)) return value.length === 2 && value.every(Number.isInteger) ? type(value) : value.map(item => walk(item));
    if (Number.isInteger(value) && value !== 0 && value !== 1) {
      const name = 'number_' + String(value).replace('-', 'm');
      settings[name] = { value, ...origin(time || value === longest) };
      return name;
    }
    if (typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key === 'examples' ? item
      : ['ignore', 'forever'].includes(key) && typeof item === 'string' ? { assumed: item } : walk(item, key === 'ms')]));
  }
  const result = { requirements: {}, ...program, settings, types };
  for (const [name, value] of Object.entries(program.types ?? {})) types[name] = { range: value, ...origin(value[1] === longest) };
  for (const name of ['state', 'events', 'outputs', 'functions', 'handlers', 'modes']) if (program[name]) result[name] = walk(program[name]);
  return result;
}

// One event evaluates `value` with a in -9..1000 and b in 0..40.
function calculator(value, type, steps) {
  return named({
    machine: 'calc', events: { e: { a: [-9, 1000], b: [0, 40] } }, outputs: { r: { v: type } },
    state: { list: { type: [0, 40], start: 3, size: 41 } }, first: 'on',
    functions: { peek: { in: { from: [0, 40] }, out: [0, 41], is: ['add', ['at', 'list', 'from'], 1] } },
    modes: { on: { wait: { forever: 'test' }, on: { e: { all: { set: { list: ['each', 'k', ['if', ['eq', 'k', 'b'], 'b', ['at', 'list', 'k']]] }, emit: [['r', value], ['r', ['call', 'peek', 'b']]], go: 'stay' } } } } },
    scenarios: { all: { assumed: 'test', steps, expect: [] } },
  });
}

function random(seed) {
  return limit => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 2 ** 32 * limit);
  };
}

function native(t, machine, steps, name = 'program') {
  const binary = join(directory(t), name);
  buildMachine('rtu.zr', binary, machine);
  const { outputs, input } = machine.simulate(steps);
  const result = spawnSync(binary, { input, encoding: 'utf8', maxBuffer: 2 ** 28 });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, outputs.map(row => row.join(' ') + '\n').join(''));
  return outputs;
}

test('the RTU example passes every check and builds without warnings', t => {
  const binary = join(directory(t), 'rtu');
  const result = zera('build', 'rtu.zr', '-o', binary);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  const run = spawnSync(binary, { input: '5 request 1 16\n1000\n', encoding: 'utf8' });
  assert.equal(run.stdout, [5, 205, 405].map(time => time + ' send 1 3 0 16 0 1 133 207\n').join('') + '605 failed 1 16 timeout\n');
  for (const input of ['0 byte 256\n', '0 byte\n', '0 other 1\n', '5\n4\n', 'x byte 1\n', '0 byte 1x\n', '0 byte 99999999999999999999\n']) {
    const bad = spawnSync(binary, { input, encoding: 'utf8' });
    assert.equal(bad.status, 2, input);
    assert.match(bad.stderr, /^line \d: invalid time, event or value\n$/);
  }
});

test('the native RTU program agrees with the checker on random events', t => {
  const pick = random(1);
  const machine = compileMachine(JSON.parse(source));
  const reply = [1, 3, 2, 8, 253, 126, 5];
  const steps = [];
  let time = 0;
  for (let i = 0; i < 20000; i++) {
    time += pick(8) ? pick(3) : pick(300);
    if (pick(12) === 0) steps.push([time, 'request', 1 + pick(2), 16]);
    else if (pick(3) === 0) steps.push(...reply.map(byte => [time, 'byte', pick(40) ? byte : pick(256)]));
    else if (pick(4) === 0) steps.push([time]);
    else steps.push([time, 'byte', pick(256)]);
  }
  const names = new Set(native(t, machine, steps).map(row => row[1]));
  assert.deepEqual([...names].sort(), ['busy', 'failed', 'register', 'send']);
});

test('inferred ranges hold and native arithmetic agrees on random expressions', t => {
  const pick = random(7);
  const two = ['add', 'sub', 'mul', 'div', 'mod', 'min', 'max', 'band', 'bor', 'xor', 'shl', 'shr'];
  let loops = 0;
  function bool(depth) {
    const kind = pick(6);
    if (depth > 0 && kind === 0) return ['not', bool(depth - 1)];
    if (depth > 0 && kind === 1) return [['and', 'or'][pick(2)], bool(depth - 1), bool(depth - 1)];
    return [['eq', 'lt', 'le'][pick(3)], integer(depth - 1), integer(depth - 1)];
  }
  function integer(depth, names = ['a', 'b']) {
    const kind = pick(23);
    if (depth <= 0 || kind < 3) return pick(3) ? names[pick(names.length)] : pick(50) - 5;
    if (kind < 6) return ['if', bool(depth - 1), integer(depth - 1, names), integer(depth - 1, names)];
    if (kind === 6) return ['at', 'list', integer(depth - 1, names)];
    if (kind === 7) {
      const [index, sum] = ['i' + loops, 's' + loops++];
      return ['loop', index, 1 + pick(6), sum, [0, 999], integer(depth - 1, names), ['mod', ['add', 1000, integer(depth - 1, [...names, index, sum])], 1000]];
    }
    if (kind === 8) return ['call', 'peek', ['mod', ['max', 0, integer(depth - 1, names)], 41]];
    if (kind < 11) {
      const name = 'l' + loops++;
      return ['let', name, integer(depth - 1, names), integer(depth - 1, [...names, name, name])];
    }
    return [two[pick(two.length)], integer(depth - 1, names), integer(depth - 1, names)];
  }
  const steps = Array.from({ length: 200 }, (_, i) => [i, 'e', pick(3) ? pick(1010) - 9 : pick(60) - 9, pick(41)]);
  const machines = [];
  const seen = new Set();
  for (let i = 0; i < 60000 && machines.length < 150; i++) {
    const value = integer(4);
    if (!Array.isArray(value)) continue;
    // An impossible output type makes the compiler name the inferred range.
    const range = problems(calculator(value, [-(2 ** 53) + 1, -(2 ** 53) + 1], steps)).map(({ problem }) => problem.match(/ can be (-?\d+)\.\.(-?\d+), but r\.v/)).find(Boolean);
    if (!range) continue;
    const type = [Number(range[1]), Number(range[2])];
    const program = calculator(value, type, steps);
    const got = problems(program).find(({ problem }) => problem.startsWith('expected [], got '));
    if (!got) continue;
    program.scenarios.all.expect = JSON.parse(got.problem.slice('expected [], got '.length));
    if (problems(program).length) continue;
    for (const [, , result] of program.scenarios.all.expect.filter((_, i) => i % 2 === 0)) {
      assert.ok(result >= type[0] && result <= type[1], JSON.stringify({ value, type, result }));
    }
    for (const op of JSON.stringify(value).match(/[a-z]{2,}/g) ?? []) seen.add(op);
    machines.push(compileMachine(program));
  }
  assert.equal(machines.length, 150);
  for (const op of [...two, 'if', 'at', 'loop', 'let', 'call', 'eq', 'lt', 'le', 'not', 'and', 'or']) assert.ok(seen.has(op), op);
  // One binary for all programs, because starting clang for each would take minutes.
  const dir = directory(t);
  const bodies = machines.map(({ code, driver }, i) => (code + driver.replace('#include "machine.h"', '')
    .replaceAll('names_bool', 'names_' + i).replaceAll(/\b(machine|start|handle)\b(?=[;(,])/g, '$1_' + i)
    .replace(/int main.*$/s, '')).replaceAll('calc_', 'calc' + i + '_'));
  const file = join(dir, 'all.c');
  writeFileSync(file, bodies.map((body, i) => i ? body : body.replace('#include <stdint.h>', '#include <stdint.h>\n#include "machine.h"')).join('\n') +
    '\nint main(int argc, char **argv) {\n  static char line[1024];\n  static char *words[64];\n  int which = atoi(argv[1]);\n  (void)argc;\n  switch (which) {\n' +
    machines.map((_, i) => `case ${i}: return run_lines(1, argv, start_${i}, handle_${i}, line, sizeof line, words, 64);`).join('\n') + '\n  }\n  return 3;\n}\n');
  const binary = join(dir, 'all');
  const built = spawnSync('clang', ['-O1', '-fsanitize=undefined,address', '-fno-sanitize-recover=all', '-I', import.meta.dirname, file, '-o', binary], { encoding: 'utf8' });
  assert.equal(built.status, 0, built.stderr);
  for (const [i, { scenarios: [{ input, output }] }] of machines.entries()) {
    const result = spawnSync(binary, [String(i)], { input, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, output);
  }
});

test('leaving something out is an error', () => {
  rejects('modes.waiting.on.request', /^missing: /, program => { delete program.modes.waiting.on.request; });
  rejects('modes.waiting.wait', /^missing: ms, then$/, program => { program.modes.waiting.wait = {}; });
  rejects('modes.idle', /^missing: wait$/, program => { delete program.modes.idle.wait; });
  rejects('modes.idle.on.byte.ignore', /assumed: the reason/, program => { program.modes.idle.on.byte.ignore = { assumed: ' ' }; });
  rejects('modes.idle.on.byte.ignore', /say where this comes from/, program => { program.modes.idle.on.byte.ignore = 'late bytes'; });
  rejects('modes.idle.wait.forever', /say where this comes from/, program => { program.modes.idle.wait.forever = {}; });
  rejects('modes.idle.wait.forever', /name of a requirement/, program => { program.modes.idle.wait.forever = { from: 'requirements.none' }; });
  rejects('modes.waiting.on.byte.store', /^missing: go$/, program => { delete program.modes.waiting.on.byte.store.go; });
  rejects('modes.waiting.on.byte.store', /last case must have no if/, program => { program.modes.waiting.on.byte.store.if = true; });
  rejects('modes.waiting.on.byte.value', /^missing: if$/, program => { delete program.modes.waiting.on.byte.value.if; });
  rejects('modes.waiting.wait.then.giveUp.go', /timeout must go to a mode/, program => { program.modes.waiting.wait.then.giveUp.go = 'stay'; });
  rejects('state.unit', /^missing: start$/, program => { delete program.state.unit.start; });
  rejects('functions.crcStep', /^missing: examples$/, program => { delete program.functions.crcStep.examples; });
  rejects('functions.crcStep', /examples/, program => { program.functions.crcStep.examples = []; });
  rejects('requirements.read', /nonempty sentence, got \["a"\]$/, program => { program.requirements.read = ['a']; });
  rejects('machine', /^missing: requirements$/, program => { delete program.requirements; });
});

test('a number without a name, unit or origin is an error', () => {
  const retry = 'modes.waiting.wait.then.retry';
  rejects(retry + '.if', /^3 needs a name/, program => { program.modes.waiting.wait.then.retry.if[2] = 3; });
  rejects(retry + '.set.tries', /^-2 needs a name/, program => { program.modes.waiting.wait.then.retry.set.tries = ['sub', 'tries', -2]; });
  rejects('modes.waiting.wait.ms', /expected the name of a setting.*got 200/, program => { program.modes.waiting.wait.ms = 200; });
  rejects('modes.waiting.wait.ms', /expected the name of a setting.*got 1/, program => { program.modes.waiting.wait.ms = 1; });
  rejects('modes.waiting.wait.ms', /has the unit "times", not "ms"/, program => { program.modes.waiting.wait.ms = 'maxTries'; });
  rejects('modes.waiting.wait.ms', /replyTimeout must be 1\.\.2147483648/, program => { program.settings.replyTimeout.value = 0; });
  rejects('state.reply', /^7 needs a name/, program => { program.state.reply.size = 7; });
  rejects('state.crc', /^65535 needs a name/, program => { program.state.crc.start = 65535; });
  rejects('functions.crcStep.is', /^8 needs a name/, program => { program.functions.crcStep.is[2] = 8; });
  rejects('state.length', /unknown type: \[0,7\]/, program => { program.state.length.type = [0, 7]; });
  rejects('types.byte', /expected \{"range"/, program => { program.types.byte = [0, 255]; });
  rejects('types.byte', /^missing: unit$/, program => { delete program.types.byte.unit; });
  rejects('types.byte', /say where this comes from/, program => { delete program.types.byte.from; });
  rejects('settings.maxTries', /^missing: unit$/, program => { delete program.settings.maxTries.unit; });
  rejects('settings.maxTries', /say where this comes from/, program => { delete program.settings.maxTries.assumed; });
  rejects('settings.maxTries', /say where this comes from/, program => { program.settings.maxTries.from = 'requirements.silent'; });
  rejects('settings.maxTries', /assumed: the reason must be/, program => { program.settings.maxTries.assumed = ''; });
  rejects('settings.byteBits', /with the name of a requirement, got "requirements\.none"/, program => { program.settings.byteBits.from = 'requirements.none'; });
  rejects('settings.byteBits', /with the name of a requirement, got "protocol"/, program => { program.settings.byteBits.from = 'protocol'; });
  rejects('scenarios.read', /say where this comes from/, program => { delete program.scenarios.read.from; });
  rejects('requirements.busy', /no scenario comes from/, program => { program.scenarios.busy = { ...program.scenarios.busy, from: 'requirements.read' }; });
  rejects('settings.spare', /unused setting/, program => { program.settings.spare = { value: 5, unit: 'none', assumed: 'test' }; });
  rejects('state.maxTries', /also the name of a setting/, program => { program.state.maxTries = { type: 'byte', start: 0 }; });
  rejects('events.byte', /byteBits is also the name of a setting/, program => { program.events.byte = { byteBits: 'byte' }; });
  // Both numbers are reported, although they are in one expression.
  const both = broken(program => { program.modes.waiting.on.byte.value.if.push(['lt', ['at', 'reply', 2], 9]); });
  assert.deepEqual(both.filter(({ id }) => id === 'modes.waiting.on.byte.value.if').map(({ problem }) => problem.split(' ')[0]).sort(), ['2', '9']);
});

test('assumptions lists what no requirement says', t => {
  const file = join(directory(t), 'rtu.zr');
  const program = JSON.parse(source);
  delete program.scenarios.busy.from;
  program.scenarios.busy.assumed = 'nobody said what a second request does';
  program.requirements = Object.fromEntries(Object.entries(program.requirements).filter(([name]) => name !== 'busy'));
  program.types.tries = { range: [1, 'maxTries'], unit: 'times', assumed: 'counts from the first try' };
  program.modes.idle.on.byte.ignore = { assumed: 'nobody said what a late byte does' };
  writeFileSync(file, JSON.stringify(program));
  const result = zera('assumptions', file);
  assert.equal(result.status, 0, result.stderr);
  const { count, assumptions } = JSON.parse(result.stdout);
  assert.equal(count, 6);
  assert.deepEqual(assumptions.map(({ id }) => id), ['settings.replyTimeout', 'settings.maxTries', 'types.tries', 'modes.idle.wait.forever', 'modes.idle.on.byte.ignore', 'scenarios.busy']);
  assert.deepEqual(assumptions[2], { id: 'types.tries', range: [1, 3], unit: 'times', assumed: 'counts from the first try' });
  const { origins } = JSON.parse(zera('assumptions', file, 'all').stdout);
  assert.deepEqual(origins.find(({ id }) => id === 'settings.byteMask'), { id: 'settings.byteMask', value: 255, unit: 'none', derived: ['sub', ['shl', 1, 'byteBits'], 1] });
  assert.ok(origins.some(({ id, from }) => id === 'scenarios.read' && from === 'requirements.read'));
  assert.match(zera('assumptions', file, 'some').stderr, /Expected all/);
  assert.match(zera('assumptions', 'crc16.zr').stderr, /takes a machine/);
});

test('a derived number is calculated, not chosen', t => {
  const mask = (derived, more = {}) => program => { program.settings.byteMask = { derived, unit: 'none', ...more }; };
  assert.deepEqual(broken(mask(['sub', ['shl', 1, 'byteBits'], 1])), []);
  // The order of the settings does not matter.
  assert.deepEqual(broken(program => {
    const { byteBits, ...rest } = program.settings;
    program.settings = { ...rest, half: { derived: ['div', 'byteBits', ['add', 1, 1]], unit: 'bits' }, byteBits };
    program.settings.byteMask.derived = ['sub', ['shl', 1, ['add', 'half', 'half']], 1];
  }), []);
  rejects('settings.byteMask', /must read a setting/, mask(['add', 1, 1]));
  rejects('settings.byteMask', /must read a setting/, mask(1));
  rejects('settings.byteMask', /^255 needs a name/, mask(['max', 'byteBits', 255]));
  rejects('settings.byteMask', /expected a calculation/, mask(['if', true, 'byteBits', 1]));
  rejects('settings.byteMask', /name of a setting, got "none"/, mask(['add', 'none', 1]));
  rejects('settings.byteMask', /53-bit integer limit/, mask(['mul', ['as', 'none', 'maxTime'], ['as', 'none', 'byteBits']]));
  rejects('settings.byteMask', /divisor can be less than 1/, mask(['div', 'byteBits', 0]));
  rejects('settings.byteMask', /derived from itself/, mask(['add', 'byteMask', 1]));
  rejects('settings.byteMask', /unknown field: assumed/, mask('byteBits', { assumed: 'x' }));
  rejects('settings.byteMask', /derived from itself/, program => {
    program.settings.byteBits = { derived: 'byteMask', unit: 'bits' };
    program.settings.byteMask = { derived: 'byteBits', unit: 'none' };
  });
  rejects('types.tries', /a limit must read a setting/, program => { program.types.tries.derived = [1, 1]; });
  rejects('types.tries', /^9 needs a name/, program => { program.types.tries.derived = [1, ['add', 'maxTries', 9]]; });
  rejects('types.tries', /lower limit is above/, program => { program.types.tries.derived = ['maxTries', 1]; });
  // The result follows its source: with 4 tries the range grows, and only the scenarios disagree.
  assert.ok(broken(program => { program.settings.maxTries.value = 4; }).every(({ id }) => id.startsWith('scenarios.')));
  const context = JSON.parse(zera('context', 'rtu.zr', 'settings.byteMask').stdout);
  assert.equal(context.result, 255);
  assert.deepEqual(context.uses.map(({ id }) => id), ['settings.byteBits']);
  assert.ok(context.terms.shl);
  const file = join(directory(t), 'rtu.zr');
  const program = JSON.parse(source);
  program.settings.tick = { value: 100, unit: 'ms', assumed: 'test' };
  program.settings.replyTimeout = { derived: ['add', 'tick', 'tick'], unit: 'ms' };
  writeFileSync(file, JSON.stringify(program));
  const tick = JSON.parse(zera('context', file, 'settings.tick').stdout);
  assert.deepEqual([tick.usedBy, tick.affects], [['settings.replyTimeout'], ['modes.waiting.wait.ms']]);
  const { example, form, meaning } = help('derived').meanings[0];
  assert.ok(example && form);
  for (const op of ['add', 'sub', 'mul', 'div', 'mod', 'min', 'max', 'band', 'bor', 'xor', 'shl', 'shr']) {
    assert.ok(meaning.includes(op), op);
    assert.doesNotMatch(JSON.stringify(broken(mask([op, 'byteBits', 1]))), /expected a calculation/, op);
  }
  const late = named(timers);
  late.settings.number_4503599627370496 = { derived: 'maxTime', unit: 'ms' };
  assert.deepEqual(compileMachine(late, true).simulate([[0, 'arm', 1, 5], [9]]).outputs, [[5, 'ring', false, true, false, false, 0]]);
});

// One event emits `value` to an output with the unit `unit`, or a bool without one.
function measured(value, unit, change = () => {}) {
  const number = (value, unit) => ({ value, unit, assumed: 'test' });
  const type = (range, unit) => ({ range, unit, assumed: 'test' });
  const program = {
    machine: 'meter', requirements: {},
    settings: {
      mvPerStep: number(100, 'mV per 0.1 V'), stepsPerVolt: number(10, '0.1 V per V'), rawPerVolt: number(3, 'none per V'),
      five: number(5, 'V'), four: number(4, 'none'), bits: number(3, 'bits'), second: number(1000, 'ms'), cells: number(2, 'cells'),
    },
    types: {
      tenths: type([0, 1000], '0.1 V'), volts: type([0, 100], 'V'), volts2: type([1, 100], 'V'), amps: type([1, 100], 'A'), raws: type([0, 1000], 'none'),
      positive: type([1, 100], 'none'), times: type([0, 1000], 'ms'), rates: type([1, 100], 'V per s'), out: type([-(2 ** 53) + 1, 2 ** 53 - 1], unit ?? 'none'),
    },
    state: { cell: { type: 'tenths', start: 0, size: 'cells' } }, first: 'on',
    events: { e: { tenth: 'tenths', volt: 'volts', volt2: 'volts2', amp: 'amps', raw: 'raws', some: 'positive', time: 'times', rate: 'rates', flag: 'bool' } },
    outputs: { r: { v: unit === undefined ? 'bool' : 'out' } },
    functions: { same: { in: { x: 'tenths' }, out: 'tenths', is: 'x', examples: [[[1], 1]] } },
    modes: { on: { wait: { forever: { assumed: 'test' } }, on: { e: { all: { emit: [['r', value]], go: 'stay' } } } } },
    scenarios: {},
  };
  change(program);
  if (unit === undefined) delete program.types.out;
  // Every part is used here, so that a test can leave out any of them. 0 fits every unit.
  const parts = [...Object.keys(program.settings), ...Object.keys(program.state).map(name => program.state[name].size ? ['at', name, 0] : name), ['call', 'same', 0]];
  program.events.keep = {};
  program.outputs.kept = { v: 'bool' };
  program.modes.on.on.keep = { all: { emit: parts.map(part => ['kept', ['eq', part, 0]]), go: 'stay' } };
  return program;
}

function accepts(value, unit, change) {
  try {
    return compileMachine(measured(value, unit, change), true);
  } catch (error) {
    assert.fail(JSON.stringify([value, unit, error.problems ?? String(error)]));
  }
}

function refuses(value, unit, pattern, change, id = 'modes.on.on.e.all.emit') {
  const found = problems(measured(value, unit, change));
  assert.ok(found.some(item => item.id === id && pattern.test(item.problem)), JSON.stringify([value, unit, id, found]));
}

test('operators compare and combine units', () => {
  for (const op of ['add', 'sub', 'min', 'max', 'mod', 'band', 'bor', 'xor']) {
    accepts([op, 'volt', 'volt2'], 'V');
    accepts([op, 'volt', 1], 'V');
    refuses([op, 'volt', 'volt2'], 'none', /"V".*"none"/);
    refuses([op, 'tenth', 'volt2'], '0.1 V', new RegExp('^' + op + ' needs one unit, but "tenth" has "0\\.1 V" and "volt2" has "V"; convert with mul and a setting in "V per 0\\.1 V"'));
    refuses([op, 'raw', 'volt2'], 'V', /"none".*"V"; if the value with "none" is in "V", write \["as", "V", value\]$/);
    refuses([op, 'volt2', 'raw'], 'V', /"V".*"none"; if the value with "none" is in "V", write \["as", "V", value\]$/);
  }
  for (const op of ['eq', 'lt', 'le']) {
    accepts([op, 'volt', 'five']);
    accepts([op, 'volt', 1]);
    refuses([op, 'tenth', 'volt'], undefined, new RegExp('^' + op + ' needs one unit.*"0\\.1 V".*"V"'));
  }
  accepts(['eq', 'flag', true]);
  accepts(['if', 'flag', 'volt', 'five'], 'V');
  accepts(['if', 'flag', 0, 'volt'], 'V');
  refuses(['if', 'flag', 'tenth', 'volt'], 'V', /^if needs one unit.*"0\.1 V".*"V"/);

  accepts(['mul', 'volt', 'four'], 'V');
  accepts(['mul', 'raw', 'volt'], 'V');
  accepts(['mul', 1, 'volt'], 'V');
  accepts(['mul', 'raw', 'four'], 'none');
  accepts(['mul', 'tenth', 'mvPerStep'], 'mV');
  accepts(['mul', 'mvPerStep', 'tenth'], 'mV');
  accepts(['mul', 'volt', 'rawPerVolt'], 'none');
  accepts(['mul', 'raw', 'mvPerStep'], 'mV per 0.1 V');
  refuses(['mul', 'volt', 'amp'], 'none', /^mul needs .*"V".*"A"; take units off/);
  refuses(['mul', 'volt', 'volt'], 'V', /^mul needs /);
  refuses(['mul', 'volt', 'mvPerStep'], 'mV', /^mul needs .*"V".*"mV per 0\.1 V"/);
  refuses(['mul', 'raw', 1], 'V', /"none".*"V"/);
  accepts(['as', 'W', ['mul', ['as', 'none', 'volt'], ['as', 'none', 'amp']]], 'W');

  accepts(['div', 'volt', 'four'], 'V');
  accepts(['div', 'volt', 1], 'V');
  accepts(['div', 'volt', 'five'], 'none');
  accepts(['div', ['mul', 'tenth', 'mvPerStep'], 'mvPerStep'], '0.1 V');
  accepts(['div', 'raw', 'rawPerVolt'], 'V');
  accepts(['div', 'volt', 'amp'], 'V per A');
  refuses(['div', 'volt', 'amp'], 'V', /"V per A".*"V"/);
  refuses(['div', 'raw', 'amp'], 'none', /^div has no unit.*"none".*"A"/);
  refuses(['div', 1, 'amp'], 'none', /^div has no unit/);
  refuses(['div', 'rate', 'amp'], 'none', /^div has no unit.*"V per s".*"A"/);
  refuses(['div', 'amp', 'rate'], 'none', /^div has no unit/);

  for (const op of ['shl', 'shr']) {
    accepts([op, 'volt', 'bits'], 'V');
    refuses([op, 'volt', 'bits'], 'bits', /"V".*"bits"/);
  }
});

test('0, 1 and an index fit any unit, and now and maxTime are in ms', () => {
  for (const unit of ['V', 'none', '0.1 V']) {
    accepts(['sub', ['shl', 1, 'bits'], 1], unit);
    accepts(['if', 'flag', ['mul', 1, 1], ['div', 1, 1]], unit);
    accepts(['let', 'x', 1, ['add', 'x', 'x']], unit);
  }
  accepts(['loop', 'i', 'cells', 'sum', 'tenths', 'tenth', ['min', 'sum', 'i']], '0.1 V');
  accepts(['sub', 'maxTime', ['add', 'now', 'time']], 'ms');
  refuses(['sub', 'now', 'volt'], 'ms', /"ms".*"V"/);
  refuses('now', 'none', /"now" has the unit "ms", but r\.v has "none"/);
  refuses('maxTime', 'none', /"maxTime" has the unit "ms"/);
  // The unit of an index, a size, a number of rounds and a shift amount does not matter.
  accepts(['at', 'cell', ['mod', 'time', ['as', 'ms', 'cells']]], '0.1 V', program => { program.settings.cells.unit = 'none'; });
  accepts(['at', 'cell', ['mod', 'volt', ['as', 'V', ['as', 'none', 'cells']]]], '0.1 V');
});

test('as only puts a unit on or takes it off, and the generated C stays the same', () => {
  accepts(['as', '0.1 V', 'raw'], '0.1 V');
  accepts(['as', 'none', 'volt'], 'none');
  accepts(['as', 'V', 1], 'V');
  accepts(['as', 'ms', ['as', 'none', 'volt']], 'ms');
  refuses(['as', 'ms', 'volt'], 'ms', /^as changes .*"V".*"ms"/);
  refuses(['as', 'V', 'volt'], 'V', /; remove as$/);
  refuses(['as', 'none', 'raw'], 'none', /; remove as$/);
  refuses(['as', 'V', 'flag'], 'V', /not an integer/);
  refuses(['as', 'V'], 'V', /^expected \["as", "UNIT", integer\]$/);
  refuses(['as', ' ', 'raw'], 'V', /unit must be a nonempty sentence/);
  refuses(['as', 5, 'raw'], 'V', /unit must be a nonempty sentence/);
  refuses(['as', 'a per b per c', 'raw'], 'V', /at most one " per "/);
  assert.equal(accepts(['as', 'none', ['add', ['as', 'V', 'raw'], 'volt']], 'none').code, accepts(['add', 'raw', ['as', 'none', 'volt']], 'none').code);
  for (const unit of ['V per ', ' per V', 'V per A per s']) {
    refuses('volt', 'V', /at most one " per ", with text on both sides/, program => { program.types.volts.unit = unit; }, 'types.volts');
    refuses(['add', 'volt', 'five'], 'V', /at most one " per "/, program => { program.settings.five.unit = unit; }, 'settings.five');
  }
  // Units are text, so any difference counts.
  refuses(['add', 'volt', 'five'], 'V', /"V".*"v"/, program => { program.settings.five.unit = 'v'; });
});

test('what a condition proves holds with and without as', () => {
  const plain = ['as', 'none', 'volt'];
  const nine = ['add', ['shl', 1, 'bits'], 1];
  function proves(range, unit, condition, value) {
    const change = program => { program.types.out.range = range; };
    accepts(['if', condition, value, 0], unit, change);
    refuses(['if', 'flag', value, 0], unit, /can be .*, but r\.v takes /, change);
  }
  proves([0, 9], 'none', ['le', 'volt', nine], plain);
  proves([0, 9], 'V', ['le', plain, nine], 'volt');
  proves([0, 9], 'none', ['le', ['add', ['as', 'V', plain], 'volt2'], nine], ['as', 'none', ['add', 'volt', 'volt2']]);
  proves([0, 9], 'V', ['le', ['add', plain, ['as', 'none', 'volt2']], nine], ['add', 'volt', 'volt2']);
  proves([0, 1000], 'V', ['le', plain, 'raw'], ['sub', ['as', 'V', 'raw'], 'volt']);
  proves([0, 1000], 'none', ['le', 'volt', ['as', 'V', 'raw']], ['sub', 'raw', plain]);
});

test('every place a number goes to has a unit', () => {
  const at = ['at', 'cell', 0];
  const all = 'modes.on.on.e.all.';
  const set = value => program => { program.modes.on.on.e.all.set = { cell: value }; };
  accepts(at, '0.1 V', set([[0, 'tenth'], [1, ['as', '0.1 V', 'raw']]]));
  refuses(at, '0.1 V', /"raw" has the unit "none", but cell has "0\.1 V"; .*\["as", "0\.1 V", value\]/, set([[0, 'raw']]), all + 'set.cell');
  accepts(at, '0.1 V', set(['each', 'k', ['min', 'tenth', 'k']]));
  refuses(at, '0.1 V', /"volt" has the unit "V", but cell has "0\.1 V"/, set(['each', 'k', 'volt']), all + 'set.cell');

  const last = (set, start = 0) => program => {
    program.state.last = { type: 'tenths', start };
    program.modes.on.on.e.all.set = { last: set };
  };
  accepts('last', '0.1 V', last('tenth'));
  refuses('last', '0.1 V', /"raw" has the unit "none", but last has "0\.1 V"/, last('raw'), all + 'set.last');
  accepts('last', '0.1 V', program => {
    program.settings.five.unit = '0.1 V';
    last(0, 'five')(program);
  });
  refuses('last', '0.1 V', /"five" has the unit "V", but state\.last has "0\.1 V".*derived setting$/, last(0, 'five'), 'state.last');

  accepts(['call', 'same', 'tenth'], '0.1 V');
  refuses(['call', 'same', 'volt'], '0.1 V', /"volt" has the unit "V", but same\.x has "0\.1 V"/);
  refuses(['call', 'same', 'tenth'], 'V', /"0\.1 V", but r\.v has "V"/);
  refuses(['call', 'same', 'tenth'], '0.1 V', /"x" has the unit "V", but same has "0\.1 V"/, program => { program.functions.same.in.x = 'volts'; }, 'functions.same.is');

  accepts(['loop', 'i', 'cells', 'sum', 'tenths', 'tenth', 'sum'], '0.1 V');
  refuses(['loop', 'i', 'cells', 'sum', 'tenths', 'volt', 'sum'], '0.1 V', /"volt" has the unit "V", but sum has/);
  refuses(['loop', 'i', 'cells', 'sum', 'tenths', 'tenth', 'volt'], '0.1 V', /"volt" has the unit "V", but sum has/);

  const limit = item => program => { program.types.volts = { ...item, unit: 'V' }; };
  const chosen = high => limit({ range: [0, high], assumed: 'test' });
  accepts('volt', 'V', chosen('five'));
  accepts('volt', 'V', chosen(['as', 'V', 'four']));
  accepts('volt', 'V', chosen(['as', 'V', ['as', 'none', 'second']]));
  refuses('volt', 'V', /"four" has the unit "none", but types\.volts has "V"/, chosen('four'), 'types.volts');
  refuses('volt', 'V', /"second" has the unit "ms", but types\.volts has "V"; convert with mul .*; range cannot calculate, so do it in derived$/, chosen('second'), 'types.volts');
  refuses('volt', 'V', /write \["as", "V", value\]$/, chosen('four'), 'types.volts');
  refuses('volt', 'V', /^9 needs a name/, chosen(['as', 'V', 9]), 'types.volts');
  accepts('volt', 'V', limit({ derived: [0, ['add', 'five', 1]] }));
  accepts('volt', 'V', limit({ derived: [0, ['as', 'V', 'four']] }));
  refuses('volt', 'V', /"four" has the unit "none", but types\.volts has "V"/, limit({ derived: [0, 'four'] }), 'types.volts');

  const derived = (derived, unit) => program => { program.settings.made = { derived, unit }; };
  accepts('made', '0.1 V', derived(['mul', 'five', 'stepsPerVolt'], '0.1 V'));
  accepts('made', 'V', derived(['as', 'V', 'four'], 'V'));
  accepts('made', 'ms', derived(['sub', 'maxTime', 'second'], 'ms'));
  refuses('made', 'V', /"0\.1 V", but settings\.made has "V"/, derived(['mul', 'five', 'stepsPerVolt'], 'V'), 'settings.made');
  refuses('made', 'V', /^add needs one unit/, derived(['add', 'five', 'four'], 'V'), 'settings.made');
  refuses('made', 'V', /^as changes /, derived(['as', 'V', 'second'], 'V'), 'settings.made');
  // The text of a unit is not a use of maxTime.
  refuses('made', 'maxTime', /must read a setting/, derived(['add', ['as', 'maxTime', 1], 1], 'maxTime'), 'settings.made');
});

test('a place that cannot calculate says where to do it', () => {
  const range = limit => program => { program.types.volts = { range: [0, limit], unit: 'V', assumed: 'test' }; };
  refuses('volt', 'V', /^as changes .*"ms".*"V"; convert with mul .*; range cannot calculate, so do it in derived$/, range(['as', 'V', 'second']), 'types.volts');
  refuses('volt', 'V', /; remove as$/, range(['as', 'V', 'five']), 'types.volts');
  for (const limit of ['nothing', ['add', 'five', 1], ['as', 'V', ['add', 'four', 1]]]) {
    refuses('volt', 'V', /^a limit must be an integer, the name of a setting or \["as", "UNIT", limit\], got .*; a calculation goes in derived$/, range(limit), 'types.volts');
  }
  const start = ['as', 'none', 'maxTries'];
  rejects('state.crc', /^start must be .*; a calculation goes in a derived setting$/, program => { program.state.crc.start = start; });
  rejects('state.reply', /^size must be .*; a calculation goes in a derived setting$/, program => { program.state.reply.size = start; });
  rejects('functions.crcStep.is', /rounds must be .*; a calculation goes in a derived setting$/, program => { program.functions.crcStep.is[2] = start; });
  rejects('modes.waiting.wait.ms', /; calculate a length of time in a derived setting, and use until only for a point in time$/, program => { program.modes.waiting.wait.ms = ['add', 'replyTimeout', 1]; });
  rejects('modes.waiting.wait.ms', /not "ms"; convert it in a derived setting$/, program => { program.settings.replyTimeout.unit = 's'; });
});

test('a wrong unit in a declaration is one problem', () => {
  const only = (id, change) => assert.deepEqual(broken(change).map(item => item.id), [id]);
  for (const unit of ['', 'V per ', 'a per b per c']) {
    only('types.word', program => { program.types.word.unit = unit; });
    only('types.length', program => { program.types.length.unit = unit; });
    only('settings.replySize', program => { program.settings.replySize.unit = unit; });
    only('settings.byteMask', program => { program.settings.byteMask.unit = unit; });
  }
  only('types.length', program => { program.types.length.unit = 'x'; });
  const tries = (limit, unit) => program => { program.types.tries = { range: [1, limit], unit, assumed: 'test' }; };
  only('types.tries', tries('maxTries', 'x'));
  only('types.tries', tries(['as', 'bytes', 'maxTries'], 'bytes'));
  only('types.tries', program => { program.types.tries.derived = [1, ['min', 'maxTries', 'replySize']]; });
  only('settings.made', program => {
    program.settings.made = { derived: ['add', 'maxTries', 1], unit: 'x' };
    program.types.tries.derived = [1, 'made'];
  });
});

test('an unknown unit is not taken for none', () => {
  const only = (id, change, value = 'volt', unit = 'V') => assert.deepEqual(problems(measured(value, unit, change)).map(item => item.id), [id]);
  const made = (derived, unit, change = () => {}) => program => {
    change(program);
    program.settings.made = { derived, unit };
  };
  // Small values, so that no shift or difference leaves its range.
  const bad = program => {
    program.settings.five.unit = 'a per b per c';
    program.settings.second.value = program.settings.mvPerStep.value = 1;
  };
  for (const op of ['add', 'sub', 'min', 'max', 'mod', 'band', 'bor', 'xor', 'mul', 'div', 'shl', 'shr']) {
    for (const other of ['five', 'second', 'mvPerStep', 'four', 1]) {
      only('settings.five', made([op, 'five', other], 'ms', bad));
      only('settings.five', made(['div', [op, 'five', other], 'second'], 'ms', bad));
    }
    // The unit of a shift amount is ignored, so there the result is known.
    if (!['sub', 'shl', 'shr'].includes(op)) only('settings.five', made(['div', [op, 'cells', 'five'], 'cells'], 'cells', bad));
  }
  only('settings.five', made(['mul', 'second', ['as', 'V', 'five']], 'x', bad));
  only('settings.five', made(['mul', 'second', ['as', 'none', 'five']], 'x', bad));
  only('types.volts', program => {
    bad(program);
    program.types.volts = { derived: [0, ['div', 'five', 'second']], unit: 'x per y per z' };
    program.settings.five.unit = 'V';
  });
  only('settings.five', program => {
    bad(program);
    program.types.volts = { derived: [0, ['div', 'five', 'cells']], unit: 'V' };
  });
  const wrong = program => { program.settings.first = { derived: ['add', 'five', 1], unit: 'x' }; };
  only('settings.first', made(['div', 'first', 'cells'], 'V per cells', wrong));
  only('settings.first', made(['mul', 'first', 'second'], 'V', wrong));
  const amps = program => { program.settings.tenA = { value: 10, unit: 'A', assumed: 'test' }; };
  only('settings.made', made(['div', ['mul', 'five', 'tenA'], 'tenA'], 'V', amps));
  only('settings.made', made(['as', 'V', ['mul', 'five', 'tenA']], 'V', amps));
  only('modes.on.on.e.all.emit', amps, ['div', ['mul', 'five', 'tenA'], 'tenA'], 'V');

  // The bodies wait until the declarations are right, so an unknown unit causes no second problem there.
  const everywhere = ['if', 'flag', ['let', 'x', ['div', 'volt', 'second'], ['mul', 'x', 'amp']],
    ['loop', 'i', 'cells', 'sum', 'volts', ['as', 'none', 'five'], ['add', ['call', 'same', 'volt'], 'sum']]];
  only('types.volts', program => { program.types.volts.unit = ''; }, everywhere);
  only('settings.five', bad, everywhere);

  // A number that fits any unit still counts as none.
  accepts('made', 'V', made(['mul', 1, 'five'], 'V'));
  refuses('made', 'V', /^div has no unit.*"none".*"V"/, made(['div', 1, 'five'], 'V'), 'settings.made');
});

test('" per " is looked for in each unit, not across two', () => {
  const change = program => {
    program.types.volts.unit = 'V per';
    program.types.amps.unit = ' s';
  };
  accepts(['div', 'volt', 'amp'], 'V per per  s', change);
  refuses(['add', 'volt', 'amp'], 'V per', /; convert with mul and a setting in /, change);
});

test('the time of a wait is in ms', () => {
  const found = until => {
    const program = named(timers);
    program.modes.run.wait.until = until;
    return problems(program).filter(({ id }) => id === 'modes.run.wait.until');
  };
  assert.deepEqual(found(['call', 'next']), []);
  assert.deepEqual(found(0), []);
  assert.match(found('rings')[0].problem, /"rings" has the unit "none", but until has "ms"/);
});

test('the unit of as is text, not a use of a part with the same name', t => {
  const program = JSON.parse(source);
  const file = join(directory(t), 'rtu.zr');
  const step = program.functions.crcStep;
  step.is[5] = ['as', 'none', ['as', 'address', ['xor', 'before', 'next']]];
  writeFileSync(file, JSON.stringify(program));
  const uses = JSON.parse(zera('context', file, 'functions.crcStep').stdout).uses.map(({ id }) => id);
  assert.ok(!uses.includes('state.address'), uses.join());
  for (const name of ['maxTries', 'reason', 'now']) {
    step.is[5][2][1] = name;
    writeFileSync(file, JSON.stringify(program));
    const context = JSON.parse(zera('context', file, 'functions.crcStep').stdout);
    assert.deepEqual(context.uses.map(({ id }) => id), uses);
    assert.ok(context.terms.as && !context.terms.now, name);
  }
  assert.match(JSON.parse(zera('context', 'rtu.zr', 'modes.waiting.on.byte.value.if').stdout).terms.as, /never converts/);
  assert.ok(!JSON.parse(zera('context', 'rtu.zr', 'settings.byteMask').stdout).terms.as);
});

test('context explains as in a range and the units of mul', t => {
  const file = join(directory(t), 'rtu.zr');
  const program = JSON.parse(source);
  const limits = [0, ['as', 'bytes', ['as', 'none', 'replySize']]];
  const terms = () => {
    writeFileSync(file, JSON.stringify(program));
    const result = zera('context', file, 'types.length');
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout).terms;
  };
  program.types.length = { range: limits, unit: 'bytes', from: 'requirements.protocol' };
  assert.deepEqual(Object.keys(terms()), ['as']);
  program.types.length = { derived: [0, ['mul', 'replySize', 1]], unit: 'bytes' };
  assert.match(terms().mul, /"B per A"/);
  program.types.length.derived[1][0] = 'max';
  assert.equal(terms(), undefined);
});

test('the example for units in help is valid', () => {
  const { voltage, mvPerStep } = help('unit').meanings[0].example;
  accepts(['mul', 'tenth', 'mvPerStep'], 'mV', program => {
    program.requirements = { read: 'x', scale: 'y' };
    program.types.tenths = voltage;
    program.settings.mvPerStep = mvPerStep;
  });
  const { example } = help('derived').meanings[0];
  accepts('count', 'devices', program => {
    program.settings.devices = { value: 4, unit: 'devices', assumed: 'test' };
    program.types.counts = example.count;
    program.types.moments = example.time;
    program.events.e.count = 'counts';
    program.events.e.moment = 'moments';
  });
});

test('a value that can leave its range is an error', () => {
  rejects('modes.waiting.wait.then.retry.set.tries', /can be 2\.\.4, but tries takes 1\.\.3/, program => { program.modes.waiting.wait.then.retry.if = ['lt', 'length', 'replySize']; });
  rejects('modes.waiting.on.byte.store.set.reply', /can be 0\.\.7, but an index of reply takes 0\.\.6/, program => { delete program.modes.waiting.on.byte.extra; });
  rejects('state.unit', /0 is not in 1\.\.247/, program => { program.state.unit.start = 0; });
  assert.match(problems(calculator(['div', 'a', 'b'], [0, 9], [[0]]))[0].problem, /first operand can be negative/);
  assert.match(problems(calculator(['div', 5, 'b'], [0, 9], [[0]]))[0].problem, /divisor can be less than 1/);
  assert.match(problems(calculator(['mul', ['shl', 1, 'b'], ['shl', 1, 'b']], [0, 9], [[0]]))[0].problem, /53-bit integer limit/);
  const guarded = ['if', ['and', ['le', 0, 'a'], ['not', ['eq', 'b', 0]]], ['div', 'a', 'b'], 0];
  assert.ok(!problems(calculator(guarded, [0, 1000], [[0]])).some(({ problem }) => /can be/.test(problem)));
});

test('code that no scenario runs, unused parts and recursion are errors', () => {
  assert.deepEqual(broken(program => { delete program.scenarios.exception; }), [
    { id: 'modes.waiting.on.byte.exception', problem: 'no scenario runs this case' },
    { id: 'requirements.exception', problem: 'no scenario comes from this requirement' },
  ]);
  rejects('state.spare', /nothing reads/, program => { program.state.spare = { type: 'bool', start: false }; });
  rejects('types.spare', /unused/, program => { program.types.spare = { range: [0, 1], unit: 'none', assumed: 'test' }; });
  rejects('outputs.spare', /nothing emits/, program => { program.outputs.spare = {}; });
  rejects('functions.crcStep', /recursion/, program => { program.functions.crcStep.is = ['call', 'requestCrc', 1, 'before']; });
  rejects('modes.waiting.on.byte.value.if', /can never run/, program => { program.modes.waiting.on.byte.value.if = ['eq', 'length', 'replySize']; });
  rejects('scenarios.silent', /^expected .* got /, program => { program.scenarios.silent.expect.pop(); });
  rejects('functions.crcStep.examples', /expected 1, got 32894/, program => { program.functions.crcStep.examples[0][1] = 1; });
});

test('an assignment that no scenario needs is an error', () => {
  const forgotten = broken(program => { delete program.scenarios.again; delete program.requirements.fresh; });
  const start = 'modes.idle.on.request.start.set.';
  assert.deepEqual(forgotten.map(({ id }) => id), ['tries', 'crc', 'length'].map(name => start + name));
  for (const { problem } of forgotten) assert.match(problem, /^every scenario passes without this assignment/);
  for (const name of ['unit', 'address', 'tries', 'crc', 'length']) {
    rejects('scenarios.again', /^expected /, program => { delete program.modes.idle.on.request.start.set[name]; });
  }
});

// Four timers share one mode. Event `arm` sets one to a time that can be in the past, and several can end together.
const timers = {
  machine: 'timers', types: { index: [0, 3], time: [0, 2 ** 52] }, first: 'idle',
  state: { due: { type: 'time', start: 2 ** 52, size: 4 }, rings: { type: [0, 9], start: 0 } },
  events: { arm: { timer: 'index', when: 'time' }, again: {} }, outputs: { ring: { t0: 'bool', t1: 'bool', t2: 'bool', t3: 'bool', wait: 'time' }, count: { rings: [0, 9] } },
  functions: {
    next: { in: {}, out: 'time', is: ['loop', 'i', 4, 'first', 'time', 2 ** 52, ['min', 'first', ['at', 'due', 'i']]] },
    ended: { in: { i: 'index', time: 'time' }, out: 'bool', is: ['le', ['at', 'due', 'i'], 'time'] },
  },
  handlers: {
    arm: { on: 'arm', cases: { set: { set: { due: [['timer', 'when']] }, go: 'run' } } },
    count: { on: 'again', cases: { all: { emit: [['count', 'rings']], go: 'stay' } } },
  },
  modes: {
    idle: { wait: { forever: 'no timer was ever set' }, on: { arm: { use: 'arm' }, again: { use: 'count' } } },
    run: {
      wait: { until: ['call', 'next'], then: { ring: {
        set: { due: ['each', 'j', ['if', ['call', 'ended', 'j', 'now'], 2 ** 52, ['at', 'due', 'j']]], rings: ['mod', ['add', 'rings', 1], 10] },
        emit: [['ring', ...[0, 1, 2, 3].map(i => ['call', 'ended', i, 'now']), ['let', 'first', ['call', 'next'], ['if', ['le', 'first', 'now'], ['sub', 'now', 'first'], 0]]]], go: 'stay',
      } } },
      on: { arm: { use: 'arm' }, again: { use: 'count' } },
    },
  },
  scenarios: {},
};

test('computed waits, shared handlers and draft runs agree in the checker and in native code', t => {
  assert.throws(() => compileMachine(named(timers)), Problems);
  const machine = compileMachine(named(timers), true);
  assert.ok(machine.incomplete.length > 0);
  const pick = random(3);
  const steps = [];
  const expected = [];
  const due = [2 ** 52, 2 ** 52, 2 ** 52, 2 ** 52];
  let last = -1;
  let rings = 0;
  let now = 0;
  function pass(until) {
    for (; now <= until; now++) {
      if (now > last && Math.min(...due) <= now) {
        expected.push([now, 'ring', ...due.map(time => time <= now), now - Math.min(...due)]);
        for (const i of due.keys()) if (due[i] <= now) due[i] = 2 ** 52;
        last = now;
        rings = (rings + 1) % 10;
      }
    }
    now = until;
  }
  for (let i = 0, time = 0; i < 4000; i++) {
    time += pick(4) ? pick(3) : pick(20);
    pass(time);
    if (pick(5) === 0) {
      steps.push([time, 'again']);
      expected.push([time, 'count', rings]);
    } else {
      const timer = pick(4);
      due[timer] = Math.max(0, time - 5 + pick(20));
      steps.push([time, 'arm', timer, due[timer]]);
    }
  }
  steps.push([steps.at(-1)[0] + 100]);
  pass(steps.at(-1)[0]);
  assert.deepEqual(native(t, machine, steps), expected);
});

test('an input of a function hides a state value with the same name', t => {
  const program = structuredClone(timers);
  program.functions.twice = { in: { rings: [0, 4], due: [0, 4] }, out: [0, 8], is: ['add', 'rings', 'due'], examples: [[[1, 3], 4]] };
  program.outputs.count.rings = [0, 8];
  program.handlers.count.cases.all.emit = [['count', ['call', 'twice', 2, 3]]];
  program.modes.run.wait.then.ring.set.rings = ['min', 9, ['add', 'rings', 1]];
  program.outputs.ring.wait = [0, 2 ** 52];
  program.modes.run.wait.then.ring.emit.push(['count', ['min', 8, 'rings']]);
  assert.deepEqual(native(t, compileMachine(named(program), true), [[0, 'again'], [1, 'arm', 0, 1], [2]]),
    [[0, 'count', 5], [1, 'ring', true, false, false, false, 0], [1, 'count', 0]]);
  program.functions.twice.is = ['at', 'due', 0];
  assert.match(JSON.stringify(problems(named(program))), /unknown array: due/);
});

test('a machine can run before its scenarios are complete, but not build', t => {
  const dir = directory(t);
  const file = join(dir, 'draft.zr');
  const input = join(dir, 'input');
  writeFileSync(file, JSON.stringify(named(timers)));
  writeFileSync(input, '0 arm 2 5\n9\n');
  const run = zera('run', file, input);
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout, '5 ring false false true false 0\n');
  assert.match(JSON.parse(run.stderr).warning, /^zera check still finds \d+ problems$/);
  assert.equal(zera('build', file, '-o', join(dir, 'draft')).status, 2);
  assert.ok(!existsSync(join(dir, 'draft')));
});

test('the new parts of a machine are checked', () => {
  function found(change) {
    const program = structuredClone(timers);
    change(program);
    return JSON.stringify(problems(named(program)));
  }
  assert.match(found(program => { program.modes.run.wait.until = 'now'; }), /unknown name: now/);
  assert.match(found(program => { program.functions.next.is = 'now'; }), /unknown name: now/);
  assert.match(found(program => { program.modes.run.on.again.use = 'arm'; }), /arm handles arm, not again/);
  assert.match(found(program => { program.modes.run.on.again.use = 'none'; }), /unknown handler/);
  assert.match(found(program => { program.functions.next.examples = [[[], 1]]; }), /reads state has no examples/);
  assert.match(found(program => { program.modes.run.on.arm = { set: { set: { due: [['timer', ['each', 'i', 1]]] }, go: 'stay' } }; }), /each is only allowed/);
  assert.match(found(program => { program.modes.run.wait = { ms: 5, then: { x: { go: 'stay' } } }; }), /this timeout must go to a mode/);
  assert.match(found(program => { program.modes.run.on.again = { ignore: 'x' }; program.modes.idle.on.again = { ignore: 'x' }; }), /no mode uses this handler/);
  assert.match(found(program => { program.events.arm = { timer: 'index', rings: 'time' }; }), /also the name of a state value/);
  assert.match(found(program => { program.events.timeout = {}; }), /reserved name: timeout/);
  // Without the condition, the difference of two times can be negative.
  assert.match(found(program => { program.modes.run.wait.then.ring.emit[0][5] = ['sub', 'now', ['at', 'due', 0]]; }), /can be -/);
});

test('every problem is reported at once with its ID', t => {
  const file = join(directory(t), 'bad.zr');
  const program = JSON.parse(source);
  delete program.modes.waiting.on.request;
  program.modes.idle.on.request.start.set.unit = 0;
  program.modes.waiting.on.byte.value.go = 'nowhere';
  writeFileSync(file, JSON.stringify(program));
  const result = zera('check', file);
  assert.equal(result.status, 2);
  const report = JSON.parse(result.stderr);
  assert.equal(report.error, '3 problems');
  assert.deepEqual(report.problems.map(({ id }) => id).sort(),
    ['modes.idle.on.request.start.set.unit', 'modes.waiting.on.byte.value.go', 'modes.waiting.on.request']);
});

test('edit, get, find and context work on the parts of a machine', t => {
  const file = join(directory(t), 'rtu.zr');
  writeFileSync(file, source);
  const json = (...args) => {
    const result = zera(...args);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  const wait = json('context', file, 'modes.waiting.wait.ms');
  assert.deepEqual(wait.uses.map(({ id, value }) => [id, value.value, value.unit]), [['settings.replyTimeout', 200, 'ms']]);
  const tries = json('context', file, 'settings.maxTries');
  assert.deepEqual(tries.usedBy.sort(), ['modes.waiting.wait.then.retry.if', 'types.tries']);
  assert.deepEqual(tries.affects, ['state.tries']);
  const state = json('context', file, 'state.length');
  assert.deepEqual(state.indirect.map(({ id }) => id).sort(), ['requirements.protocol', 'settings.replySize']);
  const requirement = json('context', file, 'requirements.silent');
  assert.deepEqual(requirement.usedBy, ['scenarios.silent']);
  assert.ok(json('context', file, 'requirements.read').usedBy.includes('modes.idle.on.byte.ignore'));
  assert.deepEqual(json('find', file, 'replyTimeout').parts.map(({ id }) => id), ['settings.replyTimeout', 'modes.waiting']);
  assert.deepEqual(json('get', file, 'modes.waiting.wait.ms'), { id: 'modes.waiting.wait.ms', value: 'replyTimeout' });
  const context = json('context', file, 'state.tries');
  assert.deepEqual(context.uses.map(({ id }) => id), ['types.tries']);
  assert.deepEqual(context.usedBy.sort(), ['modes.idle.on.request.start.set.tries', 'modes.waiting.wait.then.retry.if', 'modes.waiting.wait.then.retry.set.tries']);
  const step = json('context', file, 'functions.crcStep');
  assert.deepEqual(step.uses.map(({ id }) => id).sort(), ['settings.byteBits', 'settings.crcPolynomial', 'types.byte', 'types.word']);
  assert.ok(step.usedBy.includes('functions.requestCrc.is'));
  assert.ok(step.affects.includes('modes.idle.on.request.start.emit'));
  assert.ok(step.terms.loop && step.terms.shr);
  assert.ok(json('find', file, 'crcStep').parts.some(({ id }) => id === 'functions.requestCrc'));
  assert.equal(zera('set', file, 'settings.replyTimeout.value', '100').status, 2);
  assert.equal(readFileSync(file, 'utf8'), source);
  const renamed = JSON.stringify(['add', 'modes.idle.on.byte.x', {}]);
  assert.equal(zera('edit', file, '[' + renamed + ']').status, 2);
  assert.equal(zera('set', file, 'modes.idle.on.byte.ignore', '{"assumed":"late bytes do not matter"}').status, 0);
});

test('context shows the range and unit of every value that a mode uses', t => {
  const file = join(directory(t), 'rtu.zr');
  const program = JSON.parse(source);
  program.handlers = { retry: { on: 'byte', cases: program.modes.waiting.on.byte } };
  program.modes.waiting.on.byte = { use: 'retry' };
  writeFileSync(file, JSON.stringify(program));
  const context = id => {
    const result = zera('context', file, id);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  const ids = parts => (parts ?? []).map(({ id }) => id);
  const typesOf = ({ id, value }) => {
    if (id.startsWith('state.')) return [value.type];
    if (id.startsWith('functions.')) return [...Object.values(value.in), value.out];
    if (/^events\.\w+\./.test(id)) return [value];
    return /^(events|outputs)\./.test(id) ? Object.values(value) : [];
  };
  for (const id of ['handlers.retry', 'handlers.retry.cases.value.if', 'modes.waiting.wait', 'modes.idle.on.request.start', 'modes.idle.on.request.start.set.unit']) {
    const { uses, indirect } = context(id);
    const shown = [...ids(uses), ...ids(indirect)];
    assert.equal(new Set(shown).size, shown.length, id);
    for (const part of uses) for (const type of typesOf(part)) assert.ok(shown.includes('types.' + type), id + ': ' + part.id + ' ' + type);
  }
  const unit = context('modes.idle.on.request.start.set.unit');
  assert.deepEqual(ids(unit.uses), ['state.unit', 'events.request.newUnit']);
  assert.equal(unit.indirect.find(({ id }) => id === 'types.unit').value.unit, 'device address');
  assert.deepEqual(context('events.request.newUnit').usedBy.sort(), ['modes.idle.on.request.start.emit', 'modes.idle.on.request.start.set.unit']);
  assert.ok(context('types.unit').usedBy.includes('events.request.newUnit'));
  assert.ok(ids(context('handlers.retry').uses).includes('events.byte'));
  assert.ok(!ids(context('handlers.retry').uses).includes('events.byte.value'));
  assert.ok(!ids(context('functions.requestCrc').indirect).includes('settings.crcPolynomial'));
});

test('names that would be the same in the generated C are refused', t => {
  const dir = directory(t);
  const problems = (name, change) => {
    const program = JSON.parse(source);
    const file = join(dir, name + '.zr');
    writeFileSync(file, JSON.stringify(change(program) ?? program));
    const { status, stderr } = zera('build', file, '-o', join(dir, name + '.c'));
    assert.equal(status, 2, name);
    return JSON.parse(stderr).problems;
  };
  const enumNamed = (type, item) => () => JSON.parse(source.replaceAll('reason.timeout', type + '.' + item).replaceAll('reason.exception', type + '.exception')
    .replaceAll('"reason": "reason"', '"reason": "' + type + '"').replaceAll('"reason": ["timeout"', '"' + type + '": ["' + item + '"').replaceAll('16, "timeout"]', '16, "' + item + '"]'));
  for (const [type, item, other] of [['mode', 'idle', 'modes.idle'], ['event', 'request', 'events.request'], ['output', 'busy', 'outputs.busy'], ['f', 'crcStep', 'functions.crcStep'], ['timeout', 'waiting', 'modes.waiting.wait.then']]) {
    const [problem, ...rest] = problems(type, enumNamed(type, item));
    assert.equal(rest.length, 0, type);
    const pair = [problem.id, problem.problem.match(/both this and (\S+);/)[1]];
    assert.deepEqual(pair.sort(), [other, 'types.' + type].sort());
  }
  const [clash] = problems('modes', program => {
    program.modes.idle_byte = program.modes.idle;
    program.events.byte_request = {};
    for (const mode of Object.values(program.modes)) mode.on.byte_request = { any: { go: 'idle' } };
    program.modes.idle_byte = { ...program.modes.idle_byte, on: { ...program.modes.idle_byte.on, request: { any: { go: 'idle' } } } };
  }).filter(({ problem }) => problem.includes('rtu_on_idle_byte_request'));
  assert.equal(clash.id, 'modes.idle_byte.on.request');
  for (const name of ['v', 'v_x', 'names', 'va', '__builtin_va']) assert.match(problems(name, program => { program.machine = name; })[0].problem, /reserved name/);
});

test('context shows the references of every field of a definition', t => {
  const program = JSON.parse(source);
  const context = id => {
    const result = zera('context', 'rtu.zr', id);
    assert.equal(result.status, 0, result.stderr);
    const { uses, usedBy, indirect } = JSON.parse(result.stdout);
    return { uses: uses.map(({ id }) => id), indirect: (indirect ?? []).map(({ id }) => id), usedBy };
  };
  const expected = {
    'types.tries.derived': ['settings.maxTries'], 'types.unit.from': ['requirements.protocol'], 'settings.byteMask.derived': ['settings.byteBits'],
    'state.unit.type': ['types.unit'], 'state.reply.size': ['settings.replySize'], 'state.crc.start': ['settings.crcStart'],
    'outputs.register.unit': ['types.unit'], 'functions.crcStep.out': ['types.word'], 'functions.requestCrc.in.to': ['types.unit'],
    'settings.byteMask.unit': [], 'settings.replyTimeout.value': [], 'types.length.derived': ['settings.replySize'],
  };
  for (const [name, { from }] of Object.entries(program.scenarios)) {
    assert.deepEqual(context('scenarios.' + name + '.from').uses, [from]);
    for (const [field, section] of [['steps', 'events.'], ['expect', 'outputs.']]) {
      const { uses } = context('scenarios.' + name + '.' + field);
      assert.ok(uses.length && uses.every(id => id.startsWith(section)), name + '.' + field);
    }
  }
  for (const [id, uses] of Object.entries(expected)) {
    const found = context(id);
    assert.deepEqual(found.uses, uses, id);
    assert.ok(found.usedBy.length, id);
  }
  assert.deepEqual(context('settings.replyTimeout.value').usedBy, ['modes.waiting.wait.ms']);
  const body = context('functions.requestCrc.is');
  assert.ok(body.uses.includes('functions.requestCrc.in.to') && body.indirect.includes('types.unit'));
  assert.ok(context('functions.requestCrc.in.to').usedBy.includes('functions.requestCrc.is'));
  const read = context('scenarios.read');
  assert.deepEqual(read.uses.sort(), ['events.byte', 'events.request', 'outputs.register', 'outputs.send', 'requirements.read']);
  assert.deepEqual(context('outputs.busy').usedBy, ['modes.waiting.on.request.refuse.emit', 'scenarios.busy']);
  assert.equal(context('events.request').usedBy.filter(id => id.startsWith('scenarios.')).length, Object.keys(program.scenarios).length);
});

test('the generated functions refuse every time and value out of range and then change nothing', t => {
  const dir = directory(t);
  assert.equal(zera('build', 'rtu.zr', '-o', join(dir, 'rtu.c')).status, 0);
  writeFileSync(join(dir, 'host.c'), `#include "rtu.c"
#include <stdio.h>
#include <string.h>
static int sent;
void rtu_output_send(void *h, int64_t n, int64_t a, int64_t b, int64_t c, int64_t d, int64_t e, int64_t f, int64_t g, int64_t i) {
  (void)h; (void)n; (void)a; (void)b; (void)c; (void)d; (void)e; (void)f; (void)g; (void)i; sent++; }
void rtu_output_register(void *h, int64_t n, int64_t a, int64_t b, int64_t c) { (void)h; (void)n; (void)a; (void)b; (void)c; sent++; }
void rtu_output_failed(void *h, int64_t n, int64_t a, int64_t b, int64_t c) { (void)h; (void)n; (void)a; (void)b; (void)c; sent++; }
void rtu_output_busy(void *h, int64_t n) { (void)h; (void)n; sent++; }
#define MAX INT64_C(4503599627370496)
#define CHECK(expected, call) do { \\
  rtu_Machine before; \\
  memcpy(&before, &m, sizeof m); \\
  int outputs = sent; \\
  bool accepted = call; \\
  if (accepted != (expected) || (!accepted && (sent != outputs || memcmp(&before, &m, sizeof m)))) { \\
    printf("line %d, time %lld, value %lld\\n", __LINE__, (long long)time, (long long)value); \\
    failures++; \\
  } \\
} while (0)
int main(void) {
  const int64_t edges[] = {INT64_MIN, -MAX, -1, 0, 1, 2, 99, 100, 101, 246, 247, 248, 255, 256, 65535, 65536, MAX - 1, MAX, MAX + 1, INT64_MAX};
  const int count = sizeof edges / sizeof *edges;
  int failures = 0;
  rtu_Machine m;
  for (int i = 0; i < count; i++) {
    int64_t time = edges[i], value = 0;
    memset(&m, 0x55, sizeof m);
    CHECK(time >= 0 && time <= MAX, rtu_start(&m, time, 0));
    for (int j = 0; j < count; j++) {
      value = edges[j];
      const bool later = time >= 100 && time <= MAX;
      rtu_start(&m, 100, 0);
      CHECK(later, rtu_advance(&m, time));
      rtu_start(&m, 100, 0);
      CHECK(later && value >= 1 && value <= 247, rtu_event_request(&m, time, value, 0));
      rtu_start(&m, 100, 0);
      CHECK(later && value >= 0 && value <= 65535, rtu_event_request(&m, time, 1, value));
      const int64_t due = rtu_deadline(&m);
      if (due < -1 || due > MAX) failures++;
      rtu_start(&m, 100, 0);
      CHECK(later && value >= 0 && value <= 255, rtu_event_byte(&m, time, value));
    }
  }
  return failures != 0;
}
`);
  const built = spawnSync('clang', ['-Wall', '-Wextra', '-Werror', '-fsanitize=undefined', '-fno-sanitize-recover=all', 'host.c', '-o', 'host'], { cwd: dir, encoding: 'utf8' });
  assert.equal(built.status, 0, built.stderr);
  const run = spawnSync(join(dir, 'host'), { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stdout + run.stderr);
});

test('a graph program can have a block named machine', t => {
  const file = join(directory(t), 'crc.zr');
  writeFileSync(file, readFileSync('crc16.zr', 'utf8').replaceAll('step', 'machine'));
  const outputs = [['check', file], ['run', file, '010300000002'], ['get', file, 'machine.poly'], ['context', file, 'machine.shifted'], ['find', file, 'shifted']].map(args => {
    const { status, stdout, stderr } = zera(...args);
    assert.equal(status, 0, stderr);
    return stdout;
  });
  assert.equal(outputs[1], '0x0BC4\n');
  assert.equal(JSON.parse(outputs[3]).usedBy[0], 'machine.feedback');
  assert.equal(zera('set', file, 'machine.poly', '["u16",40961]').status, 0);
  for (const name of [1, null, ['rtu'], '']) rejects('machine', /./, program => { program.machine = name; });
});

test('a deadline after the largest time is no deadline', t => {
  const dir = directory(t);
  assert.equal(zera('build', 'rtu.zr', '-o', join(dir, 'rtu.c')).status, 0);
  writeFileSync(join(dir, 'host.c'), `#include "rtu.c"
#include <stdio.h>
void rtu_output_send(void *h, int64_t n, int64_t a, int64_t b, int64_t c, int64_t d, int64_t e, int64_t f, int64_t g, int64_t i) {
  (void)n; (void)a; (void)b; (void)c; (void)d; (void)e; (void)f; (void)g; (void)i; ++*(int *)h; }
void rtu_output_register(void *h, int64_t n, int64_t a, int64_t b, int64_t c) { (void)h; (void)n; (void)a; (void)b; (void)c; }
void rtu_output_failed(void *h, int64_t n, int64_t a, int64_t b, int64_t c) { (void)h; (void)n; (void)a; (void)b; (void)c; }
void rtu_output_busy(void *h, int64_t n) { (void)h; (void)n; }
int main(void) {
  const int64_t max = INT64_C(4503599627370496);
  for (int64_t left = 0; left <= 600; left += 100) {
    int sent = 0;
    rtu_Machine m;
    rtu_start(&m, max - left, &sent);
    if (!rtu_event_request(&m, max - left, 1, 16)) return 1;
    for (int i = 0; rtu_deadline(&m) >= 0; i++) if (i > 9 || !rtu_advance(&m, rtu_deadline(&m))) return 2;
    printf("%d ", sent);
  }
}
`);
  const built = spawnSync('clang', ['-Wall', '-Wextra', '-Werror', 'host.c', '-o', 'host'], { cwd: dir, encoding: 'utf8' });
  assert.equal(built.status, 0, built.stderr);
  const run = spawnSync(join(dir, 'host'), { encoding: 'utf8' });
  assert.equal(run.status, 0);
  assert.equal(run.stdout, '1 1 2 2 3 3 3 ');

  // Every timer is unset, so this machine waits until the largest time itself.
  writeFileSync(join(dir, 'timers.c'), compileMachine(named({ ...timers, first: 'run' }), true).code + `
void timers_output_ring(void *h, int64_t n, int64_t a, int64_t b, int64_t c, int64_t d, int64_t e) { (void)n; (void)a; (void)b; (void)c; (void)d; (void)e; ++*(int *)h; }
void timers_output_count(void *h, int64_t n, int64_t a) { (void)h; (void)n; (void)a; }
int main(void) {
  int rings = 0;
  timers_Machine m;
  timers_start(&m, 0, &rings);
  if (timers_deadline(&m) != INT64_C(4503599627370496) || !timers_advance(&m, timers_deadline(&m))) return 1;
  return rings == 1 && timers_deadline(&m) == -1 ? 0 : 2;
}
`);
  const timer = spawnSync('clang', ['-Wall', '-Wextra', '-Werror', 'timers.c', '-o', 'timers'], { cwd: dir, encoding: 'utf8' });
  assert.equal(timer.status, 0, timer.stderr);
  assert.equal(spawnSync(join(dir, 'timers')).status, 0);
});

test('an event can have many and long values', t => {
  const dir = directory(t);
  const long = 'x'.repeat(40);
  for (const [name, count, type, value] of [['many', 200, 'bit', 1], ['large', 100, 'large', 4503599627370495], ['negative', 100, 'large', -4503599627370495], ['items', 100, 'item', long]]) {
    const file = join(dir, name + '.zr');
    writeFileSync(file, JSON.stringify({
      machine: 'big', requirements: { echo: 'The last value is sent back.' },
      types: { bit: { range: [0, 1], unit: 'none', from: 'requirements.echo' }, large: { range: [-4503599627370495, 4503599627370495], unit: 'none', from: 'requirements.echo' }, item: ['short', long] },
      events: { e: Object.fromEntries(Array.from({ length: count }, (_, i) => ['a' + i, type])) }, outputs: { o: { x: type } }, first: 'idle',
      modes: { idle: { wait: { forever: { from: 'requirements.echo' } }, on: { e: { all: { emit: [['o', 'a' + (count - 1)]], go: 'stay' } } } } },
      scenarios: { echo: { from: 'requirements.echo', steps: [[0, 'e', ...Array(count).fill(value)]], expect: [[0, 'o', value]] } },
    }).replace(/"(bit|large|item)":(\{[^}]*\}|\[[^\]]*\]),?/g, (whole, key) => key === type ? whole.replace(/,$/, '') : ''));
    const built = zera('build', file, '-o', join(dir, name));
    assert.equal(built.status, 0, built.stderr);
    const line = extra => spawnSync(join(dir, name), { input: ['0', 'e', ...Array(count + extra).fill(value)].join(' ') + '\n', encoding: 'utf8' });
    assert.equal(line(0).stdout, '0 o ' + value + '\n');
    for (const extra of [-1, 1, 2]) assert.equal(line(extra).status, 2, name + extra);
  }
});

test('a machine with more modes than the generated C can number is refused', t => {
  const file = join(directory(t), 'modes.zr');
  const check = count => {
    const program = JSON.parse(source);
    for (let i = Object.keys(program.modes).length; i < count; i++) program.modes['m' + i] = {};
    // A problem in another declaration stops the check before it reads the body of every mode.
    program.first = 'missing';
    for (const mode of Object.values(program.modes)) Object.assign(mode, { wait: mode.wait ?? {}, on: mode.on ?? {} });
    writeFileSync(file, JSON.stringify(program));
    const { status, stderr } = zera('check', file);
    assert.equal(status, 2);
    return JSON.parse(stderr).problems.filter(({ id }) => id === 'modes');
  };
  assert.deepEqual(check(65535), []);
  assert.deepEqual(check(65536), [{ id: 'modes', problem: 'expected at most 65535 modes, got 65536' }]);
});

test('context of a field does not mix up parts with the same name', t => {
  const file = join(directory(t), 'rtu.zr');
  const program = JSON.parse(source.replaceAll('crcStart', 'word'));
  program.settings.requirements = { value: 255, unit: 'none', from: 'requirements.protocol' };
  program.types.byte.range = [0, 'requirements'];
  program.handlers = { byte: { on: 'byte', cases: program.modes.waiting.on.byte } };
  program.modes.waiting.on.byte = { use: 'byte' };
  writeFileSync(file, JSON.stringify(program));
  const expected = {
    'state.crc.type': ['types.word'], 'state.crc.start': ['settings.word'], 'types.byte.from': ['requirements.protocol'], 'types.byte.range': ['settings.requirements'],
    'handlers.byte.on': ['events.byte'], 'modes.waiting.on.byte.use': ['handlers.byte'], 'modes.idle.on.byte.ignore.from': ['requirements.read'],
  };
  for (const [id, uses] of Object.entries(expected)) {
    const result = zera('context', file, id);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout).uses.map(({ id }) => id), uses, id);
  }
});

test('a file of events that does not exist is named in the error', () => {
  const { status, stderr } = zera('run', 'rtu.zr', 'missing-events');
  assert.equal(status, 2);
  assert.match(stderr, /missing-events: No such file or directory/);
});

test('the generated C is accepted by another program and never overwrites the source', t => {
  const dir = directory(t);
  assert.equal(zera('build', 'rtu.zr', '-o', join(dir, 'rtu.c')).status, 0);
  writeFileSync(join(dir, 'host.c'), `#include <stdio.h>
#include "rtu.c"
void rtu_output_send(void *host, int64_t now, int64_t a, int64_t b, int64_t c, int64_t d, int64_t e, int64_t f, int64_t g, int64_t h) {
  (void)now; (void)a; (void)b; (void)c; (void)d; (void)e; (void)f; (void)g; (void)h; ++*(int *)host; }
void rtu_output_register(void *host, int64_t now, int64_t unit, int64_t address, int64_t value) { (void)host; (void)now; (void)unit; (void)address; (void)value; }
void rtu_output_failed(void *host, int64_t now, int64_t unit, int64_t address, int64_t reason) {
  (void)unit; (void)address; if (reason == rtu_reason_timeout && now == 600) *(int *)host += 10; }
void rtu_output_busy(void *host, int64_t now) { (void)host; (void)now; }
int main(void) {
  int count = 0;
  rtu_Machine m;
  rtu_start(&m, 0, &count);
  if (rtu_event_request(&m, 0, 0, 1) || rtu_deadline(&m) != -1) return 1;
  if (!rtu_event_request(&m, 0, 1, 1)) return 2;
  while (rtu_deadline(&m) >= 0) rtu_advance(&m, rtu_deadline(&m));
  printf("%d\\n", count);
}
`);
  const built = spawnSync('clang', ['-Wall', '-Wextra', '-Werror', 'host.c', '-o', 'host'], { cwd: dir, encoding: 'utf8' });
  assert.equal(built.status, 0, built.stderr);
  assert.equal(spawnSync(join(dir, 'host'), { encoding: 'utf8' }).stdout, '13\n');
  const file = join(dir, 'own.zr');
  writeFileSync(file, source);
  symlinkSync(file, join(dir, 'link.c'));
  assert.match(zera('build', file, '-o', join(dir, 'link.c')).stderr, /separate output file/);
  assert.equal(readFileSync(file, 'utf8'), source);
});

test('the compiler accepts exactly the operators that help explains', () => {
  for (const [name, { form }] of [...machineOperators]) {
    // Not expressions that stand alone. Other tests use them.
    if (['now', 'maxTime', 'call', 'each'].includes(name)) continue;
    const [op, ...operands] = JSON.parse(form.replace(', ...', '').replace(/\b(integer|value|START|NEXT|ROUNDS|RESULT)\b/g, '1')
      .replace(/\bbool\b/g, 'true').replace(/\btype\b/g, '[0,9]').replace('ARRAY', 'list'));
    const value = [op, ...operands];
    const found = () => problems(calculator(value, [0, 99], [[0]]));
    const message = JSON.stringify(found());
    assert.doesNotMatch(message, /expected an expression|expected \[/, name + message);
    const entry = machineOperators.get(name);
    machineOperators.delete(name);
    try {
      assert.match(JSON.stringify(found()), /expected an expression/, name);
    } finally {
      machineOperators.set(name, entry);
    }
  }
});
