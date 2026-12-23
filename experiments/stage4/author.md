# Writing tasks for a coding experiment

Coding agents will each receive one written request and implement it from scratch in a fresh copy of the project in `base/` (TypeScript 7, Node 24, node:test, no packages). Hidden tests then decide whether the result is correct. You write the requests, a correct solution and the hidden tests. Read `common.txt` (shown to the agent before every request), `base/src/io.ts` and `base/test/fakes.ts` first. Do not change those files.

The parts belong to a gateway that runs unattended for months, so the tasks should be realistic and difficult: the behaviour under faults, unusual timing and overload matters as much as the normal case. They must also be fair.

For each task create `tasks/<name>/`:

- `request.md`: what to build, 150 to 450 words, in plain English. Give the file to create (`src/<name>.ts`), the exact exported names and TypeScript signatures, and every constant, format and order the tests rely on. The code gets `Clock`, `Connection` or `Connect` passed in where it needs them.
- `reference.ts`: a correct solution, copied to `src/<name>.ts`.
- `hidden.test.ts`: copied to `test/hidden.test.ts`. It imports from `../src/<name>.ts` and `./fakes.ts`. 8 to 16 tests with descriptive names. Each finishes in well under a second, using the fake clock and no real waiting. Set `{ timeout: 5000 }` on each test so that a promise that never settles fails instead of hanging.
- `trace.md`: one line for each hidden test, quoting the sentence in `request.md` that it checks.
- `wrong/*.ts`: 3 to 5 plausible but wrong solutions, each with one mistake a competent programmer could make. The hidden tests must reject every one.

Rules for fairness:

- State required behaviour as general conditions that a careful engineer can apply, such as "every call settles" or "memory use has a fixed upper limit". Do not list the fault cases that follow from them, do not hint at traps, and do not say what the tests try. The same goes for file and identifier names.
- Every hidden test must follow from a sentence in the request, or from the documentation in `io.ts`. If two reasonable readings of a request give different results, make the request clearer or drop the test. Never test an unstated choice, such as an error message, the order of unrelated events, the number of internal timers while work is in progress, or a private detail.
- If a value matters to a test (a time limit, a size, a retry count, what happens when something is full), the request must give the value or the rule, stated once as normal behaviour. Do not add a reminder about it.
- Leave a margin around time limits: do not test the exact millisecond at which something happens unless the request defines it.
- Tests must accept any correct design, including one that uses more microtasks, async functions or classes than yours. Use `settle()` and `clock.advance()` generously.
- Devices, data and message formats are virtual. Use only generic public protocols, and no real vendor, customer or product names.

Check your work: for every task, in a temporary copy of `base/`, the type check and all tests must pass with the reference, and the hidden tests must fail with each wrong solution. Write a script `check-<first task name>.mjs` next to this file that does this for your tasks in parallel, using `cp -cR` for the copies and deleting only the copies it made. Leave it in place.

Work only in this directory. Do not look at other projects or at tasks that you were not given, and do not use the network. Do not commit anything.

Report in under 200 words: the tasks, number of tests and wrong solutions for each, the result of the check, and anything ambiguous you noticed.
