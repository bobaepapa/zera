/** The automatic modes: when a filling starts, goes on, fails and ends (R15 to R19). */
import { raiseAlarm } from './alarms.ts';
import { changeMode } from './output.ts';
import { ATTEMPT_LIMIT, LEAST_RISE_CM, LOW_LEVEL_CM, LOWEST_FLOW_DL_PER_MIN } from './settings.ts';
import type { AlarmName, Controller, Mode, State } from './types.ts';
import { closeValve, commandValve, isConfirmedClosed, isConfirmedOpen, mayOpen } from './valve.ts';

/** The level in cm, or undefined while it is unknown. */
export function knownLevelCm({ level }: State): number | undefined {
  return level.status === 'known' ? level.levelCm : undefined;
}

export function isLevelLow(state: State): boolean {
  const levelCm = knownLevelCm(state);
  return levelCm !== undefined && levelCm <= LOW_LEVEL_CM;
}

function isTargetReached(state: State): boolean {
  const levelCm = knownLevelCm(state);
  return levelCm !== undefined && levelCm >= state.targetCm;
}

/** The mode in which the automatic control goes on after `fault` or `manual` (R14). */
export function enterAutomatic(controller: Controller): void {
  const { state } = controller;
  const isReady = isConfirmedClosed(state) && knownLevelCm(state) !== undefined;
  changeMode(controller, { name: isReady ? 'idle' : 'starting' });
}

/** Makes every change of mode that the present state asks for "as soon as" its condition holds. */
export function followState(controller: Controller): void {
  let before: Mode;
  do {
    before = controller.state.mode;
    followStateOnce(controller);
  } while (controller.state.mode !== before);
}

function followStateOnce(controller: Controller): void {
  const { state } = controller;
  const { mode } = state;
  switch (mode.name) {
    case 'starting':
      if (isConfirmedClosed(state) && knownLevelCm(state) !== undefined) changeMode(controller, { name: 'idle' });
      return;
    case 'idle':
      if (isLevelLow(state) && mayOpen(state)) startAttempt(controller, 1);
      return;
    case 'opening':
      if (isTargetReached(state)) endFilling(controller);
      else if (isConfirmedOpen(state)) enterFilling(controller, mode.attempt);
      return;
    case 'filling':
    case 'waiting':
      if (isTargetReached(state)) endFilling(controller);
      return;
    case 'closing':
      if (isConfirmedClosed(state)) changeMode(controller, { name: 'idle' });
      return;
    case 'manual':
    case 'fault':
      return;
    default:
      mode satisfies never;
  }
}

export function startAttempt(controller: Controller, attempt: number): void {
  commandValve(controller, 'open');
  changeMode(controller, { name: 'opening', attempt });
}

function enterFilling(controller: Controller, attempt: number): void {
  const { state } = controller;
  const levelCm = knownLevelCm(state);
  if (levelCm === undefined) throw new Error('a filling needs a known level');
  changeMode(controller, {
    name: 'filling',
    attempt,
    lowFlowSinceMs: isFlowLow(state) ? state.nowMs : undefined,
    riseCheckFromMs: state.nowMs,
    riseCheckLevelCm: levelCm,
  });
}

function endFilling(controller: Controller): void {
  closeValve(controller);
  changeMode(controller, { name: isConfirmedClosed(controller.state) ? 'idle' : 'closing' });
}

function isFlowLow(state: State): boolean {
  return state.flowDlPerMin < LOWEST_FLOW_DL_PER_MIN;
}

/** Notes since when the flow has been too low, after the flow has changed. */
export function watchFlow(state: State): void {
  const { mode } = state;
  if (mode.name !== 'filling') return;
  mode.lowFlowSinceMs = isFlowLow(state) ? (mode.lowFlowSinceMs ?? state.nowMs) : undefined;
}

/** Waits for the next attempt, or raises the alarm of the failure if this was the last one (R17). */
export function failAttempt(controller: Controller, attempt: number, alarm: AlarmName): void {
  if (attempt >= ATTEMPT_LIMIT) {
    raiseAlarm(controller, alarm);
    return;
  }
  closeValve(controller);
  changeMode(controller, { name: 'waiting', attempt, sinceMs: controller.state.nowMs });
}

/** Compares the level with that at the beginning of the rise check time (R18). */
export function checkRise(controller: Controller): void {
  const { state } = controller;
  const { mode } = state;
  const levelCm = knownLevelCm(state);
  if (mode.name !== 'filling' || levelCm === undefined) return;
  if (levelCm < mode.riseCheckLevelCm + LEAST_RISE_CM) {
    raiseAlarm(controller, 'no_rise');
    return;
  }
  mode.riseCheckFromMs = state.nowMs;
  mode.riseCheckLevelCm = levelCm;
}
