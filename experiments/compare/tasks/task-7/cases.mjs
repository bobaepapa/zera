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

export default () => [
  testCase(
    'volume and duration of a filling',
    `${FILLING}
     63000 target 150
     64000 level 149
     137000 level 150
     145000 valve_closed
     146000 flow 0`,
    `${FILLING_OUT}
     63000 target 150
     137000 valve close
     137000 mode closing
     137000 filled 100 77
     145000 mode idle`,
    'VOLUME is the volume that has flowed into the tank during this filling, in litres',
  ),
  testCase(
    'volume and duration are rounded down',
    `${FILLING}
     63000 target 150
     64000 level 149
     136999 level 150`,
    `${FILLING_OUT}
     63000 target 150
     136999 valve close
     136999 mode closing
     136999 filled 99 76`,
    'Where the program knows a value more finely than the unit of an output, the output is rounded down.',
  ),
  testCase(
    'water before the first attempt does not count',
    `0
     1000 valve_closed
     2000 level 120
     10000 flow 600
     40000 target 150
     62000 valve_opened
     90000 level 149
     120000 level 150`,
    `0 valve close
     0 mode starting
     2000 mode idle
     40000 target 150
     60000 valve open
     60000 mode opening
     62000 mode filling
     120000 valve close
     120000 mode closing
     120000 filled 60 60`,
    'A filling begins with the `valve open` of its first attempt.',
  ),
  testCase(
    'further attempts belong to the same filling',
    `${FILLING}
     63000 target 150
     77000 flow 40
     95000 valve_closed
     120000 level 140
     180000 level 141
     215000 valve_opened
     217000 flow 600
     240000 level 149
     300000 level 150`,
    `${FILLING_OUT}
     63000 target 150
     92000 valve close
     92000 mode waiting
     212000 valve open
     212000 mode opening
     215000 mode filling
     300000 valve close
     300000 mode closing
     300000 filled 112 240`,
    'the time between them, and any water that flows in that time, count too',
  ),
  testCase(
    'a filling that ends in waiting',
    `${FILLING}
     63000 target 150
     77000 flow 0
     95000 valve_closed
     120000 level 149
     130000 level 150`,
    `${FILLING_OUT}
     63000 target 150
     92000 valve close
     92000 mode waiting
     130000 mode idle
     130000 filled 20 70`,
    'It comes when a filling ends because the level is at or above the target level.',
  ),
  testCase(
    'a filling that ends in opening',
    `0
     1000 valve_closed
     2000 level 120
     40000 target 150
     70000 level 150`,
    `0 valve close
     0 mode starting
     2000 mode idle
     40000 target 150
     60000 valve open
     60000 mode opening
     70000 valve close
     70000 mode closing
     70000 filled 0 10`,
    'It comes when a filling ends because the level is at or above the target level.',
  ),
  testCase(
    'a new target level ends the filling',
    `${FILLING}
     64000 level 160
     92000 target 160`,
    `${FILLING_OUT}
     92000 target 160
     92000 valve close
     92000 mode closing
     92000 filled 40 32`,
    '`filled` comes directly after the `mode` output with which the filling ends.',
  ),
  testCase(
    'no line when an alarm ends the filling',
    `${FILLING}
     63000 target 150
     70000 leak wet
     75000 valve_closed
     76000 level 150
     77000 leak dry
     78000 ack`,
    `${FILLING_OUT}
     63000 target 150
     70000 alarm leak on
     70000 horn on
     70000 valve close
     70000 mode fault
     78000 alarm leak off
     78000 horn off
     78000 mode idle`,
    'by an alarm or because the operator changes to `manual`, there is no `filled`',
  ),
  testCase(
    'no line when the operator ends the filling',
    `${FILLING}
     63000 target 150
     70000 switch manual
     71000 level 150
     72000 switch auto
     75000 valve_closed`,
    `${FILLING_OUT}
     63000 target 150
     70000 mode manual
     72000 valve close
     72000 mode starting
     75000 mode idle`,
    'by an alarm or because the operator changes to `manual`, there is no `filled`',
  ),
  testCase(
    'the second filling starts from zero',
    `${FILLING}
     63000 target 150
     64000 level 149
     92000 level 150
     100000 valve_closed
     110000 level 120
     155000 valve_opened
     170000 level 149
     212000 level 150`,
    `${FILLING_OUT}
     63000 target 150
     92000 valve close
     92000 mode closing
     92000 filled 40 32
     100000 mode idle
     152000 valve open
     152000 mode opening
     155000 mode filling
     212000 valve close
     212000 mode closing
     212000 filled 80 60`,
    'A filling begins with the `valve open` of its first attempt.',
  ),
  testCase(
    'the report during a filling and the filling do not disturb each other',
    `${IDLE}
     10000 flow 60
     20000 flow 0
     30000 target 150
     ${levels(160, 60_000, 3_480_000)}
     3530000 level 120
     3535000 valve_opened
     3540000 flow 600
     3600000 level 149
     3660000 level 150
     3665000 valve_closed
     3670000 flow 0
     ${levels(150, 3_720_000, 7_200_000)}`,
    `${IDLE_OUT}
     30000 target 150
     3530000 valve open
     3530000 mode opening
     3535000 mode filling
     3600000 report 120 61
     3660000 valve close
     3660000 mode closing
     3660000 filled 120 130
     3665000 mode idle
     7200000 report 150 70`,
    'neither of the two volumes has an influence on the other',
  ),
  // The rest still works.
  testCase(
    'three attempts without flow, then acknowledged and filled again',
    `0
     1000 valve_closed
     2000 level 120
     62000 valve_opened
     70000 level 120
     80000 valve_closed
     ${levels(120, 130_000, 190_000)}
     199000 valve_opened
     217000 valve_closed
     ${levels(120, 250_000, 310_000)}
     336000 valve_opened
     355000 valve_closed
     360000 level 120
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
     3000 level 251
     4000 ack
     5000 level 250
     60000 level 201
     61000 level 151
     62000 level 100`,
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
    'the hourly report',
    `${IDLE}
     10000 flow 90
     ${levels(200, 60_000, 600_000)}
     617000 flow 0
     ${levels(200, 660_000, 3_600_000)}`,
    `${IDLE_OUT}
     3600000 report 200 91`,
    'Where the program knows a value more finely than the unit of an output, the output is rounded down.',
  ),
];
