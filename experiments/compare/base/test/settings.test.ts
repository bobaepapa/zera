import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as settings from '../src/settings.ts';

const FASTEST_INFLOW_CM_PER_MIN = 2;

test('section 4: settings that depend on others follow them', () => {
  assert.equal(settings.REST_TIME_MS, 3 * settings.TRAVEL_LIMIT_MS);
  assert.equal(settings.RETRY_WAIT_MS, 2 * settings.REST_TIME_MS);
  assert.equal(settings.RISE_CHECK_TIME_MS, 5 * settings.LEVEL_TIMEOUT_MS);
  assert.equal(settings.LOWEST_TARGET_CM, settings.LOW_LEVEL_CM + 30);
  const riseWhileSilentCm = (FASTEST_INFLOW_CM_PER_MIN * settings.LEVEL_TIMEOUT_MS) / 60_000;
  assert.equal(settings.HIGHEST_TARGET_CM, settings.OVERFLOW_LEVEL_CM - riseWhileSilentCm);
});

test('section 4: the start target is an allowed target', () => {
  assert.ok(settings.START_TARGET_CM >= settings.LOWEST_TARGET_CM);
  assert.ok(settings.START_TARGET_CM <= settings.HIGHEST_TARGET_CM);
});
