const lines = (text) => text.split('\n').map((line) => line.trim()).filter((line) => line !== '');

/** A `level` line every `stepMs` from `fromMs` to `toMs`, so that the level timeout does not pass. */
const levels = (level, fromMs, toMs, stepMs = 60_000) => {
  let text = '';
  for (let timeMs = fromMs; timeMs <= toMs; timeMs += stepMs) text += `${timeMs} level ${level}\n`;
  return text;
};

const testCase = (name, input, expected, because) => ({ name, input: lines(input), expected: lines(expected), because });

/** `idle` at 2000 with the level at 200 cm, and what the program outputs until then. */
const IDLE = '0\n 1000 valve_closed\n 2000 level 200';
const IDLE_OUT = '0 valve close\n 0 mode starting\n 2000 mode idle';

/** `filling` at 62000 with the level at 120 cm and a flow of 800 dL/min. */
const FILLING = '0\n 1000 valve_closed\n 2000 level 120\n 60000 level 120\n 62000 valve_opened\n 62000 flow 800';
const FILLING_OUT = `${IDLE_OUT}\n 60000 valve open\n 60000 mode opening\n 62000 mode filling`;

/**
 * `value` is the highest level, in whole centimetres, at which `low_level` is raised: from 1 to 120, the low level.
 * No case uses the level value + 5, because "at or below" and "below" differ there.
 */
const DEFAULT_PUMP_LEVEL_CM = 40;

/** `manual` with the level going down from 200 cm to `toCm` in steps the program accepts, one each second from 4000. */
const manualDownTo = (toCm) => {
  let text = `${IDLE}\n 3000 switch manual\n`;
  let timeMs = 4000;
  for (let levelCm = 200; levelCm > toCm; timeMs += 1000) {
    levelCm = Math.max(toCm, levelCm - 40);
    text += `${timeMs} level ${levelCm}\n`;
  }
  return text;
};
const MANUAL_OUT = `${IDLE_OUT}\n 3000 mode manual`;

