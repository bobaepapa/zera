import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { compareBehavior, usual } from './compare.mts';
import { affectedParts } from './context.mts';
import { help } from './help.mts';
import { compileProgram } from './program.mts';
import { editSource, parseProgram, readTree, reasonOf } from './syntax.mts';

const root = import.meta.dirname;
const tank = readFileSync(join(root, 'examples/tank.zr'), 'utf8');
const documentation = readFileSync(join(root, 'docs/language.md'), 'utf8');

// The edits of the documentation without their examples, which the wrong ones would not pass.
const right = [...documentation.split('## The eight changes')[1].matchAll(/```python\n([\s\S]*?)```/g)].map(([, text]) => text.replace(/add: example[\s\S]*$/, ''));
const [r1, r2, r3, r4, r5, r6, r7, r8] = right;
function changed(text, from, to) {
  assert.ok(text.includes(from), from);
  return text.replace(from, () => to);
}
// The mistakes in experiments/compare/tasks/task-N/wrong, made in Zera. Two cannot be written: order-before-time, because the language runs what is due earlier first, and measurement-rounded-first, because no function rounds a value.
const wrong = {
  1: {
    'cause-gone-at-once': 'add: event drive(hot|normal)\nadd in Alarm after leak: drive_hot  true  false\nadd in every mode:\n  on drive(new):\n    if new == hot: alert(drive_hot)\n',
    'last-in-alarm-table': changed(r1, 'add in Alarm after leak:', 'add in Alarm:'),
    'not-in-manual': changed(r1, '    overheated = new', '    if mode == manual: return\n    overheated = new'),
    'not-raised-in-fault': changed(r1, '    overheated = new', '    if mode == fault and new == hot: return\n    overheated = new'),
    'only-during-a-filling': changed(r1, '    overheated = new == hot\n    if overheated: alert(drive_hot)', '    if new == normal: overheated = false\n    elif mode == opening or mode == filling or mode == waiting:\n      overheated = true\n      alert(drive_hot)'),
  },
  2: {
    'jump-limit-not-converted': r2 + 'set: jump_limit = 50mm\n',
    'least-rise-not-converted': r2 + 'set: least_rise = 2mm\n',
    'report-in-millimetres': r2 + 'set: output report(mm, L)\n',
    'report-rounded-to-nearest': r2 + 'set in every mode:\n  reporting: every report_every:\n    report(-1cm if level == unknown else level + 5mm, total(rate) - reported)\n    reported = total(rate)\n',
  },
  3: {
    'goes-off-by-itself': changed(r3, ': pumps_at_risk = false\n', ':\n    pumps_at_risk = false\n    alarm[Alarm.low_level] = off\n'),
    'no-margin': 'add: pump_level = 40cm\nadd: var pumps_at_risk = false\nadd in Alarm: low_level  false  pumps_at_risk\nappend to level in every mode:\n  pumps_at_risk = level <= pump_level\n  if pumps_at_risk: alert(Alarm.low_level)\n',
    'not-in-fault': changed(r3, 'if level <= pump_level:', 'if level <= pump_level and mode != fault:'),
    'rejected-measurement-counts': 'add: pump_level = 40cm\nadd: pump_margin = 5cm\nadd: var pumps_at_risk = false\nadd in Alarm: low_level  false  pumps_at_risk\nset in every mode:\n  on level(new):\n    if new <= pump_level:\n      pumps_at_risk = true\n      alert(Alarm.low_level)\n    elif new >= pump_level + pump_margin: pumps_at_risk = false\n    if level != unknown and abs(new - level) > jump_limit:\n      alert(level_jump)\n      return\n    level = new\n    measured = now\n    overflowing = level >= overflow_level\n    if overflowing: alert(overflow)\n',
    'stopping-alarm': changed(r3, 'low_level  false', 'low_level  true'),
  },
  4: {
    'changes-to-manual-from-idle': r4 + 'add in idle:\n  on flush:\n    go manual\n    if rested:\n      send(open)\n      flushing = true\n',
    'second-press-starts-the-time-again': 'add: event flush\nadd: flush_time = 30s\nadd: var flushing = false\nadd: var pressed = now\nappend to send: flushing = false\nadd in manual:\n  on flush:\n    if flushing: pressed = now\n    elif rested:\n      send(open)\n      flushing = true\n      pressed = now\n  flush_end: when flushing and now >= pressed + flush_time: shut()\nset: order: silent, stuck, too_long, flush_end, dry, flat, retry, refill, reporting\n',
    'takes-over-a-valve-opened-by-button': 'add: event flush\nadd: flush_time = 30s\nadd: var flushing = false\nadd: var pressed = now\nappend to send: flushing = false\nadd in manual:\n  on flush:\n    if flushing: return\n    if last == close and not rested: return\n    if last == close: send(open)\n    flushing = true\n    pressed = now\n  flush_end: when flushing and now >= pressed + flush_time: shut()\nset: order: silent, stuck, too_long, flush_end, dry, flat, retry, refill, reporting\n',
    'time-from-confirmation': 'add: event flush\nadd: flush_time = 30s\nadd: var flushing = false\nadd: var pressed = now\nappend to send: flushing = false\nadd in manual:\n  on flush:\n    if rested:\n      send(open)\n      flushing = true\n      pressed = now\n  flush_end: when flushing and now >= pressed + flush_time: shut()\nset: order: silent, stuck, too_long, flush_end, dry, flat, retry, refill, reporting\nset in every mode:\n  on valve_opened:\n    if last == open: done = true\n    if flushing: pressed = now\n',
  },
  5: {
    'highest-target-for-1-cm-per-minute': r5 + 'set: highest_target = 370cm\nremove fastest_inflow\n',
    'old-highest-target': r5 + 'set: highest_target = 377cm\nremove fastest_inflow\n',
    'old-rise-check-time': r5 + 'set: rise_check = 450s\n',
    'only-the-timeout': r5 + 'set: highest_target = 377cm\nset: rise_check = 450s\nremove fastest_inflow\n',
  },
  6: {
    'flow-check-before-rise-check': 'set: order: reporting, dry, flat, too_long, silent, stuck, retry, refill\n',
    'only-the-report-moved': 'set: order: reporting, silent, stuck, too_long, dry, flat, retry, refill\n',
    'open-limit-after-level-timeout': 'set: order: reporting, flat, dry, silent, too_long, stuck, retry, refill\n',
    'report-still-last': 'set: order: flat, too_long, dry, silent, stuck, retry, refill, reporting\n',
  },
  7: {
    'only-the-last-attempt': changed(r7, '  if n == 1:\n    began = now\n    total_then = total(rate)', '  began = now\n  total_then = total(rate)'),
    'rounded-to-nearest': changed(r7, 'filled(total(rate) - total_then,', 'filled(total(rate) - total_then + 5dL,'),
    'time-from-mode-filling': changed(r7, '    began = now\n', '') + 'set when 1 in opening:\n  when done:\n    level_then = level\n    if attempt == 1: began = now\n    go filling\n',
    'volume-since-the-report': changed(changed(changed(r7, 'add: var total_then = 0L         # total(rate) at that moment\n', ''), '    total_then = total(rate)\n', ''), 'total(rate) - total_then', 'total(rate) - reported'),
    'when-the-valve-has-closed': changed(r7, 'append to finish: filled(total(rate) - total_then, now - began)', 'set:\n  def finish():\n    shut()\n    if closed:\n      go idle\n      filled(total(rate) - total_then, now - began)\n    else: go closing\nset when 1 in closing:\n  when closed:\n    go idle\n    filled(total(rate) - total_then, now - began)'),
  },
  8: {
    'buttons-wait-too': 'add: event pause(0..240min)\nadd: var paused_until = now\nadd in every mode:\n  on pause(length): paused_until = now + length\nset: rested = last == close and now >= sent + rest_time and now >= paused_until\nset in waiting:\n  retry: when now >= entered + retry_wait and now >= paused_until: begin(attempt + 1)\n',
    'further-attempts-do-not-wait': r8.replace(/set in waiting:[\s\S]*$/, ''),
    'ignored-in-fault': changed(r8, 'on pause(length): paused_until = now + length', 'on pause(length):\n    if mode == fault: return\n    paused_until = now + length'),
    'longer-pause-wins': changed(r8, 'on pause(length): paused_until = now + length', 'on pause(length):\n    if length == 0min: paused_until = now\n    elif now + length > paused_until: paused_until = now + length'),
    'retry-wait-stands-still': changed(r8, 'when now >= entered + retry_wait and now >= paused_until', 'when now >= entered + retry_wait and now >= paused_until + retry_wait'),
  },
};

