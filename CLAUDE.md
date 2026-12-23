# Zera

Only AI agents write and edit Zera programs. The main goal is that nothing important is left unsaid: a person approves the requirements, the agent writes down everything the program depends on, and the compiler rejects a program that leaves any of it out. Instant context, where one small query shows what a part does, is a supporting goal.

Work on the language has stopped: in stage 4 all 32 runs were correct, so there was nothing for a stricter language to prevent. Do not extend the language, compiler or CLI unless the user decides to resume. Fixing bugs is fine. The gateway (stages 7 and 8) is built in TypeScript.

Apply this to every change to the language, compiler or CLI:

- Every new part has an ID that `get` and `edit` accept.
- Every new reference appears in `uses` and `usedBy` of `zera context` (`context.mts`), with a test.
- Every new built-in name, event kind, action or operator is explained in `help.mts`, which the compiler takes its names from.
- If an edit needs information that `context` does not show, improve the query before relying on reading the whole file.

The full rules and current gaps are in the Context section of `docs/design.md`.

Before editing a `.zr` file, run `./zera context file id` on the part, then change it with `set` or `edit`.

Test with `node --test test.mjs analyze.test.mjs zera.test.mjs`.
