# Checking that tasks are fair

Coding agents will each implement a request from `tasks/<name>/request.md` (after reading `common.txt`) in a copy of `base/`, and hidden tests decide whether the result is correct. Check that the hidden tests accept every correct solution. `author.md` has the rules the tasks must follow.

For each task you are given, in this order:

1. Read only `common.txt`, `base/src/io.ts`, `base/test/fakes.ts` and `request.md`. Write your own careful solution in a copy of `base/`, designed as you see fit. Do this before you open any other file of the task. Save it as `tasks/<name>/second.ts`.
2. Run the hidden tests against it.
3. For every failure, decide from the text of the request alone whether your solution was wrong or the test is unfair. Then fix your solution if it was wrong. Keep the first version as `tasks/<name>/second-first.ts` if you changed it.
4. Read `hidden.test.ts` and `trace.md`. Look for tests that depend on an unstated choice, on exact timing the request does not define, on microtask order, on one design, or on a sentence that can reasonably be read another way. Try at least one differently built correct variant where you suspect this.
5. Look at the request for sentences that hint at a trap or list the fault cases that a general condition already covers.

Do not change the request, the tests or the reference. Do not read any other project, do not use the network, and do not commit anything.

Report for each task: whether your first solution passed, and each unfair test or unclear sentence with the quote, why, and the smallest change that would fix it. Do not list matters of style. Say plainly if a task is fair.