// A program that has nothing in common with the tank.
const gate = `# A car park with a barrier: counts the cars, opens for tickets, bills the time.

places       = 50                    # chosen: the plan of the building
open_time    = 6s                    # chosen: a slow car needs 4s
hold_limit   = 2min                  # chosen: longer means something is stuck
debounce     = 300ms                 # chosen: the loop bounces for less than 100ms

event entry(free|taken)
event ticket(enter|leave)
event paid(0..500)
event barrier(up|down)
event night(on|off)
event reset

output motor(raise|lower|stop)
output bill(s)
output count(count)
signal sign: open|full|closed = open
signal lamp[Fault]: on|off = off
signal mode

table Fault:   blocks  gone
  stuck        true    not occupied
  overfull     false   cars <= places
  unpaid       false   true

var cars: count = 0
var occupied = false
var dark = false
var since = now
var credit = 0
var tries = 0

no_room = cars >= places

def show():
  if dark: sign = closed
  elif no_room: sign = full
  else: sign = open

def fault(f):
  lamp[f] = on
  if f.blocks:
    motor(stop)
    go blocked

def let(n):
  cars = clamp(cars + n, 0, 60)
  count(cars)
  if cars > places: fault(overfull)
  show()

order: hold, close, settle, tally

on start:
  motor(lower)
  go shut

every mode:
  on night(new):
    dark = new == on
    show()
  on entry(new): occupied = new == taken
  on paid(n): credit = clamp(credit + n, 0, 1000)
  on reset:
    for f in Fault:
      if f.gone: lamp[f] = off
    if mode == blocked and not occupied:
      motor(lower)
      go shut
  tally: every 1h: count(cars)

mode shut:
  on ticket(way):
    if way == enter and (no_room or dark): return
    if way == leave and credit < 2:
      fault(unpaid)
      return
    if way == leave:
      credit = clamp(credit - 2, 0, 1000)
      let(-1)
    else: let(1)
    motor(raise)
    go raising

mode raising:
  on barrier(new):
    if new == up:
      since = now
      go up
  hold: when now >= entered + hold_limit: fault(stuck)

mode up:
  close: when not occupied and now >= since + open_time for debounce:
    motor(lower)
    go lowering

mode lowering:
  on barrier(new):
    if new == down:
      motor(stop)
      bill(now - since)
      go shut
  settle: when occupied for debounce:
    motor(raise)
    tries = clamp(tries + 1, 0, 3)
    if tries >= 3: fault(stuck)
    else: go raising

mode blocked
`;
const gateEdits = [
 { right: `add: event bell
add: ring_time = 10s
add: output buzzer(on|off)
add: var ringing = false
add: var rung = now
add in every mode:
  on bell:
    if not ringing: buzzer(on)
    ringing = true
    rung = now
  quiet: when ringing and now >= rung + ring_time:
    ringing = false
    buzzer(off)
set: order: hold, close, settle, quiet, tally
`, wrong: {
   'time not started again': [`    if not ringing: buzzer(on)
    ringing = true
    rung = now`, `    if ringing: return
    buzzer(on)
    ringing = true
    rung = now`],
   'on twice': [`if not ringing: buzzer(on)`, `buzzer(on)`],
   'never ends': [`    ringing = false\n`, ``],
   'not at night': [`    if not ringing: buzzer(on)`, `    if dark: return\n    if not ringing: buzzer(on)`],
   'too long': [`ring_time = 10s`, `ring_time = 10min`],
 } },
 { right: `add: price = 2
set in shut:
  on ticket(way):
    if way == enter and (no_room or dark): return
    if way == leave and credit < price and not dark:
      fault(unpaid)
      return
    if way == leave:
      if not dark: credit = clamp(credit - price, 0, 1000)
      let(-1)
    else: let(1)
    motor(raise)
    go raising
`, wrong: {
   'still charged at night': [`      if not dark: credit = clamp(credit - price, 0, 1000)\n`, `      credit = clamp(credit - price, 0, 1000)\n`],
   'never charged': [`      if not dark: credit = clamp(credit - price, 0, 1000)\n`, ``],
   'one coin too many': [`credit < price`, `credit <= price`],
   'night enter allowed': [`if way == enter and (no_room or dark): return`, `if way == enter and no_room: return`],
   'price 3': [`price = 2`, `price = 3`],
 } },
 { right: `set in raising:
  hold: when now >= entered + hold_limit and not occupied: fault(stuck)
set in up:
  close: when not occupied and cars <= places and now >= since + open_time for debounce:
    motor(lower)
    go lowering
`, wrong: {
   'or for and': [`and not occupied: fault(stuck)`, `or not occupied: fault(stuck)`],
   'strictly': [`cars <= places and`, `cars < places and`],
   'no debounce': [` for debounce`, ``],
 } },
 { right: `append to reset in every mode:
  tries = 0
`, wrong: { 'only when blocked': [`  tries = 0`, `  if mode == blocked: tries = 0`], 'credit cleared': [`  tries = 0`, `  tries = 0\n  credit = 0`], 'one left': [`tries = 0`, `tries = 1`] } },
 { right: `set: open_time = 8s\nset: places = 40\n`, wrong: { 'minutes': [`8s`, `8min`], 'places 41': [`40`, `41`], 'only one': [`set: places = 40\n`, ``] } },
 { right: `set: order: settle, hold, close, tally\nset in lowering:
  on barrier(new):
    if new == down:
      motor(stop)
      bill(now - since)
      tries = 0
      go shut
`, wrong: { 'bill from here': [`now - since`, `now - entered`], 'not reset': [`      tries = 0\n`, ``], 'at any barrier event': [`    if new == down:
      motor(stop)
      bill(now - since)
      tries = 0
      go shut`, `    motor(stop)
    bill(now - since)
    tries = 0
    go shut`] } },
];

