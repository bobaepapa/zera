import { test } from 'node:test';
import { check, FILLING, IDLE, MANUAL, OPENING } from './helpers.ts';

test('R20: manual leaves the valve as it is', () => {
  check(FILLING, '63000 switch manual\n 64000 level 110', '63000 mode manual');
  check(
    OPENING,
    '61000 switch manual\n 80000',
    `61000 mode manual
     80000 alarm valve_stuck on
     80000 horn on
     80000 valve close
     80000 mode fault`,
  );
});

test('R20: back to auto closes the valve unless it is confirmed closed', () => {
  check(MANUAL, '4000 switch auto', '4000 mode idle');
  check(
    `${FILLING}\n 63000 switch manual`,
    '64000 switch auto\n 65000 valve_closed',
    '64000 valve close\n 64000 mode starting\n 65000 mode idle',
  );
});

test('R20: the buttons command the valve in manual', () => {
  check(
    `${MANUAL}\n 60000 level 200`,
    `61000 button open
     62000 button open
     63000 valve_opened
     64000 button close
     65000 button close`,
    '61000 valve open\n 64000 valve close',
  );
});

test('R20: the buttons have no effect in other modes', () => {
  check(FILLING, '63000 button close', '');
  check(IDLE, '70000 button open', '');
});

test('R21: the target level is limited and always output', () => {
  check(
    IDLE,
    '3000 target 149\n 4000 target 150\n 5000 target 377\n 6000 target 378',
    '3000 target 150\n 4000 target 150\n 5000 target 377\n 6000 target 377',
  );
});

test('R21: a new target level can end a filling', () => {
  check(
    `${FILLING}\n 63000 level 160`,
    '64000 target 160',
    '64000 target 160\n 64000 valve close\n 64000 mode closing',
  );
});

test('R24: an event without a meaning in the present mode has no effect', () => {
  check(IDLE, '3000 ack\n 4000 valve_opened\n 5000 leak dry\n 6000 switch auto', '');
});
