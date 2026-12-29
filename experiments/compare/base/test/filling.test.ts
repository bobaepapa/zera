import { test } from 'node:test';
import { check, FILLING, IDLE, OPENING, steadyLevel } from './helpers.ts';

/** Leads to `waiting` at 80000 after the first failed attempt. */
const FAILED_ONCE = `
  ${OPENING}
  80000 level 120
  85000 valve_closed
  ${steadyLevel(120, 140_000, 199_999)}`;

test('R15: starting ends when the valve is closed and the level is known, in any order', () => {
  check('0\n 1000 valve_closed', '2000 level 200', '2000 mode idle');
  check('0\n 1000 level 200', '2000 valve_closed', '2000 mode idle');
});

test('R15: a filling starts at the low level', () => {
  check(IDLE, '60000 level 150\n 61000 level 121', '');
  check(IDLE, '60000 level 150\n 61000 level 120', '61000 valve open\n 61000 mode opening');
});

test('R16: filling begins when the valve confirms', () => {
  check(OPENING, '61000 valve_opened', '61000 mode filling');
});

test('R17: a valve that does not open is tried again after the retry wait', () => {
  check(OPENING, '80000', '80000 valve close\n 80000 mode waiting');
  check(FAILED_ONCE, '199999', '');
  check(FAILED_ONCE, '200000', '200000 valve open\n 200000 mode opening');
});

test('R17: the last failed attempt raises the alarm of its failure', () => {
  const failedTwice = `
    ${FAILED_ONCE}
    200000 level 120
    220000
    225000 valve_closed
    ${steadyLevel(120, 260_000, 339_999)}
    340000`;
  check(
    failedTwice,
    '360000',
    '360000 alarm valve_stuck on\n 360000 horn on\n 360000 valve close\n 360000 mode fault',
  );
  check(
    failedTwice,
    '342000 valve_opened\n 357000',
    `342000 mode filling
     357000 alarm no_flow on
     357000 horn on
     357000 valve close
     357000 mode fault`,
  );
});

test('R17: the flow has to be low for the whole flow check time', () => {
  check(OPENING, '62000 valve_opened\n 76999 flow 50\n 80000', '62000 mode filling');
  check(OPENING, '62000 valve_opened\n 77000', '62000 mode filling\n 77000 valve close\n 77000 mode waiting');
  check(FILLING, '70000 flow 49\n 80000 flow 10\n 85000', '85000 valve close\n 85000 mode waiting');
  check(FILLING, '70000 flow 49\n 80000 flow 50\n 81000 flow 49\n 95999', '');
});

test('R18: a level that does not rise is an alarm', () => {
  const stopped = '512000 alarm no_rise on\n 512000 horn on\n 512000 valve close\n 512000 mode fault';
  check(`${FILLING}\n ${steadyLevel(121, 100_000, 500_000)}`, '512000', stopped);
  check(`${FILLING}\n ${steadyLevel(122, 100_000, 500_000)}`, '512000', '');
});

test('R18: each check compares with the check before', () => {
  check(
    `${FILLING}
     ${steadyLevel(125, 100_000, 500_000)}
     ${steadyLevel(126, 520_000, 960_000)}`,
    '962000',
    '962000 alarm no_rise on\n 962000 horn on\n 962000 valve close\n 962000 mode fault',
  );
});

test('R19: a filling ends at the target level', () => {
  const nearTarget = '63000 target 150\n 64000 level 149';
  check(
    `${FILLING}\n ${nearTarget}`,
    '65000 level 150\n 68000 valve_closed',
    '65000 valve close\n 65000 mode closing\n 68000 mode idle',
  );
});

test('R19: a filling also ends in opening and in waiting', () => {
  check(`${OPENING}\n 61000 target 150`, '62000 level 150', '62000 valve close\n 62000 mode closing');
  check(`${FAILED_ONCE}\n 190000 target 150`, '191000 level 150', '191000 mode idle');
});

test('R19: a valve that does not close raises valve_stuck', () => {
  check(
    `${FILLING}\n 63000 target 150\n 64000 level 150`,
    '84000',
    '84000 alarm valve_stuck on\n 84000 horn on\n 84000 mode fault',
  );
});
