import { test } from 'node:test';
import { check, FILLING, IDLE, MANUAL } from './helpers.ts';

test('R8: a measurement up to the jump limit is accepted', () => {
  check(IDLE, '3000 level 250\n 4000 level 300', '');
});

test('R8: a larger jump is a warning and is not accepted', () => {
  check(IDLE, '3000 level 251', '3000 alarm level_jump on\n 3000 horn on');
  // The level is still 200, and the level timeout still runs from 2000.
  check(
    `${IDLE}
     3000 level 251`,
    '4000 level 150\n 5000 level 251\n 94000',
    '94000 alarm no_level on\n 94000 mode fault',
  );
});

test('R8: any measurement is accepted while the level is unknown', () => {
  check(
    `${IDLE}
     92000`,
    '93000 level 350\n 94000 ack',
    '94000 alarm no_level off\n 94000 horn off\n 94000 mode idle',
  );
});

test('R9: the level timeout runs from the start and from each accepted measurement', () => {
  check('0\n 1000 valve_closed', '90000', '90000 alarm no_level on\n 90000 horn on\n 90000 mode fault');
  check(MANUAL, '50000 level 200\n 139999', '');
  check(MANUAL, '50000 level 200\n 140000', '140000 alarm no_level on\n 140000 horn on\n 140000 mode fault');
});

test('R9: the alarm no_level comes once', () => {
  check(`${IDLE}\n 92000`, '500000 ack\n 900000', '500000 horn off');
});

test('R10: overflow stops in every mode, and before a filling ends', () => {
  const nearlyFull = '63000 level 170\n 64000 level 220\n 65000 level 270\n 66000 level 299\n 66500 target 377\n 67000 level 340';
  const stopped = '68000 alarm overflow on\n 68000 horn on\n 68000 valve close\n 68000 mode fault';
  check(`${FILLING}\n ${nearlyFull}`, '68000 level 380', stopped);
  check(`${MANUAL}\n 3000 level 250\n 4000 level 300\n 5000 level 350`, '6000 level 379', '');
  check(
    `${MANUAL}\n 3000 level 250\n 4000 level 300\n 5000 level 350`,
    '6000 level 380',
    '6000 alarm overflow on\n 6000 horn on\n 6000 mode fault',
  );
});

test('R11: a leak stops in every mode', () => {
  check('0', '10 leak wet', '10 alarm leak on\n 10 horn on\n 10 mode fault');
  check(FILLING, '63000 leak wet', '63000 alarm leak on\n 63000 horn on\n 63000 valve close\n 63000 mode fault');
});
