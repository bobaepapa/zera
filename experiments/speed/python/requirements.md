# Tank fill controller: requirements

The controller keeps a water tank filled. It opens an inlet valve when the level is low, closes it when
the target level is reached, and stops with an alarm when something is wrong. It runs unattended for months.

This document is the only description of what the program must do.

## 1. Input and output

The program reads lines from standard input and writes lines to standard output.

- An input line is `TIME EVENT VALUE...`, or only `TIME` to let time pass. The fields are separated by one space.
- An output line is `TIME OUTPUT VALUE...`. TIME is the moment at which the output happens.
- TIME is a whole number of milliseconds from 0 to 1,000,000,000,000. It never goes back.
- The first TIME starts the program. If the first line has an event, the program starts first and then handles the event.
- Input always follows this format and the ranges below. What happens with any other input is not specified.

### Events

| Event | Value | Meaning |
|---|---|---|
| `level CM` | 0 to 400, centimetres | Measurement of the level sensor: height of the water above the tank floor. |
| `flow RATE` | 0 to 2000, decilitres per minute | The flow into the tank has changed to this rate. It stays at this rate until the next `flow`. |
| `valve_opened` | none | The valve has reached its open position. |
| `valve_closed` | none | The valve has reached its closed position. |
| `leak STATE` | `wet` or `dry` | State of the leak detector under the tank. |
| `switch POSITION` | `auto` or `manual` | New position of the operator's mode switch. |
| `button ACTION` | `open` or `close` | The operator has pressed a valve button. |
| `target CM` | 0 to 400, centimetres | The operator asks for this target level. |
| `ack` | none | The operator acknowledges the alarms. |

### Outputs

| Output | Value | Meaning |
|---|---|---|
| `alarm NAME STATE` | NAME from the alarm table in section 3, STATE `on` or `off` | An alarm goes on or off. |
| `horn STATE` | `on` or `off` | The horn goes on or off. |
| `valve COMMAND` | `open` or `close` | Command to the valve. |
| `mode MODE` | MODE from the mode table in section 2 | The program has changed to this mode. |
| `target CM` | 150 to 377, centimetres | The target level now in use. |
| `report LEVEL VOLUME` | LEVEL -1 to 400, centimetres, -1 means that the level is unknown; VOLUME 0 to 12000, litres | Hourly report. |

## 2. Modes and terms

| Mode | Meaning |
|---|---|
| `starting` | The program waits until the valve is closed and the level is known. |
| `idle` | The valve is closed and the level is watched. |
| `opening` | A filling is running; the valve has been told to open and has not confirmed it. |
| `filling` | A filling is running; the valve is open. |
| `waiting` | A filling is running; an attempt has failed and the next one is waited for. |
| `closing` | A filling has ended; the valve has not yet confirmed that it is closed. |
| `manual` | The operator controls the valve. |
| `fault` | A stopping alarm is on. The valve is kept closed. |

- **Last command**: the last `valve` output.
- **Confirmed closed**: the last command is `valve close` and it has been confirmed (R5).
- **The level**: the value of the last accepted measurement (R8). It is unknown before the first accepted
  measurement, and from a `no_level` alarm (R9) until the next accepted measurement.
- **Closes the valve**: the program outputs `valve close`, unless the last command is already `valve close`.
- Setting names, such as *travel limit*, refer to section 4.

## 3. Requirements

### Time and order

**R1. Time before events.** At one moment, everything that is due because of time happens first, and then the
events of that moment in input order. Something that must happen a time D after a moment T is due exactly at T + D.
It happens at that moment and carries that TIME, even if the next input line comes later. What would be due after
the TIME of the last input line does not happen.

**R2. Order of things due at the same moment.** Things that are due because of time at the same moment happen in this order:

1. level timeout (R9)
2. travel limit (R5)
3. open limit (R7)
4. flow check (R17)
5. rise check (R18)
6. end of the retry wait (R17)
7. start of a filling that had to wait for the end of the rest time (R6, R15)
8. report (R22)

