# Level sensor with a battery

The cable to the level sensor keeps breaking, because it runs across the yard where the lorries turn. We are replacing the sensor with one that has a battery and sends its measurements by radio.

It measures the same thing in the same place, in whole centimetres, and the `level` event stays as it is. The difference is how often it sends. To save its battery it sends a measurement every 3 minutes, and no longer every 25 seconds.

With the present level timeout of 90 seconds the controller would stop with `no_level` all the time. Please change the level timeout to 10 minutes. Two measurements in a row may then get lost, as today. Radio in the yard is not perfect, so we do need that.

The valve, the flow meter and the leak detector keep their cables, and nothing changes for them. The operators know that it will take longer until they hear about a broken level sensor, and they agree with that.

The sensor is delivered next week. Please bring the program, its tests and `requirements.md` up to date before that.
