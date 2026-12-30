import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { help, syntaxPage, syntaxWords } from './help.mts';
import { Problems } from './machine.mts';
import { buildMachine } from './native.mts';
import { compileProgram } from './program.mts';
import { chosenNotes, editSource, findPart, parseProgram, readTree } from './syntax.mts';

const root = import.meta.dirname;
const compare = join(root, 'experiments/compare');
const tank = readFileSync(join(root, 'examples/tank.zr'), 'utf8');
const documentation = readFileSync(join(root, 'docs/language.md'), 'utf8');
const lines = text => text.split('\n').filter(line => line);
const steps = input => input.map(line => {
  const [time, ...rest] = line.split(' ');
  return [Number(time), ...rest];
});
const outputs = (program, input) => program.simulate(steps(input)).outputs.map(output => output.join(' '));

// A TypeScript controller from the comparison trial against the same program in the new syntax, on random events.
function randomEvents(change, seed) {
  const numbers = () => {
    seed = seed + 0x6D2B79F5 | 0;
    let value = Math.imul(seed ^ seed >>> 15, 1 | seed);
    value = value + Math.imul(value ^ value >>> 7, 61 | value) ^ value;
    return ((value ^ value >>> 14) >>> 0) / 2 ** 32;
  };
  const below = n => Math.floor(numbers() * n);
  const pick = list => list[below(list.length)];
  return { below, pick, unit: change === 2 ? 10 : 1 };
}

// Every event at any time.
function mixed(change, seed, send) {
  const { below, pick, unit } = randomEvents(change, seed);
  let level = pick([100, 119, 120, 125, 200, 300]) * unit;
  let time = 0;
  const steady = below(3);
  send('0');
  for (let i = 0; i < 150; i++) {
    time += pick([0, 0, 1000, 5000, 5000, 15_000, 20_000, 25_000, 25_000, 30_000, 30_000, 60_000, ...(below(40) ? [] : [90_000, 120_000, 450_000, 3_600_000, 14_400_000])]);
    const kind = below(100);
    let event = 'ack';
    if (kind < 45) {
      level = Math.max(0, Math.min(400 * unit, level + (steady ? pick([0, 0, 1, 2, -1, 3]) : pick([0, 5, 10, 20, -20, -40, 50, 51, -51]) * (below(2) ? unit : 1))));
      if (below(12) === 0) level = pick([120, 121, 150, 379, 380, 45, 40, 41, 30]) * unit;
      event = 'level ' + level;
    } else if (kind < 56) event = 'flow ' + pick([0, 49, 50, 60, 800, 2000]);
    else if (kind < 69) event = 'valve_opened';
    else if (kind < 82) event = 'valve_closed';
    else if (kind < 84) event = 'leak ' + pick(['wet', 'dry']);
    else if (kind < 87) event = 'switch ' + pick(['auto', 'auto', 'manual']);
    else if (kind < 89) event = 'button ' + pick(['open', 'close']);
    else if (kind < 91) event = 'target ' + pick([0, 150, 151, 160, 300, 377, 378, 400]);
    else if (kind >= 96) event = change === 1 ? 'drive ' + pick(['hot', 'normal']) : change === 4 ? 'flush' : change === 8 ? 'pause ' + pick([0, 1, 2, 5]) : 'ack';
    send(time + ' ' + event);
  }
  send(String(time + 7_200_000));
}

// A tank that follows the valve, so that fillings run to their end.
function plausible(change, seed, send, valve) {
  const { below, pick, unit } = randomEvents(change, seed);
  let level = pick([100, 119, 120, 125, 140]) * unit;
  let time = 0;
  let flow = 0;
  let open = false;
  let confirmation;
  const step = pick([25_000, 30_000, 15_000, 60_000]);
  const rate = pick([0, 0, 1, 1, 2, 5]);
  const flows = below(5);
  const long = below(8) === 0;
  const listen = () => {
    const command = valve();
    if (command) confirmation = { time: command.time + pick([1000, 8000, 8000, 8000, 15_000, 20_000, 25_000, 1e11]), open: command.open };
  };
  let last = 0;
  const tell = line => {
    last = Number.parseInt(line, 10);
    send(line);
    listen();
  };
  tell('0');
  for (let i = 0; i < (long ? 700 : 150); i++) {
    time += step;
    if (confirmation && confirmation.time <= time) {
      ({ open } = confirmation);
      const at = Math.max(last, confirmation.time);
      confirmation = undefined;
      tell(at + (open ? ' valve_opened' : ' valve_closed'));
    }
    if (flows && open !== flow > 0 && below(3)) {
      flow = open ? pick([800, 800, 800, 40, 50, 600]) : 0;
      tell(time + ' flow ' + flow);
    }
    if (below(4) === 0) level = Math.max(0, Math.min(400 * unit, level + (open ? rate * pick([0, unit, 2]) : -pick([0, 0, 1, unit]))));
    if (below(60) || long) tell(time + ' level ' + level);
    if (below(100) === 0) tell(time + ' ' + pick(['leak wet', 'leak dry', 'switch manual', 'switch auto', 'button open', 'button close', 'target 150', 'target 160', 'target 377', 'flow 0', 'flow 800']));
    if (below(12) === 0) tell(time + ' ack');
    if (below(40) === 0) for (const event of ['switch auto', 'leak dry']) tell(time + ' ' + event);
    if (change === 1 && below(15) === 0) tell(time + ' drive ' + pick(['hot', 'normal', 'normal']));
    if (change === 4 && below(6) === 0) {
      if (below(5) === 0) tell(time + ' switch manual');
      tell(time + ' flush');
    }
    if (change === 8 && below(20) === 0) tell(time + ' pause ' + pick([0, 1, 2, 5]));
  }
  if (long) {
    for (const event of ['switch manual', 'leak dry', 'ack']) tell(time + ' ' + event);
    time += step * 5;
    for (const event of ['level ' + level, 'button open']) tell(time + ' ' + event);
    tell(time + 1000 + ' valve_opened');
    for (let i = 0; i < 600; i++) {
      time += step;
      tell(time + ' level ' + level);
    }
  }
  tell(String(last + 3_600_000));
}

async function comparePrograms({ change, source, reference, binary, runs }) {
  const { createLineHandler } = await import(join(reference, 'src/run.ts'));
  const program = compileProgram(source, 'tank.zr');
  const seen = {};
  for (let run = 0; run < runs; run++) {
    const input = [];
    const expected = [];
    const handle = createLineHandler(line => expected.push(line));
    let read = 0;
    const send = line => {
      input.push(line);
      handle(line);
    };
    const valve = () => {
      const command = expected.slice(read).map(line => /^(\d+) valve (\w+)$/.exec(line)).findLast(found => found);
      read = expected.length;
      return command && { time: Number(command[1]), open: command[2] === 'open' };
    };
    const seed = change * 1_000_003 + run;
    if (run % 2) plausible(change, seed, send, valve);
    else mixed(change, seed, send);
    const where = 'change ' + change + ', run ' + run;
    assert.deepEqual(outputs(program, input), expected, where);
    if (run % 10 < 2) {
      const native = spawnSync(binary, { input: input.join('\n') + '\n', encoding: 'utf8', maxBuffer: 2 ** 26 });
      assert.equal(native.stderr, '', where);
      assert.deepEqual(lines(native.stdout), expected, where + ', native');
    }
    for (const line of expected) {
      const kind = line.replace(/^\d+ /, '').replace(/-?\d+/g, 'N');
      seen[kind] = (seen[kind] ?? 0) + 1;
    }
  }
  return seen;
}

// Programs that are mostly nonsense, but accepted. Every rule may send its variables far out of their ranges before tidy() brings them back.
function randomProgram(seed) {
  const { below, pick } = randomEvents(0, seed);
  const small = () => pick([0, 1, 2, 3, 5, 8]);
  const span = () => pick(['700ms', '1500ms', '1s', '2s', '5s', '1min']);
  const length = () => pick(['0cm', '4mm', '1cm', '25mm', '7cm', '30cm']);
  const word = () => pick(['red', 'blue', 'gray']);
  const mode = () => pick(['a', 'b', 'c']);
  const plain = (deep = 0) => deep < 2 && below(3) === 0 ? `(${plain(deep + 1)} ${pick(['and', 'or'])} ${plain(deep + 1)})` : pick([
    `n > ${small()}`, `n == ${small()}`, `n < ${small()} - 3`, 'f', 'not f', 'h == unknown', `h > ${length()}`, `h != unknown and h + ${length()} >= ${length()}`,
    `w == ${word()}`, `lit[${word()}] == on`, 'any(lit[x] == on and n > x.least for x in Lamp)', 'wait == unknown', 'huge > 40',
    'w == unknown', 'w != unknown and w.least < n', 'any(w == x and n >= x.least for x in Lamp)', 'side == left', 'side != right', 'side == unknown', 'any(y.lamp == unknown or y.lamp == w for y in Pair)', 'any(y.way != unknown and y.way != side for y in Pair)', `mode == ${mode()}`,
  ]);
  // The part after `and`, `or` or `if` can only be calculated when the part before it allows it.
  const timed = () => pick([
    `now >= since + ${span()}`, `not now >= since + ${span()}`, `(${plain()} and now >= entered + ${span()})`, `(${plain()} or now >= entered + n * ${span()})`,
    'wait != unknown and now >= since + wait', `(wait == unknown or now >= entered + wait * ${1 + small()})`, 'huge < 40 and now >= entered + huge * 1h',
    `(now >= since + wait if wait != unknown else now >= since + ${span()})`, `not (huge >= 40 or now >= since + huge * 1min)`,
    'h != unknown and now >= entered + h * 1s/cm', 'any(n > x.least and now >= since + x.delay for x in Lamp)', 'late',
  ]);
  const act = deep => {
    if (deep < 3 && below(4) === 0) return [`if ${plain()}:`, ...body(deep + 1), ...(below(2) ? ['else:', ...body(deep + 1)] : [])];
    if (deep < 3 && below(9) === 0) return [`for row${deep} in Lamp:`, `  lit[row${deep}] = ${pick(['on', 'off', `on if n > row${deep}.least else off`])}`, ...body(deep + 1)];
    return [pick([
      `n = n + ${pick([1, 7, 200, 70_000, 5_000_000_000])}`, `n = n - ${pick([1, 5, 130, 40_000])}`, `n = n * ${pick([-1, -300, 3])}`, `n = ${small()}`,
      'number(n)', 'number(n)', `number(n * ${small()} - 4)`, 'if h != unknown: far(h)', 'if h != unknown: far(h)', `if h != unknown: h = h - ${length()} * ${pick([1, 9, 4000])}`,
      `h = ${length()}`, 'h = unknown', `h = ${length()} * n`, 'if h == unknown: number(-1)', 'since = now', `since = now + ${span()}`, `since = since - 1h * ${small()}`, 'lasted(now - since)', 'lasted(since)',
      'wait = unknown', `wait = ${span()} * ${small()}`, 'if wait != unknown: lasted(wait)', 'huge = huge * 3', 'number(huge)', 'f = not f', `f = ${plain()}`, `w = ${word()}`, 'if w != unknown: color(w)', 'w = unknown', 'w = Lamp.red if f else unknown', 'if w != unknown: lit[w] = on if w.least < n else off',
      `side = ${pick(['left', 'right', 'unknown', 'left if f else unknown'])}`, 'if side != unknown: turned(side)', `paint(${pick(['w', 'unknown', 'blue', 'w if f else gray'])}, ${pick(['side', 'unknown', 'left'])})`, 'last = side if side != unknown else last',
      `lit[${word()}] = ${pick(['on', 'off'])}`, 'used(total(rate))', `rate = ${pick(['0L/h', '7dL/min', '-2L/min'])}`, `go ${mode()}`, `go ${mode()}`,
    ])];
  };
  const body = deep => Array.from({ length: 1 + below(3) }, () => act(deep)).flat().map(line => '  ' + line);
  const names = [];
  const rules = () => {
    const list = [];
    if (below(2)) list.push(...pick([[`when h != unknown and h > ${length()}:`, '  h = unknown'], ['when f and n > 2:', '  f = false'], ['when n > 6:', '  number(n)', '  n = n - 7'], [`when ${plain()}:`]]), ...body(0), '  tidy()');
    for (let i = below(4); i > 0; i--) {
      names.push('r' + names.length);
      list.push(names.at(-1) + ': ' + pick([`when ${timed()}:`, `when ${timed()}:`, `when ${plain()}:`, `when ${pick([plain, timed])()} for ${span()}:`, `every ${pick(['700ms', '2s', '1min'])}:`]), ...body(0), '  tidy()');
    }
    return list.map(line => '  ' + line);
  };
  const first = pick([0, 3, 300, -40_000]);
  const blocks = ['a', 'b', 'c'].flatMap(name => {
    const list = rules();
    return [`mode ${name}${list.length ? ':' : ''}`, ...list];
  });
  const every = rules();
  for (let i = names.length - 1; i > 0; i--) {
    const j = below(i + 1);
    [names[i], names[j]] = [names[j], names[i]];
  }
  return `event press
event set(-9..9)
event level(-50..500mm)
event much(0..9000000000000)
event jump(Lamp)
output number(count)
output far(cm)
output lasted(ms)
output used(L)
output color(Lamp)
output turned(left|right)
signal lit[Lamp]: on|off = off
signal mode
table Lamp:  least  delay
  red        0      1s
  blue       2      ${span()}
  gray       5      n * 1s
table Pair:  lamp  way
  one        w     side
  two        ${pick(['unknown', 'gray'])}  ${pick(['left', 'side if f else unknown'])}
var n = ${first}
var h: cm or unknown = ${pick(['unknown', '3cm', '900cm'])}
var wait: s or unknown = unknown
var since = now
var huge = 0
var f = false
var w: Lamp or unknown = ${pick(['unknown', 'red', 'Lamp.red'])}
var side: left|right or unknown = ${pick(['unknown', 'right'])}
var last: left|right = left
var rate = 0L/h
late = now >= since + 3s
def tidy():
  n = clamp(n, ${pick(['0, 9', '-3, 3', '0, 300'])})
  if h != unknown: h = clamp(h, 0cm, 40cm)
  if wait != unknown: wait = clamp(wait, 0s, 1min)
  since = clamp(since, 0s, now + 1min)
  huge = clamp(huge, 0, 9000000000000)
def paint(lamp, way):
  if lamp != unknown and way != unknown:
    color(lamp)
    turned(way)
  elif lamp == unknown: number(-2)
  else: lit[lamp] = on
def show():
  number(n)
  turned(last)
  for y in Pair: paint(y.lamp, y.way)
  number(huge)
  if h != unknown: far(h)
  if wait != unknown: lasted(wait)
  lasted(now - since)
  used(total(rate))
  if w != unknown: color(w)
  if f and late: number(1)
${names.length ? `order: ${names.join(', ')}\n` : ''}on start:
${body(0).join('\n')}
  tidy()
  if n > 900: go b
  elif n < -900: go c
  else: go a
every mode:
  on press:
${body(0).map(line => '  ' + line).join('\n')}
    tidy()
    show()
  on set(new):
    n = new * ${pick([1, 50, -1000])}
    number(n)
    wait = 1s * abs(new) if new != 9 else unknown
${body(0).map(line => '  ' + line).join('\n')}
    tidy()
  on level(new):
    if h != unknown: far(h - new)
    h = new
    tidy()
  on much(new): huge = new
  on jump(to):
    lit[to] = off if lit[to] == on else on
    rate = 1L/h
    for row in Lamp: lasted(row.delay)
    if to == red: go a
    elif to == blue: go b
    else: go c
${every.join('\n')}
${blocks.join('\n')}
`;
}

