# Order of things that are due at the same moment

Last week a filling stood still, and the level sensor failed at the same moment. The controller only showed `no_level`, so we changed the sensor and lost two hours before somebody looked at the supply. In such a case we want to see first what is wrong with the filling.

Please change the order in which things happen that are due because of time at the same moment. The new order is:

1. report
2. rise check
3. open limit
4. flow check
5. level timeout
6. travel limit
7. end of the retry wait
8. start of a filling that had to wait for the end of the rest time

The report now comes first because the morning shift reads it as the state at the end of the hour, before anything new has happened.

Everything else about this rule stays as it is. Each of these things still acts on the state that the ones before it have left, and does not happen if its condition no longer holds then. The events of that moment still come after all of them.
