# Speed test: rehearsals

The plan is in [docs/design.md](../../docs/design.md#speed-test--속도-시험). The two rehearsals use the tank controller and the hidden cases of the [comparison trial](../compare), and do not count for L3.

- `common.txt`, with `zera.txt`, `typescript.txt` or `python.txt` in it, is what a session receives before the request.
- `run.mjs` runs one session and grades it, `queue.mjs N OTHER` runs all 16 against another language, and `grade.mjs` grades a project.

To repeat it, copy this folder outside the repository, into a folder of its own two levels deep. Add `compare/` (prepared as its README says), `tank.zr` from `examples/`, and `zera/` with the files `zera`, `*.mts`, `machine.h`, `watch.h` and `native.c` of the repository. Then run `node queue.mjs`. The sandbox in `run.mjs` needs macOS.