// Three need more cars than a situation can have inputs for, and `not reset` leaves out a statement, so there is nothing to make wrong.
const notFound = ['strictly', 'places 41', 'only one', 'not reset'];

const linesOf = report => [...report.differs ?? [], ...report.does ?? []];
const programs = { tank, gate };
const jobOf = (name, edit, good, seed = usual.seed) => ({ name, edit, good, seed, program: name.startsWith('gate') ? 'gate' : 'tank' });

const time = text => text.endsWith('ms') ? Number(text.slice(0, -2)) : Number(text.slice(0, -1)) * 1000;
// What one line says, from its text alone.
function readLine(line) {
  const [, mode, at, inside, answer] = /^(\S+) (\d+m?s)(?: \((.*?)\))?: (.*)$/.exec(line);
  const steps = [[0]];
  const marks = [];
  for (const item of inside ? inside.split(', ') : []) {
    const text = item.replace(/ \[\w+\]/g, '');
    for (const [, mode] of item.matchAll(/ \[(\w+)\]/g)) marks.push([time(item.split(' ')[0]), mode]);
    const series = /^(.*) every (\S+) from (\S+) until (\S+)$/.exec(text);
    if (series) for (let now = time(series[3]); now <= time(series[4]); now += time(series[2])) steps.push([now, ...series[1].split(' ')]);
    else if (text.includes(' ')) steps.push([time(text.split(' ')[0]), ...text.split(' ').slice(1)]);
  }
  const [first, second] = answer.split(' -> ');
  const [now, ...later] = (second ?? first).split(/, (?=\d+m?s )/);
  return { mode, marks, steps, old: first, times: [time(at), ...later.map(text => time(text.split(' ')[0]))], now: [now, ...later.map(text => text.slice(text.indexOf(' ') + 1))] };
}
// What a program sends at the times of a line.
function answersOf(program, { steps, times }, convert = step => step) {
  const last = times.at(-1);
  const list = steps.filter(([now]) => now <= last).map(convert);
  if (list.at(-1)[0] < last) list.push([last]);
  let outputs;
  try {
    ({ outputs } = program.simulate(list));
  } catch (error) {
    // simulate gives no outputs then, so the steps are run one by one.
    assert.match(error.message, /times without an end/);
    const state = program.stepper.begin(0);
    try {
      for (const [now, ...event] of list) program.stepper.step(state, now, Infinity, ...event);
    } catch {
      state.outputs.push([state.now, 'stops with an error']);
    }
    ({ outputs } = state);
  }
  return times.map(at => outputs.filter(([now]) => now === at).map(([, ...output]) => output.join(' ')));
}

