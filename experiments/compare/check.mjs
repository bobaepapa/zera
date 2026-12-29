// node check.mjs: checks the base program, the references, the cases and the wrong solutions, in temporary copies.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';

const root = import.meta.dirname;
const base = join(root, 'base');
const TASKS = ['task-1', 'task-2', 'task-3', 'task-4', 'task-5', 'task-6', 'task-7', 'task-8', 'practice'];
const TIMEOUT_MS = 120_000;

let free = availableParallelism();
const queue = [];

/** Runs a command when a processor is free. */
async function run(command, args, { cwd = root, input = '' } = {}) {
  if (free === 0) await new Promise((resolve) => queue.push(resolve));
  else free -= 1;
  try {
    return await new Promise((resolve, reject) => {
      const child = spawn(command, args, { cwd, timeout: TIMEOUT_MS });
      let stdout = '';
      let stderr = '';
      child.stdout.setEncoding('utf8').on('data', (text) => (stdout += text));
      child.stderr.setEncoding('utf8').on('data', (text) => (stderr += text));
      child.on('error', reject);
      child.on('close', (status) => resolve({ status, stdout, stderr }));
      child.stdin.on('error', () => {}); // The program may stop before it has read everything.
      child.stdin.end(input);
    });
  } finally {
    const next = queue.shift();
    if (next) next();
    else free += 1;
  }
}

const problems = [];
const problem = (where, text) => problems.push(`${where}: ${text}`);

const copies = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'check-'));

/** Copies the base project, and replaces its src/, test/ and requirements.md by those of `solution` where it has them. */
async function copyProject(name, solution) {
  const copy = join(copies, name);
  await mustRun('cp', ['-cR', base, copy]);
  if (solution === base) return copy;
  for (const part of ['src', 'test', 'requirements.md']) {
    rmSync(join(copy, part), { recursive: true, force: true });
    if (existsSync(join(solution, part))) await mustRun('cp', ['-cR', join(solution, part), join(copy, part)]);
  }
  return copy;
}

async function mustRun(command, args) {
  const { status, stderr } = await run(command, args);
  if (status !== 0) throw new Error(`${command} ${args.join(' ')}: ${stderr}`);
}

async function checkTypes(where, copy) {
  const { status, stdout } = await run('node', ['node_modules/typescript/bin/tsc'], { cwd: copy });
  if (status !== 0) problem(where, `type check failed\n${stdout}`);
}

async function checkTests(where, copy) {
  const { status, stdout } = await run('node', ['--test'], { cwd: copy });
  const passed = Number(/^\S+ pass (\d+)$/m.exec(stdout)?.[1] ?? 0);
  if (status !== 0 || passed === 0) problem(where, `own tests failed\n${stdout}`);
}

/** Runs all cases and returns the names of those that fail. A crash is a problem of its own. */
async function failedCases(where, copy, cases) {
  const failed = await Promise.all(
    cases.map(async ({ name, input, expected }) => {
      const { status, stdout, stderr } = await run('node', ['src/main.ts'], { cwd: copy, input: `${input.join('\n')}\n` });
      const crashed = status !== 0;
      const lines = stdout.split('\n').filter((line) => line !== '');
      const isRight = !crashed && lines.length === expected.length && lines.every((line, i) => line === expected[i]);
      return { name, crashed, stderr, isRight };
    }),
  );
  return failed.filter(({ isRight }) => !isRight);
}

const oneLine = (text) => text.replace(/\s+/g, ' ');

function checkForm(task, cases, texts) {
  if (cases.length < 10 || cases.length > 25) problem(task, `${cases.length} cases`);
  if (new Set(cases.map(({ name }) => name)).size !== cases.length) problem(task, 'two cases have the same name');
  const words = texts.request.split(/\s+/).filter(Boolean).length;
  if (words < 60 || words > 250) problem(task, `request.md has ${words} words`);
  for (const { name, input, because } of cases) {
    const isQuoted = [texts.requirements, texts.request].some((text) => oneLine(text).includes(oneLine(because)));
    if (!isQuoted) problem(task, `"${name}" quotes a sentence that is not in the texts: ${because}`);
    const times = input.map((line) => Number(line.split(' ')[0]));
    if (times.some((time, i) => i > 0 && time < times[i - 1])) problem(task, `in "${name}" the time goes back`);
  }
}

async function checkTask(task) {
  const folder = join(root, 'tasks', task);
  const cases = (await import(join(folder, 'cases.mjs'))).default();
  checkForm(task, cases, {
    request: readFileSync(join(folder, 'request.md'), 'utf8'),
    requirements: readFileSync(join(folder, 'reference', 'requirements.md'), 'utf8'),
  });

  const wrongNames = readdirSync(join(folder, 'wrong')).filter((name) => !name.endsWith('.patch')).sort();
  if (wrongNames.length < 3 || wrongNames.length > 5) problem(task, `${wrongNames.length} wrong solutions`);

  const checkReference = async () => {
    const where = `${task} reference`;
    const copy = await copyProject(`${task}-reference`, join(folder, 'reference'));
    const [failed] = await Promise.all([failedCases(where, copy, cases), checkTypes(where, copy), checkTests(where, copy)]);
    for (const { name, stderr } of failed) problem(where, `fails "${name}" ${stderr}`);
  };
  const checkRejected = async (name, solution) => {
    const where = `${task} ${name}`;
    const copy = await copyProject(`${task}-${name}`, solution);
    const isBase = solution === base;
    const [failed] = await Promise.all([failedCases(where, copy, cases), isBase ? undefined : checkTypes(where, copy)]);
    if (failed.length === 0) problem(where, 'passes all cases');
    // The base may stop at an event that it does not know. A wrong solution has to run.
    if (!isBase && failed.some(({ crashed }) => crashed)) problem(where, 'crashes');
    return `${name} ${failed.length}`;
  };

  const [rejected] = await Promise.all([
    Promise.all([
      ...wrongNames.map((name) => checkRejected(name, join(folder, 'wrong', name))),
      ...(task === 'practice' ? [] : [checkRejected('base', base)]),
    ]),
    checkReference(),
  ]);
  return `${task}: ${cases.length} cases; failed by ${rejected.join(', ')}`;
}

async function checkBase() {
  const copy = await copyProject('base', base);
  await Promise.all([checkTypes('base', copy), checkTests('base', copy)]);
}

try {
  const [summaries] = await Promise.all([Promise.all(TASKS.map(checkTask)), checkBase()]);
  console.log(summaries.join('\n'));
} finally {
  rmSync(copies, { recursive: true, force: true });
}

for (const text of problems) console.log(`PROBLEM ${text}`);
console.log(problems.length === 0 ? 'Everything is right.' : `${problems.length} problems.`);
process.exitCode = problems.length === 0 ? 0 : 1;
