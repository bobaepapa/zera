// Runs all 48 sessions, four at a time. The condition that goes first alternates.
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
const d = import.meta.dirname, tasks = ['local-3', 'local-4', 'cross-3', 'cross-5', 'cross-4', 'hidden-4', 'hidden-3', 'hidden-5'];
const jobs = [1, 2, 3].flatMap(n => tasks.flatMap((task, i) => ((n + i) % 2 ? ['A', 'B'] : ['B', 'A']).map(arm => [task, arm, String(n)])))
  .filter(job => !existsSync(`${d}/runs/${job.join('-')}/result.json`));
let halted = false;
async function worker() {
  while (jobs.length && !halted) {
    const job = jobs.shift();
    await new Promise(done => spawn(process.execPath, [`${d}/run.mjs`, ...job], { stdio: 'inherit' }).on('close', done));
    const file = `${d}/runs/${job.join('-')}/result.json`;
    const { stopped } = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { stopped: 'script error' };
    // The budget and the time limit count as incorrect. Anything else is a service or setup error, so stop and look.
    if (stopped && !['error_max_budget_usd', 'ETIMEDOUT'].includes(stopped)) { halted = true; appendFileSync(`${d}/halted.txt`, `${job.join('-')} ${stopped}\n`); }
  }
}
await Promise.all([1, 2, 3, 4].map(worker));
console.log(halted ? 'halted' : 'done');