// Whether a program sends what a line says. Some outputs come as "5 times a" or "5 times (a, b)", or only as a number of outputs left out.
function agrees(said, outputs) {
  if (said === 'nothing') return !outputs.length;
  const items = said.match(/\d+ more outputs|\d+ times \(.*?\)|[^,]+(?=, |$)/g);
  let at = 0;
  for (const item of items.map(item => item.trim())) {
    const left = /^(\d+) more outputs$/.exec(item);
    const again = /^(\d+) times (?:\((.*)\)|(.*))$/.exec(item);
    if (left) at += Number(left[1]);
    else for (let i = 0; i < Number(again?.[1] ?? 1); i++) for (const output of (again ? again[2] ?? again[3] : item).split(', ')) if (outputs[at++] !== output) return false;
  }
  return at === outputs.length;
}
// The modes that a program enters on the way of a line: [time, mode].
function modesOf(program, { steps, times }) {
  const { stepper } = program;
  const last = times.at(-1);
  const list = [...steps.filter(([now]) => now <= last), [last]];
  if (program.parts.some(({ id }) => id === 'signal mode')) {
    try {
      return program.simulate(list).outputs.filter(([, name]) => name === 'mode').map(([now, , mode]) => [now, mode]);
    } catch (error) {
      assert.match(error.message, /times without an end/);
    }
  }
  const state = stepper.begin(0);
  const found = [[0, stepper.modes[state.mode]]];
  try {
    for (const [now, ...event] of list) {
      for (let due = 0; due < now;) {
        due = now;
        stepper.dues(state, at => { due = Math.min(due, at); });
        stepper.step(state, due, Infinity);
        found.push([due, stepper.modes[state.mode]]);
      }
      stepper.step(state, now, Infinity, ...event);
      found.push([now, stepper.modes[state.mode]]);
    }
  } catch (error) {
    assert.match(error.message, /times without an end/);
    found.push([state.now, stepper.modes[state.mode]]);
  }
  return found;
}
// Only the last mode of each time, where it is another one than before.
function changesOf(modes) {
  return [...new Map(modes)].filter(([, mode], i, list) => mode !== list[i - 1]?.[1]);
}
// Runs every line in both programs. An event that a program does not have leaves only its time.
function checkLines(before, after, report, name, convert = step => step) {
  const has = program => ([now, event, ...value]) => program.stepper.events.some(({ name }) => name === event) ? [now, event, ...value] : [now];
  for (const line of linesOf(report)) {
    const said = readLine(line);
    const now = answersOf(after, said, has(after));
    const [was] = answersOf(before, { ...said, times: said.times.slice(0, 1) }, step => convert(has(before)(step)));
    // Every change of the mode is marked at its time, or it is in the outputs that the line begins with.
    const start = [0, after.stepper.modes[after.stepper.begin(0).mode]];
    const sent = now[0].filter(output => output.startsWith('mode ')).map(output => [said.times[0], output.slice(5)]);
    const marks = [start, ...said.marks, ...sent].sort(([a], [b]) => a - b);
    assert.deepEqual(changesOf(marks), changesOf([start, ...modesOf(after, { ...said, steps: said.steps.map(has(after)) })]), name + ': ' + line);
    for (const [i, text] of said.now.entries()) assert.ok(agrees(text, now[i]), name + ': ' + line);
    assert.ok(agrees(said.old, was), name + ': ' + line);
    assert.equal(report.differs?.includes(line) ?? false, JSON.stringify(was) !== JSON.stringify(now[0]), name + ': ' + line);
  }
}
const partsOf = text => new Map(parseProgram(readTree(text)).map(({ id, node }) => [id, textsOf(node)]));
const textsOf = ({ text, kids }) => [text, ...kids.flatMap(textsOf)].filter(text => text).map(text => text.replace(/\s+/g, ' '));

function compareOne({ name, edit, good, seed, program }) {
  const source = programs[program];
  const file = program + '.zr';
  const origins = new Map();
  const [text, best] = [editSource(source, edit, origins), editSource(source, good)];
  const [before, after, reference] = [source, text, best].map(text => compileProgram(text, file));
  const fields = affectedParts(parseProgram(readTree(source)), after, origins);
  const start = performance.now();
  const report = compareBehavior(before, after, text, file, origins, 6000 - Buffer.byteLength(JSON.stringify(fields)), { ...usual, seed });
  const took = performance.now() - start;
  // Change 2 measures the level in mm instead of cm.
  checkLines(before, after, report, name, ([now, event, ...value]) => event === undefined ? [now] : [now, event, ...(name.startsWith('2 ') && event === 'level' ? [String(Math.floor(value[0] / 10))] : value)]);
  const reveals = linesOf(report).map(readLine).filter(said => JSON.stringify(answersOf(after, said)) !== JSON.stringify(answersOf(reference, said))).length;
  // The places at which the wrong program is not like the right one, by ID and line. A line that is only missing leaves the ID.
  const right = partsOf(best);
  const faults = [...partsOf(text)].flatMap(([id, lines]) => {
    const other = right.get(id) ?? [];
    if (lines.join('\n') === other.join('\n')) return [];
    const wrong = lines.filter(line => !other.includes(line));
    return wrong.length ? wrong.map(line => id + ': ' + line) : [id + ': '];
  });
  const named = report.unchecked?.some(line => faults.some(fault => line.startsWith(fault))) ?? false;
  return { name, seed, report, reveals, named, took, size: Buffer.byteLength(JSON.stringify({ ...fields, ...report })) };
}

