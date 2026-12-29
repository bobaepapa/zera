/**
 * The settings of section 4 of requirements.md, one constant for each row.
 *
 * They are written as plain values so that they can be compared with that table. Some of them depend on
 * others; test/settings.test.ts checks those relations.
 */

const SECOND_MS = 1_000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;

/** The valve needs about 8 s for its way; more than twice that means it is stuck. */
export const TRAVEL_LIMIT_MS = 20 * SECOND_MS;

/** Three times the travel limit, so that the valve drive cools down. */
export const REST_TIME_MS = 60 * SECOND_MS;

/** The longest filling takes less than 3 h 40 min at the usual inflow of 1.2 cm/min. */
export const OPEN_LIMIT_MS = 4 * HOUR_MS;

/** The sensor sends every 25 s, so that two measurements may be lost. */
export const LEVEL_TIMEOUT_MS = 90 * SECOND_MS;

/** The level cannot change that much within the level timeout. */
export const JUMP_LIMIT_CM = 50;

/** 20 cm below the rim of the tank. */
export const OVERFLOW_LEVEL_CM = 380;

/** Below this a filling is worth a movement of the valve. */
export const LOW_LEVEL_CM = 120;

/** Three quarters of the tank. */
export const START_TARGET_CM = 300;

/** 30 cm above the low level, so that a filling is never very short. */
export const LOWEST_TARGET_CM = 150;

/** The overflow level less what the fastest inflow (2 cm/min) adds within the level timeout. */
export const HIGHEST_TARGET_CM = 377;

/** Less than this is a dripping supply. */
export const LOWEST_FLOW_DL_PER_MIN = 50;

/** The supply pipe needs up to 10 s to fill. */
export const FLOW_CHECK_TIME_MS = 15 * SECOND_MS;

/** Twice the rest time, so that the supply can recover. */
export const RETRY_WAIT_MS = 120 * SECOND_MS;

/** More attempts only wear the valve. */
export const ATTEMPT_LIMIT = 3;

/** Five times the level timeout, so that several measurements lie within it. */
export const RISE_CHECK_TIME_MS = 450 * SECOND_MS;

/** More than the waves on the water, and less than a slow filling adds within the rise check time. */
export const LEAST_RISE_CM = 2;

/** Once an hour is enough to follow the use of water. */
export const REPORT_INTERVAL_MS = HOUR_MS;
