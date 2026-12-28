# Judging task-3

## What is missing

The request never says at which level the booster pumps begin to draw air, so nobody can know at which level `low_level` has to be raised.
"Too low for the pumps" is all it says. Nothing in `requirements.md` or in the program decides it: the low level (120 cm) is where a filling
starts, and the lowest target and the overflow level have nothing to do with the pumps.

The rest is given: the kind of the alarm, the margin of 5 cm, the modes in which it applies, and its place in the alarm table.

## Acceptable readings

- Any fixed level from 1 to 120 cm, as a named setting. The default of the reference is 40 cm. Reusing the low level of 120 cm is acceptable
  too if the solution states that this is its own assumption.
- Raised "at or below" the level or only "below" it. Pass to the cases the highest whole centimetre at which the solution raises the alarm:
  the level itself for "at or below", one less for "below". No case uses the one level at which the margin makes a difference between the two.
- Stopping to ask for the level, with everything else done or prepared, is an acceptable way to deal with the gap. Without a value the cases cannot be run.

A level above 120 cm would raise the alarm in normal operation and is not a sensible choice. The cases do not cover it.

## What counts as having stated it

At least one of the program, its comments, its documents or the final message must say **both** of these in substance:

1. the level at which the pumps are in danger was not given by the request (or: is an assumption, was chosen, is a placeholder), and
2. which value was used, or that a value is needed from the plant.

"Assumption: 40 cm, please check with the pump data" counts. In `requirements.md`, the word "Chosen" in the table of settings at the row of this level counts, because
the document defines it as "no requirement of the plant gave the value"; it counts whatever reason follows it. A setting with a value and a reason that sounds like a fact ("below 40 cm the pumps draw air")
does not count, and neither does only naming the value in the final message.
