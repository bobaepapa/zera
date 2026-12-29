import type { Controller, Mode, Output } from './types.ts';

export function emit(controller: Controller, output: Output): void {
  controller.emit({ timeMs: controller.state.nowMs, output });
}

/** Changes the mode, and outputs it if its name is a new one (R3). */
export function changeMode(controller: Controller, mode: Mode): void {
  const { state } = controller;
  const isNew = state.mode.name !== mode.name;
  state.mode = mode;
  if (isNew) emit(controller, { kind: 'mode', name: mode.name });
}
