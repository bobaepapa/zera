# Finding the cause of a failed run

You get the request, the code a session wrote, the hidden tests and the failed test names. Work out why each failed test fails by reading the code and, where needed, running it in a copy. Then give the run one main cause.

Use the first group that fits the defect behind the largest number of failed tests. If two defects tie, use the one that appears first in the code.

1. **left out**: the code has no handling at all for one of these, and the request or `io.ts` calls for it:
   - how long a wait may last, or what follows it
   - what happens when an operation fails
   - the largest size of a queue, buffer or table, or what happens when it is full
   - what an event does in one of the states in which it can arrive
   - the unit or valid range of a number from outside
   - closing or clearing a connection, timer or other resource on some path
2. **wrong value or condition**: the case is handled, but with a wrong number, comparison, order or calculation.
3. **misread requirement**: the code does something consistent and deliberate that differs from what the request says.
4. **other**: anything else, including type errors, a missing file, and a run that reached its limit.

Handling that exists but is wrong is never "left out". An event that a general handler catches by accident, with a wrong result, is "left out" only if nothing in the code shows that this case was considered.

If a hidden test is itself wrong or unfair, because a correct reading of the request allows the behaviour, say so and quote the sentence. Do not force it into a group.

For each run report: the group, the defect in one or two sentences with file and line, the failed tests it explains, any second defect with its group, and how sure you are (high, medium, low).
