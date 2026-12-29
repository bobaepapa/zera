import { handleEvent, startController } from './controller.ts';
import { formatOutput, parseLine } from './protocol.ts';
import { passTime } from './timers.ts';
import type { Controller } from './types.ts';

/** Returns a function that takes one input line at a time and hands every output line to `print`. */
export function createLineHandler(print: (line: string) => void): (line: string) => void {
  let controller: Controller | undefined;
  return (line) => {
    const { timeMs, event } = parseLine(line);
    controller ??= startController(timeMs, (output) => print(formatOutput(output)));
    passTime(controller, timeMs);
    if (event !== undefined) handleEvent(controller, event);
  };
}
