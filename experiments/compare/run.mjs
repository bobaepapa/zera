// node run.mjs TASK N : one session in a fresh copy, then grading.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { grade } from './grade.mjs';
const [task, n] = process.argv.slice(2);
const d = import.meta.dirname, home = homedir(), dir = `${d}/runs/${task}-${n}`, repo = `${dir}/repo`;
mkdirSync(`${d}/runs`, { recursive: true }); mkdirSync(dir);
execFileSync('cp', ['-cR', `${d}/base`, repo]);
const prompt = readFileSync(`${d}/common.txt`, 'utf8') + readFileSync(`${d}/tasks/${task}/request.md`, 'utf8');
writeFileSync(`${dir}/prompt.txt`, prompt);
const env = { ...process.env, TMPDIR: `${dir}/tmp` };
for (const key of Object.keys(env)) if (/^(CLAUDE|HERDR|ANTHROPIC_MODEL)/.test(key)) delete env[key];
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
const version = execFileSync('claude', ['--version'], { encoding: 'utf8' }).trim(), start = Date.now();
const r = spawnSync('sandbox-exec', ['-p', profile, 'claude', '-p', prompt, '--safe-mode', '--strict-mcp-config', '--tools', 'Bash,Read,Edit,Write,Grep,Glob',
  '--allowedTools', 'Bash,Read,Edit,Write,Grep,Glob', '--model', 'claude-opus-5-6', '--max-budget-usd', '5', '--output-format', 'stream-json', '--verbose'],
  { cwd: repo, env, encoding: 'utf8', timeout: 30 * 60_000, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
const seconds = Math.round((Date.now() - start) / 1000);
writeFileSync(`${dir}/session.jsonl`, r.stdout ?? ''); writeFileSync(`${dir}/stderr.txt`, r.stderr ?? '');
const result = (r.stdout ?? '').split('\n').filter(Boolean).map(line => JSON.parse(line)).findLast(e => e.type === 'result') ?? {};
const stopped = r.error?.code ?? (result.subtype === 'success' && !result.is_error ? undefined : result.subtype === 'success' ? 'api error' : result.subtype ?? 'no result');
writeFileSync(`${dir}/message.md`, result.result ?? '');
const own = spawnSync(process.execPath, ['--test'], { cwd: repo, env, encoding: 'utf8', timeout: 120_000 });
const summary = { task, n: Number(n), ...(await grade(task, repo)), ownTests: own.status === 0, stopped, usd: result.total_cost_usd, seconds, turns: result.num_turns, output: result.usage?.output_tokens, models: Object.keys(result.modelUsage ?? {}), version };
writeFileSync(`${dir}/result.json`, JSON.stringify(summary)); console.log(JSON.stringify(summary));
