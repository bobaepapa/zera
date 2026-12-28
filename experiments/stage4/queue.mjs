// node queue.mjs : runs all 32 sessions, four at a time.
import { existsSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
const d = import.meta.dirname, tasks = ['frames', 'buffer', 'master', 'publisher', 'poller', 'ingest', 'link', 'shutdown'];
const jobs = [1, 2, 3, 4].flatMap(n => tasks.map(task => [task, String(n)])).filter(job => !existsSync(`${d}/runs/${job.join('-')}/result.json`));
let halted = false;
async function worker() {
  while (jobs.length && !halted) {
    const job = jobs.shift();
    await new Promise(done => spawn(process.execPath, [`${d}/run.mjs`, ...job], { stdio: 'inherit' }).on('close', done));
    const file = `${d}/runs/${job.join('-')}/result.json`;
    const { stopped } = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { stopped: 'script error' };
    // The budget and the time limit count as failures. Anything else is a service or setup error, so stop and look.
    if (stopped && !['error_max_budget_usd', 'ETIMEDOUT'].includes(stopped)) { halted = true; console.log('stopped by', job.join('-'), stopped); }
  }
}
await Promise.all([1, 2, 3, 4].map(worker));
console.log(halted ? 'halted' : 'done');
