# Warning for a nearly empty tank

The booster pumps behind the tank draw air when there is too little water in it. Twice this year the supply failed at night, the tank ran down, and nobody noticed before the pumps were damaged. We want the controller to warn us in time.

Please add an alarm `low_level`. It is a warning, so it changes neither the valve nor the mode; the operator decides whether the pumps have to be stopped. It is raised when an accepted measurement shows that the level has become too low for the pumps. This applies in every mode, also in `manual`, in `fault`, and when the first measurement after the start is already too low.

The water in the tank moves a little, so the cause of the alarm is only gone when a measurement has been accepted that is at least 5 cm above the level at which the alarm is raised. As with the other alarms, `ack` switches it off after that and not before.

In the alarm table, `low_level` comes last, after `level_jump`.