Each of them acts on the state that the ones before it have left. If its condition no longer holds then, it does not happen.

**R3. Order of outputs.** The outputs that one event or one due thing causes come in this order: `target`, `alarm`, `horn`,
`valve`, `mode`. If a change of mode at once leads to another change of mode, all outputs of the first change come before those
of the second. `mode` is output only when the mode changes.

### Start and valve

**R4. Start.** At the start the program outputs `valve close` and `mode starting`. At that moment the switch is at `auto`, the leak
detector is `dry`, the flow is 0, the level is unknown, the target level is the *start target*, all alarms are off and the horn is off.

**R5. Confirmation.** `valve_opened` confirms the last command if that is `valve open`; `valve_closed` confirms it if that is
`valve close`. A confirmation that does not belong to the last command has no effect. In every mode, if a command has not been confirmed when the
*travel limit* has passed since the command, the alarm `valve_stuck` is raised; only in mode `opening` it is a failed attempt instead
(R17). A confirmation that comes after the travel limit still counts.

**R6. Rest time.** In every mode, `valve open` is never output before the *rest time* has passed since the last `valve close`.
An automatic opening waits until the rest time is over. `button open` during the rest time has no effect and is not remembered.

**R7. Open limit.** In every mode, if the last command is `valve open` and the *open limit* has passed since that command, the alarm
`open_too_long` is raised.

### Level and leak

**R8. Accepted measurements.** A `level` measurement is accepted if the level is unknown, or if it differs from the level by no more than the
*jump limit*. Any other measurement is not accepted: it raises the alarm `level_jump` and has no other effect. This holds in every mode.

**R9. Level timeout.** In every mode, if the *level timeout* has passed since the last accepted measurement, or since the start if there
has been none, the alarm `no_level` is raised and the level becomes unknown. This happens once; the time runs again from the next accepted measurement.

**R10. Overflow.** In every mode, an accepted measurement at or above the *overflow level* raises the alarm `overflow`.
This comes before the other effects of the measurement: a filling does not end with R19 any more, because the mode is `fault` then.

**R11. Leak.** In every mode, `leak wet` raises the alarm `leak`.

### Alarms

| Alarm | Kind | Its cause is gone |
|---|---|---|
| `overflow` | stopping | when a measurement below the overflow level has been accepted |
| `leak` | stopping | when `leak dry` has come |
| `no_level` | stopping | when a measurement has been accepted |
| `valve_stuck` | stopping | at once |
| `open_too_long` | stopping | at once |
| `no_flow` | stopping | at once |
| `no_rise` | stopping | at once |
| `level_jump` | warning | at once |

**R12. Raising an alarm.** An alarm that is raised goes on and stays on until it is acknowledged (R14), also when its cause is gone.
The horn goes on if it is off. Raising an alarm that is already on has no effect, and does not sound the horn again.

**R13. Stopping alarms.** In every mode, when a stopping alarm goes on, the program closes the valve and changes to `fault`. A warning
changes neither the valve nor the mode.

**R14. Acknowledging.** In every mode, `ack` switches off every alarm that is on and whose cause is gone, in the order of the alarm table, and switches
off the horn if it is on. An alarm whose cause is not gone stays on; it needs another `ack` later. If the mode is `fault` and no stopping alarm is on any more, the program
leaves `fault`: it outputs `valve close` again unless the valve is confirmed closed, and changes to `manual` if the switch is at `manual`. If
the switch is at `auto`, it changes to `idle` if the valve is confirmed closed and the level is known, and otherwise to `starting`.

### Automatic filling

**R15. Ready and start of a filling.** `starting` changes to `idle` as soon as the valve is confirmed closed and the level is known. In `idle`, a filling
starts with its first attempt as soon as the level is at or below the *low level* and the rest time (R6) is over.

**R16. Attempt.** At the start of an attempt the program outputs `valve open` and changes to `opening`. When the valve confirms that it is open, `opening` changes to `filling`.

**R17. Failed attempts.** An attempt fails

