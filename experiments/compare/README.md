# Comparison trial: tasks and scripts

The plan is in [docs/design.md](../../docs/design.md#comparison-with-typescript--typescript와-비교). `SHA256SUMS` was committed before the first counted run.

- `base/`: the original program. `tasks/*/request.md` is what a session receives after `common.txt`.
- `tasks/*/cases.mjs`: hidden event sequences. `reference.patch` is a correct solution, and `wrong/*.patch` are solutions the cases must reject.
- `judge.md`, `tasks/*/judge.md`: how a run is judged.
- `author.md`, `review.md`: the briefs of the agents that wrote and checked the tasks.

To repeat it, copy this folder outside the repository, run `npm install --no-save typescript@7.1.2 @types/node@24` in `base/`, then `node unpack.mjs`, `node check.mjs` and `node queue.mjs`. The sandbox in `run.mjs` needs macOS. It hides the folders beside the copy and two levels up, so put the copy in a folder of its own.
