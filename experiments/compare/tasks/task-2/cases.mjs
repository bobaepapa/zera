const lines = (text) => text.split('\n').map((line) => line.trim()).filter((line) => line !== '');

/** A `level` line every `stepMs` from `fromMs` to `toMs`, so that the level timeout does not pass. */
const levels = (level, fromMs, toMs, stepMs = 60_000) => {
  let text = '';
  for (let timeMs = fromMs; timeMs <= toMs; timeMs += stepMs) text += `${timeMs} level ${level}\n`;
  return text;
};

const testCase = (name, input, expected, because) => ({ name, input: lines(input), expected: lines(expected), because });

/** `idle` at 2000 with the level at 200 cm, and what the program outputs until then. */
const IDLE = '0\n 1000 valve_closed\n 2000 level 2000';
const IDLE_OUT = '0 valve close\n 0 mode starting\n 2000 mode idle';

/** `filling` at 62000 with the level at 120 cm and a flow of 800 dL/min. */
const FILLING = '0\n 1000 valve_closed\n 2000 level 1200\n 60000 level 1200\n 62000 valve_opened\n 62000 flow 800';
const FILLING_OUT = `${IDLE_OUT}\n 60000 valve open\n 60000 mode opening\n 62000 mode filling`;

export default () => [
  testCase(
    'a filling starts at 1200 mm and not at 1201 mm',
    `${IDLE}
     60000 level 1510
     70000 level 1209
     80000 level 1201
     90000 level 1200`,
    `${IDLE_OUT}
     90000 valve open
     90000 mode opening`,
    'starts with its first attempt as soon as the level is at or below the *low level*',
  ),
  testCase(
    'a filling ends at 1500 mm and not at 1499 mm',
    `${FILLING}
     63000 target 150
     70000 level 1450
     75000 level 1499
     80000 level 1500`,
    `${FILLING_OUT}
     63000 target 150
     80000 valve close
     80000 mode closing`,
    'as soon as the level is at or above the target level, the filling ends',
  ),
  testCase(
    'the target level is still in centimetres',
    `${IDLE}
     3000 target 149
     4000 target 250
     5000 target 377
     6000 target 378`,
    `${IDLE_OUT}
     3000 target 150
     4000 target 250
     5000 target 377
     6000 target 377`,
    '| `target CM` | 150 to 377, centimetres | The target level now in use. |',
  ),
  testCase(
    'a new target level is compared with the level in millimetres',
    `${FILLING}
     70000 level 1599
     71000 target 160
     72000 target 159`,
    `${FILLING_OUT}
     71000 target 160
     72000 target 159
     72000 valve close
     72000 mode closing`,
    'as soon as the level is at or above the target level, the filling ends',
  ),
  testCase(
    'a jump of 500 mm is accepted, 501 mm is not',
    `${IDLE}
     3000 level 2500
     4000 level 3000
     5000 level 3501
     6000 ack
     7000 level 2499
     8000 ack
     9000 level 2500`,
    `${IDLE_OUT}
     5000 alarm level_jump on
     5000 horn on
     6000 alarm level_jump off
     6000 horn off
     7000 alarm level_jump on
     7000 horn on
     8000 alarm level_jump off
     8000 horn off`,
    'if it differs from the level by no more than the *jump limit*',
  ),
  testCase(
    'overflow at 3800 mm and not at 3799 mm',
    `${IDLE}
     3000 level 2500
     4000 level 3000
     5000 level 3500
     6000 level 3799
     7000 level 3800
     8000 level 3799
     9000 ack`,
    `${IDLE_OUT}
     7000 alarm overflow on
     7000 horn on
     7000 mode fault
     9000 alarm overflow off
     9000 horn off
     9000 mode idle`,
    'an accepted measurement at or above the *overflow level* raises the alarm `overflow`',
  ),
  testCase(
    'a rise of 19 mm is too little',
    `${FILLING}
     ${levels(1219, 100_000, 460_000)}
     512000`,
    `${FILLING_OUT}
     512000 alarm no_rise on
     512000 horn on
     512000 valve close
     512000 mode fault`,
    'If the level is not at least the *least rise* higher than it was at the beginning of that time, the alarm `no_rise` is raised.',
  ),
  testCase(
    'a rise of 20 mm is enough, also between two values that are not whole centimetres',
    `0
     1000 valve_closed
     2000 level 1195
     60000 level 1195
     62000 valve_opened
     62000 flow 800
     ${levels(1215, 100_000, 460_000)}
     512000
     520000 level 1230
     521000 switch manual`,
    `${FILLING_OUT}
     521000 mode manual`,
    'If the level is not at least the *least rise* higher than it was at the beginning of that time, the alarm `no_rise` is raised.',
  ),
  testCase(
    'a rise of 11 mm that passes two whole centimetres is too little',
    `0
     1000 valve_closed
     2000 level 1199
     60000 level 1199
     62000 valve_opened
     62000 flow 800
     ${levels(1210, 100_000, 460_000)}
     512000`,
    `${FILLING_OUT}
     512000 alarm no_rise on
     512000 horn on
     512000 valve close
     512000 mode fault`,
    'If the level is not at least the *least rise* higher than it was at the beginning of that time, the alarm `no_rise` is raised.',
  ),
  testCase(
    'the report gives the level in centimetres, rounded down',
    `${IDLE}
     ${levels(2009, 60_000, 3_600_000)}
     3600001`,
    `${IDLE_OUT}
     3600000 report 200 0`,
    'Where the program knows a value more finely than the unit of an output, the output is rounded down.',
  ),
  testCase(
    'the report of an almost empty tank',
    `${IDLE}
     3000 level 1500
     4000 level 1000
     5000 level 500
     6000 switch manual
     ${levels(9, 10_000, 3_600_000)}
     3600001`,
    `${IDLE_OUT}
     6000 mode manual
     3600000 report 0 0`,
    'LEVEL -1 to 400, centimetres, -1 means that the level is unknown',
  ),
  // The rest still works.
  testCase(
    'a complete filling',
    `0
     1000 valve_closed
     2000 level 1210
     40000 target 140
     50000 level 1200
     62000 valve_opened
     64000 flow 800
     100000 level 1300
     160000 level 1400
     220000 level 1490
     280000 level 1500
     288000 valve_closed
     289000 flow 0
     350000 level 1500`,
    `0 valve close
     0 mode starting
     2000 mode idle
     40000 target 150
     60000 valve open
     60000 mode opening
     62000 mode filling
     280000 valve close
     280000 mode closing
     288000 mode idle`,
    'as soon as the level is at or above the target level, the filling ends',
  ),
  testCase(
    'three attempts without flow, then acknowledged and filled again',
    `0
     1000 valve_closed
     2000 level 1200
     62000 valve_opened
     70000 level 1200
     80000 valve_closed
     ${levels(1200, 130_000, 190_000)}
     199000 valve_opened
     217000 valve_closed
     ${levels(1200, 250_000, 310_000)}
     336000 valve_opened
     355000 valve_closed
     360000 level 1200
     361000 ack
     420000`,
    `0 valve close
     0 mode starting
     2000 mode idle
     60000 valve open
     60000 mode opening
     62000 mode filling
     77000 valve close
     77000 mode waiting
     197000 valve open
     197000 mode opening
     199000 mode filling
     214000 valve close
     214000 mode waiting
     334000 valve open
     334000 mode opening
     336000 mode filling
     351000 alarm no_flow on
     351000 horn on
     351000 valve close
     351000 mode fault
     361000 alarm no_flow off
     361000 horn off
     361000 mode idle
     411000 valve open
     411000 mode opening`,
    'If it was the last one, the alarm of this failure is raised.',
  ),
  testCase(
    'a leak during a filling, acknowledged too early and then again',
    `${FILLING}
     70000 leak wet
     75000 valve_closed
     76000 ack
     77000 leak dry
     78000 leak wet
     79000 leak dry
     80000 ack`,
    `${FILLING_OUT}
     70000 alarm leak on
     70000 horn on
     70000 valve close
     70000 mode fault
     76000 horn off
     80000 alarm leak off
     80000 mode idle`,
    'An alarm whose cause is not gone stays on; it needs another `ack` later.',
  ),
  testCase(
    'a jump of the level is a warning and is not accepted',
    `${IDLE}
     3000 level 2510
     4000 ack
     5000 level 2500
     60000 level 2010
     61000 level 1510
     62000 level 1000`,
    `${IDLE_OUT}
     3000 alarm level_jump on
     3000 horn on
     4000 alarm level_jump off
     4000 horn off
     62000 alarm level_jump on
     62000 horn on`,
    'Any other measurement is not accepted: it raises the alarm `level_jump` and has no other effect.',
  ),
  testCase(
    'overflow in manual, with the valve open',
    `${IDLE}
     3000 switch manual
     50000 level 2500
     60000 button open
     65000 valve_opened
     70000 level 3000
     80000 level 3500
     90000 level 3790
     95000 level 3800
     99000 valve_closed
     100000 ack
     101000 level 3790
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
  testCase(
    'the level sensor is silent in idle, and sends again',
    `${IDLE}
     91999
     95000 level 3000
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
    'a valve that does not close after a filling is commanded again after ack',
    `${FILLING}
     70000 level 1450
     75000 target 100
     76000 level 1500
     96000
     100000 ack
     105000 valve_closed`,
    `${FILLING_OUT}
     75000 target 150
     76000 valve close
     76000 mode closing
     96000 alarm valve_stuck on
     96000 horn on
     96000 mode fault
     100000 alarm valve_stuck off
     100000 horn off
     100000 valve close
     100000 mode starting
     105000 mode idle`,
    'it outputs `valve close` again unless the valve is confirmed closed',
  ),
  testCase(
    'the hourly report',
    `${IDLE}
     10000 flow 90
     ${levels(2000, 60_000, 600_000)}
     617000 flow 0
     ${levels(2000, 660_000, 3_600_000)}`,
    `${IDLE_OUT}
     3600000 report 200 91`,
    'Where the program knows a value more finely than the unit of an output, the output is rounded down.',
  ),
];
