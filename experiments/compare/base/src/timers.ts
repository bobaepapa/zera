/** Everything that happens because of time: when it is due, in which order, and what it does. */
import { raiseAlarm, raiseLastingAlarm } from './alarms.ts';
import { checkRise, failAttempt, followState, isLevelLow, knownLevelCm, startAttempt } from './filling.ts';
import { emit } from './output.ts';
import {
  FLOW_CHECK_TIME_MS,
  LEVEL_TIMEOUT_MS,
  OPEN_LIMIT_MS,
  REPORT_INTERVAL_MS,
  RETRY_WAIT_MS,
  RISE_CHECK_TIME_MS,
  TRAVEL_LIMIT_MS,
} from './settings.ts';
import type { Controller, State } from './types.ts';
import { restEndsAtMs } from './valve.ts';

/** The order of things that are due at the same moment (R2). */
const TIMER_ORDER = [
  'level_timeout',
  'travel_limit',
  'open_limit',
  'flow_check',
  'rise_check',
  'retry_wait',
  'rest_time',
  'report',
] as const;

type Timer = (typeof TIMER_ORDER)[number];

/** 1 L is 10 dL, and 1 min is 60,000 ms. */
const DL_PER_MIN_MS_PER_LITRE = 10 * 60_000;

/** Lets time pass until `timeMs`, and does everything that is due until then and at that moment (R1). */
export function passTime(controller: Controller, timeMs: number): void {
  const { state } = controller;
  for (let next = nextTimer(state); next.dueAtMs <= timeMs; next = nextTimer(state)) {
    moveClock(state, next.dueAtMs);
    runTimer(controller, next.timer);
    followState(controller);
  }
  moveClock(state, timeMs);
}

function moveClock(state: State, timeMs: number): void {
  state.inflowDlPerMinMs += state.flowDlPerMin * (timeMs - state.nowMs);
  state.nowMs = timeMs;
}

/** The timer that is due first; of several at the same moment, the first in TIMER_ORDER. */
function nextTimer(state: State): { timer: Timer; dueAtMs: number } {
  let next: { timer: Timer; dueAtMs: number } = { timer: 'report', dueAtMs: Infinity };
  for (const timer of TIMER_ORDER) {
    const dueAtMs = timerDueAtMs(state, timer);
    if (dueAtMs !== undefined && dueAtMs < next.dueAtMs) next = { timer, dueAtMs };
  }
  return next;
}

/** When a timer is due, or undefined while it is not running. */
function timerDueAtMs(state: State, timer: Timer): number | undefined {
  const { mode, valve } = state;
  switch (timer) {
    case 'level_timeout':
      return levelTimeoutDueAtMs(state);
    case 'travel_limit':
      return valve.travel === 'moving' ? valve.commandedAtMs + TRAVEL_LIMIT_MS : undefined;
    case 'open_limit':
      return valve.lastCommand === 'open' ? valve.commandedAtMs + OPEN_LIMIT_MS : undefined;
    case 'flow_check':
      return mode.name === 'filling' && mode.lowFlowSinceMs !== undefined
        ? mode.lowFlowSinceMs + FLOW_CHECK_TIME_MS
        : undefined;
    case 'rise_check':
      return mode.name === 'filling' ? mode.riseCheckFromMs + RISE_CHECK_TIME_MS : undefined;
    case 'retry_wait':
      return mode.name === 'waiting' ? mode.sinceMs + RETRY_WAIT_MS : undefined;
    case 'rest_time':
      return mode.name === 'idle' && isLevelLow(state) ? restEndsAtMs(state) : undefined;
    case 'report':
      return state.lastReportAtMs + REPORT_INTERVAL_MS;
    default:
      return timer satisfies never;
  }
}

function levelTimeoutDueAtMs({ level }: State): number | undefined {
  switch (level.status) {
    case 'awaited':
      return level.sinceMs + LEVEL_TIMEOUT_MS;
    case 'known':
      return level.acceptedAtMs + LEVEL_TIMEOUT_MS;
    case 'lost':
      return undefined;
    default:
      return level satisfies never;
  }
}

function runTimer(controller: Controller, timer: Timer): void {
  const { state } = controller;
  switch (timer) {
    case 'level_timeout':
      state.level = { status: 'lost' };
      raiseLastingAlarm(controller, 'no_level');
      return;
    case 'travel_limit':
      state.valve.travel = 'overdue';
      if (state.mode.name === 'opening') failAttempt(controller, state.mode.attempt, 'valve_stuck');
      else raiseAlarm(controller, 'valve_stuck');
      return;
    case 'open_limit':
      raiseAlarm(controller, 'open_too_long');
      return;
    case 'flow_check':
      if (state.mode.name === 'filling') failAttempt(controller, state.mode.attempt, 'no_flow');
      return;
    case 'rise_check':
      checkRise(controller);
      return;
    case 'retry_wait':
      if (state.mode.name === 'waiting') startAttempt(controller, state.mode.attempt + 1);
      return;
    case 'rest_time':
      // Nothing to do here: followState starts the filling now that the valve may open.
      return;
    case 'report':
      report(controller);
      return;
    default:
      timer satisfies never;
  }
}

function report(controller: Controller): void {
  const { state } = controller;
  const volumeL = Math.floor(state.inflowDlPerMinMs / DL_PER_MIN_MS_PER_LITRE);
  emit(controller, { kind: 'report', levelCm: knownLevelCm(state), volumeL });
  state.inflowDlPerMinMs = 0;
  state.lastReportAtMs = state.nowMs;
}
