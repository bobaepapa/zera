# Zera

Only AI agents write and edit Zera programs. The main goal, set by the user on 2026-12-28, is that an agent reads and changes a program faster in Zera than in any other language. The time from a request to a verified change comes first. Token cost, compile time and code size come second. A person approves the requirements, the compiler finds what a program depends on and what is missing and shows it, and the agent writes only what the compiler cannot know. No guessing and instant context, where one small query shows what a part does, are supporting goals.

The user resumed work on the language on 2026-12-24, after stage 4 had stopped it. It is now an intermediate language: Zera checks the program and generates C, and clang makes the machine code. New work follows stages L1 to L3 in `docs/language.md`, starting with L1: a new syntax that is translated into the present JSON form of machines (`machine.mts`, example `rtu.zr`). The new syntax and its example `examples/tank.zr` are only a design and do not compile yet. Do not work on code indexing or lookup tools for other languages. The gateway is on hold.

The problem list in `README.md` ("The problems Zera solves") is the fixed reference, in order of priority. Every new rule or feature must name the problem it solves, by number. When one changes how far a problem is solved, update its row. Do not change the problems or their order unless the user asks.

When choosing a rule, first ask what costs an agent time: writing one fact twice, working out effects by thought, reading in several rounds, or waiting for checks. Then ask whether the compiler can find the answer and show it, so that the agent neither writes it nor guesses. Mark a value that no requirement gives with `# chosen: reason`. Machines in the JSON form keep their present rules. Leave out features that exist only for people, such as modules, imports and file layout.

Apply this to every change to the language, compiler or CLI:

- Every new part has an ID that `get` and `edit` accept.
- Every new reference appears in `uses` and `usedBy` of `zera context` (`context.mts`), with a test.
- Every new built-in name, event kind, action or operator is explained in `help.mts`, which the compiler takes its names from.
- If an edit needs information that `context` does not show, improve the query before relying on reading the whole file.

The full rules and current gaps are in the Context section of `docs/design.md`.

Before editing a `.zr` file in the JSON form, run `./zera context file id` on the part, then change it with `set` or `edit`.

Test with `node --test test.mjs analyze.test.mjs zera.test.mjs machine.test.mjs`.