function randomInput(seed) {
  const { below, pick } = randomEvents(0, seed);
  let time = pick([0, 0, 1234, 2 ** 41]);
  return [String(time), ...Array.from({ length: 60 }, () => {
    time += pick([0, 0, 1, 700, 1000, 1000, 2000, 5000, 60_000, 600_000]);
    return time + pick(['', ' press', ' press', ' press', ' set ' + (below(19) - 9), ' level ' + pick([-50, -1, 0, 4, 25, 300, 500]), ' much ' + pick([0, 1, 39, 40, 8_999_999_999_999]), ' jump ' + pick(['red', 'blue', 'gray'])]);
  })];
}

function compareWithC({ from, to, dir }) {
  const counts = { accepted: 0, stopped: 0, lines: 0 };
  for (let seed = from; seed < to; seed++) {
    const source = randomProgram(seed);
    let program;
    try {
      program = compileProgram(source, 'random.zr');
    } catch (error) {
      if (!(error instanceof Problems)) throw error;
      // A random program can be wrong in one of these ways.
      for (const { problem } of error.problems) assert.match(problem, /^no rule goes to|^the program only passes through|53-bit/, problem + '\nprogram ' + seed + '\n' + source);
      continue;
    }
    counts.accepted++;
    const c = join(dir, seed + '.c');
    const binary = join(dir, String(seed));
    writeFileSync(c, program.code + program.driver);
    const built = spawnSync('clang', ['-O1', '-Wall', '-Wextra', '-Werror', '-fsanitize=undefined,address', '-fno-sanitize-recover=all', '-I', root, c, '-o', binary], { encoding: 'utf8' });
    assert.equal(built.stderr, '', 'program ' + seed);
    for (let run = 0; run < 5; run++) {
      const input = randomInput(seed * 5 + run);
      const where = 'program ' + seed + ', run ' + run + '\n' + source + '\n' + input.join('\n');
      const native = spawnSync(binary, { input: input.join('\n') + '\n', encoding: 'utf8', maxBuffer: 2 ** 28 });
      let expected;
      try {
        expected = outputs(program, input);
      } catch (error) {
        assert.match(error.message, /ran 1000 times/, where);
        assert.equal(native.stderr.trim(), error.message, where);
        counts.stopped++;
        continue;
      }
      assert.equal(native.stderr, '', where);
      assert.ok(native.stdout === expected.map(line => line + '\n').join(''), where);
      counts.lines += expected.length;
    }
    rmSync(c);
    rmSync(binary);
  }
  return counts;
}

if (!isMainThread) parentPort.postMessage(await (workerData.reference ? comparePrograms : compareWithC)(workerData));
else register();

function register() {
const directory = t => {
  const dir = mkdtempSync(join(tmpdir(), 'zera-language-'));
  t.after(() => rmSync(dir, { recursive: true }));
  return dir;
};
const zera = (...args) => spawnSync('./zera', args, { cwd: root, encoding: 'utf8' });
const json = (...args) => {
  const result = zera(...args);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
};
async function inThreads(jobs, done) {
  const worker = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      done(await new Promise((resolve, reject) => {
        const thread = new Worker(new URL(import.meta.url), { workerData: job });
        thread.once('message', resolve).once('error', reject);
      }), job);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(6, availableParallelism() - 2)) }, worker));
}
const edits = [...documentation.split('## The eight changes')[1].matchAll(/```python\n([\s\S]*?)```/g)].map(([, text]) => text);
const programs = [tank, ...edits.map(edit => editSource(tank, edit))];

test('the eight changes in the documentation pass every hidden case of the trial', async t => {
  assert.equal(edits.length, 8);
  const dir = directory(t);
  let count = 0;
  for (const [i, edit] of edits.entries()) {
    const task = i + 1;
    const file = join(dir, 'tank.zr');
    writeFileSync(file, tank);
    json('edit', file, edit);
    assert.equal(readFileSync(file, 'utf8'), programs[task]);
    const program = compileProgram(programs[task], file);
    const c = join(dir, 'tank.c');
    const binary = join(dir, 'tank');
    writeFileSync(c, program.code + program.driver);
    const built = spawnSync('clang', ['-O1', '-Wall', '-Wextra', '-Werror', '-fsanitize=undefined,address', '-fno-sanitize-recover=all', '-I', root, c, '-o', binary], { encoding: 'utf8' });
    assert.equal(built.stderr, '');
    const { default: cases } = await import(join(compare, 'tasks/task-' + task, 'cases.mjs'));
    for (const { name, input, expected } of cases(task === 3 ? 40 : undefined)) {
      count++;
      assert.deepEqual(outputs(program, input), expected, task + ' ' + name);
      const native = spawnSync(binary, { input: input.join('\n') + '\n', encoding: 'utf8' });
      assert.equal(native.stderr, '', name);
      assert.deepEqual(lines(native.stdout), expected, task + ' ' + name + ', native');
    }
  }
  assert.equal(count, 152);
});

test('the tank controller and its changes behave like TypeScript on random events', async t => {
  const dir = directory(t);
  const runs = Number(process.env.ZERA_RUNS ?? 300);
  const jobs = programs.map((source, change) => {
    const reference = join(dir, 'reference' + change);
    cpSync(join(compare, 'base'), reference, { recursive: true });
    if (change) execFileSync('git', ['apply', join(compare, 'tasks/task-' + change, 'reference.patch')], { cwd: reference, env: { ...process.env, GIT_CEILING_DIRECTORIES: dir } });
    const binary = join(dir, 'tank' + change);
    const file = join(dir, change + '.zr');
    writeFileSync(file, source);
    buildMachine(file, binary, compileProgram(source, 'tank.zr'));
    return { change, source, reference, binary, runs };
  });
  const seen = {};
  await inThreads(jobs, (kinds, { change }) => {
    for (const [kind, count] of Object.entries(kinds)) seen[kind] = (seen[kind] ?? 0) + count;
    if (runs >= 1000) t.diagnostic('change ' + change + ': ' + runs + ' runs without a difference');
  });
  for (const kind of ['mode filling', 'mode closing', 'mode waiting', 'alarm no_flow on', 'alarm no_rise on', 'alarm valve_stuck on', 'alarm drive_hot on', 'alarm low_level off', 'filled N N', 'report N N']) {
    assert.ok(seen[kind], kind + ' never happened');
  }
});

test('random programs do the same in the interpreter and in C', async t => {
  const dir = directory(t);
  const count = Number(process.env.ZERA_PROGRAMS ?? 36);
  const jobs = Array.from({ length: Math.ceil(count / 6) }, (_, i) => ({ from: i * 6, to: Math.min(count, i * 6 + 6), dir }));
  const sums = { accepted: 0, stopped: 0, lines: 0 };
  await inThreads(jobs, counts => { for (const key of Object.keys(sums)) sums[key] += counts[key]; });
  t.diagnostic(JSON.stringify({ programs: count, ...sums }) + ', with 5 runs each');
  assert.ok(sums.accepted > count * 0.7 && sums.stopped < sums.accepted * 2, JSON.stringify(sums));
});

