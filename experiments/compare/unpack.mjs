// node unpack.mjs : makes the reference and wrong solutions from base and their patches.
import { cpSync, readdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const d = import.meta.dirname;
for (const task of readdirSync(`${d}/tasks`)) {
  const at = `${d}/tasks/${task}`;
  for (const name of ['reference', ...readdirSync(`${at}/wrong`).filter(f => f.endsWith('.patch')).map(f => 'wrong/' + f.slice(0, -6))]) {
    for (const part of ['src', 'test', 'requirements.md']) cpSync(`${d}/base/${part}`, `${at}/${name}/${part}`, { recursive: true });
    execFileSync('git', ['apply', `${at}/${name}.patch`], { cwd: `${at}/${name}`, env: { ...process.env, GIT_CEILING_DIRECTORIES: `${at}/${name}/..` } });
    if (name !== 'reference') for (const part of ['test', 'requirements.md']) rmSync(`${at}/${name}/${part}`, { recursive: true });
  }
}
