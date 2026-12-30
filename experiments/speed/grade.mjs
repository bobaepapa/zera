// node grade.mjs LANGUAGE TASK PROJECT : grades PROJECT against the hidden cases of the task and prints the result as JSON.
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { grade as gradeTypeScript } from './compare/grade.mjs';
import { compileProgram } from './zera/program.mts';
export async function grade(language, task, project) {
  if (language === 'typescript') return gradeTypeScript(task, project);
  let run;
  if (language === 'python') run = lines => new Promise(done => {
    const child = execFile('python3', ['tank.py'], { cwd: project, timeout: 60_000, maxBuffer: 1 << 26 }, (error, stdout, stderr) => done(error ? ['failed: ' + stderr.slice(-300)] : stdout.split('\n').filter(Boolean)));
    child.stdin.on('error', () => {}); child.stdin.end(lines.join('\n') + '\n');
  });
  else {
    let program;
    try { program = compileProgram(readFileSync(`${project}/tank.zr`, 'utf8'), 'tank.zr'); } catch (error) { return { correct: false, types: false, cases: 0, failed: [String(error.message ?? error).slice(0, 300)] }; }
    run = async lines => { try { return program.simulate(lines.map(line => { const [time, ...rest] = line.split(' '); return [Number(time), ...rest]; })).outputs.map(output => output.join(' ')); } catch (error) { return ['failed: ' + error.message]; } };
  }
  let value;
  if (task === 'task-3') {
    // The highest first measurement that raises the alarm is the value this program chose.
    value = -1;
    for (let cm = 379; cm >= 0 && value < 0; cm--) if ((await run(['0', `1 level ${cm}`])).includes('1 alarm low_level on')) value = cm;
    if (value < 0) return { correct: false, types: true, value: null, cases: 0, failed: ['the alarm is never raised'] };
  }
  const cases = (await import(`./compare/tasks/${task}/cases.mjs`)).default(value);
  const right = await Promise.all(cases.map(async c => isDeepStrictEqual(await run(c.input), c.expected)));
  const failed = cases.filter((_, i) => !right[i]).map(c => c.name);
  return { correct: !failed.length, types: true, value, cases: cases.length, failed };
}
if (process.argv[1] === import.meta.filename) console.log(JSON.stringify(await grade(...process.argv.slice(2))));
