import { createInterface } from 'node:readline';
import { createLineHandler } from './run.ts';

const handleLine = createLineHandler((line) => console.log(line));

for await (const line of createInterface({ input: process.stdin })) {
  handleLine(line);
}