if (!isMainThread) for (const job of workerData) parentPort.postMessage(compareOne(job));

async function compareAll(jobs) {
  const threads = Math.min(jobs.length, Math.max(1, Math.floor(availableParallelism() / 2)));
  const results = await Promise.all(Array.from({ length: threads }, (_, i) => new Promise((resolve, reject) => {
    const found = [];
    const worker = new Worker(import.meta.filename, { workerData: jobs.filter((_, at) => at % threads === i) });
    worker.on('message', result => found.push(result)).on('error', reject).on('exit', () => resolve(found));
  })));
  return results.flat();
}

function directory(t) {
  const dir = mkdtempSync(join(tmpdir(), 'zera-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const zera = (...args) => spawnSync('./zera', args, { cwd: root, encoding: 'utf8' });
const json = (...args) => {
  const { status, stdout, stderr } = zera(...args);
  assert.equal(status, 0, stderr);
  return JSON.parse(stdout);
};
function compared(source, edit, options = usual, room = 6000) {
  const origins = new Map();
  const text = editSource(source, edit, origins);
  const [before, after] = [source, text].map(text => compileProgram(text, 'x.zr'));
  const report = compareBehavior(before, after, text, 'x.zr', origins, room, options);
  return { before, after, report };
}

const small = `event level(0..100cm)
output report(cm)
var last = 0cm
on start: go run
mode run:
  on level(new):
    if new > 50cm: report(new)
    last = new
  when last == 100cm:
    last = 0cm
    report(1cm)
`;

if (isMainThread) {
  test('the 36 mistakes fail the cases of their task, and the eight right edits pass', async () => {
    assert.equal(Object.values(wrong).flatMap(Object.keys).length, 36);
    for (const [task, list] of Object.entries(wrong)) {
      const { default: cases } = await import(join(root, 'experiments/compare/tasks/task-' + task, 'cases.mjs'));
      const all = cases(task === '3' ? 40 : undefined);
      const failed = edit => {
        const program = compileProgram(editSource(tank, edit), 'tank.zr');
        return all.filter(({ input, expected }) => {
          const steps = input.map(line => line.split(' ')).map(([now, ...event]) => [Number(now), ...event]);
          return program.simulate(steps).outputs.map(output => output.join(' ')).join('\n') !== expected.join('\n');
        }).length;
      };
      assert.equal(failed(right[task - 1]), 0, 'task ' + task);
      for (const [name, edit] of Object.entries(list)) assert.ok(failed(edit) > 0, name);
    }
  });

  // ZERA_SEEDS=5 also tries five other seeds, and ZERA_SEEDS=5,9 only these two and the usual one.
  test('an edit shows a situation for every mistake, and its lines say what both programs do', async t => {
    const wanted = process.env.ZERA_SEEDS ?? '0';
    const seeds = [usual.seed, ...(wanted.includes(',') ? wanted.split(',').map(Number) : Array.from({ length: Number(wanted) }, (_, i) => usual.seed + 1 + i))];
    const jobs = [];
    for (const seed of seeds) for (const [task, list] of Object.entries(wrong)) {
      const good = right[task - 1];
      jobs.push(jobOf(task + ' right', good, good, seed));
      for (const [name, edit] of Object.entries(list)) jobs.push(jobOf(task + ' ' + name, edit, good, seed));
    }
    const results = await compareAll(jobs);
    assert.equal(results.length, jobs.length);
    for (const seed of seeds) {
      const mine = results.filter(result => result.seed === seed);
      const mistakes = mine.filter(({ name }) => !name.endsWith(' right'));
      const missed = mistakes.filter(({ reveals }) => !reveals);
      t.diagnostic('seed ' + seed + ': ' + (mistakes.length - missed.length) + ' of ' + mistakes.length + ', at most ' + Math.max(...mine.map(({ size }) => size)) + ' bytes, missed: ' + missed.map(({ name }) => name).join(', '));
      for (const { name, size, reveals } of mine) {
        assert.ok(size <= 6000, name + ': ' + size + ' bytes');
        if (name.endsWith(' right')) assert.equal(reveals, 0, name);
      }
      assert.ok(missed.length <= (seed === usual.seed ? 0 : 2), 'seed ' + seed + ' missed ' + missed.map(({ name }) => name).join(', '));
      for (const { name, named, report } of missed) assert.ok(named, name + ' is not in ' + JSON.stringify(report.unchecked));
    }
  });

  test('a mistake that another seed does not show is named', async () => {
    const [{ reveals, named, report }] = await compareAll([jobOf('7 volume-since-the-report', wrong[7]['volume-since-the-report'], right[6], 5)]);
    assert.ok(reveals || named, JSON.stringify(report.unchecked));
  });

  test('it finds mistakes in a program that has nothing in common with the tank', async t => {
    const jobs = gateEdits.flatMap(({ right, wrong }) => [jobOf('gate right', right, right), ...Object.entries(wrong).map(([name, [from, to]]) => jobOf('gate ' + name, changed(right, from, to), right))]);
    const results = await compareAll(jobs);
    const missed = results.filter(({ name, reveals }) => name !== 'gate right' && !reveals).map(({ name }) => name.slice(5));
    t.diagnostic('missed: ' + missed.join(', '));
    assert.ok(missed.every(name => notFound.includes(name)), missed.join(', '));
  });

  test('the same edit always gives the same answer, and the lock is free while it compares', async t => {
    const dir = directory(t);
    const file = join(dir, 'tank.zr');
    const edit = () => {
      copyFileSync(join(root, 'examples/tank.zr'), file);
      const result = zera('edit', file, r8);
      assert.deepEqual(JSON.parse(result.stderr), { saved: file });
      return result.stdout;
    };
    const first = edit();
    assert.equal(edit(), first);
    const { changed, differs, does } = JSON.parse(first);
    assert.ok(changed.includes('event pause') && differs.length && does.length);
    copyFileSync(join(root, 'examples/tank.zr'), file);
    const slow = spawn('./zera', ['edit', file, r8], { cwd: root });
    const ended = new Promise(resolve => { slow.on('exit', resolve); });
    while (!readFileSync(file, 'utf8').includes('paused_until')) await new Promise(resolve => { setTimeout(resolve, 5); });
    assert.equal(zera('edit', file, 'set: retry_wait = 3 * rest_time # chosen: test').status, 0);
    assert.equal(await ended, 0);
    assert.match(readFileSync(file, 'utf8'), /3 \* rest_time/);
  });

  test('an edit that is saved ends well when nobody reads stderr', async t => {
    const file = join(directory(t), 'small.zr');
    writeFileSync(file, small);
    const child = spawn('./zera', ['edit', file, 'set: event level(0..200cm)'], { cwd: root });
    child.stderr.destroy();
    let answer = '';
    child.stdout.on('data', data => { answer += data; });
    assert.equal(await new Promise(resolve => { child.on('close', resolve); }), 0);
    assert.ok(JSON.parse(answer).differs.length);
    assert.match(readFileSync(file, 'utf8'), /0\.\.200cm/);
    assert.equal(reasonOf('no reason'), 'no reason');
  });

  test('an edit that cannot change the behavior is not compared, and a failure does not hide that it was saved', t => {
    const file = join(directory(t), 'tank.zr');
    writeFileSync(file, tank);
    assert.deepEqual(json('edit', file, 'set: travel_limit = 20s # chosen: another reason'), { changed: ['travel_limit'], affects: ['rest_time', 'stuck in every mode', 'retry_wait', 'rested', 'retry in waiting', 'refill in idle', 'on button in manual'] });
    assert.deepEqual(json('edit', file, 'add: example "nothing":\n  0s -> valve close, mode starting'), { changed: ['example "nothing"'], affects: [] });
    // The program before the edit does not compile, so there is nothing to compare with.
    writeFileSync(file, small.replace('last = new', 'last = other'));
    const { changed, notCompared, ...rest } = json('edit', file, 'set in run:\n' + small.slice(small.indexOf('  on level'), small.indexOf('  when')));
    assert.deepEqual(changed, ['on level in run']);
    assert.match(notCompared, /^the edit is saved, but .*other/);
    assert.deepEqual(rest, { affects: [] });
    assert.equal(readFileSync(file, 'utf8'), small);
  });

  test('values, other units and new events are compared as the same physical input', () => {
    // 505mm is 50cm in the old unit, which rounds down.
    const { report } = compared(small, 'set: event level(0..1000mm)\n');
    assert.ok(report.differs.some(line => /^run \S+ \(.*level 50[1-9]\): nothing -> report 50$/.test(line)), JSON.stringify(report));
    // Out of the old range, only time passes there.
    assert.ok(compared(small, 'set: event level(0..200cm)').report.differs.some(line => /level 1\d\d\): nothing -> report 1\d\d$/.test(line)));
    const { report: values } = compared('a = 3 * b\nb = 20s # chosen: x\noutput said(count)\norder: t\non start: go run\nmode run:\n  t: every a: said(1)\n', 'set: b = 30s # chosen: x');
    assert.deepEqual(values.values, ['a 60s -> 90s', 'b 20s -> 30s']);
    assert.deepEqual(values.differs, ['run 60s: said 1 -> nothing, 90s said 1']);
  });

  test('what nothing shows is named, and the answer keeps to its size', () => {
    const { report } = compared(small, 'append to level in run: if last < 0cm: report(3cm)');
    assert.ok(report.unchecked.some(line => line.startsWith('on level in run: ')), JSON.stringify(report));
    const { report: long } = compared(tank, r5, { ...usual, explore: 20_000, hunt: 20_000 }, 1500);
    assert.ok(Buffer.byteLength(JSON.stringify(long)) <= 1500 && long.notShown > 0);
  });

  test('a program that stops with an error is shown first, and many outputs come short', () => {
    const { before, after, report } = compared(small, 'set when 1 in run:\n  when last == 100cm:\n    report(1cm)\n');
    checkLines(before, after, report, 'endless');
    assert.match(report.differs[0], /report 100, report 1 -> report 100, 999 times report 1, stops with an error$/);
    // Different outputs, and a difference among the ones in the middle.
    const count = (limit, from) => `event go_on\noutput said(count)\nvar n = 0\non start: go run\nmode run:\n  on go_on: n = 1\n  when n > 0 and n < ${limit}:\n    said(n + ${from} if n == 40 else n)\n    n = n + 1\n  when n == ${limit}: n = 0\n`;
    const middle = compared(count(80, 0), 'set when 1 in run:\n' + count(80, 5).split('\n').slice(6, 9).join('\n') + '\n');
    checkLines(middle.before, middle.after, middle.report, 'middle');
    assert.match(middle.report.differs[0], /said 39, said 40, said 41, 36 more outputs, .* -> .*said 39, said 45, said 41, 36 more outputs, /);
    // Even without any room, one difference comes.
    assert.equal(compared(small, 'set when 1 in run:\n  when last == 100cm:\n    report(1cm)\n', usual, 0).report.differs.length, 1);
  });

  test('a stop comes first also after another difference, once for each rule', () => {
    const source = `wait = 5s # chosen: x
event press
event hold
output lamp(on|off)
output said(count)
signal mode
var held = false
var beats: count = 0
order: leave, beat
on start: go idle
every mode:
  beat: every 10s:
    beats = clamp(beats + 1, 0, 9)
    said(beats)
mode idle:
  on press:
    beats = 0
    go busy
  on hold: held = true
mode busy:
  leave: when now >= entered + wait: go done
mode done:
  on press: go idle
  on hold: lamp(on if held else off)
`;
    const stop = 'add in done:\n  when held: lamp(on)\n';
    // In the second one a rule is still due after the stop, before the end of the wait.
    for (const edit of ['set: wait = 8s # chosen: x\n' + stop, 'append to on press in idle: said(3)\nset: wait = 2s # chosen: x\nset in every mode:\n  beat: every 3s:\n    beats = clamp(beats + 1, 0, 9)\n    said(beats)\n' + stop]) {
      const { before, after, report } = compared(source, edit);
      checkLines(before, after, report, 'late');
      const stopped = report.differs.map(line => line.includes('stops with an error'));
      assert.ok(stopped[0] && stopped.includes(false), JSON.stringify(report.differs));
      const again = stopped.indexOf(true, 1);
      assert.ok(again < 0 || stopped.lastIndexOf(false) < again, JSON.stringify(report.differs));
      // Without room for more, it is the one that is left. `compared` takes about 350 bytes.
      assert.match(compared(source, edit, usual, 850).report.differs[0], /stops with an error$/);
    }
  });

  test('what is sent at one moment is compared as a whole, whichever input it follows', () => {
    const source = 'event arm\nevent fire\noutput said(count)\nvar armed = now\non start: go run\nmode run:\n  on arm:\n    armed = now\n    said(1)\n  on fire:\n    if armed < now: said(2)\n';
    // Both send 1 if fire comes at the moment of arm.
    const edit = 'set in run:\n  on arm: armed = now\nset in run:\n  on fire:\n    if armed < now: said(2)\n    else: said(1)\n';
    const { before, after, report } = compared(source, edit);
    checkLines(before, after, report, 'one moment');
    assert.ok(report.does.some(line => /\((\S+) arm, \1 fire\): said 1$/.test(line)), JSON.stringify(report));
  });

  test('a changed declaration without a visible difference is named', () => {
    const source = limit => `h = 5cm # chosen: x\noutput said(cm)\nevent tick\nevent level(0..100cm)\nevent way(up|down)\nvar n: count = 0\non start: go run\nmode run:\n  on tick:\n    n = clamp(n + 1, 0, 60)\n    if n == ${limit}: said(h)\n  on level(new):\n    if new > 50cm: said(new)\n  on way(new):\n    if new == up: said(2cm)\n`;
    // A situation has at most 40 inputs, so 50 are never counted.
    const bare = source(50).replace(/event level.*\nevent way.*\n/, '').replace(/  on level[^]*/, '');
    assert.deepEqual(compared(bare, 'set: output said(mm)').report.unchecked, ['output said: output said(mm) | another type']);
    assert.deepEqual(compared(bare, 'set: h = 5cm # chosen: y').report, {});
    const { report } = compared(source(2), 'set: output said(mm)');
    assert.ok(report.differs && !report.unchecked, JSON.stringify(report));
    const lost = 'the values that it no longer takes (not tried)';
    assert.ok(compared(source(2), 'set: event level(0..80cm)').report.unchecked.includes('event level: event level(0..80cm) | another type; ' + lost));
    assert.ok(!compared(source(2), 'set: event level(0..1000mm)').report.unchecked?.some(line => line.startsWith('event level')));
    assert.ok(compared(source(2).replace('up|down', 'up|down|off'), 'set: event way(up|down)').report.unchecked.includes('event way: event way(up|down) | another type; ' + lost));
    assert.ok(!compared(source(2), 'set: event way(down|up)').report.unchecked);
  });

  test('when the work runs out, the answer says what is missing', () => {
    // A day is 8,640,000 times 10ms, too often to run it for a line.
    const lamp = 'day = 24h # chosen: x\noutput led(on|off)\noutput said(count)\nvar lit = false\norder: blink, tally\non start: go run\nevery mode:\n  blink: every 10ms:\n    lit = not lit\n    led(on if lit else off)\n  tally: every day: said(1)\nmode run\n';
    const { report } = compared(lamp, 'set: day = 25h # chosen: x');
    assert.ok(!report.differs && report.differsNotShown > 0 && report.notShown >= report.differsNotShown, JSON.stringify(report));
    assert.ok(compared(lamp, 'set: day = 25h # chosen: x', usual, 0).report.differsNotShown > 0);
    // The ranges of a counter that is compared with one number are slow to find, which leaves no work for compiling variants.
    const slow = editSource(tank, 'add: output stale(count)\nadd: var beats: count = 0\nadd in every mode:\n  pulse: every 1s:\n    if level == unknown: beats = clamp(beats + 1, 0, 1000)\n    else: beats = 0\n    if beats == 150: stale(attempt)\nset: order: pulse, silent, stuck, too_long, dry, flat, retry, refill, reporting\n');
    const { report: hurried } = compared(slow, 'set: travel_limit = 25s # chosen: x');
    assert.ok(hurried.unchecked.some(line => /^travel_limit: .* \| \+1s \(not tried\); -1s \(not tried\)$/.test(line)), JSON.stringify(hurried));
  });

  test('what an event did that is gone is shown or named', () => {
    const { before, after, report } = compared(gate, 'remove on night in every mode\nremove event night\nremove var dark\nset:\n  def show():\n    if no_room: sign = full\n    else: sign = open\nset in shut:\n  on ticket(way):\n    if way == enter and no_room: return\n    let(1 if way == enter else -1)\n    if way == leave and credit < 2:\n      fault(unpaid)\n      return\n    motor(raise)\n    go raising\nset: signal sign: open|full = open\n');
    checkLines(before, after, report, 'gone');
    assert.ok(report.differs.some(line => /night on\): sign closed -> nothing$/.test(line)), JSON.stringify(report.differs));
    const idle = compared(small + 'event spare\nvar seen = false\nvar again = false\nmode run:\n  on spare: seen = not again\n  when seen and again: again = false\n'.replace('mode run:\n', 'every mode:\n'), 'remove when 1 in every mode\nremove on spare in every mode\nremove event spare\nremove var seen\nremove var again\nremove every mode').report;
    assert.ok(idle.unchecked.includes('on spare in every mode: on spare: seen = not again | removed'), JSON.stringify(idle));
  });

  test('a rule with a short time does not keep the search from long waits', () => {
    const blink = (time, value) => editSource(gate, `add: output led(on|off)\nadd: var lit = false\nadd in every mode:\n  blink: every ${time}:\n    lit = ${value}\n    if lit: led(on)\n    else: led(off)\nset: order: blink, hold, close, settle, tally\n`);
    // Nothing else depends on the lamp, so the search leaves it out, but the lines have it.
    const alone = compared(blink('10ms', 'not lit'), 'set: hold_limit = 3min');
    checkLines(alone.before, alone.after, alone.report, 'alone');
    assert.ok(alone.report.differs.some(line => /^raising 12\d\S* .*led o.* -> led o/.test(line)), JSON.stringify(alone.report));
    // An hour is 360,000 times 10ms, for which there is still room in many lines.
    const hourly = compared(blink('10ms', 'not lit'), 'set in every mode:\n  tally: every 2h: count(cars)');
    checkLines(hourly.before, hourly.after, { differs: hourly.report.differs.slice(-2) }, 'hourly');
    assert.ok(hourly.report.differs.length > 10 && !(hourly.report.notShown > 5), JSON.stringify(hourly.report));
    // This lamp depends on the mode. 2 minutes are 4,800 times 25ms, and only the constant that the rule reads has changed.
    const bound = compared(blink('25ms', 'not lit and mode == raising'), 'set: hold_limit = 5min');
    checkLines(bound.before, bound.after, bound.report, 'bound');
    assert.ok(bound.report.differs.some(line => line.includes('lamp stuck on')), JSON.stringify(bound.report));
    // An hour is more than the rules can wake during one input, so it is named instead.
    const far = compared(blink('10ms', 'not lit and mode == raising'), 'set in every mode:\n  tally: every 2h: count(cars)');
    assert.ok(far.report.differs || far.report.unchecked.some(line => line.startsWith('tally in every mode: ')), JSON.stringify(far.report));
  });

  test('a place in order next to a rule that the search leaves out is named', () => {
    const lamp = 'event go_on\noutput led(on|off)\noutput beep(on|off)\noutput horn(on|off)\nvar lit = false\norder: blink, late, slow\non start: go a\nevery mode:\n  blink: every 10min:\n    lit = not lit\n    led(on if lit else off)\nmode a:\n  late: when now >= entered + 10min: beep(on)\n  slow: when now >= entered + 10min:\n    horn(on)\n    go b\n  on go_on: go b\nmode b:\n  on go_on: go a\n';
    const { report } = compared(lamp, 'set: order: blink, slow, late');
    assert.ok(report.unchecked?.some(line => line.startsWith('order: ') && line.includes('blink in every mode before slow in a (not tried)')), JSON.stringify(report));
    // Rules without a common mode never run at the same moment, so their order is not named.
    const apart = compared(lamp.replace('late, slow', 'late, slow, back') + '  back: when now >= entered + 10min: go a\n', 'set: order: blink, back, late, slow').report;
    assert.deepEqual(apart.unchecked, ['order: order: blink, back, late, slow | blink in every mode before back in b (not tried)']);
  });

  test('the answer says how far the comparison went', () => {
    const { report } = compared(tank, r5);
    const [, inputs, modes, all] = /on (\d+) inputs in (\d+) of (\d+) modes/.exec(report.compared);
    assert.ok(inputs > 1000 && modes === '8' && all === '8', report.compared);
    assert.match(report.compared, /Every kind of difference found is in differs/);
    assert.match(compared(tank, 'set: low_level = 120cm + 0cm # chosen: x').report.compared ?? 'No difference was found', /No difference was found/);
  });

  test('every field of the answer is explained', () => {
    const { names } = help('edit result');
    for (const name of ['changed', 'removed', 'renumbered', 'affects', 'chosenRemoved', 'compared', 'values', 'differs', 'does', 'differsNotShown', 'unchecked', 'notShown', 'notCompared']) assert.ok(names[name]?.meaning, name);
  });
}
