/** Raising and acknowledging alarms (R12 to R14). */
import { changeMode, emit } from './output.ts';
import type { AlarmName, AlarmState, Controller, State } from './types.ts';
import { closeValve } from './valve.ts';

type AlarmKind = 'stopping' | 'warning';

const ALARM_KINDS: Record<AlarmName, AlarmKind> = {
  overflow: 'stopping',
  leak: 'stopping',
  no_level: 'stopping',
  valve_stuck: 'stopping',
  open_too_long: 'stopping',
  no_flow: 'stopping',
  no_rise: 'stopping',
  level_jump: 'warning',
};

/** The order of the alarm table, in which `ack` switches alarms off (R14). */
const ALARM_ORDER: readonly AlarmName[] = [
  'overflow',
  'leak',
  'no_level',
  'valve_stuck',
  'open_too_long',
  'no_flow',
  'no_rise',
  'level_jump',
];

export function noAlarms(): Record<AlarmName, AlarmState> {
  const off = (): AlarmState => ({ on: false, causePresent: false });
  return {
    overflow: off(),
    leak: off(),
    no_level: off(),
    valve_stuck: off(),
    open_too_long: off(),
    no_flow: off(),
    no_rise: off(),
    level_jump: off(),
  };
}

/** Raises an alarm whose cause is gone at once. */
export function raiseAlarm(controller: Controller, name: AlarmName): void {
  const { state } = controller;
  const alarm = state.alarms[name];
  if (alarm.on) return;

  alarm.on = true;
  emit(controller, { kind: 'alarm', name, state: 'on' });
  if (!state.hornOn) {
    state.hornOn = true;
    emit(controller, { kind: 'horn', state: 'on' });
  }
  if (ALARM_KINDS[name] === 'stopping') {
    closeValve(controller);
    changeMode(controller, { name: 'fault' });
  }
}

/** Raises an alarm whose cause stays until `clearCause`. */
export function raiseLastingAlarm(controller: Controller, name: AlarmName): void {
  controller.state.alarms[name].causePresent = true;
  raiseAlarm(controller, name);
}

export function clearCause(state: State, name: AlarmName): void {
  state.alarms[name].causePresent = false;
}

/** Switches off the horn and every alarm whose cause is gone. */
export function acknowledgeAlarms(controller: Controller): void {
  const { state } = controller;
  for (const name of ALARM_ORDER) {
    const alarm = state.alarms[name];
    if (!alarm.on || alarm.causePresent) continue;
    alarm.on = false;
    emit(controller, { kind: 'alarm', name, state: 'off' });
  }
  if (state.hornOn) {
    state.hornOn = false;
    emit(controller, { kind: 'horn', state: 'off' });
  }
}

export function isStoppingAlarmOn(state: State): boolean {
  return ALARM_ORDER.some((name) => ALARM_KINDS[name] === 'stopping' && state.alarms[name].on);
}
