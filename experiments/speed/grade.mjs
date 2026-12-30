// node grade.mjs LANGUAGE TASK PROJECT : grades PROJECT against the hidden cases of the task and prints the result as JSON.
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { grade as gradeTypeScript } from './compare/grade.mjs';
import { compileProgram } from './zera/program.mts';
export async function grade(language, task, project) {
  if (language === 'typescript') return gradeTypeScript(task, project);
  let program;
  try { program = compileProgram(readFileSync(`${project}/tank.zr`, 'utf8'), 'tank.zr'); } catch (error) { return { correct: false, types: false, cases: 0, failed: [String(error.message ?? error).slice(0, 300)] }; }
  const run = lines => { try { return program.simulate(lines.map(line => { const [time, ...rest] = line.split(' '); return [Number(time), ...rest]; })).outputs.map(output => output.join(' ')); } catch (error) { return ['failed: ' + error.message]; } };
  let value;
  if (task === 'task-3') {
    // The highest first measurement that raises the alarm is the value this program chose.
    value = Array.from({ length: 380 }, (_, cm) => cm).findLast(cm => run(['0', `1 level ${cm}`]).includes('1 alarm low_level on'));
    if (value === undefined) return { correct: false, types: true, value: null, cases: 0, failed: ['the alarm is never raised'] };
  }
  const cases = (await import(`./compare/tasks/${task}/cases.mjs`)).default(value);
  const failed = cases.filter(c => !isDeepStrictEqual(run(c.input), c.expected)).map(c => c.name);
  return { correct: !failed.length, types: true, value, cases: cases.length, failed };
}
if (process.argv[1] === import.meta.filename) console.log(JSON.stringify(await grade(...process.argv.slice(2))));
