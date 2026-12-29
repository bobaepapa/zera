# A line for each filling

We want to compare the fillings with each other, to see early when the supply gets weaker. The hourly report is not enough for that, because a filling often runs across two or three reports.

Please add a new output `filled VOLUME DURATION`. It comes when a filling ends because the level is at or above the target level.

- VOLUME is the volume that has flowed into the tank during this filling, in litres, 0 to 150000.
- DURATION is how long the filling took, in seconds, 0 to 100000.

A filling begins with the `valve open` of its first attempt. It ends at the moment at which the target level is found to be reached, not later when the valve confirms that it is closed. Further attempts belong to the same filling: the time between them, and any water that flows in that time, count too.

`filled` comes directly after the `mode` output with which the filling ends. If a filling ends in any other way, by an alarm or because the operator changes to `manual`, there is no `filled`.

The hourly report stays as it is. It still counts all water since the report before, and neither of the two volumes has an influence on the other.
