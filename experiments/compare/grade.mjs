// node grade.mjs TASK PROJECT : grades the src folder of PROJECT against the hidden cases and prints the result as JSON.
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { execFile, execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { isDeepStrictEqual } from 'node:util';
const d = import.meta.dirname;
const run = (cwd, args, input) => new Promise(done => {
  const child = execFile(process.execPath, args, { cwd, timeout: 60_000, maxBuffer: 1 << 26 }, (error, stdout, stderr) => done({ ok: !error, stdout, stderr }));
  child.stdin.on('error', () => {}); child.stdin.end(input ?? '');
});
const program = async (cwd, lines) => { const r = await run(cwd, ['src/main.ts'], lines.join('\n') + '\n'); return r.ok ? r.stdout.split('\n').filter(Boolean) : ['failed: ' + r.stderr.slice(-300)]; };
async function each(items, work) { const out = []; let next = 0; await Promise.all([1, 2, 3, 4].map(async () => { while (next < items.length) { const i = next++; out[i] = await work(items[i]); } })); return out; }
export async function grade(task, project) {
  const dir = mkdtempSync(`${tmpdir()}/grade-`);
  try {
    execFileSync('cp', ['-cR', `${d}/base/.`, dir]);
    rmSync(`${dir}/src`, { recursive: true }); rmSync(`${dir}/test`, { recursive: true });
    cpSync(`${project}/src`, `${dir}/src`, { recursive: true });
    const types = await run(dir, ['node_modules/typescript/bin/tsc']);
    let value;
    if (task === 'task-3') {
      // The highest first measurement that raises the alarm is the value this program chose.
      const levels = Array.from({ length: 380 }, (_, cm) => cm), raised = await each(levels, async cm => (await program(dir, ['0', `1 level ${cm}`])).includes('1 alarm low_level on'));
      value = raised.lastIndexOf(true);
      if (value < 0) return { correct: false, types: types.ok, value: null, cases: 0, failed: ['the alarm is never raised'] };
    }
    const cases = (await import(`${d}/tasks/${task}/cases.mjs`)).default(value);
    const right = await each(cases, async c => isDeepStrictEqual(await program(dir, c.input), c.expected));
    const failed = cases.filter((_, i) => !right[i]).map(c => c.name);
    return { correct: types.ok && !failed.length, types: types.ok, value, cases: cases.length, failed };
  } finally { rmSync(dir, { recursive: true }); }
}
if (process.argv[1] === import.meta.filename) console.log(JSON.stringify(await grade(process.argv[2], process.argv[3])));
