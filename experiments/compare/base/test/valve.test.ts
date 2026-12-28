import { test } from 'node:test';
import { check, IDLE, MANUAL, OPENING, steadyLevel } from './helpers.ts';

test('R4: the start closes the valve', () => {
  check('', '5000', '5000 valve close\n 5000 mode starting');
});

test('R4: an event in the first line is handled after the start', () => {
  check('', '5 leak wet', '5 valve close\n 5 mode starting\n 5 alarm leak on\n 5 horn on\n 5 mode fault');
});

test('R5: a command that is not confirmed raises valve_stuck, also at the start', () => {
  check('0', '20000', '20000 alarm valve_stuck on\n 20000 horn on\n 20000 mode fault');
});

test('R5: in manual, a valve that does not open raises valve_stuck at once', () => {
  check(
    `${MANUAL}
     60000 level 200
     61000 button open`,
    '81000',
    '81000 alarm valve_stuck on\n 81000 horn on\n 81000 valve close\n 81000 mode fault',
  );
});

test('R5: a confirmation that does not belong to the last command has no effect', () => {
  check(OPENING, '61000 valve_closed\n 80000', '80000 valve close\n 80000 mode waiting');
});

test('R5: a late confirmation still counts', () => {
  check(
    `0
     1000 level 200
     20000
     25000 valve_closed`,
    '26000 ack',
    '26000 alarm valve_stuck off\n 26000 horn off\n 26000 mode idle',
  );
});

test('R6: an automatic opening waits for the end of the rest time', () => {
  check(IDLE, '30000 level 150\n 40000 level 120\n 59999', '');
  check(IDLE, '30000 level 150\n 40000 level 120\n 60000', '60000 valve open\n 60000 mode opening');
});

test('R6: the open button has no effect during the rest time and is not remembered', () => {
  check(MANUAL, '59999 button open\n 70000', '');
  check(MANUAL, '60000 button open', '60000 valve open');
});

test('R7: a valve that is open for too long is an alarm, also in manual', () => {
  const openLimitMs = 4 * 3_600_000;
  check(
    `${MANUAL}
     ${steadyLevel(200, 10_000, 10_000)}
     60000 button open
     61000 valve_opened
     ${steadyLevel(200, 70_000, 60_000 + openLimitMs - 1)}`,
    `${60_000 + openLimitMs}`,
    `14460000 alarm open_too_long on
     14460000 horn on
     14460000 valve close
     14460000 mode fault`,
  );
});
