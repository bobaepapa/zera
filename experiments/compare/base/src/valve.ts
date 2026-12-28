/** The valve: commands, confirmations and the rest time (R5, R6). */
import { emit } from './output.ts';
import { REST_TIME_MS } from './settings.ts';
import type { Controller, State, ValveCommand } from './types.ts';

/** Outputs a command and starts its travel limit, whatever the last command was. */
export function commandValve(controller: Controller, command: ValveCommand): void {
  const { state } = controller;
  state.valve = { lastCommand: command, commandedAtMs: state.nowMs, travel: 'moving' };
  emit(controller, { kind: 'valve', command });
}

export function closeValve(controller: Controller): void {
  if (controller.state.valve.lastCommand !== 'close') commandValve(controller, 'close');
}

/** Used when `fault` or `manual` is left: there the last `valve close` may have failed. */
export function closeValveUnlessConfirmed(controller: Controller): void {
  if (!isConfirmedClosed(controller.state)) commandValve(controller, 'close');
}

export function confirmValve(state: State, command: ValveCommand): void {
  if (state.valve.lastCommand === command) state.valve.travel = 'confirmed';
}

export function isConfirmedClosed({ valve }: State): boolean {
  return valve.lastCommand === 'close' && valve.travel === 'confirmed';
}

export function isConfirmedOpen({ valve }: State): boolean {
  return valve.lastCommand === 'open' && valve.travel === 'confirmed';
}

/** End of the rest time. Only meaningful while the last command is `valve close`. */
export function restEndsAtMs({ valve }: State): number {
  return valve.commandedAtMs + REST_TIME_MS;
}

export function mayOpen(state: State): boolean {
  return state.valve.lastCommand === 'close' && state.nowMs >= restEndsAtMs(state);
}