- in `opening`, when the travel limit has passed since `valve open`; the alarm of this failure is `valve_stuck`;
- in `filling`, when the flow has been below the *lowest flow* without a break for the *flow check time*, counted from the change to `filling` at the earliest; the alarm of this failure is `no_flow`.

If the failed attempt was not the last one that the *attempt limit* allows for a filling, the program closes the valve and changes to `waiting`. The next attempt starts when the
*retry wait* has passed since then. If it was the last one, the alarm of this failure is raised.

**R18. Rise check.** In `filling`, a check is due each time the *rise check time* has passed, first counted from the change to `filling` and then from the check before.
If the level is not at least the *least rise* higher than it was at the beginning of that time, the alarm `no_rise` is raised.

**R19. End of a filling.** In `opening`, `filling` and `waiting`, as soon as the level is at or above the target level, the filling ends: the program closes the valve and changes to
`closing`, or straight to `idle` if the valve is confirmed closed. `closing` changes to `idle` as soon as the valve is confirmed closed.

### Operator

**R20. Switch and buttons.** `switch manual` changes to `manual` from every mode except `fault`. A running filling is over with that, and the valve is left as it is: a command that has not been confirmed still
has to be. `switch auto` in `manual` outputs `valve close` unless the valve is confirmed closed, and changes to `idle` or `starting` as in R14. In `fault`, a change of the switch only counts when `fault` is left (R14).
In `manual`, `button open` outputs `valve open` unless that is the last command, and `button close` closes the valve. In every other mode the buttons have no effect.

**R21. Target level.** In every mode, `target` sets the target level. A value below the *lowest target* or above the *highest target* is replaced by that limit. The program outputs `target` with the
target level now in use, also when it has not changed.

### Report

**R22. Report.** In every mode, each time the *report interval* has passed since the start, the program outputs `report` with the level and the volume that has flowed into the tank since the
report before, or since the start. The volume is the sum of flow times time, whatever the mode. After a report it is counted from zero again; a part of a litre that was not shown is dropped.

**R23. Rounding.** Where the program knows a value more finely than the unit of an output, the output is rounded down.

**R24. No effect.** An event to which no requirement gives an effect in the present mode changes nothing and causes no output.

## 4. Settings

The settings are fixed in the program. "Chosen" means that no requirement of the plant gave the value; it was chosen as reasonable for this design and may be changed.
Where the reason gives a relation to another setting, the value follows from that relation.

| Setting | Value | Reason |
|---|---|---|
| travel limit | 20 s | Chosen. The valve needs about 8 s for its way; more than twice that means it is stuck. |
| rest time | 60 s | Three times the travel limit, so that the valve drive cools down. |
| open limit | 4 h | Chosen. The longest filling takes less than 3 h 40 min at the usual inflow of 1.2 cm per minute. |
| level timeout | 90 s | Chosen. The sensor sends every 25 s, so that two measurements may be lost. |
| jump limit | 50 cm | Chosen. The level cannot change that much within the level timeout. |
| overflow level | 380 cm | Chosen. 20 cm below the rim of the tank. |
| low level | 120 cm | Chosen. Below this a filling is worth a movement of the valve. |
| start target | 300 cm | Chosen. Three quarters of the tank. |
| lowest target | 150 cm | 30 cm above the low level, so that a filling is never very short. |
| highest target | 377 cm | The overflow level less what the fastest inflow, 2 cm per minute, adds within the level timeout. The tank then cannot overflow while the sensor is silent. |
| lowest flow | 50 dL/min | Chosen. Less than this is a dripping supply. |
| flow check time | 15 s | Chosen. The supply pipe needs up to 10 s to fill. |
| retry wait | 120 s | Twice the rest time, so that the supply can recover. |
| attempt limit | 3 | Chosen. More attempts only wear the valve. |
| rise check time | 450 s | Five times the level timeout, so that several measurements lie within it. |
| least rise | 2 cm | Chosen. More than the waves on the water, and less than a slow filling adds in this time. |
| report interval | 1 h | Chosen. |
