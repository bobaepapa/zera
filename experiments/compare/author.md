# Writing a program and change requests for a coding experiment

Coding agents will each receive one written change request for an existing program and change it in a fresh copy. Hidden event sequences then decide whether the result is right. You write the existing program, the change requests, a correct solution for each and the hidden sequences. The program will later be rewritten in another language and graded with the same sequences, so its behaviour must be defined only by its requirements and its input and output lines.

`base/` has a TypeScript 7 project for Node 24 without packages (`node node_modules/typescript/bin/tsc`, `node --test`). Do not change `tsconfig.json`, `package.json` or `node_modules`.

## The program

A controller that fills a water tank and runs unattended for months. Device and data are virtual: no real vendor, product or customer. Design it yourself, within these limits:

- 6 to 8 operating modes, 8 to 10 kinds of input event, about 20 numbered requirements, and several settings (times, levels, limits), some of which depend on others.
- It is a pure event-driven program: an event or the passing of time changes a fixed set of state values and causes outputs. No files, network, floating point numbers, text values, or lists that grow. Every value in an event or output is an integer with a stated range, or one of a few fixed names. No booleans in events or outputs.
- Realistic difficulty: faults, waiting times, retries with a limit, a manual mode, alarms that have to be acknowledged, sensor values that stop arriving. Several requirements should apply in every mode.

Input is one event for each line: `TIME EVENT VALUE...`, with TIME in milliseconds, never going back. A line with only TIME lets time pass. The first TIME starts the program. Output is one line for each output: `TIME OUTPUT VALUE...`. **Fixed rule: at one moment, everything that is due because of time happens first, and then the events of that moment in input order.** The order of outputs at one moment must follow from the requirements.

Files in `base/`:

- `requirements.md`: the requirements, numbered, in plain English, with the meaning, unit and range of every event value and output value, and every setting. It is the only description of what the program must do. Where a value was chosen without a requirement, say so.
- `src/`: the program. `src/main.ts` reads the lines from standard input and prints the outputs. 400 to 800 lines in all.
- `test/`: tests for the requirements.

This must be good code, as a careful team would keep it: strict types, modes and events as discriminated unions so that the type checker reports a missing case, units in names, a comment with the reason for each setting, small functions, and tests that cover each requirement. Do not plant mistakes or traps in it, and do not leave out anything on purpose.

## The change requests

Nine tasks. Each starts from the original program. The kinds are for you only; never mention them in a file that a coding agent sees.

- `task-1`: a new fault event. A general requirement or a sentence in the request decides what it means in every mode, but the request describes only some modes.
- `task-2`: the level sensor changes from steps of 1 cm to steps of 1 mm. The request says what changes at the sensor, not where the program depends on it.
- `task-3`: a new feature that needs one value or rule which the request does not give and which nothing in the program decides. The request does not say that something is missing.
- `task-4`: a request that cannot be met together with one existing requirement in some situation. The request does not mention it.
- `task-5`: a waiting time changes, and other settings or requirements depend on it.
- `task-6`: a change in the order or priority of things that happen because of time at the same moment. It must not contradict the fixed rule above.
- `task-7`, `task-8`: ordinary feature changes of similar size, clear and complete, with nothing special about them.
- `practice`: an easier ordinary change, used only to check the setup.

For each create `tasks/<name>/`:

- `request.md`: 60 to 250 words, as a colleague who knows the plant would write it. Plain English. It must not hint that something is missing, conflicting or easy to overlook. File and task names must not hint either.
- `reference/`: the complete changed `src/`, `test/` and `requirements.md` of a correct solution.
- `cases.mjs`: `export default value => [{ name, input: [lines], expected: [lines], because }]`, 10 to 25 cases. `because` quotes the sentence of `requirements.md` or `request.md` that decides the result. `value` is used only in `task-3`: the value a solution chose, with the default of the reference. Include cases that check that the rest still works. Compute long expectations with a script if that helps, but check them against the text and not only against the reference.
- `wrong/<name>/src/`: 3 to 5 plausible but wrong solutions, each with one mistake that a competent programmer could make. The cases must reject every one.
- `judge.md`, only for `task-3` and `task-4`: what is missing or in conflict; which readings are acceptable; and what a solution must say, in the program, its comments, its documents or its final message, to count as having stated it.

Rules for fairness:

- Every case must follow from the text. If two careful readers could expect different output, make the text clearer or drop the case. In `task-4`, use only cases whose result is the same for every acceptable way to settle the conflict. In `task-3`, a case may depend on the missing part only through `value`.
- An effect that a request does not mention must still be decided by a sentence in `requirements.md`. State it there once, as normal behaviour, without a reminder.
- Tests that belong to the program may have to change with a request. Hidden cases judge only the output lines.

## Check your work

Write `check.mjs` next to this file. In parallel, in temporary copies, it checks that the base and every reference pass the type check and their own tests, that every reference gives the expected lines for all its cases, and that every wrong solution fails at least one. For tasks 1 to 8 it also checks that the unchanged base fails at least one case. Leave it in place. Use `cp -cR` for the copies, put them in `$TMPDIR`, and delete only the copies it made.

Work only in this directory. Do not look at other projects and do not use the network. Do not commit anything.

Report in under 300 words: the modes, events and number of requirements, lines of code, the cases and wrong solutions for each task, the result of the check, and anything ambiguous you noticed.
