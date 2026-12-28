# Pause for the automatic filling

When the fire brigade tests the hydrants next door, the pressure in the supply is low for an hour or two. We then do not want the controller to start a filling. Today somebody has to turn the switch to `manual` and must remember to turn it back.

Please add an event `pause MINUTES`, a whole number from 0 to 240. It starts a pause of that length, counted from the moment of the event.

- During a pause the controller does not open the valve by itself. A first attempt or a further attempt that would start during the pause waits, in `idle` or `waiting`, and starts at the moment the pause is over if its other conditions hold then.
- A running attempt goes on to its end.
- Each `pause` replaces the one before it, whether the new one ends earlier or later. `pause 0` ends the pause at once; an attempt that only waited for the pause starts at that moment.
- `pause` works in every mode, and the pause runs on when the mode changes. In `manual`, the buttons work as usual during a pause.
- The rest time and the retry wait run on during a pause as usual.

There is no output for the pause itself. In the order of things that are due at the same moment, an attempt that has waited for a pause has the same place as without a pause.
