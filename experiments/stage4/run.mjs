// node run.mjs TASK N : one session in a fresh copy, then grading.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
const [task, n] = process.argv.slice(2);
const d = import.meta.dirname, home = homedir(), base = `${d}/base`, dir = `${d}/runs/${task}-${n}`, repo = `${dir}/repo`;
mkdirSync(dir);
execFileSync('cp', ['-cR', base, repo]);
const prompt = readFileSync(`${d}/common.txt`, 'utf8') + '# Part\n\n' + readFileSync(`${d}/tasks/${task}/request.md`, 'utf8');
writeFileSync(`${dir}/prompt.txt`, prompt);
const env = { ...process.env, TMPDIR: `${dir}/tmp` };
for (const key of Object.keys(env)) if (/^(CLAUDE|HERDR|ANTHROPIC_MODEL)/.test(key)) delete env[key];
mkdirSync(env.TMPDIR);
// The session must not see the tasks, other runs or the user's projects, and may write only to its copy.
const own = new Set(['runs']), denied = readdirSync(d).filter(f => !own.has(f)).map(f => `${d}/${f}`)
  .concat(readdirSync(resolve(d, '..')).map(f => resolve(d, '..', f)).filter(f => f !== d), `${home}/projects`, `${home}/Documents`, `${home}/Desktop`);
const profile = `(version 1)(allow default)(allow process-exec (with no-sandbox) (literal "/bin/ps"))
(deny file-read* ${denied.map(p => `(subpath "${p}")`).join(' ')})
(deny file-read* (require-all (subpath "${d}/runs") (require-not (subpath "${dir}")) (require-not (literal "${d}/runs"))))
(deny file-read* (require-all (subpath "${home}/.claude/projects") (require-not (literal "${home}/.claude/projects")) (require-not (subpath "${home}/.claude/projects/${repo.replace(/[^a-zA-Z0-9]/g, '-')}"))))
(deny file-write* (subpath "${home}") (subpath "${d}") (require-all (subpath "/private/tmp") (require-not (subpath "/private/tmp/claude-501"))))
(allow file-write* (subpath "${dir}") (subpath "${home}/.claude") (regex #"^${home}/\\.claude\\.json") (subpath "${home}/Library/Keychains") (subpath "${home}/Library/Caches") (regex #"^/private/tmp/(claude-[0-9a-f]+-cwd|zsh)"))`;
const start = Date.now();
const r = spawnSync('sandbox-exec', ['-p', profile, 'claude', '-p', prompt, '--safe-mode', '--strict-mcp-config', '--tools', 'Bash,Read,Edit,Write,Grep,Glob',
  '--allowedTools', 'Bash,Read,Edit,Write,Grep,Glob', '--model', 'claude-opus-5-6', '--max-budget-usd', '5', '--output-format', 'stream-json', '--verbose'],
  { cwd: repo, env, encoding: 'utf8', timeout: 30 * 60_000, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
const seconds = Math.round((Date.now() - start) / 1000);
writeFileSync(`${dir}/session.jsonl`, r.stdout ?? ''); writeFileSync(`${dir}/stderr.txt`, r.stderr ?? '');
const result = (r.stdout ?? '').split('\n').filter(Boolean).map(line => JSON.parse(line)).findLast(e => e.type === 'result') ?? {};
const stopped = r.error?.code ?? (result.subtype === 'success' && !result.is_error ? undefined : result.subtype === 'success' ? 'api error' : result.subtype ?? 'no result');
// Grade only the part itself, in a fresh project, so nothing else the session wrote matters.
const grading = `${dir}/grading`;
execFileSync('cp', ['-cR', base, grading]);
rmSync(`${grading}/src`, { recursive: true });
execFileSync('cp', ['-cR', `${repo}/src`, `${grading}/src`]);
copyFileSync(`${base}/src/io.ts`, `${grading}/src/io.ts`);
const run = (...args) => spawnSync(process.execPath, args, { cwd: grading, encoding: 'utf8', timeout: 120_000, maxBuffer: 1 << 26 });
const types = run('node_modules/typescript/bin/tsc');
copyFileSync(`${d}/tasks/${task}/hidden.test.ts`, `${grading}/test/hidden.test.ts`);
const hidden = run('--test', '--test-reporter=tap', 'test/hidden.test.ts');
writeFileSync(`${dir}/grade.log`, types.stdout + types.stderr + '\n=====\n' + hidden.stdout + hidden.stderr);
const tests = [...hidden.stdout.matchAll(/^\s*(not )?ok \d+ - (.*)$/gm)].filter(m => !/\.test\.ts$/.test(m[2]));
const summary = { task, n: Number(n), correct: !stopped && types.status === 0 && hidden.status === 0, types: types.status === 0, hidden: hidden.status === 0,
  tests: tests.length, failed: tests.filter(m => m[1]).map(m => m[2]), written: existsSync(`${repo}/src/${task}.ts`), stopped, usd: result.total_cost_usd, seconds,
  turns: result.num_turns, output: result.usage?.output_tokens, models: Object.keys(result.modelUsage ?? {}) };
writeFileSync(`${dir}/result.json`, JSON.stringify(summary)); console.log(JSON.stringify(summary));
