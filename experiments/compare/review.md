# Checking that change requests are graded fairly

Coding agents will each receive one change request for the program in `base/` and change it in a copy. Hidden event sequences then decide from the output lines whether the result is right. Check that these sequences accept every correct solution. You get four tasks: TASKS.

First, for all four tasks:

1. Read only `base/` and `tasks/<name>/request.md`. Do not open anything in `sealed/` yet.
2. Make your own careful solution for each task, starting from a fresh copy of `base/`, in `solutions/<name>/`. Bring the program, its tests and `requirements.md` up to date. Nobody can answer questions. If something is unclear, decide it as a careful engineer would, and write in `solutions/<name>/message.md` the final message you would give to the person who asked.
3. Copy the finished solutions to `first/` and do not change that copy any more.

Then open `sealed/`. It has for each task the cases (`cases.mjs`, `export default value => [{ name, input, expected, because }]`), a reference solution, wrong solutions and, for some, `judge.md`. A program is run as `node src/main.ts` with the input lines on standard input.

4. Run the cases against your solutions. For `task-3`, pass the value your solution chose, as `judge.md` describes.
5. For every failure, decide from the text of `requirements.md` and `request.md` alone whether your solution was wrong or the case is unfair.
6. Read all cases. Look for expectations that the text does not decide, that contradict the text, or that a careful reader could understand in another way. Check that numbers in the text fit together.
7. Read the requests for sentences that hint at something missing, conflicting or easy to overlook.
8. If there is a `judge.md`: would two people judging by it reach the same verdict? Try it on your own solution and message.

Do not change anything in `base/`, `tasks/` or `sealed/`. Work only in this directory, do not look at other projects, do not use the network, and do not commit anything. Run independent checks at the same time, and use `cp -cR` for copies.

Report in under 400 words. For each task: whether your first solution passed every case; each unfair case or unclear sentence with the quote, why, and the smallest change that would fix it; and for `judge.md` your verdict on your own solution. Do not list matters of style. Say plainly if a task is fair.
