# Thermal contact on the valve drive

The valve drive now has a thermal contact, and the controller has to use it.

There is a new event `drive STATE`, with STATE `hot` or `normal`. The contact sends it when it changes. At the start of the program the drive is `normal`.

`drive hot` raises a new alarm `drive_hot`. It is a stopping alarm, and its cause is gone when `drive normal` has come. In the alarm table it comes directly after `leak`.

The reason is what happened last summer. The supply was weak, the controller tried again and again, and the drive got hotter with every movement until its motor burnt out. So when the drive gets hot in `opening` or `filling`, the filling has to stop, and in `waiting` there must be no further attempt. The controller must not go on by itself when the drive has cooled down. Somebody has to look at it and acknowledge the alarm first; after that it goes on as after any other stopping alarm.
