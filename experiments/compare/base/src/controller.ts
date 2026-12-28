/** Start of the program and handling of events. */
import { acknowledgeAlarms, clearCause, isStoppingAlarmOn, noAlarms, raiseAlarm, raiseLastingAlarm } from './alarms.ts';
import { enterAutomatic, followState, knownLevelCm, watchFlow } from './filling.ts';
import { changeMode, emit } from './output.ts';
import { HIGHEST_TARGET_CM, JUMP_LIMIT_CM, LOWEST_TARGET_CM, OVERFLOW_LEVEL_CM, START_TARGET_CM } from './settings.ts';
import type { Controller, Event, LeakState, SwitchPosition, TimedOutput, ValveCommand } from './types.ts';
import { closeValve, closeValveUnlessConfirmed, commandValve, confirmValve, mayOpen } from './valve.ts';

/** Starts the program (R4). Everything it outputs, now and later, goes to `emitOutput`. */
export function startController(nowMs: number, emitOutput: (output: TimedOutput) => void): Controller {
  const controller: Controller = {
    state: {
      nowMs,
      mode: { name: 'starting' },
      switchPosition: 'auto',
      valve: { lastCommand: 'close', commandedAtMs: nowMs, travel: 'moving' },
      level: { status: 'awaited', sinceMs: nowMs },
      targetCm: START_TARGET_CM,
      alarms: noAlarms(),
      hornOn: false,
      flowDlPerMin: 0,
      inflowDlPerMinMs: 0,
      lastReportAtMs: nowMs,
    },
    emit: emitOutput,
  };
  emit(controller, { kind: 'valve', command: 'close' });
  emit(controller, { kind: 'mode', name: 'starting' });
  return controller;
}

/** Handles an event at the present moment. Time has to be passed first, with `passTime`. */
export function handleEvent(controller: Controller, event: Event): void {
  applyEvent(controller, event);
  followState(controller);
}

function applyEvent(controller: Controller, event: Event): void {
  const { state } = controller;
  switch (event.kind) {
    case 'level':
      measureLevel(controller, event.levelCm);
      return;
    case 'flow':
      state.flowDlPerMin = event.flowDlPerMin;
      watchFlow(state);
      return;
    case 'valve_opened':
      confirmValve(state, 'open');
      return;
    case 'valve_closed':
      confirmValve(state, 'close');
      return;
    case 'leak':
      changeLeak(controller, event.state);
      return;
    case 'switch':
      turnSwitch(controller, event.position);
      return;
    case 'button':
      pressButton(controller, event.action);
      return;
    case 'target':
      state.targetCm = Math.min(Math.max(event.targetCm, LOWEST_TARGET_CM), HIGHEST_TARGET_CM);
      emit(controller, { kind: 'target', targetCm: state.targetCm });
      return;
    case 'ack':
      acknowledge(controller);
      return;
    default:
      event satisfies never;
  }
}

/** Accepts or rejects a measurement (R8), and checks it for overflow (R10). */
function measureLevel(controller: Controller, measuredCm: number): void {
  const { state } = controller;
  const lastCm = knownLevelCm(state);
  if (lastCm !== undefined && Math.abs(measuredCm - lastCm) > JUMP_LIMIT_CM) {
    raiseAlarm(controller, 'level_jump');
    return;
  }
  state.level = { status: 'known', levelCm: measuredCm, acceptedAtMs: state.nowMs };
  clearCause(state, 'no_level');
  if (measuredCm >= OVERFLOW_LEVEL_CM) raiseLastingAlarm(controller, 'overflow');
  else clearCause(state, 'overflow');
}

function changeLeak(controller: Controller, leak: LeakState): void {
  if (leak === 'wet') raiseLastingAlarm(controller, 'leak');
  else clearCause(controller.state, 'leak');
}

function turnSwitch(controller: Controller, position: SwitchPosition): void {
  const { state } = controller;
  state.switchPosition = position;
  if (state.mode.name === 'fault') return;
  if (position === 'manual') {
    changeMode(controller, { name: 'manual' });
  } else if (state.mode.name === 'manual') {
    closeValveUnlessConfirmed(controller);
    enterAutomatic(controller);
  }
}

function pressButton(controller: Controller, action: ValveCommand): void {
  const { state } = controller;
  if (state.mode.name !== 'manual') return;
  if (action === 'close') closeValve(controller);
  else if (mayOpen(state)) commandValve(controller, 'open');
}

/** Acknowledges the alarms, and leaves `fault` if no stopping alarm is left (R14). */
function acknowledge(controller: Controller): void {
  const { state } = controller;
  acknowledgeAlarms(controller);
  if (state.mode.name !== 'fault' || isStoppingAlarmOn(state)) return;
  closeValveUnlessConfirmed(controller);
  if (state.switchPosition === 'manual') changeMode(controller, { name: 'manual' });
  else enterAutomatic(controller);
}
