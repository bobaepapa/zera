import assert from 'node:assert/strict';
import { createLineHandler } from '../src/run.ts';

function linesOf(text: string): string[] {
  return text.split('\n').map((line) => line.trim()).filter((line) => line !== '');
}

/** Runs the program on input lines and returns its output lines. */
export function run(input: string): string[] {
  const printed: string[] = [];
  const handleLine = createLineHandler((line) => printed.push(line));
  linesOf(input).forEach(handleLine);
  return printed;
}

/** Runs `setup` and `input` in one go, and checks only what `input` adds to the output. */
export function check(setup: string, input: string, expected: string): void {
  assert.deepEqual(run(`${setup}\n${input}`).slice(run(setup).length), linesOf(expected));
}

/** The same level again and again, so that the level timeout does not pass. */
export function steadyLevel(levelCm: number, fromMs: number, toMs: number): string {
  let lines = '';
  for (let timeMs = fromMs; timeMs <= toMs; timeMs += 60_000) lines += `${timeMs} level ${levelCm}\n`;
  return lines;
}

/** Leads to `idle` at 2000 with the level at 200 cm. */
export const IDLE = `
  0
  1000 valve_closed
  2000 level 200`;

/** Leads to `opening` at 60000, the end of the rest time, with the level at 120 cm. */
export const OPENING = `
  0
  1000 valve_closed
  2000 level 120
  60000 level 120`;

/** Leads to `filling` at 62000, with enough flow. */
export const FILLING = `
  ${OPENING}
  62000 valve_opened
  62000 flow 800`;

/** Leads to `manual` at 3000 with the valve confirmed closed. */
export const MANUAL = `
  ${IDLE}
  3000 switch manual`;
