# Number of valve openings in the report

The valve is the part that wears out first, and we would like to know how often it is used. Please add a third value to the hourly report, after the volume: `report LEVEL VOLUME OPENINGS`.

OPENINGS is the number of `valve open` outputs since the report before, or since the start for the first report. It is a whole number from 0 to 61. Every `valve open` counts, whether the controller gives it by itself or because of a button, and in every mode. An opening also counts if the valve never confirms it. After each report the program counts from zero again.

LEVEL and VOLUME stay as they are, and so does everything else.
