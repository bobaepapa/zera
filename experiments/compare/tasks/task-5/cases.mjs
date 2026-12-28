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
    'a measurement just before the end of the level timeout is in time',
    `${IDLE}
     242000 level 199
     841999
     841999 level 198`,
    `${IDLE_OUT}
     `,
    'Please change the level timeout to 10 minutes.',
  ),
  testCase(
    'the level timeout is 10 minutes in idle',
    `${IDLE}
     242000 level 199
     842000`,
    `${IDLE_OUT}
     842000 alarm no_level on
     842000 horn on
     842000 mode fault`,
    'Please change the level timeout to 10 minutes.',
  ),
  testCase(
    'the level timeout from the start',
    `0
     1000 valve_closed
     599999
     700000`,
    `0 valve close
     0 mode starting
     600000 alarm no_level on
     600000 horn on
     600000 mode fault`,
    'or since the start if there has been none',
  ),
  testCase(
    'the level timeout in filling',
    `${FILLING}
     302000 level 126
     901999
     902000`,
    `${FILLING_OUT}
     902000 alarm no_level on
     902000 horn on
     902000 valve close
     902000 mode fault`,
    'Please change the level timeout to 10 minutes.',
  ),
  testCase(
    'the level timeout in manual',
    `${IDLE}
     3000 switch manual
     602000
     650000 level 300
     651000 ack`,
    `${IDLE_OUT}
     3000 mode manual
     602000 alarm no_level on
     602000 horn on
     602000 mode fault
     651000 alarm no_level off
     651000 horn off
     651000 mode manual`,
    'Please change the level timeout to 10 minutes.',
  ),
  testCase(
    'the highest target level',
    `${IDLE}
     3000 target 359
     4000 target 360
     5000 target 361
     6000 target 377
     7000 target 400`,
    `${IDLE_OUT}
     3000 target 359
     4000 target 360
     5000 target 360
     6000 target 360
     7000 target 360`,
    'The overflow level less what the fastest inflow, 2 cm per minute, adds within the level timeout.',
  ),
  testCase(
    'a filling to the highest target level ends there',
    `${FILLING}
     63000 target 377
     64000 level 170
     65000 level 220
     66000 level 270
     67000 level 320
     68000 level 359
     69000 level 360`,
    `${FILLING_OUT}
     63000 target 360
     69000 valve close
     69000 mode closing`,
    'The overflow level less what the fastest inflow, 2 cm per minute, adds within the level timeout.',
  ),
  testCase(
    'no rise check after the old time',
    `${FILLING}
     ${levels(120, 240_000, 2_880_000, 180_000)}
     3000000 level 120
     3061999`,
    `${FILLING_OUT}
     `,
    'Five times the level timeout, so that several measurements lie within it.',
  ),
  testCase(
    'the rise check after five times the level timeout',
    `${FILLING}
     ${levels(121, 240_000, 2_880_000, 180_000)}
     3062000`,
    `${FILLING_OUT}
     3062000 alarm no_rise on
     3062000 horn on
     3062000 valve close
     3062000 mode fault`,
    'Five times the level timeout, so that several measurements lie within it.',
  ),
  testCase(
    'a rise of 2 cm in that time is enough, and the next check compares with it',
    `${FILLING}
     ${levels(122, 240_000, 2_880_000, 180_000)}
     ${levels(123, 3_120_000, 6_000_000, 180_000)}
     6062000`,
    `${FILLING_OUT}
     3600000 report 123 4717
     6062000 alarm no_rise on
     6062000 horn on
     6062000 valve close
     6062000 mode fault`,
    'first counted from the change to `filling` and then from the check before',
  ),
  testCase(
    'the travel limit has not changed',
    `${IDLE}
     40000 level 160
     50000 level 120
     80000
     85000 valve_closed
     200000`,
    `${IDLE_OUT}
     60000 valve open
     60000 mode opening
     80000 valve close
     80000 mode waiting
     200000 valve open
     200000 mode opening`,
    'The valve, the flow meter and the leak detector keep their cables, and nothing changes for them.',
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
