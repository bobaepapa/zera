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

/** `manual` at 3000 with the valve closed; the rest time is over at 60000. */
const MANUAL = `${IDLE}\n 3000 switch manual\n 60000 level 200`;
const MANUAL_OUT = `${IDLE_OUT}\n 3000 mode manual`;

export default () => [
  testCase(
    'a flush opens the valve and closes it after 30 seconds',
    `${MANUAL}
     70000 flush
     78000 valve_opened
     100000
     108000 valve_closed
     130000 level 200`,
    `${MANUAL_OUT}
     70000 valve open
     100000 valve close`,
    '30 seconds after its `valve open` the program closes the valve.',
  ),
  testCase(
    'the flush does not end too early',
    `${MANUAL}
     70000 flush
     78000 valve_opened
     99999`,
    `${MANUAL_OUT}
     70000 valve open`,
    '30 seconds after its `valve open` the program closes the valve.',
  ),
  testCase(
    'the switch sent again in manual does not change the flush',
    `${MANUAL}
     70000 flush
     78000 valve_opened
     85000 switch manual
     110000`,
    `${MANUAL_OUT}
     70000 valve open
     100000 valve close`,
    '30 seconds after its `valve open` the program closes the valve.',
  ),
  testCase(
    'a second press does not make the flush longer',
    `${MANUAL}
     70000 flush
     78000 valve_opened
     90000 flush
     110000`,
    `${MANUAL_OUT}
     70000 valve open
     100000 valve close`,
    'a flush that is running is not made longer',
  ),
  testCase(
    'a press while the valve is open by button has no effect',
    `${MANUAL}
     70000 button open
     78000 valve_opened
     80000 flush
     120000 level 200
     180000 level 200`,
    `${MANUAL_OUT}
     70000 valve open`,
    'When the last command is already `valve open`, a press has no effect',
  ),
  testCase(
    'the open button during a flush has no effect',
    `${MANUAL}
     70000 flush
     78000 valve_opened
     80000 button open
     110000`,
    `${MANUAL_OUT}
     70000 valve open
     100000 valve close`,
    '`button open` during a flush has no effect',
  ),
  testCase(
    'the close button ends the flush',
    `${MANUAL}
     70000 flush
     78000 valve_opened
     80000 button close
     88000 valve_closed
     120000 level 200`,
    `${MANUAL_OUT}
     70000 valve open
     80000 valve close`,
    '`button close` ends a flush early',
  ),
  testCase(
    'the switch ends the flush',
    `${MANUAL}
     70000 flush
     78000 valve_opened
     80000 switch auto
     88000 valve_closed
     120000 level 200`,
    `${MANUAL_OUT}
     70000 valve open
     80000 valve close
     80000 mode starting
     88000 mode idle`,
    'so does everything that leaves `manual`',
  ),
  testCase(
    'turned to auto and back, the end of the flush does nothing more',
    `${MANUAL}
     70000 flush
     78000 valve_opened
     80000 switch auto
     81000 switch manual
     88000 valve_closed
     120000 level 200`,
    `${MANUAL_OUT}
     70000 valve open
     80000 valve close
     80000 mode starting
     81000 mode manual`,
    'After that, nothing more happens at the end of the 30 seconds.',
  ),
  testCase(
    'a stopping alarm ends the flush',
    `${MANUAL}
     70000 flush
     78000 valve_opened
     80000 leak wet
     88000 valve_closed
     89000 leak dry
     90000 ack
     120000 level 200`,
    `${MANUAL_OUT}
     70000 valve open
     80000 alarm leak on
     80000 horn on
     80000 valve close
     80000 mode fault
     90000 alarm leak off
     90000 horn off
     90000 mode manual`,
    'All alarms work during a flush as they do otherwise.',
  ),
  testCase(
    'a valve that does not open during a flush is stuck',
    `${MANUAL}
     70000 flush
     90000
     95000 valve_closed
     110000`,
    `${MANUAL_OUT}
     70000 valve open
     90000 alarm valve_stuck on
     90000 horn on
     90000 valve close
     90000 mode fault`,
    'All alarms work during a flush as they do otherwise.',
  ),
  testCase(
    'a valve that does not close after a flush is stuck',
    `${MANUAL}
     70000 flush
     78000 valve_opened
     120000`,
    `${MANUAL_OUT}
     70000 valve open
     100000 valve close
     120000 alarm valve_stuck on
     120000 horn on
     120000 mode fault`,
    'if a command has not been confirmed when the *travel limit* has passed',
  ),
  testCase(
    'two flushes, the second after the rest time',
    `${MANUAL}
     70000 flush
     78000 valve_opened
     108000 valve_closed
     130000 level 200
     170000 flush
     178000 valve_opened
     190000 level 200
     200000`,
    `${MANUAL_OUT}
     70000 valve open
     100000 valve close
     170000 valve open
     200000 valve close`,
    'a press opens the valve at the very moment of the press',
  ),
  testCase(
    'no effect in idle',
    `${IDLE}
     60000 level 200
     70000 flush
     120000 level 200`,
    `${IDLE_OUT}
     `,
    'in every other mode it has no effect',
  ),
  testCase(
    'no effect in filling',
    `${FILLING}
     70000 flush
     110000 level 125
     111000 flow 0
     112000 switch manual
     113000 button close`,
    `${FILLING_OUT}
     112000 mode manual
     113000 valve close`,
    'in every other mode it has no effect',
  ),
  testCase(
    'the end of a flush comes after the level timeout',
    `${IDLE}
     3000 switch manual
     60000 level 200
     120000 flush
     128000 valve_opened
     150000`,
    `${IDLE_OUT}
     3000 mode manual
     120000 valve open
     150000 alarm no_level on
     150000 horn on
     150000 valve close
     150000 mode fault`,
    'the end of a flush comes directly after the open limit',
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
