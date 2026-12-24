import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { machineOperators } from './help.mts';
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

// One event evaluates `value` with a in -9..1000 and b in 0..40.
function calculator(value, type, steps) {
  return {
    machine: 'calc', events: { e: { a: [-9, 1000], b: [0, 40] } }, outputs: { r: { v: type } },
    state: { list: { type: [0, 40], start: 3, size: 41 } }, first: 'on',
    modes: { on: { wait: { forever: 'test' }, on: { e: { all: { set: { list: [['b', 'b']] }, emit: [['r', value], ['r', ['at', 'list', 'b']]], go: 'stay' } } } } },
    scenarios: { all: { requirement: 'test', steps, expect: [] } },
  };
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
    const kind = pick(20);
    if (depth <= 0 || kind < 3) return pick(3) ? names[pick(names.length)] : pick(50) - 5;
    if (kind < 6) return ['if', bool(depth - 1), integer(depth - 1, names), integer(depth - 1, names)];
    if (kind === 6) return ['at', 'list', integer(depth - 1, names)];
    if (kind === 7) {
      const [index, sum] = ['i' + loops, 's' + loops++];
      return ['loop', index, 1 + pick(6), sum, [0, 999], integer(depth - 1, names), ['mod', ['add', 1000, integer(depth - 1, [...names, index, sum])], 1000]];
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
  for (const op of [...two, 'if', 'at', 'loop', 'eq', 'lt', 'le', 'not', 'and', 'or']) assert.ok(seen.has(op), op);
  // One binary for all programs, because starting clang for each would take minutes.
  const dir = directory(t);
  const bodies = machines.map(({ code, driver }, i) => (code + driver.replace('#include "machine.h"', '')
    .replaceAll('names_bool', 'names_' + i).replaceAll(/\b(machine|start|handle)\b(?=[;(,])/g, '$1_' + i)
    .replace(/int main.*$/s, '')).replaceAll('calc_', 'calc' + i + '_'));
  const file = join(dir, 'all.c');
  writeFileSync(file, bodies.map((body, i) => i ? body : body.replace('#include <stdint.h>', '#include <stdint.h>\n#include "machine.h"')).join('\n') +
    '\nint main(int argc, char **argv) {\n  int which = atoi(argv[1]);\n  (void)argc;\n  switch (which) {\n' +
    machines.map((_, i) => `case ${i}: return run_lines(1, argv, start_${i}, handle_${i});`).join('\n') + '\n  }\n  return 3;\n}\n');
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
  rejects('modes.idle.on.byte', /ignore: the reason/, program => { program.modes.idle.on.byte.ignore = ' '; });
  rejects('modes.waiting.on.byte.store', /^missing: go$/, program => { delete program.modes.waiting.on.byte.store.go; });
  rejects('modes.waiting.on.byte.store', /last case must have no if/, program => { program.modes.waiting.on.byte.store.if = true; });
  rejects('modes.waiting.on.byte.value', /^missing: if$/, program => { delete program.modes.waiting.on.byte.value.if; });
  rejects('modes.waiting.wait.then.giveUp.go', /timeout must go to a mode/, program => { program.modes.waiting.wait.then.giveUp.go = 'stay'; });
  rejects('state.unit', /^missing: start$/, program => { delete program.state.unit.start; });
  rejects('functions.crcStep', /examples/, program => { program.functions.crcStep.examples = []; });
  rejects('scenarios.read', /^missing: requirement$/, program => { delete program.scenarios.read.requirement; });
});

test('a value that can leave its range is an error', () => {
  rejects('modes.waiting.wait.then.retry.set.tries', /can be 2\.\.4, but tries takes 1\.\.3/, program => { program.modes.waiting.wait.then.retry.if = ['lt', 'length', 7]; });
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
  ]);
  rejects('state.spare', /nothing reads/, program => { program.state.spare = { type: 'bool', start: false }; });
  rejects('types.spare', /unused/, program => { program.types.spare = [0, 1]; });
  rejects('outputs.spare', /nothing emits/, program => { program.outputs.spare = {}; });
  rejects('functions.crcStep', /recursion/, program => { program.functions.crcStep.is = ['call', 'requestCrc', 1, 'before']; });
  rejects('modes.waiting.on.byte.value.if', /can never run/, program => { program.modes.waiting.on.byte.value.if = ['eq', 'length', 7]; });
  rejects('scenarios.silent', /^expected .* got /, program => { program.scenarios.silent.expect.pop(); });
  rejects('functions.crcStep.examples', /expected 1, got 32894/, program => { program.functions.crcStep.examples[0][1] = 1; });
});

test('an assignment that no scenario needs is an error', () => {
  const forgotten = broken(program => { delete program.scenarios.again; });
  const start = 'modes.idle.on.request.start.set.';
  assert.deepEqual(forgotten.map(({ id }) => id), ['unit', 'tries', 'crc', 'length'].map(name => start + name));
  for (const { problem } of forgotten) assert.match(problem, /^every scenario passes without this assignment/);
  for (const name of ['unit', 'address', 'tries', 'crc', 'length']) {
    rejects('scenarios.again', /^expected /, program => { delete program.modes.idle.on.request.start.set[name]; });
  }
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
  assert.deepEqual(json('get', file, 'modes.waiting.wait.ms'), { id: 'modes.waiting.wait.ms', value: 200 });
  const context = json('context', file, 'state.tries');
  assert.deepEqual(context.uses, []);
  assert.deepEqual(context.usedBy.sort(), ['modes.idle.on.request.start.set.tries', 'modes.waiting.wait.then.retry.if', 'modes.waiting.wait.then.retry.set.tries']);
  const step = json('context', file, 'functions.crcStep');
  assert.deepEqual(step.uses.map(({ id }) => id).sort(), ['types.byte', 'types.word']);
  assert.ok(step.usedBy.includes('functions.requestCrc.is'));
  assert.ok(step.affects.includes('modes.idle.on.request.start.emit'));
  assert.ok(step.terms.loop && step.terms.shr);
  assert.ok(json('find', file, 'crcStep').parts.some(({ id }) => id === 'functions.requestCrc'));
  assert.equal(zera('set', file, 'modes.waiting.wait.ms', '100').status, 2);
  assert.equal(readFileSync(file, 'utf8'), source);
  const renamed = JSON.stringify(['add', 'modes.idle.on.byte.x', {}]);
  assert.equal(zera('edit', file, '[' + renamed + ']').status, 2);
  assert.equal(zera('set', file, 'modes.idle.on.byte.ignore', '"late bytes do not matter"').status, 0);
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
    // now is a value, and call needs a declared function; the RTU example uses call.
    if (name === 'now' || name === 'call') continue;
    const [op, ...operands] = JSON.parse(form.replace(', ...', '').replace(/\b(integer|value|START|NEXT|ROUNDS)\b/g, '1')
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
