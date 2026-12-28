# Zera

Only AI agents write and edit Zera programs. The main goal is that an agent can state things explicitly instead of guessing, both when it writes a program and when it changes one later. So nothing important is left unsaid: a person approves the requirements, the agent writes down everything the program depends on, and the compiler rejects a program that leaves any of it out. Instant context, where one small query shows what a part does, is a supporting goal.

The user resumed work on the language on 2026-12-24, after stage 4 had stopped it. It is now an intermediate language: Zera checks the program and generates C, and clang makes the machine code. New work goes into machines (`machine.mts`, example `rtu.zr`). Do not work on code indexing or lookup tools for other languages. The gateway is on hold.

The problem list in `README.md` ("The problems Zera solves") is the fixed reference, in order of priority. Every new rule or feature must name the problem it solves, by number. When one changes how far a problem is solved, update its row. Do not change the problems or their order unless the user asks.

When choosing a rule, first ask what an agent would otherwise have to guess. Then ask what a language could require if no person had to write or read the code. Leave out features that exist only for people, such as modules, imports and file layout.

Apply this to every change to the language, compiler or CLI:

- Every new part has an ID that `get` and `edit` accept.
- Every new reference appears in `uses` and `usedBy` of `zera context` (`context.mts`), with a test.
- Every new built-in name, event kind, action or operator is explained in `help.mts`, which the compiler takes its names from.
- If an edit needs information that `context` does not show, improve the query before relying on reading the whole file.

The full rules and current gaps are in the Context section of `docs/design.md`.

Before editing a `.zr` file, run `./zera context file id` on the part, then change it with `set` or `edit`.

Test with `node --test test.mjs analyze.test.mjs zera.test.mjs machine.test.mjs`.
