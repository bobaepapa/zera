import { test } from 'node:test';
import { check, FILLING, IDLE, MANUAL, OPENING, steadyLevel } from './helpers.ts';

test('R1: what is due happens at its own moment, even if the next line comes later', () => {
  check(IDLE, '500000', '92000 alarm no_level on\n 92000 horn on\n 92000 mode fault');
});

test('R1: what is due happens before the events of that moment', () => {
  check(
    OPENING,
    '80000 valve_opened',
    '80000 valve close\n 80000 mode waiting',
  );
});

test('R1: events of one moment are handled in input order', () => {
  check(IDLE, '3000 leak wet\n 3000 ack', '3000 alarm leak on\n 3000 horn on\n 3000 mode fault\n 3000 horn off');
  check(IDLE, '3000 ack\n 3000 leak wet', '3000 alarm leak on\n 3000 horn on\n 3000 mode fault');
});

test('R2: the level timeout comes before the flow check, which then does not happen', () => {
  // Last level at 60000: timeout at 150000. Flow too low from 135000: flow check at 150000.
  check(
    FILLING,
    '135000 flow 0\n 150000',
    '150000 alarm no_level on\n 150000 horn on\n 150000 valve close\n 150000 mode fault',
  );
});

test('R2: the level timeout comes before the travel limit', () => {
  check(
    `${MANUAL}
     50000 level 200
     120000 button open`,
    '140000',
    `140000 alarm no_level on
     140000 horn on
     140000 valve close
     140000 mode fault`,
  );
});

test('R2: the report comes last', () => {
  check(
    `${IDLE}
     ${steadyLevel(200, 30_000, 3_510_000)}`,
    '3600000',
    `3600000 alarm no_level on
     3600000 horn on
     3600000 mode fault
     3600000 report -1 0`,
  );
});

test('R3: a mode that is left at once is output first', () => {
  check(
    `0
     1000 valve_closed`,
    '70000 level 100',
    '70000 mode idle\n 70000 valve open\n 70000 mode opening',
  );
});
