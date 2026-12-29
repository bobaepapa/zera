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
    'a filling waits in idle for the end of the pause',
    `${IDLE}
     30000 pause 2
     40000 level 160
     50000 level 120
     110000 level 120
     150000`,
    `${IDLE_OUT}
     150000 valve open
     150000 mode opening`,
    'starts at the moment the pause is over if its other conditions hold then',
  ),
  testCase(
    'no filling before the pause is over',
    `${IDLE}
     30000 pause 2
     40000 level 160
     50000 level 120
     110000 level 120
     149999`,
    `${IDLE_OUT}
     `,
    'During a pause the controller does not open the valve by itself.',
  ),
  testCase(
    'pause 0 ends the pause at once',
    `${IDLE}
     30000 pause 2
     40000 level 160
     50000 level 120
     110000 level 120
     120000 pause 0
     121000 valve_opened`,
    `${IDLE_OUT}
     120000 valve open
     120000 mode opening
     121000 mode filling`,
    'an attempt that only waited for the pause starts at that moment',
  ),
  testCase(
    'a later pause that ends earlier replaces the one before',
    `${IDLE}
     30000 pause 60
     40000 level 160
     50000 level 120
     70000 pause 1
     120000 level 120
     130000`,
    `${IDLE_OUT}
     130000 valve open
     130000 mode opening`,
    'Each `pause` replaces the one before it, whether the new one ends earlier or later.',
  ),
  testCase(
    'a new pause makes the pause longer',
    `${IDLE}
     30000 pause 2
     40000 level 160
     50000 level 120
     110000 level 120
     140000 pause 1
     180000 level 120
     200000`,
    `${IDLE_OUT}
     200000 valve open
     200000 mode opening`,
    'Each `pause` replaces the one before it, whether the new one ends earlier or later.',
  ),
  testCase(
    'a further attempt waits in waiting',
    `${FILLING}
     65000 pause 5
     70000 flow 0
     90000 valve_closed
     ${levels(120, 110_000, 350_000)}
     364999
     365000`,
    `${FILLING_OUT}
     85000 valve close
     85000 mode waiting
     365000 valve open
     365000 mode opening`,
    'starts at the moment the pause is over if its other conditions hold then',
  ),
  testCase(
    'pause 0 starts a further attempt whose retry wait is over',
    `${FILLING}
     65000 pause 5
     70000 flow 0
     90000 valve_closed
     ${levels(120, 110_000, 350_000)}
     355000 pause 0
     356000 valve_opened`,
    `${FILLING_OUT}
     85000 valve close
     85000 mode waiting
     355000 valve open
     355000 mode opening
     356000 mode filling`,
    'an attempt that only waited for the pause starts at that moment',
  ),
  testCase(
    'pause 0 does not shorten the retry wait',
    `${FILLING}
     65000 pause 5
     70000 flow 0
     90000 valve_closed
     110000 level 120
     120000 pause 0
     170000 level 120
     205000`,
    `${FILLING_OUT}
     85000 valve close
     85000 mode waiting
     205000 valve open
     205000 mode opening`,
    'The rest time and the retry wait run on during a pause as usual.',
  ),
  testCase(
    'pause 0 does not shorten the rest time',
    `${IDLE}
     30000 pause 60
     40000 level 160
     50000 level 120
     55000 pause 0
     60000`,
    `${IDLE_OUT}
     60000 valve open
     60000 mode opening`,
    'The rest time and the retry wait run on during a pause as usual.',
  ),
  testCase(
    'a running attempt goes on',
    `${FILLING}
     63000 target 150
     65000 pause 1
     70000 level 149
     80000 level 150
     85000 valve_closed`,
    `${FILLING_OUT}
     63000 target 150
     80000 valve close
     80000 mode closing
     85000 mode idle`,
    'A running attempt goes on to its end.',
  ),
  testCase(
    'a pause in opening does not stop it',
    `${IDLE}
     40000 level 160
     50000 level 120
     61000 pause 10
     65000 valve_opened`,
    `${IDLE_OUT}
     60000 valve open
     60000 mode opening
     65000 mode filling`,
    'A running attempt goes on to its end.',
  ),
  testCase(
    'the conditions count at the end of the pause',
    `${IDLE}
     30000 pause 2
     40000 level 160
     50000 level 120
     110000 level 120
     140000 level 121
     150000
     160000 level 120`,
    `${IDLE_OUT}
     160000 valve open
     160000 mode opening`,
    'starts at the moment the pause is over if its other conditions hold then',
  ),
  testCase(
    'the buttons work in manual, and the pause runs on',
    `${IDLE}
     3000 switch manual
     4000 pause 4
     50000 level 160
     60000 button open
     65000 valve_opened
     70000 button close
     75000 valve_closed
     80000 level 120
     140000 level 120
     150000 switch auto
     200000 level 120
     244000`,
    `${IDLE_OUT}
     3000 mode manual
     60000 valve open
     70000 valve close
     150000 mode idle
     244000 valve open
     244000 mode opening`,
    'In `manual`, the buttons work as usual during a pause.',
  ),
  testCase(
    'a pause set in fault counts afterwards',
    `${IDLE}
     40000 level 160
     41000 leak wet
     42000 pause 2
     50000 level 120
     60000 leak dry
     61000 ack
     110000 level 120
     162000`,
    `${IDLE_OUT}
     41000 alarm leak on
     41000 horn on
     41000 mode fault
     61000 alarm leak off
     61000 horn off
     61000 mode idle
     162000 valve open
     162000 mode opening`,
    '`pause` works in every mode, and the pause runs on when the mode changes.',
  ),
  testCase(
    'the level reaches the target level while a further attempt waits',
    `${FILLING}
     63000 target 150
     65000 pause 5
     70000 flow 0
     90000 valve_closed
     110000 level 149
     120000 level 150`,
    `${FILLING_OUT}
     63000 target 150
     85000 valve close
     85000 mode waiting
     120000 mode idle`,
    'as soon as the level is at or above the target level, the filling ends',
  ),
  testCase(
    'the end of the pause comes before the report',
    `${IDLE}
     3000 level 160
     ${levels(160, 60_000, 3_540_000)}
     3540000 pause 1
     3541000 level 120
     3600000`,
    `${IDLE_OUT}
     3600000 valve open
     3600000 mode opening
     3600000 report 120 0`,
    'an attempt that has waited for a pause has the same place as without a pause',
  ),
  // The rest still works.
  testCase(
    'a complete filling',
    `0
     1000 valve_closed
     2000 level 121
     40000 target 140
     50000 level 120
     62000 valve_opened
     64000 flow 800
     100000 level 130
     160000 level 140
     220000 level 149
     280000 level 150
     288000 valve_closed
     289000 flow 0
     350000 level 150`,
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
