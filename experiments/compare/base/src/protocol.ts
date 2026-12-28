/** Input lines to events, and outputs to output lines. */
import type { Event, InputLine, Output, TimedOutput } from './types.ts';

/** Stands for an unknown level in a report. Inside the program that is `undefined`. */
const UNKNOWN_LEVEL = -1;

/** Input always follows the format; anything else stops the program with an error. */
export function parseLine(line: string): InputLine {
  const [time, name, ...values] = line.split(' ');
  return {
    timeMs: parseInteger(time),
    event: name === undefined ? undefined : parseEvent(name, values),
  };
}

function parseEvent(name: string, [value]: string[]): Event {
  switch (name) {
    case 'level':
      return { kind: 'level', levelCm: parseInteger(value) };
    case 'flow':
      return { kind: 'flow', flowDlPerMin: parseInteger(value) };
    case 'valve_opened':
      return { kind: 'valve_opened' };
    case 'valve_closed':
      return { kind: 'valve_closed' };
    case 'leak':
      return { kind: 'leak', state: parseName(value, ['wet', 'dry']) };
    case 'switch':
      return { kind: 'switch', position: parseName(value, ['auto', 'manual']) };
    case 'button':
      return { kind: 'button', action: parseName(value, ['open', 'close']) };
    case 'target':
      return { kind: 'target', targetCm: parseInteger(value) };
    case 'ack':
      return { kind: 'ack' };
    default:
      throw new Error(`unknown event: ${name}`);
  }
}

function parseInteger(text: string | undefined): number {
  if (text === undefined || !/^\d+$/.test(text)) throw new Error(`not a whole number: ${text}`);
  return Number(text);
}

function parseName<Name extends string>(text: string | undefined, names: readonly Name[]): Name {
  const found = names.find((name) => name === text);
  if (found === undefined) throw new Error(`expected ${names.join(' or ')}: ${text}`);
  return found;
}

export function formatOutput({ timeMs, output }: TimedOutput): string {
  return `${timeMs} ${formatFields(output)}`;
}

function formatFields(output: Output): string {
  switch (output.kind) {
    case 'alarm':
      return `alarm ${output.name} ${output.state}`;
    case 'horn':
      return `horn ${output.state}`;
    case 'valve':
      return `valve ${output.command}`;
    case 'mode':
      return `mode ${output.name}`;
    case 'target':
      return `target ${output.targetCm}`;
    case 'report':
      return `report ${output.levelCm ?? UNKNOWN_LEVEL} ${output.volumeL}`;
    default:
      return output satisfies never;
  }
}
