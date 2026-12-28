import { test } from 'node:test';
import { check, IDLE, steadyLevel } from './helpers.ts';

test('R22: the report has the level and the volume since the report before', () => {
  // 600 dL/min for 10 minutes are 600 L; 600 dL/min for 1 minute after the report are 60 L.
  check(
    `${IDLE}
     ${steadyLevel(210, 60_000, 540_000)}
     600000 flow 600
     ${steadyLevel(210, 600_000, 1_199_999)}
     1200000 flow 0
     ${steadyLevel(210, 1_200_000, 3_599_999)}`,
    `3600000 level 210
     3600000 flow 600
     3660000 flow 0
     ${steadyLevel(210, 3_660_000, 7_200_000)}`,
    '3600000 report 210 600\n 7200000 report 210 60',
  );
});

test('R22: the volume counts in every mode, and an unknown level is reported as -1', () => {
  check('0\n 0 flow 100', '3600000', `
    20000 alarm valve_stuck on
    20000 horn on
    20000 mode fault
    90000 alarm no_level on
    3600000 report -1 600`);
});

test('R23: the volume is rounded down', () => {
  // 100 dL/min for 65999 ms are 10.99983 L.
  check(
    `${IDLE}
     3000 flow 100
     68999 flow 0
     ${steadyLevel(200, 69_000, 3_599_999)}`,
    '3600000',
    '3600000 report 200 10',
  );
});
