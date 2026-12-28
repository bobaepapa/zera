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
    'no opening',
    `${IDLE}
     ${levels(200, 60_000, 3_600_000)}
     3600001`,
    `${IDLE_OUT}
     3600000 report 200 0 0`,
    'OPENINGS is the number of `valve open` outputs since the report before, or since the start for the first report.',
  ),
  testCase(
    'one opening by a button',
    `${IDLE}
     3000 switch manual
     60000 level 200
     60000 button open
     65000 valve_opened
     70000 button close
     75000 valve_closed
     ${levels(200, 120_000, 3_600_000)}
     3600001`,
    `${IDLE_OUT}
     3000 mode manual
     60000 valve open
     70000 valve close
     3600000 report 200 0 1`,
    'Every `valve open` counts, whether the controller gives it by itself or because of a button',
  ),
  testCase(
    'counted from zero after each report',
    `${IDLE}
     3000 switch manual
     60000 level 200
     60000 button open
     65000 valve_opened
     70000 button close
     75000 valve_closed
     ${levels(200, 120_000, 3_600_000)}
     3610000 button open
     3615000 valve_opened
     3620000 button close
     3625000 valve_closed
     3660000 level 200
     3680000 button open
     3685000 valve_opened
     3690000 button close
     3695000 valve_closed
     ${levels(200, 3_720_000, 10_800_000)}
     10800001`,
    `${IDLE_OUT}
     3000 mode manual
     60000 valve open
     70000 valve close
     3600000 report 200 0 1
     3610000 valve open
     3620000 valve close
     3680000 valve open
     3690000 valve close
     7200000 report 200 0 2
     10800000 report 200 0 0`,
    'After each report the program counts from zero again.',
  ),
  testCase(
    'attempts of a filling count, also without a confirmation',
    `${IDLE}
     40000 level 160
     50000 level 120
     85000 valve_closed
     110000 level 120
     170000 level 120
     205000 valve_opened
     210000 flow 800
     211000 target 150
     220000 level 150
     225000 valve_closed
     226000 flow 0
     ${levels(150, 280_000, 3_580_000)}
     3600000`,
    `${IDLE_OUT}
     60000 valve open
     60000 mode opening
     80000 valve close
     80000 mode waiting
     200000 valve open
     200000 mode opening
     205000 mode filling
     211000 target 150
     220000 valve close
     220000 mode closing
     225000 mode idle
     3600000 report 150 21 2`,
    'An opening also counts if the valve never confirms it.',
  ),
  testCase(
    'a press without a valve open does not count',
    `${IDLE}
     3000 switch manual
     50000 button open
     60000 level 200
     60000 button open
     61000 button open
     65000 valve_opened
     70000 button open
     71000 button close
     75000 valve_closed
     76000 button open
     ${levels(200, 120_000, 3_600_000)}
     3600001`,
    `${IDLE_OUT}
     3000 mode manual
     60000 valve open
     71000 valve close
     3600000 report 200 0 1`,
    'OPENINGS is the number of `valve open` outputs since the report before, or since the start for the first report.',
  ),
  testCase(
    'an unknown level',
    `0 flow 100
     3600000`,
    `0 valve close
     0 mode starting
     20000 alarm valve_stuck on
     20000 horn on
     20000 mode fault
     90000 alarm no_level on
     3600000 report -1 600 0`,
    'LEVEL and VOLUME stay as they are',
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
];
