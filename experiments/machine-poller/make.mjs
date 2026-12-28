import { writeFileSync } from 'node:fs';
import { model, sequence } from './grade.mjs';
const cases = [];
for (let i = 0; i < 40; i++) { const kind = i % 2 ? 'offline' : 'normal', s = sequence(kind); cases.push([kind + i, s, model(s)]); }
const t = {}; let both = 0; for (const [, , o] of cases) for (const r of o) { t[r[1]] = (t[r[1]] ?? 0) + 1; }
console.log(t, cases.reduce((n, c) => n + c[1].length, 0)); writeFileSync(import.meta.dirname + '/cases.json', JSON.stringify(cases));
console.log(JSON.stringify(model([[0], [0, 'start'], [700]])));
