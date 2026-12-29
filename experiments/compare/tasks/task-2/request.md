# New level sensor

The level sensor in the tank is getting old and we are replacing it. The new one sits in the same place and also sends a measurement every 25 seconds, but it measures more finely: in steps of 1 mm instead of 1 cm.

The event keeps its name. Its value is now in millimetres: `level MM`, a whole number from 0 to 4000, the height of the water above the tank floor. A level of 2 m, which came as `level 200` until now, comes as `level 2000`.

Please change the controller so that it works with the new sensor. It should work with the measurement as it comes, in full millimetres, and not round it to centimetres first. Water at 1503 mm is 3 mm above a height of 150 cm, and the controller should treat it like that.

Only the sensor is replaced. The tank, the valve, the flow meter, the operator panel and the computer that reads our output lines stay as they are. We change the sensor and the program on the same day, so the program does not have to understand the old values any more.
