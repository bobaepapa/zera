// node run.mjs LANGUAGE TASK N : one session in a fresh copy, then grading.
import { spawn, execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { grade } from './grade.mjs';
const [language, task, n] = process.argv.slice(2);
const d = import.meta.dirname, home = homedir(), dir = `${d}/runs/${language}-${task}-${n}`, repo = `${dir}/repo`;
mkdirSync(`${d}/runs`, { recursive: true }); mkdirSync(dir);
if (language === 'zera') {
  mkdirSync(repo);
  copyFileSync(`${d}/compare/base/requirements.md`, `${repo}/requirements.md`);
  copyFileSync(`${d}/tank.zr`, `${repo}/tank.zr`);
  execFileSync('cp', ['-cR', `${d}/zera`, `${dir}/tool`]);
} else if (language === 'python') execFileSync('cp', ['-cR', `${d}/python`, repo]);
else execFileSync('cp', ['-cR', `${d}/compare/base`, repo]);
const request = readFileSync(`${d}/compare/tasks/${task}/request.md`, 'utf8').replace(' Please bring the program, its tests and `requirements.md` up to date before that.', '');
const prompt = readFileSync(`${d}/common.txt`, 'utf8').replace('LANGUAGE\n', () => readFileSync(`${d}/${language}.txt`, 'utf8')) + request;
writeFileSync(`${dir}/prompt.txt`, prompt);
const env = { ...process.env, TMPDIR: `${dir}/tmp` };
for (const key of Object.keys(env)) if (/^(CLAUDE|HERDR|ANTHROPIC_MODEL)/.test(key)) delete env[key];
if (language === 'zera') env.PATH = `${dir}/tool:${env.PATH}`;
mkdirSync(env.TMPDIR);
// The session must not see the tasks, other runs or the user's projects, and may write only to its copy.
const up = resolve(d, '..'), scratch = resolve(d, '../..');
const others = (folder, keep) => readdirSync(folder).map(f => `${folder}/${f}`).filter(f => f !== keep);
const denied = [...others(d, `${d}/runs`), ...others(up, d), ...others(scratch, up), `${home}/projects`, `${home}/Documents`, `${home}/Desktop`];
const profile = `(version 1)(allow default)(allow process-exec (with no-sandbox) (literal "/bin/ps"))
(deny file-read* ${denied.map(p => `(subpath "${p}")`).join(' ')})
(deny file-read* (require-all (subpath "${d}/runs") (require-not (subpath "${dir}")) (require-not (literal "${d}/runs"))))
(deny file-read* (require-all (subpath "${home}/.claude/projects") (require-not (literal "${home}/.claude/projects")) (require-not (subpath "${home}/.claude/projects/${repo.replace(/[^a-zA-Z0-9]/g, '-')}"))))
(deny file-write* (subpath "${home}") (subpath "${scratch}") (require-all (subpath "/private/tmp") (require-not (subpath "/private/tmp/claude-501"))))
(allow file-write* (subpath "${dir}") (subpath "${home}/.claude") (regex #"^${home}/\\.claude\\.json") (subpath "${home}/Library/Keychains") (subpath "${home}/Library/Caches") (regex #"^/private/tmp/(claude-[0-9a-f]+-cwd|zsh)"))`;
if (process.env.PROBE) {
  // Shows what a session can reach, without a session.
  spawn('sandbox-exec', ['-p', profile, 'sh', '-c', process.env.PROBE], { cwd: repo, env, stdio: 'inherit' });
} else {
  const version = execFileSync('claude', ['--version'], { encoding: 'utf8' }).trim(), start = performance.now();
  let stdout = '', stderr = '', late = false;
  const child = spawn('sandbox-exec', ['-p', profile, 'claude', '-p', prompt, '--safe-mode', '--strict-mcp-config', '--tools', 'Bash,Read,Edit,Write,Grep,Glob',
    '--allowedTools', 'Bash,Read,Edit,Write,Grep,Glob', '--model', 'claude-opus-5-6', '--max-budget-usd', '5', '--output-format', 'stream-json', '--verbose'], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.setEncoding('utf8').on('data', text => stdout += text); child.stderr.setEncoding('utf8').on('data', text => stderr += text);
  const timer = setTimeout(() => { late = true; child.kill(); }, 30 * 60_000);
  await new Promise(done => child.on('close', done)); clearTimeout(timer);
  const seconds = Math.round((performance.now() - start) / 100) / 10;
  writeFileSync(`${dir}/session.jsonl`, stdout); writeFileSync(`${dir}/stderr.txt`, stderr);
  const result = stdout.split('\n').filter(Boolean).map(line => JSON.parse(line)).findLast(e => e.type === 'result') ?? {};
  const stopped = late ? 'time limit' : result.subtype === 'success' ? result.is_error ? 'api error' : undefined : result.subtype ?? 'no result';
  writeFileSync(`${dir}/message.md`, result.result ?? '');
  const summary = { language, task, n: Number(n), ...(await grade(language, task, repo)), stopped, seconds, apiSeconds: result.duration_api_ms / 1000, usd: result.total_cost_usd, turns: result.num_turns, output: result.usage?.output_tokens, models: Object.keys(result.modelUsage ?? {}), version };
  writeFileSync(`${dir}/result.json`, JSON.stringify(summary)); console.log(JSON.stringify(summary));
}
