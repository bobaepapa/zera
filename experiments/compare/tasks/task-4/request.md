# Flush button

After work on the supply pipe the operators have to flush it. Today they do that with the two valve buttons and a stopwatch. They now get a flush button beside the tank.

There is a new event `flush`, without a value: the button has been pressed. It works only in `manual`; in every other mode it has no effect.

When the last command to the valve is `valve close`, a press opens the valve at the very moment of the press. The operator stands beside the pipe and has to see at every press that the button works. The flush ends by itself: 30 seconds after its `valve open` the program closes the valve. When the last command is already `valve open`, a press has no effect, and a flush that is running is not made longer.

`button close` ends a flush early, and so does everything that leaves `manual`. After that, nothing more happens at the end of the 30 seconds. `button open` during a flush has no effect, because the valve has already been told to open. All alarms work during a flush as they do otherwise.

In the order of things that are due at the same moment, the end of a flush comes directly after the open limit.
