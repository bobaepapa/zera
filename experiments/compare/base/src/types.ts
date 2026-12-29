/** The words of the program: events, outputs, modes and the state between two events. */

export type ValveCommand = 'open' | 'close';
export type SwitchPosition = 'auto' | 'manual';
export type LeakState = 'wet' | 'dry';
export type OnOff = 'on' | 'off';

export type Event =
  | { kind: 'level'; levelCm: number }
  | { kind: 'flow'; flowDlPerMin: number }
  | { kind: 'valve_opened' }
  | { kind: 'valve_closed' }
  | { kind: 'leak'; state: LeakState }
  | { kind: 'switch'; position: SwitchPosition }
  | { kind: 'button'; action: ValveCommand }
  | { kind: 'target'; targetCm: number }
  | { kind: 'ack' };

/** One line of input. A line without an event only lets time pass. */
export interface InputLine {
  timeMs: number;
  event: Event | undefined;
}

export type AlarmName =
  | 'overflow'
  | 'leak'
  | 'no_level'
  | 'valve_stuck'
  | 'open_too_long'
  | 'no_flow'
  | 'no_rise'
  | 'level_jump';

export type Output =
  | { kind: 'alarm'; name: AlarmName; state: OnOff }
  | { kind: 'horn'; state: OnOff }
  | { kind: 'valve'; command: ValveCommand }
  | { kind: 'mode'; name: Mode['name'] }
  | { kind: 'target'; targetCm: number }
  | { kind: 'report'; levelCm: number | undefined; volumeL: number };

export interface TimedOutput {
  timeMs: number;
  output: Output;
}

/** The mode, with the values that only have a meaning in that mode. */
export type Mode =
  | { name: 'starting' }
  | { name: 'idle' }
  | { name: 'opening'; attempt: number }
  | {
      name: 'filling';
      attempt: number;
      /** Since when the flow has been too low, or undefined while there is enough. */
      lowFlowSinceMs: number | undefined;
      /** Beginning of the present rise check time, and the level at that moment. */
      riseCheckFromMs: number;
      riseCheckLevelCm: number;
    }
  | { name: 'waiting'; attempt: number; sinceMs: number }
  | { name: 'closing' }
  | { name: 'manual' }
  | { name: 'fault' };

export interface Valve {
  lastCommand: ValveCommand;
  commandedAtMs: number;
  /** `overdue`: the travel limit has passed without a confirmation. */
  travel: 'moving' | 'overdue' | 'confirmed';
}

export type Level =
  /** No measurement since the start. */
  | { status: 'awaited'; sinceMs: number }
  | { status: 'known'; levelCm: number; acceptedAtMs: number }
  /** The level timeout has passed. */
  | { status: 'lost' };

export interface AlarmState {
  on: boolean;
  /** Whether the cause is still there. Such an alarm cannot be acknowledged away. */
  causePresent: boolean;
}

export interface State {
  nowMs: number;
  mode: Mode;
  switchPosition: SwitchPosition;
  valve: Valve;
  level: Level;
  targetCm: number;
  alarms: Record<AlarmName, AlarmState>;
  hornOn: boolean;
  flowDlPerMin: number;
  /** Inflow since the last report, in dL/min times ms, so that it stays a whole number. */
  inflowDlPerMinMs: number;
  lastReportAtMs: number;
}

/** The state together with the place where outputs go. */
export interface Controller {
  readonly state: State;
  readonly emit: (output: TimedOutput) => void;
}
