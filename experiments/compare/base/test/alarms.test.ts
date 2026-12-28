import { test } from 'node:test';
import { check, FILLING, IDLE, MANUAL } from './helpers.ts';

const LEAK = `${IDLE}\n 3000 leak wet`;

test('R12: an alarm that is on is not raised again', () => {
  check(LEAK, '4000 leak dry\n 5000 leak wet', '');
  check(LEAK, '4000 ack\n 5000 leak wet', '4000 horn off');
});

test('R12: a second alarm sounds the horn only if it is off', () => {
  check(LEAK, '4000 level 251', '4000 alarm level_jump on');
  check(LEAK, '4000 ack\n 5000 level 251', '4000 horn off\n 5000 alarm level_jump on\n 5000 horn on');
});

test('R13: a warning changes neither the valve nor the mode', () => {
  check(FILLING, '63000 level 200', '63000 alarm level_jump on\n 63000 horn on');
});

test('R14: ack only switches off alarms whose cause is gone', () => {
  check(LEAK, '4000 ack\n 5000 leak dry\n 6000 ack', '4000 horn off\n 6000 alarm leak off\n 6000 mode idle');
});

test('R14: ack switches alarms off in the order of the alarm table', () => {
  check(
    `0
     1000 level 200
     2000 level 300
     20000
     21000 leak wet
     22000 leak dry`,
    '23000 ack',
    `23000 alarm leak off
     23000 alarm valve_stuck off
     23000 alarm level_jump off
     23000 horn off
     23000 valve close
     23000 mode starting`,
  );
});

test('R14: ack in another mode than fault clears a warning', () => {
  check(`${IDLE}\n 3000 level 300`, '4000 ack', '4000 alarm level_jump off\n 4000 horn off');
});

test('R14: fault is left to manual if the switch is at manual', () => {
  check(`${MANUAL}\n 4000 leak wet\n 5000 leak dry`, '6000 ack', '6000 alarm leak off\n 6000 horn off\n 6000 mode manual');
  check(
    `${MANUAL}\n 4000 leak wet\n 5000 leak dry\n 6000 switch auto`,
    '7000 ack',
    '7000 alarm leak off\n 7000 horn off\n 7000 mode idle',
  );
});

test('R14: fault is left to starting while the level is unknown', () => {
  check(
    '0\n 1000 valve_closed\n 2000 leak wet\n 3000 leak dry',
    '4000 ack\n 5000 level 200',
    '4000 alarm leak off\n 4000 horn off\n 4000 mode starting\n 5000 mode idle',
  );
});
