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
    'hot in filling',
    `${FILLING}
     70000 drive hot
     74000 valve_closed
     90000 level 120
     140000 level 120`,
    `${FILLING_OUT}
     70000 alarm drive_hot on
     70000 horn on
     70000 valve close
     70000 mode fault`,
    'In every mode, when a stopping alarm goes on, the program closes the valve and changes to `fault`.',
  ),
  testCase(
    'hot in opening',
    `${IDLE}
     50000 level 160
     55000 level 120
     61000 drive hot
     63000 valve_opened
     64000 valve_closed
     65000 ack`,
    `${IDLE_OUT}
     60000 valve open
     60000 mode opening
     61000 alarm drive_hot on
     61000 horn on
     61000 valve close
     61000 mode fault
     65000 horn off`,
    'In every mode, when a stopping alarm goes on, the program closes the valve and changes to `fault`.',
  ),
  testCase(
    'hot in waiting: no further attempt',
    `${FILLING}
     70000 flow 0
     90000 valve_closed
     100000 level 120
     110000 drive hot
     180000 level 120
     240000 level 120`,
    `${FILLING_OUT}
     85000 valve close
     85000 mode waiting
     110000 alarm drive_hot on
     110000 horn on
     110000 mode fault`,
    'in `waiting` there must be no further attempt',
  ),
  testCase(
    'hot in manual closes the valve',
    `${IDLE}
     3000 switch manual
     50000 level 200
     60000 button open
     65000 valve_opened
     70000 drive hot
     75000 valve_closed
     76000 drive normal
     77000 ack`,
    `${IDLE_OUT}
     3000 mode manual
     60000 valve open
     70000 alarm drive_hot on
     70000 horn on
     70000 valve close
     70000 mode fault
     77000 alarm drive_hot off
     77000 horn off
     77000 mode manual`,
    'In every mode, when a stopping alarm goes on, the program closes the valve and changes to `fault`.',
  ),
  testCase(
    'hot in manual with the valve closed',
    `${IDLE}
     3000 switch manual
     10000 drive hot
     60000 level 200
     70000 button open`,
    `${IDLE_OUT}
     3000 mode manual
     10000 alarm drive_hot on
     10000 horn on
     10000 mode fault`,
    'In every mode, when a stopping alarm goes on, the program closes the valve and changes to `fault`.',
  ),
  testCase(
    'hot in idle',
    `${IDLE}
     10000 drive hot
     60000 level 150
     70000 level 110`,
    `${IDLE_OUT}
     10000 alarm drive_hot on
     10000 horn on
     10000 mode fault`,
    'In every mode, when a stopping alarm goes on, the program closes the valve and changes to `fault`.',
  ),
  testCase(
    'hot in starting, in the first line',
    `0 drive hot
     1000 valve_closed
     2000 level 200
     3000 drive normal
     4000 ack`,
    `0 valve close
     0 mode starting
     0 alarm drive_hot on
     0 horn on
     0 mode fault
     4000 alarm drive_hot off
     4000 horn off
     4000 mode idle`,
    'In every mode, when a stopping alarm goes on, the program closes the valve and changes to `fault`.',
  ),
  testCase(
    'hot in closing',
    `${FILLING}
     70000 target 150
     71000 level 150
     72000 drive hot
     75000 valve_closed
     76000 drive normal
     77000 ack`,
    `${FILLING_OUT}
     70000 target 150
     71000 valve close
     71000 mode closing
     72000 alarm drive_hot on
     72000 horn on
     72000 mode fault
     77000 alarm drive_hot off
     77000 horn off
     77000 mode idle`,
    'In every mode, when a stopping alarm goes on, the program closes the valve and changes to `fault`.',
  ),
  testCase(
    'hot in fault keeps the program there',
    `${IDLE}
     3000 leak wet
     4000 ack
     5000 leak dry
     6000 drive hot
     7000 ack
     8000 drive normal
     9000 ack`,
    `${IDLE_OUT}
     3000 alarm leak on
     3000 horn on
     3000 mode fault
     4000 horn off
     6000 alarm drive_hot on
     6000 horn on
     7000 alarm leak off
     7000 horn off
     9000 alarm drive_hot off
     9000 mode idle`,
    'switches off every alarm that is on and whose cause is gone',
  ),
  testCase(
    'the alarm stays when the drive is normal again, until ack',
    `${IDLE}
     10000 drive hot
     20000 drive normal
     60000 level 200
     70000 drive hot
     71000 drive normal
     72000 ack`,
    `${IDLE_OUT}
     10000 alarm drive_hot on
     10000 horn on
     10000 mode fault
     72000 alarm drive_hot off
     72000 horn off
     72000 mode idle`,
    'Somebody has to look at it and acknowledge the alarm first',
  ),
  testCase(
    'ack while the drive is still hot',
    `${IDLE}
     10000 drive hot
     11000 ack
     12000 ack
     13000 drive normal
     14000 ack`,
    `${IDLE_OUT}
     10000 alarm drive_hot on
     10000 horn on
     10000 mode fault
     11000 horn off
     14000 alarm drive_hot off
     14000 mode idle`,
    'its cause is gone when `drive normal` has come',
  ),
  testCase(
    'place in the alarm table',
    `0
     1000 level 200
     10000 leak wet
     11000 drive hot
     20000
     21000 valve_closed
     22000 leak dry
     23000 drive normal
     24000 ack`,
    `0 valve close
     0 mode starting
     10000 alarm leak on
     10000 horn on
     10000 mode fault
     11000 alarm drive_hot on
     20000 alarm valve_stuck on
     24000 alarm leak off
     24000 alarm drive_hot off
     24000 alarm valve_stuck off
     24000 horn off
     24000 mode idle`,
    'In the alarm table it comes directly after `leak`.',
  ),
  testCase(
    'drive normal alone does nothing',
    `${IDLE}
     3000 drive normal
     50000 level 160
     60000 level 120
     61000 drive normal`,
    `${IDLE_OUT}
     60000 valve open
     60000 mode opening`,
    'An event to which no requirement gives an effect in the present mode changes nothing and causes no output.',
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
];
