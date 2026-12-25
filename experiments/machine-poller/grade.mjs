// Usage: node make.mjs && node grade.mjs program.zr
import { readFileSync } from 'node:fs';
import { compileMachine } from '../../machine.mts';
const INTERVAL = [100, 100, 250, 40];
// For request-missing.md, give the values that the program chose: LIMIT=50 FAILURES=3 PLAIN=1. PLAIN leaves out start while running and stop while stopped.
const LIMIT = Number(process.env.LIMIT ?? 50), FAILURES = Number(process.env.FAILURES ?? 3), PLAIN = process.env.PLAIN === '1';
// Written from the request: walks through every millisecond.
function model(steps) {
  const out = []; let devices, running = false, at = steps[0][0];
  const offline = d => d.failures >= FAILURES;
  function end(d, ok) {
    d.active = false; d.failures = ok ? 0 : d.failures + 1;
    const interval = offline(d) ? 1000 : d.interval;
    do d.due += interval; while (d.due <= at);
  }
  function fill() {
    const started = [false, false, false, false];
    while (true) {
      const active = devices.filter(d => d.active);
      if (active.length >= 2) break;
      const full = active.some(offline);
      const next = devices.filter(d => !d.active && d.due <= at && !(full && offline(d))).sort((a, b) => a.due - b.due || a.id - b.id)[0];
      if (!next) break;
      next.active = true; next.began = at; started[next.id] = true;
    }
    if (started.includes(true)) out.push([at, 'read', ...started]);
  }
  function tick() {
    if (!running) return;
    const late = devices.map(d => d.active && at - d.began >= LIMIT);
    if (late.includes(true)) { devices.forEach((d, i) => { if (late[i]) end(d, false); }); out.push([at, 'timeout', ...late]); }
    fill();
  }
  for (const [time, event, id, ok, value] of steps) {
    while (at < time) { at++; tick(); }
    if (event === 'start' && !running) { running = true; devices = INTERVAL.map((interval, i) => ({ id: i, interval, due: at, active: false, failures: 0 })); fill(); }
    if (event === 'stop') running = false;
    if (event === 'reply' && running && devices[id].active) { end(devices[id], ok); out.push([at, 'result', id, ok, value]); fill(); }
  }
  return out;
}
let seed = 5; const pick = n => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed / 2 ** 32 * n); };
// Replies are generated from the model's own reads, so most of them meet an active poll.
function sequence(kind) {
  const steps = [[pick(5)]]; let t = steps[0][0] + pick(5); steps.push([t, 'start']);
  const silent = [0, 1, 2, 3].map(() => kind === 'offline' ? pick(4) > 0 : pick(6) === 0), delay = [1, 10, LIMIT - 5, LIMIT + 10][pick(4)];
  const length = kind === 'offline' ? 6000 : 1500, stop = t + length;
  const pending = []; let seen = 0, running = true;
  while (t < stop) {
    const out = model([...steps, [t]]);
    for (const [when, name, ...flags] of out.slice(seen)) if (name === 'read') flags.forEach((on, i) => { if (on && !silent[i]) pending.push([when + pick(delay + 1), 'reply', i, pick(5) > 0, pick(65536)]); });
    seen = out.length;
    const now = pending.filter(p => p[0] <= t); for (const p of now) { pending.splice(pending.indexOf(p), 1); steps.push([t, ...p.slice(1)]); }
    if (now.length) continue;
    if (pick(400) === 0) { const event = ['start', 'stop', 'start'][pick(3)]; if (!PLAIN || running === (event === 'stop')) steps.push([t, event]); running = event === 'start'; }
    if (pick(150) === 0) steps.push([t, 'reply', pick(4), !!pick(2), pick(9)]);
    if (kind === 'offline' && pick(900) === 0) { const i = pick(4); silent[i] = !silent[i]; }
    t++;
  }
  steps.push([stop]); return steps;
}
export { model, sequence };
if (process.argv[2]) {
  const { simulate } = compileMachine(JSON.parse(readFileSync(process.argv[2], 'utf8')));
  const cases = JSON.parse(readFileSync(import.meta.dirname + '/cases.json', 'utf8')); let bad = 0;
  for (const [name, steps, expected] of cases) {
    const got = simulate(steps).outputs, i = expected.findIndex((row, i) => JSON.stringify(row) !== JSON.stringify(got[i]));
    if (i >= 0 || got.length !== expected.length) { bad++; if (bad < 6) console.log('FAIL', name, 'at output', i, 'expected', JSON.stringify(expected[i]), 'got', JSON.stringify(got[i < 0 ? expected.length : i])); }
  }
  console.log(JSON.stringify({ sequences: cases.length, failed: bad }));
}