// Every type of value, known and unknown, in every place that takes a value.
const kinds = {
  count: { type: 'count', event: '0..9', first: '0', other: '3', give: [0, 3, 9], waits: e => `${e} * 1s` },
  length: { type: 'cm', event: '0..90mm', first: '0cm', other: '3cm', give: [0, 30, 45], waits: e => `${e} * 1s/cm` },
  time: { type: 's', event: '0..9s', first: '0s', other: '3s', give: [0, 3, 9], waits: e => e },
  volume: { type: 'L', event: '0..90dL', first: '0L', other: '3L', give: [0, 30, 45], waits: e => `${e} * 1s/L` },
  rate: { type: 'dL/min', event: '0..9L/h', first: '0dL/min', other: '3L/h', give: [0, 3, 9] },
  word: { type: 'left|right', event: 'left|right', first: 'left', other: 'right', give: ['left', 'right'] },
  row: { type: 'Lamp', event: 'Lamp', first: 'red', other: 'green', give: ['red', 'green'] },
  truth: { first: 'false', other: 'true', give: [] },
};
// `needs` marks a place that refuses a value that can be unknown. A use can add parts at the top level, statements and a named rule.
function usesOf(name, { type, first, other, waits }, e, i) {
  const truth = name === 'truth';
  const show = value => truth ? `said(1 if ${value} else 0)` : `out(${value})`;
  const list = {
    output: { needs: true, lines: [show(e)] },
    formula: { needs: true, global: true, top: [`f${i} = ${e}`], lines: [show('f' + i)] },
    column: { needs: true, global: true, top: [`table Cell${i}:  c`, `  x${i}  ${e}`, `  y${i}  ${other}`], lines: [`for z in Cell${i}: ${show('z.c')}`] },
    parameter: { needs: true, top: [`def p${i}(q): ${show('q')}`], lines: [`p${i}(${e})`] },
    checkedParameter: { top: [`def p${i}(q):`, `  if q != unknown: ${show('q')}`, '  else: said(5)'], lines: [`p${i}(${e})`] },
    choice: { needs: true, lines: [show(`(${e} if not flag else ${other})`)] },
    choiceUnknown: { lines: [`if (${e} if flag else unknown) == unknown: said(1)`] },
    loop: { needs: true, lines: [`for z in Lamp: ${show(e)}`] },
    any: { lines: [`if any(${e} == ${other} for z in Lamp): said(1)`] },
    anyCell: { global: true, top: [`table Cell${i}:  c`, `  x${i}  ${e}`, `  y${i}  ${other}`], lines: [`if any(z.c == ${other} for z in Cell${i}): said(1)`, `if any(z.c != unknown and z.c == ${first} for z in Cell${i}): said(2)`] },
    equal: { lines: [`if ${e} == ${other}: said(1)`, `if ${other} != ${e}: said(2)`, `if ${e} == ${e}: said(3)`] },
    unknown: { lines: [`if ${e} == unknown: said(1)`, `if unknown != ${e}: said(2)`] },
    store: { needs: true, top: [`var r${i} = ${first}`], lines: [`r${i} = ${e}`, show('r' + i)] },
    named: { global: true, lines: [], rule: `when ${e} == ${other}: said(1)` },
    lasting: { global: true, lines: [], rule: `when ${e} == ${other} for 1s: said(2)` },
  };
  if (truth) {
    Object.assign(list, {
      condition: { needs: true, lines: [`if ${e}: said(1)`] },
      joined: { needs: true, lines: [`if not ${e} and flag or ${e}: said(1)`] },
      anyTruth: { needs: true, lines: [`if any(${e} for z in Lamp): said(1)`] },
      rule: { needs: true, global: true, lines: [], rule: `when ${e}: said(1)` },
      ruleLasting: { needs: true, global: true, lines: [], rule: `when ${e} for 1s: said(1)` },
    });
  } else list.storeUnknown = { top: [`var r${i}: ${type} or unknown = unknown`], lines: [`r${i} = ${e}`, `if r${i} != unknown: ${show('r' + i)}`, `r${i} = unknown`] };
  if (name === 'word') list.signal = { needs: true, top: [`signal s${i}: left|right = left`], lines: [`s${i} = ${e}`] };
  if (name === 'row') {
    list.index = { needs: true, top: [`signal s${i}[Lamp]: on|off = off`], lines: [`s${i}[${e}] = off if s${i}[${e}] == on else on`] };
    if (!/^\(|\./.test(e)) list.cell = { needs: true, lines: [`said(${e}.size)`, `if ${e}.size > 1: said(9)`] };
  }
  if (!truth && name !== 'word' && name !== 'row') {
    Object.assign(list, {
      clamp: { needs: true, lines: [show(`clamp(${e}, ${first}, ${other})`), show(`abs(-${e})`)] },
      calculate: { needs: true, lines: [show(`${e} + ${other}`), show(`2 * ${e} - ${other}`)] },
      compare: { lines: [`if ${e} < ${other}: said(1)`, `if ${e} + ${other} >= ${other}: said(2)`, `if clamp(${e}, ${first}, ${other}) <= ${first}: said(3)`] },
    });
    if (waits) list.wait = { global: true, lines: [], rule: `when now >= entered + ${waits(e)}: said(3)` };
  }
  return list;
}
function programOf(name, { type, event, first }, parts) {
  const known = name !== 'truth';
  const of = key => parts.flatMap(part => part[key] ?? []);
  const rules = parts.filter(({ rule }) => rule).map(({ rule }, i) => `t${i}: ${rule}`);
  const under = (head, list) => list.length ? [head, ...list.map(line => '    ' + line)] : [];
  const top = `event probe
event turn
${known ? `event give(${event})\nevent clear\noutput out(${type})\nvar maybe: ${type} or unknown = unknown` : ''}
output said(count)
table Lamp:  size
  red    1
  green  2
var flag = false
var known = ${first}
copy = ${known ? 'maybe' : 'known'}
table Hold:  c
  one  ${known ? 'maybe' : 'known'}`;
  return `${top}
${of('top').join('\n')}
def use():
  if copy == ${first}: said(0)
  for z in Hold: said(0 if z.c == ${first} else 1)
  if known == ${first} and flag: said(0)
  for z in Lamp: said(z.size)
${known ? '  out(known)' : ''}
on start:
  go run
${rules.length ? 'order: ' + rules.map((_, i) => 't' + i).join(', ') : ''}
every mode:
  on turn:
    flag = not flag
    ${known ? 'go run' : 'known = not known'}
${known ? `  on clear: maybe = unknown\n  on give(x):\n    known = x\n    maybe = x\n${of('given').map(line => '    ' + line).join('\n')}` : ''}
${under('  on probe:', ['use()', ...of('lines')]).join('\n')}
${rules.map(rule => '  ' + rule).join('\n')}
mode run
`;
}

test('every type of value works in every place, known or unknown, or is refused with the ID', async t => {
  const dir = directory(t);
  const merged = [];
  const counts = { accepted: 0, refused: 0 };
  const attempt = (source, where) => {
    const begun = performance.now();
    const problems = problemsOf(() => compileProgram(source, 'matrix.zr'));
    assert.ok(performance.now() - begun < 5000, where);
    for (const { id, problem, source: line } of problems) {
      assert.ok(id && line !== undefined, where);
      assert.doesNotMatch(problem, /compiler bug|undefined|not a function|not iterable|Cannot|BigInt|nested|too many ways|still growing/, where + '\n' + source);
    }
    counts[problems.length ? 'refused' : 'accepted']++;
    return problems;
  };
  for (const [name, kind] of Object.entries(kinds)) {
    const mixed = '(known if flag else unknown)';
    const sources = { known: 'known', mixed, formula: 'copy', cell: 'h.c', parameter: 'v', ...(name === 'truth' ? {} : { maybe: 'maybe', event: 'x' }) };
    const accepted = [];
    let i = 0;
    for (const [from, e] of Object.entries(sources)) {
      for (const use of Object.keys(usesOf(name, kind, e, 0))) {
        for (const guarded of [false, true]) {
          i++;
          const { needs, global, top = [], lines, rule } = usesOf(name, kind, e, i)[use];
          if (global && ['cell', 'parameter', 'event'].includes(from)) continue;
          const check = list => guarded && list.length ? [`if ${e} != unknown:`, ...list.map(line => '  ' + line)] : list;
          const part = { top, lines: check(lines), rule: guarded && rule ? rule.replace(/^when (.*?)(?= for 1s|: said)/, `when ${e} != unknown and ($1)`) : rule };
          if (from === 'cell') part.lines = ['for h in Hold:', ...part.lines.map(line => '  ' + line)];
          if (from === 'parameter') Object.assign(part, { top: [...top, `def w${i}(v):`, ...part.lines.map(line => '  ' + line)], lines: [`w${i}(${name === 'truth' ? 'known' : 'maybe'})`] });
          if (from === 'event') Object.assign(part, { given: part.lines, lines: [] });
          const where = [name, from, use, guarded ? 'checked' : 'not checked'].join(', ');
          const problems = attempt(programOf(name, kind, [part]), where);
          const text = where + '\n' + JSON.stringify(problems) + '\n' + part.top.concat(part.lines, part.given ?? [], part.rule ?? []).join('\n');
          if (name === 'truth') {
            // Only a value of another type can be unknown.
            const mentions = /unknown/.test([part.top, part.lines, part.rule].flat().join());
            assert.ok(mentions ? problems.every(({ problem }) => /cannot be unknown/.test(problem)) && problems.length : !problems.length, text);
          } else if (from === 'known' || from === 'event' || !needs) assert.deepEqual(problems, [], text);
          // A check of a calculation tells the compiler nothing about the variables in it.
          else if (guarded && from !== 'mixed') assert.deepEqual(problems, [], text);
          else if (!guarded) assert.ok(problems.some(({ problem }) => /can be unknown/.test(problem)), text);
          if (!problems.length) accepted.push(part);
        }
      }
    }
    // Values of other kinds
    for (const [other, { other: foreign }] of Object.entries(kinds)) {
      if (other === name) continue;
      for (const lines of [[`if known == ${foreign}: said(1)`], [`known = ${foreign}`], [`if (known if flag else ${foreign}) == unknown: said(1)`]]) {
        assert.ok(attempt(programOf(name, kind, [{ lines }]), name + ' ' + other).some(({ id }) => id === 'on probe in every mode'), name + ', ' + other + ' ' + lines);
      }
    }
    merged.push({ name, kind, source: programOf(name, kind, accepted) });
  }
  await Promise.all(merged.map(async ({ name, kind, source }) => {
    const program = compileProgram(source, 'matrix.zr');
    const c = join(dir, name + '.c');
    const binary = join(dir, name);
    writeFileSync(c, program.code + program.driver);
    const built = await new Promise(resolve => {
      const clang = spawn('clang', ['-O1', '-Wall', '-Wextra', '-Werror', '-fsanitize=undefined,address', '-fno-sanitize-recover=all', '-I', root, c, '-o', binary]);
      let text = '';
      clang.stderr.on('data', data => { text += data; });
      clang.on('close', () => resolve(text));
    });
    assert.equal(built, '', name);
    const input = ['0', '1000 probe', '2000 turn', '2000 probe'];
    let time = 3000;
    for (const value of [...kind.give, ...kind.give]) {
      if (value === kind.give[0]) input.push((time += 500) + ' turn');
      input.push((time += 700) + ' give ' + value, time + ' probe', (time += 4000) + ' probe', (time += 9000) + ' clear', time + ' probe');
    }
    input.push((time += 500) + ' turn', time + ' probe', String(time + 20_000));
    const native = spawnSync(binary, { input: input.join('\n') + '\n', encoding: 'utf8' });
    assert.equal(native.stderr, '', name);
    assert.deepEqual(lines(native.stdout), outputs(program, input), name);
  }));
  t.diagnostic(JSON.stringify(counts));
});

// Runs a program in the interpreter and as C, and expects both to give the same.
function both(t, source, input) {
  const dir = directory(t);
  const program = compileProgram(source, 'small.zr');
  const c = join(dir, 'small.c');
  const binary = join(dir, 'small');
  writeFileSync(c, program.code + program.driver);
  const built = spawnSync('clang', ['-O1', '-Wall', '-Wextra', '-Werror', '-fsanitize=undefined,address', '-fno-sanitize-recover=all', '-I', root, c, '-o', binary], { encoding: 'utf8' });
  assert.equal(built.stderr, '');
  const run = list => {
    const result = spawnSync(binary, { input: list.join('\n') + '\n', encoding: 'utf8' });
    return { lines: lines(result.stdout), error: result.stderr.trim() };
  };
  if (input) {
    const native = run(input);
    assert.equal(native.error, '');
    assert.deepEqual(outputs(program, input), native.lines);
    return native.lines;
  }
  return { program, run };
}

const small = `limit = 50mm                     # chosen: a test
wait = 2s
event press
event level(-10..100mm)
event turn(left|right)
output moved(cm)
output side(left|right)
output pressed(count)
signal lamp: on|off = off
signal light[Lamp]: on|off = off
signal mode

table Lamp:  bright  size
  red        true    1cm
  green      false   25mm

var place = 0cm
var seen: cm or unknown = unknown
var last: left|right = left
var number = 0

high = place > limit

def show(value):
  moved(value)
  lamp = on

order: late, held, tick

on start: go idle

every mode:
  on press:
    number = clamp(number + 1, 0, 3)
    pressed(number)
  tick: every 10s: lamp = off

mode idle:
  on level(new):
    place = new
    seen = new
    if new > 0mm: show(new)
  on turn(way):
    last = way
    side(last)
    go busy
  late: when high and now >= entered + wait: light[red] = on
  held: when high for 5s: light[green] = on

mode busy:
  when seen != unknown and seen > 9cm:
    for a in Lamp:
      if a.bright or a.size > 2cm: light[a] = off
    seen = unknown
    go idle
  on level(new): seen = new

example "a level":
  0s -> mode idle
  1s level 15 -> moved 1, lamp on
  2s press -> pressed 1
`;

function problemsOf(work) {
  try {
    work();
    return [];
  } catch (error) {
    if (!(error instanceof Problems)) throw error;
    return error.problems;
  }
}
function change(...pairs) {
  let source = small;
  for (const [from, to] of pairs) {
    assert.equal(source.split(from).length, 2, from);
    source = source.replace(from, () => to);
  }
  return source;
}

test('wrong programs are refused with the ID and the line of the problem', () => {
  assert.deepEqual(problemsOf(() => compileProgram(small, 'small.zr')), []);
  const refuses = (id, pattern, source, line) => {
    const found = problemsOf(() => compileProgram(source, 'small.zr'));
    const problem = found.find(item => item.id === id && pattern.test(item.problem));
    assert.ok(problem, id + ' ' + pattern + ' ' + JSON.stringify(found));
    if (line) assert.equal(problem.source, line);
  };
  // Names
  refuses('on level in idle', /no variable or signal plase/, change(['place = new', 'plase = new']), 'plase = new');
  refuses('on level in idle', /unknown name: lost/, change(['if new > 0mm', 'if new > lost']));
  refuses('on turn in idle', /no mode bussy/, change(['go busy', 'go bussy']), 'go bussy');
  refuses('def show', /no function or output move$/, change(['moved(value)', 'move(value)']));
  refuses('on press in idle', /no event|two rules for one event/, change(['  on turn(way):', '  on press: number = 0\n  on turn(way):']));
  refuses('on turned in idle', /no event turned/, change(['on turn(way)', 'on turned(way)']));
  refuses('when 1 in busy', /no table Lump/, change(['for a in Lamp', 'for a in Lump']));
  refuses('when 1 in busy', /Lamp has no column bride/, change(['a.bright', 'a.bride']));
  refuses('var limit', /also the name of limit/, small + 'var limit = 3\n');
  refuses('limit', /two parts with this ID/, small + 'limit = 3cm\n');
  refuses('on level in idle', /two parts with this ID/, change(['  late:', '  on level(x): place = x\n  late:']));
  refuses('var right', /one of the words left\|right/, small + 'var right = 3\n');
  refuses('on turn in idle', /place already has another meaning/, change(['on turn(way)', 'on turn(place)']));
  refuses('event start', /meaning of its own/, small + 'event start\n');
  refuses('signal moved', /also the name of output moved/, small + 'signal moved: on|off = off\n');
  // Types and units
  refuses('on level in idle', /length and a time do not fit/, change(['new > 0mm', 'new > 0s']));
  refuses('on turn in idle', /on is not one of left\|right/, change(['last = way', 'last = on']));
  refuses('on level in idle', /left is a word, but a length/, change(['show(new)', 'show(left)']));
  refuses('on press in every mode', /no unit for a length times a time/, change(['number + 1', 'number + total(place)']));
  refuses('when 1 in busy', /length and a count/, change(['> 2cm', '> 2']));
  refuses('event level', /unknown unit: km/, change(['-10..100mm', '-10..100km']));
  refuses('limit', /divides two units of one kind/, change(['50mm', '50mm/cm']));
  refuses('on level in idle', /red is a value here, and the word is Lamp.red/, change(['var number = 0', 'red = 1cm\nvar number = 0'], ['show(new)', 'light[red] = on']));
  // Unknown
  refuses('on level in idle', /value can be unknown, but place cannot/, change(['place = new', 'place = seen']), 'place = seen');
  refuses('on press in every mode', /value can be unknown here/, change(['pressed(number)', 'pressed(number)\n    moved(seen)']), 'moved(seen)');
  assert.deepEqual(problemsOf(() => compileProgram(change(['pressed(number)', 'pressed(number)\n    if seen != unknown: moved(seen)'], ['press -> pressed 1', 'press -> pressed 1, moved 1']), 'small.zr')), []);
  refuses('on start', /the value can be unknown, but number cannot/, change(['on start: go idle', 'on start:\n  number = unknown\n  go idle']), 'number = unknown');
  refuses('on press in every mode', /true or false cannot be unknown/, change(['pressed(number)', 'pressed(number)\n    if (high if number > 1 else unknown): lamp = on']));
  // Ranges
  refuses('on press in every mode', /no limit was found for number;.*clamp/, change(['clamp(number + 1, 0, 3)', 'number + 1']), 'number = number + 1');
  refuses('on press in every mode', /53-bit/, change(['clamp(number + 1, 0, 3)', 'clamp((number + 3) * 9007199254740991, 0, 3)']));
  refuses('limit', /larger than a 53-bit integer/, change(['50mm', '9007199254740993mm']));
  refuses('on press in every mode', /finer/, change(['var number = 0', 'var share = 1cm\nvar number = 0'],
    ['pressed(number)', 'pressed(number)\n    share = clamp(share * (1mm/h * 1h/cm), 0cm, 1cm)\n    moved(share)']));
  refuses('on press in every mode', /total\(speed\) can leave the 53-bit/, change(['var number = 0', 'var speed = 3000L/s\nvar number = 0\noutput used(L)'], ['pressed(number)', 'pressed(number)\n    speed = 1L/s\n    used(total(speed))']));
  // Structure
  refuses('def show', /show calls itself/, change(['  lamp = on\n', '  lamp = on\n  show(value)\n']));
  refuses('limit', /depends on itself/, change(['limit = 50mm', 'limit = limit + 1mm']));
  refuses('order', /tick is missing/, change(['order: late, held, tick', 'order: late, held']));
  refuses('order', /no named rule lost/, change(['held, tick', 'held, tick, lost']));
  refuses('order', /late is listed twice/, change(['held, tick', 'held, tick, late']));
  refuses('order', /missing: add order: tick, late, held/, change(['order: late, held, tick\n', '']));
  refuses('on start', /can end without go/, change(['on start: go idle', 'on start: lamp = on']));
  refuses('on start', /^missing/, change(['on start: go idle\n', '']));
  refuses('mode spare', /no rule goes to spare/, small + 'mode spare\n');
  const pass = rules => `event press\nevent other\nsignal mode\non start: go run\nmode run:\n  on press:\n    go spare\n    go run\n  on other: go run\nmode spare${rules}\n`;
  refuses('mode spare', /only passes through spare within one rule/, pass(':\n  on other: go run'));
  assert.deepEqual(problemsOf(() => compileProgram(pass(''), 'small.zr')), []);
  // Time
  refuses('late in idle', /not now >= X instead of now < X/, change(['now >= entered + wait', 'now < entered + wait']));
  refuses('late in idle', /only as now >= X/, change(['now >= entered + wait', 'now - entered > wait']));
  refuses('late in idle', /cannot use total/, change(['now >= entered + wait', 'total(number) > wait']));
  refuses('every in idle', /every needs a name/, change(['  held: when high', '  every 3s: lamp = off\n  held: when high']));
  refuses('when 1 in busy', /uses time needs a name/, change(['when seen != unknown', 'when now >= entered and seen != unknown']));
  refuses('when 1 in busy', /uses time needs a name/, change(['when seen != unknown and seen > 9cm', 'when high for 5s']));
  refuses('held in idle', /must be fixed/, change(['for 5s', 'for 5s * number']));
  // Examples and parts that nothing uses
  refuses('example "a level"', /expected "moved 2" at 1s, got "moved 1" at 1s/, change(['-> moved 1', '-> moved 2']), '1s level 15 -> moved 2, lamp on');
  refuses('example "a level"', /expected nothing more, got "pressed 1"/, change(['press -> pressed 1', 'press']));
  refuses('example "a level"', /150 is not in -10..100/, change(['level 15', 'level 150']));
  refuses('var spare', /nothing reads/, small + 'var spare = 3\n');
  refuses('var spare', /nothing reads/, change(['var number = 0', 'var number = 0\nvar spare = 1'], ['pressed(number)', 'pressed(number)\n    spare = clamp(spare + 1, 0, 9)']));
  refuses('spare', /nothing uses this formula/, small + 'spare = 3\n');
  refuses('def spare', /nothing calls/, small + 'def spare(): go idle\n');
  refuses('output spare', /nothing sends/, small + 'output spare(cm)\n');
  refuses('signal spare', /nothing sets/, small + 'signal spare: yes|no = no\n');
  refuses('event spare', /no mode has a rule/, small + 'event spare\n');
  // Syntax
  refuses('line 36', /indent with spaces/, change(['  tick: every', '\ttick: every']));
  refuses('on turn in idle', /unexpected "now"/, change(['go busy', 'go busy now']));
  refuses('on level in idle', /whole; use a smaller unit/, change(['new > 0mm', 'new > 1.5cm']));
  refuses('on level in idle', /two values at a time/, change(['new > 0mm', '0mm < new < 5mm']));
  refuses('on level in idle', /use == to compare/, change(['new > 0mm', 'new = 0mm']));
  refuses('red in Lamp', /expected 2 columns/, change(['true    1cm', 'true']));
  // Every problem of one step is listed together.
  assert.deepEqual(problemsOf(() => compileProgram(change(['go busy', 'go bussy'], ['place = new', 'plase = new'], ['> 2cm', '> 2s']), 'small.zr')).map(({ id }) => id).sort(),
    ['on level in idle', 'on turn in idle', 'when 1 in busy']);
});

// Everything that the later steps of the compiler read, except the text of the lines.
function meaning(source) {
  const tree = readTree(source);
  const parts = parseProgram(tree);
  return JSON.stringify([parts, chosenNotes(tree, parts).map(({ id }) => id)], (key, value) => ['node', 'line', 'above'].includes(key) ? undefined : value);
}

// The places in a text where one space stands between two words or signs, and those where none stands between two signs or a word and a sign.
function gaps(text) {
  const single = [];
  const none = [];
  let start = 0;
  for (const line of text.split('\n')) {
    const indent = line.length - line.trimStart().length;
    let quoted = false;
    for (let i = indent; i < line.length; i++) {
      if (line[i] === '"') quoted = !quoted;
      if (quoted || i === indent) continue;
      if (line[i] === ' ' && line[i - 1] !== ' ' && line[i + 1] !== ' ') single.push(start + i);
      if (!/\s/.test(line[i - 1] + line[i]) && !/^\w\w$/.test(line[i - 1] + line[i]) && line[i] !== '"' && !line.slice(0, i).includes('#')) none.push(start + i);
    }
    start += line.length + 1;
  }
  return { single, none };
}

test('any number of spaces or tabs between two words means the same, or is refused with the ID', () => {
  const same = (work, text, wanted) => {
    let found;
    const problems = problemsOf(() => { found = work(text); });
    if (problems.length) assert.ok(problems.every(({ id, problem, source }) => id && problem && source !== undefined), text);
    else if (found !== wanted) assert.ok(problemsOf(() => compileProgram(text, 'small.zr')).length, 'accepted with another meaning:\n' + text);
    return !problems.length && found === wanted;
  };
  const everywhere = (work, text) => {
    const wanted = work(text);
    const { single, none } = gaps(text);
    let refused = 0;
    for (const [places, length] of [[single, 1], [none, 0]]) {
      for (const at of places) for (const space of ['  ', '\t', ' \t ']) if (!same(work, text.slice(0, at) + space + text.slice(at + length), wanted)) refused += length;
    }
    return { refused, places: single.length };
  };
  for (const source of [...programs, small]) {
    const { refused, places } = everywhere(meaning, source);
    // Only within a cell of a table do more spaces mean something else.
    assert.ok(places > 100 && refused <= 12, refused + ' of ' + places);
  }
  const forms = `add: event more
add in Lamp after red: blue  true  1cm
add in every mode after press: on more: pressed(1)
add in idle, busy: when number > 3: number = 0
set when 1 in busy: when seen != unknown: seen = unknown
set in mode idle: on turn(way): go busy
append to on press in every mode: go idle
append to show: lamp = off
remove on level in busy
remove example "a level"
remove light
`;
  const edited = changes => meaning(editSource(small, changes));
  assert.equal(everywhere(edited, forms).refused, 0);
  for (const edit of edits) assert.ok(everywhere(changes => meaning(editSource(tank, changes)), edit).refused <= 6);

  // All of them at once, with the same behavior.
  const input = ['0', '1000 level 60', '2000 press', '8000 turn left', '9000 level 95', '30000'];
  const wanted = compileProgram(small, 'small.zr');
  for (const space of ['  ', '\t', '\t  ']) {
    const wide = small.split('\n').map(line => /^ +(?:red|green)/.test(line) ? line : line.replace(/(?<=\S) (?=[^ ])(?=(?:[^"]*"[^"]*")*[^"]*$)/g, space)).join('\n');
    const program = compileProgram(wide, 'small.zr');
    assert.deepEqual(program.parts.map(({ id }) => id), wanted.parts.map(({ id }) => id));
    assert.deepEqual([...program.ranges], [...wanted.ranges]);
    assert.deepEqual(outputs(program, input), outputs(wanted, input));
    assert.equal(program.code, wanted.code);
    for (const { id } of wanted.parts) assert.equal(findPart(program.parts, id.startsWith('example') ? id : id.replaceAll(' ', space)).id, id);
  }
  // A tab separates cells like two spaces.
  assert.equal(meaning(small.replace(/^( +red) +true +/m, '$1\ttrue\t')), meaning(small));
  assert.equal(problemsOf(() => meaning(small.replace('true    1cm', 'true\t1cm\t2cm')))[0].id, 'red in Lamp');
  // Other space characters look like spaces, but are none.
  for (const space of ['\u00a0', '\u3000', '\f']) assert.match(problemsOf(() => meaning(small.replace('mode idle:', 'mode' + space + 'idle:')))[0].problem, /unexpected/);
  assert.match(problemsOf(() => meaning(small.replace('# chosen: a test\n', '# chosen: a test\r')))[0].problem, /carriage return/);
});

test('no line is passed over in silence', () => {
  for (const source of [...programs.slice(0, 3), small, small.replace('mode idle:', 'mode  idle:').replace('every mode:', 'every\tmode :')]) {
    const list = source.split('\n');
    for (const [i, line] of list.entries()) {
      if (!line.trim() || line.trim().startsWith('#')) continue;
      const indent = line.length - line.trimStart().length;
      // The deeper line comes before the lines that the part already has, so it takes their indentation.
      const next = list.slice(i + 1).find(text => text.trim() && !text.trim().startsWith('#')) ?? '';
      const deeper = Math.max(indent + 2, next.length - next.trimStart().length);
      for (const added of [' '.repeat(indent) + 'nonsense here !!', ' '.repeat(deeper) + 'nonsense here !!', ' '.repeat(deeper) + 'spare = 1']) {
        const problems = problemsOf(() => compileProgram([...list.slice(0, i + 1), added, ...list.slice(i + 1)].join('\n'), 'small.zr'));
        assert.ok(problems.length && problems.every(({ id, problem }) => id && problem), added + ' after ' + line);
      }
    }
  }
});

// Every kind of part alone, in pairs and triples, and with one or two kinds missing.
test('programs without some kinds of parts build without warnings', t => {
  const dir = directory(t);
  const kinds = {
    event: { top: ['event press'], rule: 'on press:' },
    value: { top: ['event level(0..9cm)'], rule: 'on level(new):' },
    every: { rule: 't: every 1s:', order: 't' },
    timed: { rule: 'u: when now >= entered + 1s:', order: 'u' },
    named: { rule: 'v: when 1 > 2:', order: 'v' },
    unnamed: { rule: 'when 1 > 2:' },
    variable: { top: ['var n = 0'], use: 'if n == 0: n = 1' },
    output: { top: ['output said(count)'], use: 'said(1)' },
    signal: { top: ['signal lamp: on|off = off'], use: 'lamp = on' },
    mode: { top: ['signal mode'] },
    table: { top: ['table Row:  size', '  one  1'], use: 'if any(x.size > 1 for x in Row): go a' },
    formula: { top: ['two = 2'], use: 'if two > 2: go a' },
    def: { top: ['def again(): go a'], use: 'again()' },
  };
  const names = Object.keys(kinds);
  const sets = [];
  for (let bits = 0; bits < 2 ** names.length; bits++) {
    const set = names.filter((_, i) => bits >> i & 1);
    if (set.length <= 3 || set.length >= names.length - 2) sets.push(set.map(name => kinds[name]));
  }
  const drivers = new Map();
  const codes = sets.map((set, i) => {
    const uses = set.flatMap(({ use }) => use ?? []);
    const order = set.flatMap(({ order }) => order ?? []);
    const rules = set.flatMap(({ rule }) => rule ? ['  ' + rule, ...['go a', ...uses].map(line => '    ' + line)] : []);
    const source = [...set.flatMap(({ top }) => top ?? []), ...(order.length ? ['order: ' + order.join(', ')] : []), 'on start:', '  go a', ...uses.map(line => '  ' + line), rules.length ? 'mode a:' : 'mode a', ...rules].join('\n');
    const program = compileProgram(source, 'p' + i + '.zr');
    drivers.set(program.driver.replaceAll('p' + i + '_', 'p_').replace(/const rules\[\].*/, ''), program.code + program.driver);
    return program.code;
  });
  const builds = (name, text) => {
    writeFileSync(join(dir, name), text);
    assert.equal(spawnSync('clang', ['-fsyntax-only', '-Wall', '-Wextra', '-Werror', '-I', root, join(dir, name)], { encoding: 'utf8' }).stderr, '');
  };
  assert.equal(sets.length, 470);
  builds('all.c', codes.join('\n'));
  // The names of the rules in the driver change nothing about the warnings.
  for (const text of drivers.values()) builds('driver.c', text);
  builds('least.c', codes[0]);
});

test('a program that stopped does nothing more, whichever function is called', t => {
  const dir = directory(t);
  // `breaker` makes d unknown, and the unnamed rule then runs without an end.
  const { code } = compileProgram(`event press
event level(0..9cm)
output hit(count)
var d: s or unknown = 2s
var t = now
var n = 0
var high: cm or unknown = unknown
flow = 1L/h if d == unknown else 2L/h
used = total(flow)
order: breaker, r, held, again
on start: go a
every mode:
  on press: hit(2)
  on level(new):
    high = new
    if used > 5L: hit(4)
  breaker: when now >= entered + 5s: d = unknown
  r: when now >= t + d: hit(1)
  held: when high != unknown and high > 3cm for 3s: hit(5)
  again: every 700ms: n = clamp(n + 1, 0, 3)
mode a:
  when d == unknown: n = clamp(n + 1, 0, 5)
  when n > 100: hit(n)
`, 'stop.zr');
  writeFileSync(join(dir, 'stop.c'), code + `#include <assert.h>
void stop_output_hit(void *host, int64_t now, int64_t value0) { (void)now; (void)value0; ++*(int *)host; }
int main(void) {
  int hits = 0;
  stop_Machine m;
  for (int again = 0; again < 2; again++) {
    assert(stop_start(&m, 0, &hits) && stop_deadline(&m) == 700);
    assert(!stop_advance(&m, 10000) && m.stopped && m.now == 5000);
    int before = hits;
    for (int64_t now = 0; now < 20000; now += 2500) {
      assert(stop_deadline(&m) == -1);
      assert(!stop_advance(&m, now) && !stop_event_press(&m, now) && !stop_event_level(&m, now, 5) && !stop_event_level(&m, now, 500));
    }
    assert(m.now == 5000 && hits == before);
  }
  return 0;
}
`);
  const built = spawnSync('clang', ['-Wall', '-Wextra', '-Werror', '-fsanitize=undefined,address', '-fno-sanitize-recover=all', 'stop.c', '-o', 'stop'], { cwd: dir, encoding: 'utf8' });
  assert.equal(built.stderr, '');
  const result = spawnSync(join(dir, 'stop'), { encoding: 'utf8' });
  assert.equal(result.stderr, '');
  assert.equal(result.status, 0);
});

test('programs with a word in the wrong place are refused without an error of the compiler itself', () => {
  const word = /\s+|[A-Za-z_]\w*(?:\.\w+)?|\d+[A-Za-z]*(?:\/\w+)?|[<>=!]=|./g;
  for (let seed = 0; seed < 600; seed++) {
    const { below, pick } = randomEvents(0, seed);
    const list = randomProgram(seed % 100).match(RegExp(word.source + '|\\n', 'g'));
    for (let i = below(3); i >= 0; i--) {
      const at = below(list.length);
      if (/^\s+$/.test(list[at])) continue;
      list.splice(at, pick([0, 1, 1]), ...pick([[], ['unknown'], [pick(list)], [pick(list)]]));
    }
    const source = list.join('');
    for (const { id, problem } of problemsOf(() => compileProgram(source, 'broken.zr'))) {
      assert.ok(id && !/compiler bug|undefined|not a function|not iterable|Cannot|BigInt|too many ways|still growing/.test(problem), id + ': ' + problem + '\n' + source);
    }
  }
});

test('ranges are found for every mode and through conditions', () => {
  const { ranges, results } = compileProgram(tank, 'tank.zr');
  assert.deepEqual(ranges.get('var attempt'), { 'starting, idle, fault, manual': '0..3', 'opening, closing, filling': '1..3', waiting: '1..2' });
  assert.equal(ranges.get('var goal'), '150..377cm');
  assert.equal(ranges.get('var level'), '0..400cm or unknown');
  assert.equal(results.get('highest_target'), '377cm');
  const range = (...pairs) => compileProgram(change(...pairs), 'small.zr').ranges.get('var number');
  assert.equal(range(), '0..3');
  assert.equal(range(['number = clamp(number + 1, 0, 3)', 'if number < 1000: number = number + 1']), '0..1000');
  assert.equal(range(['number = clamp(number + 1, 0, 3)', 'if number != 1000: number = number + 1']), '0..1000');
  assert.equal(range(['number = clamp(number + 1, 0, 3)', 'number = 0 if number >= 7 else number + 1']), '0..7');
  assert.equal(range(['number = clamp(number + 1, 0, 3)', 'number = number + 1'], ['  tick: every', '  when number > 20: number = 0\n  tick: every']), '0..21');

  // A value that is reached only after many rounds keeps its limits, and one that follows a growing value does too.
  const head = 'event press\noutput far(cm)\nsignal mode\n';
  const found = source => compileProgram(head + source, 'small.zr').ranges;
  const late = found('output said(ms)\nvar n = 0\nvar until = now\non start: go run\nmode run:\n  on press:\n    if n < 8: n = n + 1\n    else: until = now + 10s\n    said(until - now)\n    far(1cm * n)\n');
  assert.equal(late.get('var until'), 'any time');
  const modes = last => 'on start: go m0\n' + Array.from({ length: 12 }, (_, i) => `mode m${i}:\n  on press:\n    ${i < 11 ? 'go m' + (i + 1) : last}\n`).join('');
  const chain = found('var g = 0cm\nvar h = 0cm\n' + modes('g = clamp(g + 1mm, 0cm, 40cm)\n    h = g + 45cm\n    far(h)\n    go m0'));
  assert.deepEqual([chain.get('var g'), chain.get('var h')], ['0..40cm', '0..85cm']);
  const back = found('var g = 0cm\nvar h = 0cm\n' + modes('h = g + 45cm\n    g = h - 45cm\n    far(h)\n    go m0'));
  assert.deepEqual([back.get('var g'), back.get('var h')], ['0cm', '0..45cm']);
  // The documentation names this limit of the compiler.
  assert.match(problemsOf(() => found('var left = 9\nvar done = 0\non start: go run\nmode run:\n  on press:\n    if left > 0:\n      left = left - 1\n      done = done + 1\n    far(1cm * done)\n'))[0].problem, /no limit was found for done/);
});

test('a value that leaves its limits only until the next statement keeps them', t => {
  const program = (body, top = '') => `event tick
event cap(0..100)
output out(count)
var x = 0
var c = 0
${top}on start: go a
every mode:
  on tick:
${body.split('\n').map(line => '    ' + line).join('\n')}
    out(x)
  on cap(n): c = n
mode a
`;
  const range = (...args) => compileProgram(program(...args), 'small.zr').ranges.get('var x');
  assert.equal(range('x = clamp(x + 1, 0, c + 5)'), '0..105');
  assert.equal(range('x = x + 1\nx = clamp(x, 0, c + 5)'), '0..105');
  assert.equal(range('x = x + 1\ntidy()', 'def tidy(): x = clamp(x, 0, c + 5)\n'), '0..105');
  assert.equal(range('if c > 3:\n  x = x + 1\n  x = x + 9\n  x = clamp(x, 0, c + 5)\n  return'), '0..105');
  assert.equal(range('x = clamp(x, 0, c + 5)\nx = x + 1\nx = x + c'), '0..206');
  // On one way through the rule, the value stays without a limit.
  for (const body of ['x = x + 1\nif c > 3: x = clamp(x, 0, c + 5)', 'x = x + 1\nif c > 3: return\nx = clamp(x, 0, c + 5)']) {
    assert.match(problemsOf(() => compileProgram(program(body), 'small.zr'))[0]?.problem ?? '', /no limit was found for x/, body);
  }
  const input = ['0', ...Array.from({ length: 400 }, (_, i) => i + 1 + (i % 50 === 30 ? ' cap ' + [100, 7, 60, 0][i % 4] : ' tick'))];
  assert.equal(both(t, program('x = x + 1\nx = clamp(x, 0, c + 5)'), input).length, 392);
});

test('limits in other units and through a table are found', () => {
  const range = condition => compileProgram(`event tap
event back
output said(count)
table Lamp:  cap
  red        30
  green      50
limit = 90cm
var n = 0
on start: go a
mode a:
  on tap:
    if ${condition}: n = n + 1
    said(n)
    if 1cm * n > limit: said(-1)
    for a in Lamp: said(a.cap)
  on back:
    if n > 0: n = n - 1
`, 'small.zr').ranges.get('var n');
  for (const [condition, high] of [
    ['n * 1s < 1min', 60], ['n * 1cm < 500mm', 50], ['n * 2cm < limit', 45], ['n * 2 < 100', 50], ['3 * n + 5 <= 65', 21], ['limit - n * 2cm > 0cm', 45], ['n * -3 > -30', 10], ['n * 1s != 1min', 60],
    ['any(n < a.cap for a in Lamp)', 50], ['not any(n >= a.cap for a in Lamp)', 30],
  ]) assert.equal(range(condition), '0..' + high, condition);
});

test('the compiler always ends, and names the part when it gives up', () => {
  const head = 'event press\noutput said(count)\n';
  const many = (count, line) => Array.from({ length: count }, (_, i) => line(i)).join('');
  const refused = (id, pattern, source) => {
    const begun = performance.now();
    const problems = problemsOf(() => compileProgram(head + source, 'small.zr'));
    assert.ok(performance.now() - begun < 20_000);
    assert.ok(problems.some(item => item.id === id && pattern.test(item.problem)), JSON.stringify(problems).slice(0, 1000));
  };
  const mode = lines => 'on start: go a\nmode a:\n  on press:\n    ' + lines.join('\n    ') + '\n';
  refused('f0', /too many ways/, 'var n = 0\nf0 = n + 1\n' + many(40, i => `f${i + 1} = f${i} - f${i}\n`) + mode(['n = 1', 'said(f40)']));
  refused('def d1', /too many ways/, 'def d0(): said(1)\n' + many(40, i => `def d${i + 1}():\n  d${i}()\n  d${i}()\n`) + mode(['d40()']));
  refused('on press in a', /nested too deeply/, mode(['said(' + '('.repeat(20_000) + '1' + ')'.repeat(20_000) + ')']));
  refused('example "long"', /can wake the rules 200000 times/, 'order: t\non start: go a\nmode a:\n  on press: said(2)\n  t: every 1ms: said(1)\nexample "long":\n  9000000s\n');
  // Many conditions in one line are no reason to give up.
  const long = compileProgram(head + many(40, i => `var v${i} = 0\n`) + mode(['if ' + Array.from({ length: 40 }, (_, i) => `v${i} == 1`).join(' and ') + ': said(1)', 'else: said(2)', ...Array.from({ length: 40 }, (_, i) => `v${i} = 1`)]), 'small.zr');
  assert.equal(long.ranges.get('var v39'), '0..1');
  // Values that show their type only through a table, a mode or not at all
  const word = compileProgram(head + 'table Lamp:  size\n  red  4\n  green  5\nvar a = Lamp.red\nvar m = mode.a\nchosen_row = Lamp.green\nvar b = chosen_row.size\nnone = unknown\n' + mode(['said(a.size)', 'a = green', 'if m == mode: said(b)', 'm = mode', 'b = 3', 'if none == unknown: said(1)']), 'small.zr');
  assert.deepEqual([word.ranges.get('var a'), word.ranges.get('var b')], ['red|green', '3..5']);
  refused('var c', /cannot read a variable/, 'var v = 1\ntable Lamp:  size\n  red  v\nfirst_row = Lamp.red\nvar c = first_row.size\n' + mode(['v = 2', 'said(c)']));
});

test('a value that leaves its range within a rule is the same in C', t => {
  const head = 'event press\noutput said(count)\nsignal mode\n';
  assert.deepEqual(both(t, head + `var n = 0
on start: go run
mode run:
  on press:
    n = n - 5
    said(n)
    n = clamp(n + 6, 0, 3)
`, ['0', '1 press', '2 press']), ['0 mode run', '1 said -5', '2 said -4']);
  assert.deepEqual(both(t, head + `var level: cm or unknown = unknown
var first = 70000
on start:
  if level == unknown: said(first)
  level = 0cm
  first = 1
  go run
mode run:
  on press:
    if level == 0cm: said(first)
`, ['0', '1 press']), ['0 said 70000', '0 mode run', '1 said 1']);
});

test('the time to wake up is only calculated where its condition allows it', t => {
  const source = `event set(0..9000000000000)
event clear
output said(one|two|three|four)
signal mode
var wait: ms or unknown = unknown
var far = 0
order: one, two, three, four
on start: go run
mode run:
  on set(new):
    wait = 1ms * new
    far = new
  on clear: wait = unknown
  one: when wait != unknown and now >= entered + wait: said(one)
  two: when far < 40 and now >= entered + far * 1h: said(two)
  three: when wait == unknown or now >= entered + wait * 2: said(three)
  four: when (now >= entered + 5s if far >= 40 else now >= entered + far * 1h): said(four)
`;
  assert.deepEqual(both(t, source, ['0', '1 set 9000000000000', '4000 set 6000', '20000 set 1', '3600000 clear', '3600001']), [
    '0 mode run', '0 said two', '0 said three', '0 said four', '5000 said four', '6000 said one', '12000 said three', '3600000 said two', '3600000 said four',
  ]);
  // The condition of a rule with `for` is also calculated before the unnamed rules have run.
  assert.deepEqual(both(t, `event press
output said(count)
signal mode
var level: cm or unknown = 1cm
order: low
on start: go run
mode run:
  on press: level = unknown
  when level == unknown: level = 0cm
  low: when level - 5cm < 0cm for 2s: said(1)
`, ['0', '1000 press', '9000']), ['0 mode run', '3000 said 1']);
});

test('units convert exactly and outputs round down, also below zero', t => {
  const source = `event set(-10000..10000mm)
output depth(cm)
output exact(mm)
output share(cm/min)
output moved(mm)
output sum(L)
signal mode
var last: mm or unknown = unknown
var flow = 0dL/min
on start:
  exact(2cm/min * 90s)
  moved(1cm/h * 90min)
  share(1mm/s)
  go run
mode run:
  on set(new):
    depth(new)
    depth(-new)
    exact(abs(new) if last == unknown else new - last)
    if new == 1cm: depth(3 * new + 2mm)
    last = new
    flow = 6dL/min if new > 0mm else -6dL/min
    sum(total(flow))
`;
  assert.deepEqual(both(t, source, ['0', '0 set -1', '60000 set 10', '119999 set -10000', '120000 set 10000']), [
    '0 exact 30', '0 moved 15', '0 share 6', '0 mode run',
    '0 depth -1', '0 depth 0', '0 exact 1', '0 sum 0',
    '60000 depth 1', '60000 depth -1', '60000 exact 11', '60000 depth 3', '60000 sum -1',
    '119999 depth -1000', '119999 depth 1000', '119999 exact -10010', '119999 sum -1',
    '120000 depth 1000', '120000 depth -1000', '120000 exact 20000', '120000 sum -1',
  ]);
});

test('named rules run once each time their condition becomes true, and unnamed ones while it is true', t => {
  const source = `event level(0..100cm)
event swap
output said(once|again|beat|slow)
signal mode
var level = 0cm
var left = 0
order: slow, once, again, beat
on start: go first
every mode:
  on level(new): level = new
  slow: when level > 50cm and now >= entered + 7s: said(slow)
mode first:
  once: when level > 50cm: said(once)
  again: when level > 50cm for 3s: said(again)
  beat: every 10s: said(beat)
  on swap:
    left = 2
    go second
mode second:
  when left > 0:
    left = left - 1
    if left == 0: go first
`;
  assert.deepEqual(both(t, source, [
    '0', '1000 level 60', '1500 level 70', '6000 level 10', '6000 level 60', '8000 level 0', '8500 level 60', '12000 swap', '30000',
  ]), [
    '0 mode first', '1000 said once', '4000 said again',
    '6000 said once', '7000 said slow', '8500 said slow', '8500 said once', '10000 said beat', '11500 said again',
    // Leaving and entering the mode within one event starts its rules anew. The rule of every mode is not true again before 19s.
    '12000 mode second', '12000 mode first', '12000 said once', '15000 said again', '19000 said slow', '22000 said beat',
  ]);
});

test('at one moment the order decides, the list starts again after each rule, and events come later', t => {
  const source = (order, inner = '') => `event press
event stop
output said(one|two|three|pressed)
signal mode
var ready = false
order: ${order}
on start: go run
mode run:
  one: every 5s:
    said(one)
    ready = true
  two: when now >= entered + 5s: said(two)
  three: when ready for 5s: said(three)
  on press: said(pressed)
  on stop: go rest${inner}
mode rest
`;
  const input = ['0', '5000 press', '10000', '10000 stop', '20000'];
  assert.deepEqual(both(t, source('three, two, one'), input), ['0 mode run', '5000 said two', '5000 said one', '5000 said pressed', '10000 said three', '10000 said one', '10000 mode rest']);
  assert.deepEqual(both(t, source('one, two, three'), input), ['0 mode run', '5000 said one', '5000 said two', '5000 said pressed', '10000 said one', '10000 said three', '10000 mode rest']);
});

test('a time condition with a formula, not, or and a loop over a table wakes the program', t => {
  const source = `event press
output said(open|shut|row)
signal lit[Lamp]: on|off = off
signal mode
table Lamp:  delay
  red        2s
  green      4s
var pressed = now
rested = now >= pressed + 3s
order: open, shut, row
on start: go run
mode run:
  on press: pressed = now
  open: when rested: said(open)
  shut: when not rested: said(shut)
  row: when any(lit[a] == off and now >= pressed + a.delay for a in Lamp):
    for a in Lamp:
      if lit[a] == off and now >= pressed + a.delay:
        lit[a] = on
        said(row)
`;
  assert.deepEqual(both(t, source, ['0', '10000 press', '20000']), [
    '0 mode run', '0 said shut', '2000 lit red on', '2000 said row', '3000 said open', '4000 lit green on', '4000 said row',
    '10000 said shut', '13000 said open',
  ]);
});

test('rules that never end stop with an error, in the interpreter and in C', t => {
  const loop = `event press
event swap
output said(count)
signal mode
var on_now = false
var other = false
order: flip, flop
on start: go run
every mode:
  on press:
    on_now = true
    said(1)
  on swap: other = true
mode run:
  when on_now and not other: other = other
  flip: when other: go rest
mode rest:
  flop: when true: go run
`;
  const { program, run } = both(t, loop);
  const message = /^at 5ms the rules ran 1000 times without an end; the next one is when 1 in run$/;
  assert.deepEqual(outputs(program, ['0', '4']), ['0 mode run']);
  assert.throws(() => outputs(program, ['0', '5 press']), { message });
  const native = run(['0', '5 press', '6']);
  assert.match(native.error, message);
  assert.deepEqual(native.lines, ['0 mode run', '5 said 1']);
  // Two named rules that send the program back and forth.
  assert.throws(() => outputs(program, ['0', '5 swap']), /^Error: at 5ms the rules ran 1000 times/);
  assert.match(run(['0', '5 swap']).error, /^at 5ms the rules ran 1000 times/);
  assert.match(problemsOf(() => compileProgram(loop + 'example "press":\n  0s -> mode run\n  1s press -> said 1\n', 'small.zr'))[0].problem, /ran 1000 times/);
});

test('times and values at the limits are treated alike by the interpreter and C', t => {
  const { program, run } = both(t, small);
  const last = 2 ** 42;
  for (const input of [['0', last + ' level 100'], [last + ' level -10'], ['0', last - 1 + ' press', String(last)]]) {
    const native = run(input.length > 1 ? [String(last - 20_000), ...input.slice(1)] : input);
    assert.equal(native.error, '');
    assert.deepEqual(outputs(program, input.length > 1 ? [String(last - 20_000), ...input.slice(1)] : input), native.lines);
  }
  for (const input of [[String(last + 1)], ['0', '1 level 101'], ['0', '1 level -11'], ['0', '1 turn on'], ['0', '1 turn'], ['0', '1 press 1'], ['0', '1 nothing'], ['5', '4']]) {
    assert.throws(() => outputs(program, input), input.join());
    assert.match(run(input).error, /invalid time, event or value/, input.join());
  }
});

test('the generated C is called like that of a JSON machine and does not depend on how the file is reached', t => {
  const dir = directory(t);
  writeFileSync(join(dir, 'small.zr'), small);
  mkdirSync(join(dir, 'other'));
  symlinkSync(join(dir, 'small.zr'), join(dir, 'other', 'link.zr'));
  const c = path => {
    const output = join(dir, 'out.c');
    const result = zera('build', path, '-o', output);
    assert.equal(result.status, 0, result.stderr);
    return readFileSync(output, 'utf8');
  };
  const code = c(join(dir, 'small.zr'));
  assert.equal(c(join(dir, 'other/link.zr')), code);
  assert.equal(c(join(dir, 'other/../small.zr')), code);
  assert.doesNotMatch(code, /malloc|calloc/);
  copyFileSync(join(dir, 'small.zr'), join(dir, '2 small-문.zr'));
  assert.match(c(join(dir, '2 small-문.zr')), /bool z2_small___start\(/);
  writeFileSync(join(dir, 'host.c'), `#include "out.c"
#include <assert.h>
#include <stdio.h>
void small_output_moved(void *host, int64_t now, int64_t value0) { (void)now; *(int64_t *)host = value0; }
void small_output_side(void *host, int64_t now, int64_t value0) { (void)host; (void)now; (void)value0; }
void small_output_pressed(void *host, int64_t now, int64_t value0) { (void)host; (void)now; (void)value0; }
void small_output_lamp(void *host, int64_t now, int64_t value0) { (void)host; (void)now; (void)value0; }
void small_output_light(void *host, int64_t now, int64_t value0, int64_t value1) { (void)host; (void)value0; (void)value1; printf("%d ", (int)now); }
void small_output_mode(void *host, int64_t now, int64_t value0) { (void)host; (void)now; (void)value0; }
int main(void) {
  int64_t moved = 0;
  small_Machine m;
  assert(!small_start(&m, -1, &moved));
  assert(small_start(&m, 0, &moved));
  assert(small_deadline(&m) == 10000);
  assert(small_event_level(&m, 1000, 60) && moved == 6);
  assert(small_deadline(&m) == 2000);
  assert(!small_event_level(&m, 1500, 101) && m.now == 1000);
  assert(!small_event_turn(&m, 1500, small_word_on) && m.now == 1000);
  assert(!small_advance(&m, 999));
  while (small_deadline(&m) < 9000) assert(small_advance(&m, small_deadline(&m)));
  assert(small_deadline(&m) == 10000);
  return 0;
}
`);
  c(join(dir, 'small.zr'));
  const built = spawnSync('clang', ['-Wall', '-Wextra', '-Werror', '-fsanitize=undefined', '-fno-sanitize-recover=all', 'host.c', '-o', 'host'], { cwd: dir, encoding: 'utf8' });
  assert.equal(built.stderr, '');
  const result = spawnSync(join(dir, 'host'), { encoding: 'utf8' });
  assert.equal(result.stderr, '');
  assert.equal(result.stdout, '2000 6000 ');
  const taken = small + 'table word:  x\n  on  1\ndef last(): lamp = on if any(a.x == 1 for a in word) else off\n';
  assert.match(problemsOf(() => compileProgram(taken.replace('tick: every 10s: lamp = off', 'tick: every 10s: last()'), 'small.zr')).map(({ problem }) => problem).join(), /generated C would use one name|also the name/);
});

test('edits change only the lines of their parts', () => {
  const source = `# 물탱크 설정

size = 3cm   # 크기
# about the next one
var a = 0cm      # first


event go_on
event other
output out(cm)
on start: go idle      # begin
mode idle:

  # the button
  on go_on: a = size # short
  # below

  when a > 5cm: a = 0cm
  when a > 4cm: a = 1cm
mode rest   # nothing
def f(x): out(x)     # sends

# the end`;
  const edited = (changes, ...pairs) => {
    let expected = source;
    for (const [from, to] of pairs) {
      assert.equal(expected.split(from).length, 2, from);
      expected = expected.replace(from, () => to);
    }
    assert.equal(editSource(source, changes), expected);
    assert.equal(editSource(source.replaceAll('\n', '\r\n'), changes), expected.replaceAll('\n', '\r\n'));
  };
  edited('set: size = 4cm', ['size = 3cm   # 크기', 'size = 4cm']);
  edited('add after a: var b = 1cm  # 둘', ['# first\n', '# first\nvar b = 1cm  # 둘\n']);
  edited('append to go_on in idle: go rest', ['  on go_on: a = size # short\n', '  on go_on:\n    a = size # short\n    go rest\n']);
  edited('append to f:\n  if x > 1cm:\n    out(x)', ['def f(x): out(x)     # sends\n', 'def f(x):\n  out(x)     # sends\n  if x > 1cm:\n    out(x)\n']);
  edited('add in rest:\n    on other:\n        go idle', ['mode rest   # nothing\n', 'mode rest:   # nothing\n  on other:\n      go idle\n']);
  edited('remove when 1 in idle\nset when 2 in idle: when a > 3cm: a = 0cm', ['  when a > 5cm: a = 0cm\n  when a > 4cm: a = 1cm\n', '  when a > 3cm: a = 0cm\n']);
  edited('remove go_on in idle\nremove when 1 in idle\nremove when 2 in idle', ['mode idle:\n', 'mode idle\n'], ['  on go_on: a = size # short\n', ''], ['  when a > 5cm: a = 0cm\n  when a > 4cm: a = 1cm\n', '']);
  edited('add:\n  # why\n  event x\n  event y', ['def f(x): out(x)     # sends\n', 'def f(x): out(x)     # sends\n# why\nevent x\nevent y\n']);
  edited('add in idle, rest: on other: a = 2cm', ['def f(x): out(x)     # sends\n', 'def f(x): out(x)     # sends\n\nmode idle, rest:\n  on other: a = 2cm\n']);

  // A CRLF file whose last line has no end
  const open = 'event press\r\non start: go a\r\nmode a:\r\n  on press: go a';
  assert.equal(editSource(open, 'add: event more'), open + '\r\nevent more');
  assert.equal(editSource(open, 'add in a: when 1 > 2: go a'), open + '\r\n  when 1 > 2: go a');
  assert.equal(editSource(open + '\r\nevent more', 'remove event more'), open);
  assert.equal(editSource(open + '\r\n', 'add: event more'), open + '\r\nevent more\r\n');

  const refuses = (changes, pattern) => assert.match(problemsOf(() => editSource(source, changes)).map(({ id, problem }) => id + ': ' + problem).join('\n'), pattern);
  refuses('set: height = 4cm', /^edit 1: height does not exist at the top level$/);
  refuses('set: size = 4cm\nremove lost\nadd: event other', /^edit 2: lost .*\nedit 3: event other already exists; use set/);
  refuses('set in idle: when a > 1cm: a = 0cm', /needs its number/);
  refuses('set when 3 in idle: when a > 1cm: a = 0cm', /when 3 does not exist in idle/);
  refuses('add in idle after lost: on other: go rest', /lost does not exist in idle/);
  refuses('set in lost: on other: go rest', /no block lost/);
  refuses('append to size: go rest', /takes no statements/);
  refuses('change size', /expected add/);
  assert.throws(() => editSource(source, '# nothing'), /at least one change/);
});

test('set takes the ID of the part before the colon too', () => {
  const same = (edit, plain) => assert.equal(editSource(tank, edit), editSource(tank, plain), edit);
  const order = 'reporting, flat, too_long, dry, silent, stuck, retry, refill';
  for (const edit of ['set order: ' + order, 'set order: order: ' + order, 'set order:\n  order: ' + order]) same(edit, 'set: order: ' + order);
  const refill = 'when level <= low_level: begin(2)';
  for (const edit of ['set refill in mode idle:\n  refill: ' + refill, 'set refill in idle: ' + refill, 'set refill in idle: refill: ' + refill]) same(edit, 'set in idle: refill: ' + refill);
  same('set flat in filling: every 9s:\n  go idle', 'set in filling:\n  flat: every 9s:\n    go idle');
  same('set def shut: def shut():\n  send(close)', 'set: def shut():\n  send(close)');
  same('set shut: def shut(): send(close)', 'set: def shut(): send(close)');
  same('set leak in Alarm: leak  false  leaking', 'set in Alarm: leak  false  leaking');
  same('set when 1 in starting: when closed: go idle', 'set in starting when 1: when closed: go idle'.replace('in starting when 1', 'when 1 in starting'));
  const refused = (edit, reason) => assert.throws(() => editSource(tank, edit), error => reason.test(error.problems[0].problem), edit);
  refused('set travel_limit: 30s', /expected all of travel_limit/);
  refused('set def shut: send(close)', /expected all of def shut/);
  refused('set def shut:\n  def shut(): send(close)\n  def send(command): valve(command)', /and nothing else/);
  refused('set travel_limit: low_level = 30cm', /expected all of travel_limit/);
  refused('set refill: ' + refill, /does not exist at the top level; it is in idle/);
  refused('set nothing in idle: ' + refill, /nothing does not exist in idle/);
});

test('no comment of an edit is lost, and each stays with the part it was written for', t => {
  const file = join(directory(t), 'tank.zr');
  const marks = (changes, source = tank) => {
    writeFileSync(file, source);
    const result = json('edit', file, changes);
    return { ...result, marks: json('assumptions', file).assumptions.filter(({ chosen }) => /^mark/.test(chosen)).map(({ id, chosen }) => id + ': ' + chosen) };
  };
  const appended = marks('append to shut:\n  horn = off\n  # chosen: mark 1\nappend to resume:\n    horn = off\n\n    # chosen: mark 2\n');
  assert.deepEqual([appended.changed, appended.marks], [['def shut', 'def resume'], ['def shut: mark 1', 'def resume: mark 2']]);
  assert.match(readFileSync(file, 'utf8'), /^def shut\(\):\n(?:  .*\n)*  horn = off\n  # chosen: mark 1\n(?!  )/m);
  // The file already has the comments of an earlier edit.
  const again = marks('append to shut:\n  horn = on\n  # chosen: mark 3', readFileSync(file, 'utf8'));
  assert.deepEqual([again.changed, again.marks], [['def shut'], ['def shut: mark 1', 'def shut: mark 3', 'def resume: mark 2']]);
  assert.match(readFileSync(file, 'utf8'), /\n  horn = off\n  # chosen: mark 1\n  horn = on\n  # chosen: mark 3\n(?!  )/);
  // `set` replaces the comment below the part, and tells so.
  const replaced = readFileSync(file, 'utf8').split('\n').slice(0, -1).join('\n');
  const without = marks('set: ' + zera('get', file, 'resume').stdout.replace(/\n  # chosen: mark 2/, '').trim(), replaced);
  assert.deepEqual([without.changed, without.chosenRemoved, without.marks], [['def resume'], ['def resume'], ['def shut: mark 1', 'def shut: mark 3']]);
  for (const [changes, id] of [
    ['set:\n  flow_check = 15s\n  # chosen: mark', 'flow_check'], ['set: flow_check = 15s\n  # chosen: mark', 'flow_check'],
    ['add in Alarm after leak:\n  spare  true  false\n  # chosen: mark', 'spare in Alarm'],
    ['set in idle:\n  refill: when level <= low_level and rested: begin(1)\n  # chosen: mark', 'refill in idle'],
    ['add after shut:\n  example "more":\n    0s -> valve close, mode starting\n  # chosen: mark', 'example "more"'],
  ]) {
    const result = marks(changes);
    assert.deepEqual([result.changed, result.marks], [[id], [id + ': mark']], changes);
  }
  // A comment above a part, too, counts as a change of that part.
  for (const [changes, id] of [
    ['set:\n  # chosen: mark\n' + zera('get', file, 'flow_check').stdout.trim().replace(/^/gm, '  '), 'flow_check'],
    ['set in every mode:\n  # chosen: mark\n  on flow(new): rate = new', 'on flow in every mode'],
    ['set in Alarm: # chosen: mark\n' + zera('get', file, 'leak in Alarm').stdout.trim().replace(/^/gm, '  '), 'leak in Alarm'],
  ]) {
    const result = marks(changes);
    assert.deepEqual([result.changed, result.marks], [[id], [id + ': mark']], changes);
  }
  // `remove` leaves the comment above, which passes to what follows.
  const small = lines => `event e\non start: go a\nmode a:\n  on e: go b\n${lines}  when 1 > 2: go b\nmode b\n`;
  for (const [lines, id] of [['  # chosen: mark\n', 'mode a'], ['# chosen: mark\n', 'mode b']]) {
    const result = marks('remove when 1 in a', small(lines));
    assert.deepEqual([result.changed, result.marks], [[id], [id + ': mark']], lines);
  }

  const source = `limit = 3cm
  # below limit
event e
event f

mode idle:
  # above e
  on e:
    go idle
    # ends e
  on f: go rest
  # ends idle
mode rest

# above shut
def shut():
  go idle
  # ends shut
# above late
late = 4cm
# end`;
  const forms = `add after limit:
  size = 2cm
  var a = 0cm

append to shut:
  if size > limit:
    go rest
  go idle
append to e in idle: go rest
add in idle after on e:
  when size > late:
    go rest
add in rest:
  on f: go idle
set in idle:
  on f:
    go idle
set:
  late = 5cm
remove event f`;
  const kept = text => text.split('\n').filter(line => line.includes('#')).map(line => line.trim());
  for (const [from, to] of [[source, forms], [source.replaceAll('\n', '\r\n'), forms]]) {
    // `set` and `remove` take the comments below their part with them, and here neither has one.
    assert.deepEqual(kept(editSource(from, to)).sort(), kept(source).sort());
    const list = to.split('\n');
    for (let i = 0; i <= list.length; i++) {
      for (let indent = 0; indent <= 8; indent++) {
        const changes = [...list.slice(0, i), ' '.repeat(indent) + '# mine', ...list.slice(i)].join('\n');
        let result;
        const problems = problemsOf(() => { result = editSource(from, changes); });
        if (problems.length) assert.match(problems[0].problem, /comment/, changes);
        else {
          assert.deepEqual(kept(result).sort(), [...kept(source), '# mine'].sort(), changes);
          assert.equal(meaning(result), meaning(editSource(from, to)), changes);
        }
        // Before the first change, after the last one, which is a remove, and at the left margin between two, it has no part.
        assert.equal(problems.length > 0, i === 0 || i === list.length || (indent === 0 && /^(?:\S|$)/.test(list.slice(i).find(line => line) ?? '')), changes);
      }
    }
  }
  const refuses = (changes, id, pattern) => {
    const [found] = problemsOf(() => editSource(source, changes));
    assert.equal(found?.id, id, changes);
    assert.match(found.problem, pattern);
  };
  refuses('append to shut:\n  # only', 'edit 1', /a comment alone cannot be added/);
  refuses('set: # only', 'edit 1', /a comment alone cannot be added/);
  refuses('remove late # why', 'edit 1', /no place for a comment/);
  refuses('remove late\n  # why', 'edit 1', /no place for a comment/);
  refuses('set: late = 5cm\n\n# about the next', 'line 3', /belongs to no change/);

  // A comment at the end of a part goes with it and never to the next one.
  const edited = (changes, from, to) => assert.equal(editSource(source, changes), source.replace(from, () => to), changes);
  edited('remove limit', 'limit = 3cm\n  # below limit\n', '');
  edited('set: limit = 4cm', 'limit = 3cm\n  # below limit\n', 'limit = 4cm\n');
  edited('remove on e in idle', '  on e:\n    go idle\n    # ends e\n', '');
  edited('remove on f in idle', '  on f: go rest\n', '');
  edited('add in idle: when 1 > 2: go rest', '  on f: go rest\n', '  on f: go rest\n  when 1 > 2: go rest\n');
  edited('remove shut', 'def shut():\n  go idle\n  # ends shut\n', '');
  edited('append to on e in idle: go rest', '    # ends e\n', '    # ends e\n    go rest\n');
  edited('remove mode idle', /mode idle:[^]*?(?=mode rest)/, '');
});

test('an edit is saved only if the whole program passes, and tells what it affects', t => {
  const dir = directory(t);
  const file = join(dir, 'tank.zr');
  writeFileSync(file, tank.slice(0, -1) + ' 끝');
  const before = readFileSync(file);
  for (const changes of ['set: level_timeout = 10cm', 'set: level_timeout = 10min\nset: lost = 1', 'set: level_timeout = ', 'add: spare = 1']) {
    const result = zera('edit', file, changes);
    assert.equal(result.status, 2);
    const { problems } = JSON.parse(result.stderr);
    assert.ok(problems.length && problems.every(({ id, problem, source }) => id && problem && source !== undefined), changes);
    assert.deepEqual(readFileSync(file), before);
  }
  writeFileSync(file, '\uFEFF' + tank);
  assert.match(JSON.parse(zera('check', file).stderr).problems[0].problem, /byte order mark/);
  writeFileSync(file, before);
  // The documentation shows only the first situations of change 5, and all of change 6.
  const shown = text => JSON.parse(documentation.split(text)[1].split('```json\n')[1].split('\n```')[0]);
  const { differs, notShown, ...rest } = json('edit', file, edits[4]);
  const { differs: first, ...documented } = shown('This is the start of the answer to change 5');
  assert.deepEqual(rest, documented);
  assert.deepEqual(differs.slice(0, first.length), first);
  assert.ok(documentation.includes(`It goes on with ${differs.length - first.length} more lines in \`differs\` and \`"notShown":${notShown}\`.`));
  const other = join(directory(t), 'tank.zr');
  writeFileSync(other, tank);
  assert.deepEqual(json('edit', other, edits[5]), shown('This is the whole answer to change 6'));
  assert.equal(readFileSync(file, 'utf8'), programs[5].slice(0, -1) + ' 끝');
  const added = spawnSync('./zera', ['edit', file, '-'], { cwd: root, encoding: 'utf8', input: edits[0] });
  assert.deepEqual(JSON.parse(added.stdout).changed, ['drive_hot in Alarm', 'on drive in every mode', 'event drive', 'var overheated', 'example "hot in idle, acknowledged when normal again"']);
  assert.deepEqual(json('edit', file, 'remove example "hot in idle, acknowledged when normal again"').removed, ['example "hot in idle, acknowledged when normal again"']);
  assert.equal(Object.hasOwn(json('edit', file, 'set: travel_limit = 21s # chosen: a slower valve'), 'chosenRemoved'), false);
  assert.deepEqual(json('edit', file, 'set: travel_limit = 20s').chosenRemoved, ['travel_limit']);
  assert.deepEqual(readdirSync(dir), ['tank.zr']);
  writeFileSync(file, Buffer.from([0x23, 0xff, 0x0a]));
  assert.match(JSON.parse(zera('check', file).stderr).error, /not UTF-8/);
});

test('an edit names the unnamed rules that changed and those that only got another number', t => {
  const file = join(directory(t), 'num.zr');
  const source = `event e
output hit(count)
var n = 0
on start: go a
every mode:
  on e:
    n = clamp(n + 1, 0, 9)
    hit(n)
mode a:
  when n == 3:   # chosen: first
    n = 4
  when n == 5: n = 6
  when n == 7:
    hit(n)
    n = 0
`;
  const edit = changes => {
    writeFileSync(file, source);
    const { affects, compared, values, differs, does, unchecked, notShown, ...rest } = json('edit', file, changes);
    return rest;
  };
  assert.deepEqual(edit('remove when 1 in a'), { changed: [], removed: ['when 1 in a'], renumbered: { 'when 2 in a': 'when 1 in a', 'when 3 in a': 'when 2 in a' } });
  assert.deepEqual(edit('remove when 2 in a'), { changed: [], removed: ['when 2 in a'], renumbered: { 'when 3 in a': 'when 2 in a' } });
  assert.deepEqual(edit('remove when 3 in a'), { changed: [], removed: ['when 3 in a'] });
  assert.deepEqual(edit('add in a after when 1: when n == 8: n = 1'), { changed: ['when 2 in a'], renumbered: { 'when 2 in a': 'when 3 in a', 'when 3 in a': 'when 4 in a' } });
  assert.deepEqual(edit('add in a: when n == 8: n = 1'), { changed: ['when 4 in a'] });
  assert.deepEqual(edit('set when 1 in a: when n == 3: n = 5'), { changed: ['when 1 in a'], chosenRemoved: ['when 1 in a'] });
  assert.deepEqual(edit('remove when 1 in a\nset when 3 in a: when n == 7: n = 1'), { changed: ['when 2 in a'], removed: ['when 1 in a'], renumbered: { 'when 2 in a': 'when 1 in a', 'when 3 in a': 'when 2 in a' } });
  assert.deepEqual(edit('remove when 3 in a\nadd in a: when n == 7: n = 1'), { changed: ['when 3 in a'], removed: ['when 3 in a'] });
  assert.deepEqual(edit('set: mode a:\n  when n == 3: n = 5'), { changed: ['when 1 in a'], removed: ['when 2 in a', 'when 3 in a'], chosenRemoved: ['when 1 in a'] });
});

test('context shows every reference of a part in both directions', () => {
  const contexts = new Map();
  const context = id => {
    if (!contexts.has(id)) contexts.set(id, json('context', 'examples/tank.zr', id));
    return contexts.get(id);
  };
  const uses = id => context(id).uses.map(part => part.id);
  // One part for each kind of reference, with everything that it names.
  const expected = {
    'order': ['silent in every mode', 'stuck in every mode', 'too_long in every mode', 'dry in filling', 'flat in filling', 'retry in waiting', 'refill in idle', 'reporting in every mode'],
    'highest_target': ['overflow_level', 'fastest_inflow', 'level_timeout'],
    'var goal': ['start_target'],
    'signal alarm': ['table Alarm'],
    'no_level in Alarm': ['var level'],
    'rested': ['var last', 'var sent', 'rest_time'],
    'def send': ['output valve', 'var last', 'var sent', 'var done'],
    'def alert': ['signal alarm', 'signal horn', 'table Alarm', 'def shut', 'mode fault', 'signal mode'],
    'on ack in every mode': ['event ack', 'table Alarm', 'signal alarm', 'signal horn', 'signal mode', 'mode fault', 'def resume'],
    'reporting in every mode': ['report_every', 'output report', 'var level', 'var rate', 'var reported'],
    'dry in filling': ['var rate', 'lowest_flow', 'flow_check', 'def fail', 'no_flow in Alarm'],
    'retry in waiting': ['retry_wait', 'def begin', 'var attempt'],
    'on button in manual': ['event button', 'def shut', 'rested', 'def send'],
    'when 1 in opening': ['var done', 'var level_then', 'var level', 'mode opening, filling, waiting', 'mode filling', 'signal mode'],
  };
  for (const [id, list] of Object.entries(expected)) {
    assert.deepEqual(uses(id).sort(), [...list].sort(), id);
    for (const target of list) assert.ok(context(target).usedBy.includes(id), target + ' is used by ' + id);
  }
  assert.deepEqual(context('leak in Alarm').usedBy.sort(), ['def alert', 'on ack in every mode', 'on leak in every mode', 'signal alarm']);
  assert.deepEqual(context('event button').ignoredIn, ['starting', 'idle', 'opening', 'filling', 'waiting', 'closing', 'fault']);
  assert.deepEqual(context('refill in idle').uses[0], { id: 'var level', source: 'var level: cm or unknown = unknown       # last accepted measurement', range: '0..400cm or unknown' });
  assert.deepEqual(context('refill in idle').indirect.map(({ id }) => id), ['var last', 'var sent', 'rest_time', 'travel_limit']);
  assert.deepEqual(context('level_timeout').affects, ['on target in every mode', 'flat in filling']);
  assert.equal(context('highest_target').value, '377cm');
  assert.equal(JSON.stringify(json('context', 'examples/tank.zr', 'refill')), JSON.stringify(context('refill in idle')));
  // An example uses the modes and rows of its lines.
  const { edges } = compileProgram('event press(Lamp)\nsignal lit[Lamp]: on|off = off\nsignal mode\ntable Lamp:  size\n  red  1\n  green  2\non start: go a\nmode a:\n  on press(x):\n    if x.size > 1: go b\n    lit[green] = on\nmode b\nexample "all":\n  0s -> mode a\n  1s press green -> mode b, lit green on\n', 'small.zr');
  assert.deepEqual(edges.filter(([from]) => from === 'example "all"').map(([, to]) => to).sort(), ['event press', 'green in Lamp', 'mode a', 'mode b', 'signal lit', 'signal mode']);
  // Several parts, or a name that several parts have: what they use comes once, with everything that it has alone.
  const together = json('context', 'examples/tank.zr', 'refill', 'retry', 'def begin');
  assert.deepEqual(together.parts.map(({ id }) => id), ['refill in idle', 'retry in waiting', 'def begin']);
  const described = together.used.map(({ id }) => id);
  assert.equal(new Set([...described, 'refill in idle', 'retry in waiting', 'def begin']).size, described.length + 3);
  for (const part of together.parts) {
    const alone = context(part.id);
    assert.deepEqual(part, { ...alone, uses: uses(part.id), ...(alone.indirect ? { indirect: alone.indirect.map(({ id }) => id) } : {}) });
    for (const one of [...alone.uses, ...alone.indirect ?? []]) if (one.id !== 'def begin') assert.deepEqual(together.used.find(({ id }) => id === one.id), one);
  }
  assert.deepEqual(json('context', 'examples/tank.zr', 'level').parts.map(({ id }) => id), ['event level', 'var level']);
  assert.equal(JSON.stringify(json('context', 'examples/tank.zr', 'refill', 'refill in idle')), JSON.stringify(context('refill in idle')));
  assert.match(JSON.parse(zera('context', 'examples/tank.zr', 'refill', 'lost').stderr).error, /lost does not exist/);
  assert.match(JSON.parse(zera('edit', 'examples/tank.zr', 'remove level').stderr).problems[0].problem, /can be event level, var level/);
  assert.match(JSON.parse(zera('context', 'rtu.zr', 'main', 'main').stderr).error, /^Usage/);
});

test('the commands work on the new syntax', t => {
  const file = 'examples/tank.zr';
  assert.equal(zera('check', file).stdout, '');
  const ids = json('get', file);
  assert.deepEqual(ids, compileProgram(tank, file).parts.map(({ id }) => id));
  for (const id of ids) assert.equal(zera('get', file, id).status, 0, id);
  assert.equal(zera('get', file, 'def shut').stdout, 'def shut():\n  if last == open: send(close)\n');
  assert.deepEqual(json('find', file, 'horn', 'signal').parts, [{ id: 'signal horn', source: 'signal horn: on|off = off' }]);
  assert.equal(json('find', file, 'a').parts, undefined);
  const { count, assumptions, ignored } = json('assumptions', file);
  assert.equal(count, 12);
  assert.deepEqual(assumptions[0], { id: 'travel_limit', source: 'travel_limit   = 20s', chosen: 'the valve needs about 8s' });
  assert.deepEqual(ignored.map(({ event }) => event), ['button']);
  assert.match(JSON.parse(zera('set', file, 'level_timeout', '3').stderr).error, /use: zera edit/);
  const dir = directory(t);
  const events = join(dir, 'events.txt');
  writeFileSync(events, '0\n1000 valve_closed\n2000 level 200\n');
  assert.equal(zera('run', file, events).stdout, '0 valve close\n0 mode starting\n2000 mode idle\n');
  const binary = join(dir, 'tank');
  assert.equal(zera('build', file, '-o', binary).stderr, '');
  assert.ok(statSync(binary).mode & 0o100);
  const copy = join(dir, 'copy.zr');
  writeFileSync(copy, tank);
  assert.match(JSON.parse(zera('build', copy, '-o', copy).stderr).error, /separate output file/);
  const above = tank.replace('travel_limit   = 20s                     # chosen: the valve needs about 8s', '# chosen: the valve needs about 8s\ntravel_limit   = 20s');
  writeFileSync(copy, above);
  assert.equal(json('assumptions', copy).assumptions[0].id, 'travel_limit');
  // Without events, the generated C still builds without warnings.
  writeFileSync(copy, 'output said(count)\norder: t\non start: go a\nmode a:\n  t: every 1s: said(1)\n');
  assert.deepEqual(both(t, readFileSync(copy, 'utf8'), ['0', '2000']), ['1000 said 1', '2000 said 1']);
  // Bytes that are not UTF-8 are only refused in the new syntax, and an empty file is a broken JSON program.
  writeFileSync(copy, Buffer.concat([Buffer.from('{"main": "'), Buffer.from([0xff]), Buffer.from('"}')]));
  assert.doesNotMatch(JSON.parse(zera('check', copy).stderr).error, /UTF-8/);
  writeFileSync(copy, '');
  assert.match(JSON.parse(zera('check', copy).stderr).error, /JSON/);
  copyFileSync(join(root, 'crc16.zr'), join(dir, 'crc16.zr'));
  assert.deepEqual(json('context', join(dir, 'crc16.zr'), 'main.result').unread, ['copy.zr']);
  writeFileSync(copy, tank);
  // A program in the new syntax next to a checksum graph is not one of its users.
  copyFileSync(join(root, 'crc16.zr'), join(dir, 'crc16.zr'));
  assert.equal(Object.hasOwn(json('context', join(dir, 'crc16.zr'), 'main.result'), 'unread'), false);
});

test('the syntax page is the same in help and in the documentation, and its names are the ones of the compiler', () => {
  assert.equal(zera('help', 'syntax').stdout, syntaxPage + '\n');
  assert.ok(documentation.includes('## Syntax · 문법\n\n' + syntaxPage + '\n\n## Details'));
  // A4 at 14px holds about 115 characters in each of 50 lines.
  const length = syntaxPage.split('\n').filter(line => line).reduce((sum, line) => sum + Math.ceil(line.length / 112), 0);
  assert.ok(length <= 50, length + ' lines');
  // Every word of the syntax is explained, also where the JSON form has a meaning for it.
  for (const name of [...syntaxWords, 'on', 'count', 'chosen', 'add', 'set', 'append', 'remove']) {
    assert.ok(help(name).meanings.some(({ kind, meaning }) => kind.startsWith('syntax ') && meaning), name);
  }
  // So is every sign and every word that the reader of the syntax asks for.
  const reads = [...readFileSync(join(root, 'syntax.mts'), 'utf8').matchAll(/\b(?:accept|expect)\('([^']+)'\)/g)].map(([, word]) => word);
  for (const name of [...reads, 'to', 'after', '==', '!=', '<', '<=', '>', '>=', '+', '-', '*', '->', '..', '|', '#']) {
    assert.ok(help(name).meanings.some(({ kind, form, meaning }) => kind.startsWith('syntax ') && meaning && form !== ''), name);
  }
  assert.equal(json('help', '->').meanings[0].kind, 'syntax sign');
  assert.ok(new Set(reads).size > 30);
  for (const name of ['when', 'on', 'if', 'and', 'or', 'not', 'add', 'set', 'remove']) assert.ok(help(name).meanings.some(({ kind }) => !kind.startsWith('syntax ')), name);
  assert.ok(help('event').names.tx && help('event').meanings.length);
  for (const name of ['now', 'entered', 'mode', 'unknown', 'true', 'false', 'clamp', 'total', 'abs', 'any']) {
    assert.match(problemsOf(() => compileProgram(small + 'var ' + name + ' = 1\n', 'small.zr'))[0]?.problem ?? '', /meaning of its own/, name);
  }
  for (const name of Object.keys(help('syntax unit').names)) {
    assert.deepEqual(problemsOf(() => compileProgram(small + `event extra(0..5${name})\noutput show_extra(${name})\n`, 'small.zr')).map(({ id }) => id), ['output show_extra', 'event extra'], name);
  }
});
}
