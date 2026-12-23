// node run.mjs TASK ARM N : one session in a fresh copy, then grading.
import { resolve } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, homedir } from 'node:os';
const [task, arm, n] = process.argv.slice(2);
const d = import.meta.dirname, home = homedir(), tests = `${d}/tasks/${task}`;
const z = ['local-3', 'cross-3', 'cross-4', 'hidden-3', 'practice-1'].includes(task), base = `${d}/base-${z ? 'z' : 'h'}`;
const dir = `${d}/runs/${task}-${arm}-${n}`, repo = `${dir}/repo`;
mkdirSync(dir);
execFileSync('cp', ['-cR', base, repo]);
let prompt = readFileSync(`${d}/common-${z ? 'z' : 'h'}.txt`, 'utf8');
const env = { ...process.env };
for (const key of Object.keys(env)) if (/^(CLAUDE|HERDR|ANTHROPIC_MODEL)/.test(key)) delete env[key];
if (arm === 'B') {
  prompt += readFileSync(`${d}/lookup.txt`, 'utf8') + '\n' + execFileSync(`${d}/bin/ctx`, ['help'], { encoding: 'utf8' }) + '\n';
  env.PATH = `${d}/bin:${env.PATH}`;
}
let indexSeconds;
if (arm === 'C') {
  prompt += readFileSync(`${d}/lookup-c.txt`, 'utf8');
  env.PATH = `${d}/bin-c:${env.PATH}`;
  const from = Date.now();
  execFileSync(`${d}/bin-c/codegraph`, ['init', '--yes', '--local-only', '.'], { cwd: repo, stdio: 'ignore' });
  indexSeconds = (Date.now() - from) / 1000;
}
prompt += '# Change\n\n' + readFileSync(`${tests}/request.md`, 'utf8');
writeFileSync(`${dir}/prompt.txt`, prompt);
mkdirSync(`${dir}/tmp`); env.TMPDIR = `${dir}/tmp`;
// Four sessions share the computer, so each test run may use a quarter of it.
process.env.VITEST_MAX_WORKERS = env.VITEST_MAX_WORKERS = String(Math.max(2, Math.floor(availableParallelism() / 4)));
// The session must not see the tasks, other runs or the user's projects, and may write only to its copy.
const denied = ['tasks', 'base-z', 'base-h', 'run.mjs', 'queue.mjs', 'run-c.mjs', 'queue-c.mjs', '../pilot', ...(arm === 'B' ? [] : ['bin']), ...(arm === 'C' ? [] : ['bin-c', '../cg']), '../cg-src', '../cg/t-z', '../cg/t-h'].map(p => resolve(d, p)).concat(`${home}/projects`, `${home}/Documents`, `${home}/Desktop`);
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
writeFileSync(`${dir}/session.jsonl`, r.stdout ?? ''); writeFileSync(`${dir}/stderr.txt`, r.stderr ?? '');
const seconds = Math.round((Date.now() - start) / 1000);
const events = (r.stdout ?? '').split('\n').filter(Boolean).map(line => JSON.parse(line));
const result = events.findLast(e => e.type === 'result') ?? {};
// Sessions often edit through a script instead of the edit tools.
const writes = /open\([^)]*['"]w['"]|write_text|writeFile|\bsed -i|\bperl -\S*i|git apply|\bpatch -p|\btee |cat\s*>|>\s*(lib|src)\//;
let before = 0, edited = false, all = 0; const calls = {}, ctx = {};
for (const e of events) for (const c of Array.isArray(e.message?.content) ? e.message.content : []) {
  if (c.type === 'tool_use') {
    calls[c.name] = (calls[c.name] ?? 0) + 1;
    if (['Edit', 'Write'].includes(c.name) || (c.name === 'Bash' && writes.test(c.input?.command ?? ''))) edited = true;
    for (const m of (c.input?.command ?? '').matchAll(/\b(?:ctx|codegraph) (find|context|help|explore|node|query|callers|callees|impact)/g)) ctx[m[1]] = (ctx[m[1]] ?? 0) + 1;
  } else if (c.type === 'tool_result') {
    const size = (typeof c.content === 'string' ? c.content : (c.content ?? []).map(x => x.text ?? '').join('')).length;
    all += size; if (!edited) before += size;
  }
}
writeFileSync(`${dir}/change.patch`, execFileSync('git', ['diff', 'HEAD'], { cwd: repo, maxBuffer: 1 << 28 }));
// Grade with the original tests, whatever the session did to them.
const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
if (z) { rmSync(`${repo}/test`, { recursive: true }); execFileSync('cp', ['-cR', `${base}/test`, `${repo}/test`]); }
else {
  for (const file of git('ls-files', '--others', '--exclude-standard', '--', '*.spec.ts').split('\n').filter(Boolean)) rmSync(`${repo}/${file}`);
  git('checkout', 'HEAD', '--', '*.spec.ts', 'vitest.config.js', 'tsconfig.json', 'tsconfig.typecheck.json');
}
const run = (...args) => spawnSync(args[0], args.slice(1), { cwd: repo, encoding: 'utf8', timeout: 300_000, maxBuffer: 1 << 28 });
const config = z ? ['--config', './test/vitest.config.mts'] : [], hiddenFile = z ? `test/hidden-${task}.test.ts` : `src/hidden-${task}.spec.ts`;
const types = run('node_modules/.bin/tsc', ...(z ? ['--noEmit'] : ['-p', 'tsconfig.typecheck.json']));
const old = run('node_modules/.bin/vitest', 'run', ...config);
copyFileSync(`${tests}/hidden.test.ts`, `${repo}/${hiddenFile}`);
const hidden = run('node_modules/.bin/vitest', 'run', ...config, hiddenFile);
writeFileSync(`${dir}/grade.log`, [types, old, hidden].map(x => x.stdout + x.stderr).join('\n=====\n'));
const grade = { types: types.status === 0, existing: old.status === 0, hidden: hidden.status === 0 };
const stopped = r.error?.code ?? (result.subtype === 'success' ? undefined : result.subtype ?? 'no result');
const summary = { task, arm, n: Number(n), correct: !stopped && Object.values(grade).every(Boolean), ...grade, stopped, usd: result.total_cost_usd, seconds,
  turns: result.num_turns, output: result.usage?.output_tokens, readBeforeEdit: before, readTotal: all, calls, ctx, indexSeconds };
writeFileSync(`${dir}/result.json`, JSON.stringify(summary)); console.log(JSON.stringify(summary));