export default (value = DEFAULT_PUMP_LEVEL_CM) => [
  testCase(
    'raised at the level and not 1 cm above it',
    `${manualDownTo(value + 1)}
     20000 level ${value + 1}
     21000 level ${value}`,
    `${MANUAL_OUT}
     21000 alarm low_level on
     21000 horn on`,
    'It is raised when an accepted measurement shows that the level has become too low for the pumps.',
  ),
  testCase(
    'not raised while the level is higher',
    `${manualDownTo(value + 1)}
     60000 level ${value + 1}
     120000 level ${value + 1}`,
    `${MANUAL_OUT}`,
    'It is raised when an accepted measurement shows that the level has become too low for the pumps.',
  ),
  testCase(
    'raised once while the level goes on falling',
    `${manualDownTo(value + 1)}
     21000 level ${value}
     22000 level ${value - 1}
     23000 ack
     24000 level ${value}`,
    `${MANUAL_OUT}
     21000 alarm low_level on
     21000 horn on
     23000 horn off`,
    'Raising an alarm that is already on has no effect, and does not sound the horn again.',
  ),
  testCase(
    '4 cm above is not enough, 6 cm is',
    `${manualDownTo(value + 1)}
     21000 level ${value}
     22000 level ${value + 4}
     23000 ack
     24000 level ${value + 6}
     25000 ack`,
    `${MANUAL_OUT}
     21000 alarm low_level on
     21000 horn on
     23000 horn off
     25000 alarm low_level off`,
    'the cause of the alarm is only gone when a measurement has been accepted that is at least 5 cm above the level at which the alarm is raised',
  ),
  testCase(
    'the alarm does not go off by itself',
    `${manualDownTo(value + 1)}
     21000 level ${value}
     22000 level ${value + 20}
     23000 level ${value + 40}
     80000 level ${value + 40}`,
    `${MANUAL_OUT}
     21000 alarm low_level on
     21000 horn on`,
    '`ack` switches it off after that and not before',
  ),
  testCase(
    'after the margin the cause stays gone until the level is too low again',
    `${manualDownTo(value + 1)}
     21000 level ${value}
     22000 level ${value + 6}
     23000 level ${value + 1}
     24000 ack
     25000 level ${value}`,
    `${MANUAL_OUT}
     21000 alarm low_level on
     21000 horn on
     24000 alarm low_level off
     24000 horn off
     25000 alarm low_level on
     25000 horn on`,
    'the cause of the alarm is only gone when a measurement has been accepted that is at least 5 cm above the level at which the alarm is raised',
  ),
  testCase(
    'the valve is left open in manual',
    `${manualDownTo(value + 1)}
     60000 button open
     65000 valve_opened
     70000 level ${value}
     75000 button close`,
    `${MANUAL_OUT}
     60000 valve open
     70000 alarm low_level on
     70000 horn on
     75000 valve close`,
    'It is a warning, so it changes neither the valve nor the mode',
  ),
  testCase(
    'raised in fault, and it does not keep the program there',
    `${manualDownTo(value + 1)}
     20000 leak wet
     21000 level ${value}
     22000 leak dry
     23000 ack`,
    `${MANUAL_OUT}
     20000 alarm leak on
     20000 horn on
     20000 mode fault
     21000 alarm low_level on
     23000 alarm leak off
     23000 horn off
     23000 mode manual`,
    'This applies in every mode, also in `manual`, in `fault`, and when the first measurement after the start is already too low.',
  ),
  testCase(
    'the first measurement is already too low',
    `0
     1000 level ${value}
     2000 switch manual
     3000 valve_closed`,
    `0 valve close
     0 mode starting
     1000 alarm low_level on
     1000 horn on
     2000 mode manual`,
    'This applies in every mode, also in `manual`, in `fault`, and when the first measurement after the start is already too low.',
  ),
  testCase(
    'a measurement that is not accepted does not raise it',
    `0
     1000 valve_closed
     2000 level ${value + 51}
     3000 switch manual
     4000 level ${value}`,
    `0 valve close
     0 mode starting
     2000 mode idle
     3000 mode manual
     4000 alarm level_jump on
     4000 horn on`,
    'raised when an accepted measurement shows that the level has become too low',
  ),
  testCase(
    'place in the alarm table',
    `${manualDownTo(value + 1)}
     21000 level ${value}
     22000 level ${value + 60}
     23000 level ${value + 20}
     24000 ack`,
    `${MANUAL_OUT}
     21000 alarm low_level on
     21000 horn on
     22000 alarm level_jump on
     24000 alarm level_jump off
     24000 alarm low_level off
     24000 horn off`,
    'In the alarm table, `low_level` comes last, after `level_jump`.',
  ),
  testCase(
    'the automatic filling goes on',
    `0
     1000 valve_closed
     10000 level ${value}
     60000 level ${value}
     62000 valve_opened
     62000 flow 800`,
    `0 valve close
     0 mode starting
     10000 alarm low_level on
     10000 horn on
     10000 mode idle
     60000 valve open
     60000 mode opening
     62000 mode filling`,
    'It is a warning, so it changes neither the valve nor the mode',
  ),
  // The rest still works.
  testCase(
    'no warning at a normal level',
    `0
     1000 valve_closed
     2000 level 200
     3000 target 377
     4000 level 201
     4500 leak wet
     5000 leak dry
     6000 ack`,
    `0 valve close
     0 mode starting
     2000 mode idle
     3000 target 377
     4500 alarm leak on
     4500 horn on
     4500 mode fault
     6000 alarm leak off
     6000 horn off
     6000 mode idle`,
    'switches off every alarm that is on and whose cause is gone',
  ),
  testCase(
    'manual: rest time, stuck valve, and back to auto',
    `${IDLE}
     3000 switch manual
     10000 button open
     50000 level 151
     59999 button open
     60000 button open
     80000
     81000 valve_closed
     82000 ack
     83000 level 121
     84000 switch auto`,
    `${IDLE_OUT}
     3000 mode manual
     60000 valve open
     80000 alarm valve_stuck on
     80000 horn on
     80000 valve close
     80000 mode fault
     82000 alarm valve_stuck off
     82000 horn off
     82000 mode manual
     84000 mode idle`,
    '`button open` during the rest time has no effect and is not remembered.',
  ),
  testCase(
    'the level sensor is silent in idle, and sends again',
    `${IDLE}
     91999
     95000 level 300
     96000 ack`,
    `${IDLE_OUT}
     92000 alarm no_level on
     92000 horn on
     92000 mode fault
     96000 alarm no_level off
     96000 horn off
     96000 mode idle`,
    'if the *level timeout* has passed since the last accepted measurement',
  ),
  testCase(
    'overflow in manual, with the valve open',
    `${IDLE}
     3000 switch manual
     50000 level 250
     60000 button open
     65000 valve_opened
     70000 level 300
     80000 level 350
     90000 level 379
     95000 level 380
     99000 valve_closed
     100000 ack
     101000 level 379
     102000 ack`,
    `${IDLE_OUT}
     3000 mode manual
     60000 valve open
     95000 alarm overflow on
     95000 horn on
     95000 valve close
     95000 mode fault
     100000 horn off
     102000 alarm overflow off
     102000 mode manual`,
    'In every mode, an accepted measurement at or above the *overflow level* raises the alarm `overflow`.',
  ),
];
