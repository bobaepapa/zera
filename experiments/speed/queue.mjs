// node queue.mjs N OTHER : every change once in Zera and the other language at the same time, two changes at a time.
import { existsSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
const d = import.meta.dirname, n = process.argv[2] ?? '1', other = process.argv[3] ?? 'python', tasks = [1, 2, 3, 4, 5, 6, 7, 8].map(n => `task-${n}`);
let halted = false;
async function one(job) {
  const file = `${d}/runs/${job.join('-')}/result.json`;
  if (existsSync(file)) return;
  await new Promise(done => spawn(process.execPath, [`${d}/run.mjs`, ...job], { stdio: 'inherit' }).on('close', done));
  const { stopped } = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { stopped: 'script error' };
  // The budget and the time limit count as not correct. Anything else is a service or setup error, so stop and look.
  if (stopped && !['error_max_budget_usd', 'time limit'].includes(stopped)) { halted = true; console.log('stopped by', job.join('-'), stopped); }
}
async function worker() { while (tasks.length && !halted) { const task = tasks.shift(); await Promise.all(['zera', other].map(language => one([language, task, n]))); } }
await Promise.all([1, 2].map(worker));
console.log(halted ? 'halted' : 'done');
