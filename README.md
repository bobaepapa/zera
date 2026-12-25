# Zera

**A programming language in which AI agents state things explicitly instead of guessing.**
(AI 에이전트가 추측하지 않고 명시할 수 있게 하는 프로그래밍 언어)

[![Linux](https://github.com/bobaepapa/zera/actions/workflows/linux.yml/badge.svg)](https://github.com/bobaepapa/zera/actions/workflows/linux.yml) · Alpha · [MIT](LICENSE)

A Zera program is a typed graph stored as JSON. An agent looks up any part by ID together with the definitions it uses, changes it, and gets the edit checked before the file is saved. The same program compiles to a native binary.

> **Zera is now an intermediate language.** It checks a program far more strictly than a person would put up with, then generates C for clang. [Machines](#machines) are the first program form built this way. In a [first trial](docs/progress.md#machine-trials--머신-시험), an agent learned it from the built-in help and wrote a correct program at a cost close to TypeScript. Whether it prevents mistakes that agents make is not yet known. An [earlier test](docs/progress.md#new-goal-and-stages--새-목표와-단계) found no mistakes for a stricter language to prevent in small, fully specified parts.

## Background

In 2016, AlphaGo beat Lee Sedol, one of the greatest Go players in the world. It had learned from human games, and people could still study and debate its moves. In 2017 came AlphaGo Zero, trained only by playing against itself, with no human games at all. It beat the version that had defeated Lee **100 to 0**. Its play was far beyond human strength, and its moves were often hard for people to explain.

Programming languages today are like the first AlphaGo: built on human experience. They evolved to be convenient for people and to prevent human mistakes. Zera started from the expectation that a different kind of language is coming: **one made only for AI agents.**

## Why Zera

Existing languages evolved for people. Portability, protection from human mistakes and reuse save human effort, often at some cost in productivity or performance. They also let people leave out what is tedious to write, such as how long each wait may last or how large each queue may grow. For an agent, writing it down is a small burden. **Zera asks how much a language can require when no person has to write it.**

The first version of Zera had a different aim: giving agents the context for a change at once. That is what the rest of this section and the current compiler are about.

| When people write code | When agents write code |
|---|---|
| Context is learned once and remembered | Context is rebuilt in every new session |
| Typing and remembering syntax is expensive | Reading and writing tokens is expensive |
| One portable implementation saves effort | Generating one per target may be cheap |
| Errors are explained in prose | Errors should name the exact node to fix |

Existing languages store a program as text files laid out for human readers. That can cost an agent at every step of a change:

- **Building context.** One function rarely explains itself. To change it safely, an agent follows imports to types, helpers and configuration, then looks for callers, often opening many files to use a few lines from each. The links between them are names in text, so the agent has to work out what each name refers to. Much of this is repeated in a new session, and everything read takes up limited context.
- **Finding the exact spot.** Search returns matching text, not meaning. The same name can appear in comments, tests and unrelated code, and the agent reads around each match to rule it out.
- **Making the edit.** Common edit tools match exact text or line numbers. A small change means repeating nearby code, and the edit can fail if the text has shifted or appears twice.
- **Checking the result.** The edit is usually saved first and checked later by a separate compiler or test run. One mistake can produce many errors, and each retry adds more output to read.

Language servers and structured edit tools reduce some of these costs, but the source is still text. Zera makes the typed graph itself the source: every part has an ID, an agent can read one node at a time, and a rejected edit never reaches the file. One command returns a node, the definitions it uses and the IDs that use it, so the agent does not have to open files and trace names to learn what a change affects.

Zera tests whether a language designed for the right-hand column is actually better. **That is still an open question**, and the roadmap is built to answer it early.

## Goals

**The main goal is that an agent can state everything explicitly, so that no one has to guess**, neither the agent that writes a program nor the one that changes it later. Fewer bugs and less repeated analysis should follow, and both have to be measured.

**A person approves only the requirements. The agent writes down everything the program depends on, and the compiler rejects a program that leaves any of it out.** That includes the longest wait and what follows it, how each failure is handled, the largest size of every queue, and what each event does in each state. The [design](docs/design.md#goals--목표) has the full list and explains what a compiler cannot catch.

The first adoption goal is to replace existing languages with Zera in two areas: **systems programming** and **backend development**.

| Goal | How we measure it |
|---|---|
| **Nothing left to guess** | How often finished programs still fail tests written independently |
| Instant context | Tokens and lookups needed before the first correct edit, including documentation |
| Cheaper edits | Tokens, retries and time to finish one verified change |
| Cheaper fixes | Whether an error gives the location and, where possible, a failing input |
| Fast programs | Run time and peak memory on the real target |
| Same behavior everywhere | One set of checks, run on every target |

The aim is practical: replace existing languages early, one real workload at a time. Zera starts with a single workload, compares it with an existing language, and expands only when the results justify it. The [roadmap](#roadmap) breaks this into milestones, each with a condition for moving on.

## Machines

A machine reacts to events, changes its state and emits outputs. [rtu.zr](rtu.zr) reads a register over Modbus RTU, with a CRC check, a timeout and retries. The compiler refuses a machine unless:

- every mode says what every event does and how long it may wait,
- every number except 0 and 1 has a name, a unit and an origin: a requirement, or an assumption with its reason,
- every requirement has a scenario that shows it,
- every number has a range, and every calculation, array index and assignment is proven to stay inside it,
- examples and scenarios run every case and both sides of every `if`,
- every assignment matters: the compiler removes each one in turn, and some scenario must then fail.

There are no modules, imports or declaration order. All problems are reported at once, each with the ID of its part. The [design](docs/design.md#machines--머신) explains the rules and their limits.

```console
$ ./zera build rtu.zr -o rtu
$ printf '0 request 1 16\n1000\n' | ./rtu
0 send 1 3 0 16 0 1 133 207
200 send 1 3 0 16 0 1 133 207
400 send 1 3 0 16 0 1 133 207
600 failed 1 16 timeout
$ ./zera build rtu.zr -o rtu.c     # C to include in another program
$ ./zera assumptions rtu.zr        # what no requirement says, for a person to approve
{"count":2,"assumptions":[{"id":"settings.replyTimeout","value":200,"unit":"ms","assumed":"no requirement or device manual gives a time; 200 ms was chosen for the example"},...]}
```

## What works today

| Part | Status |
|---|---|
| Editing by ID | Read, add, replace or remove any part of a program, including rules, tables and reports. Several changes can be applied together. Types, references and cycles are checked before saving. If another command is saving the same file, an edit waits for up to 10 seconds. |
| Finding parts | `find` prints the parts that match every given word, such as a name, an event or a value they read or change. More than 20 matches print only IDs. |
| Context by ID | `context` returns one part, the definitions it uses, the rules that run before and after it, the meaning of its built-in names and what a change affects, including across files. |
| Built-in help | `help` explains every built-in name, how to write each part and how to write a list of changes. |
| Machines | Checked, simulated and compiled through C. The native program must repeat every scenario before the build succeeds. |
| CRC-16 program | [crc16.zr](crc16.zr) runs in the interpreter or as a native binary built through LLVM IR. |
| Log analyzer | [analyzer.zr](analyzer.zr) matches Modbus RTU requests with responses and reports errors and latency. |
| Reference | [analyze.mts](analyze.mts) implements the same analyzer in TypeScript. Tests compare the two. |

**Current limits**

- The [edit commands](docs/design.md#edit-commands--수정-명령) cannot rename a part together with its references.
- [`context`](docs/design.md#context--맥락-조회) shows what a part does, but not why it was written that way. Only machines record where their numbers and scenarios come from.
- A program is [one file](docs/design.md#one-program-one-file--프로그램-하나는-파일-하나). Only the `checksum` graph is separate. Two versions of a program cannot be merged by ID yet.
- If two commands `set` the same ID, the later one wins.
- On a small program, one `context` result can be close to the size of the whole file. Larger Zera programs have not been measured.
- [Keyed tables](docs/design.md#keyed-tables--키별-표) hold only u64 values, and their rows cannot be removed before the end of the file.
- The log parser is handwritten C, and the compiler is written in TypeScript.
- Tests use synthetic logs. Field captures and Linux performance have not been measured.

## Quick start

Requires Node.js 26 and clang with C headers and a linker.

```sh
git clone https://github.com/bobaepapa/zera.git && cd zera

# Run, then build a native binary
./zera run crc16.zr 010300000002             # 0x0BC4
./zera build analyzer.zr -o analyzer
./analyzer examples/sample.log               # JSON report

# List IDs, find parts, read one node, edit a copy
./zera get crc16.zr
./zera find analyzer.zr rx malformed         # parts that match both words, as {"count":2,"parts":[...]}
./zera get crc16.zr step.poly                # {"id":"step.poly","type":"u16","instruction":["u16",40961]}
./zera context crc16.zr step.shifted         # the node, what it uses, what uses it and what its names mean
./zera help                                  # every name; add one, such as shr, to explain it
cp crc16.zr demo.zr
./zera set demo.zr main.seed '["u16",0]'
./zera edit demo.zr '[["add","main.zero",["u16",0]],["set","main.result",["fold","input","zero","update"]],["remove","main.seed"]]'

# Test
node --test test.mjs analyze.test.mjs zera.test.mjs machine.test.mjs
```

A rejected edit leaves the file unchanged and exits with code 2:

```console
$ ./zera set demo.zr step.feedback '["xor","odd","poly"]'
{"error":"step.feedback: odd must be u16"}
```

## How it works

```text
crc16.zr ───── check ──┬── interpreter
                       └── LLVM IR ──┐
                                     ├── clang ── native binary
analyzer.zr ── check ───── C rules ──┤
watch.h (log parser and runtime) ────┤
rtu.zr ─────── check ───── C ────────┘
```

## Roadmap

**Work on the language resumed on 2026-12-24** with [machines](#machines). The gateway in stages 7 and 8 is on hold. The next step is to compare agents writing the same event-driven programs as machines and in TypeScript.

Each stage has an exit condition. The next stage starts only when it is met.

**Stage 4 ended the test of the new goal.** Agents wrote eight difficult gateway parts in TypeScript, and [all 32 runs were correct](docs/progress.md#new-goal-and-stages--새-목표와-단계). By the [limits set in advance](docs/design.md#test-plan--시험-계획), stages 5 and 6 are not run and work on Zera stopped until 2026-12-24.

| Stage | Build | Done when |
|---|---|---|
| **0. Alpha** ✅ | Graph checks, interpreter, native build, log analyzer | Native and TypeScript analyzers agree on the test suite |
| **1. Editable language** ✅ | Keyed tables, and adding, removing and editing every part of a program by ID | Per-device statistics can be added to `analyzer.zr` with the edit commands alone, with no compiler or runtime change |
| **2. Complete context** ✅ | A wider `context` and a `help` command ([design](docs/design.md#context--맥락-조회)) | An agent in a new session makes three changes chosen in advance correctly, using only `zera` commands and without reading `.zr` files, documentation or compiler and runtime source |
| **3. Context experiment** ✅ limit not met | [`find`](docs/design.md#find--부분-찾기) ✅, then the same changes to a TypeScript backend by agents with and without a lookup tool like `find` and `context` | Results are published, including failures, and the [limits set in advance](docs/progress.md#stage-3-experiment--3단계-실험) decide whether to continue, redesign or stop |
| **4. Find the mistakes** ✅ none found | Eight difficult gateway parts, written in TypeScript by agents | We know how often they fail, and whether the cause is something left out |
| **5. Strict TypeScript** (not run) | The same kind of work with ordinary TypeScript, a checklist, and rules that reject incomplete code | We know whether strict rules in an existing language are enough |
| **6. What only a language can do** (not run) | A list of the failures that are left, and what would prevent each one | Work on Zera resumes only if at least half need something existing languages cannot enforce in practice |
| **7. Linux gateway client** | Reads virtual devices over Modbus RTU and TCP and sends their values unchanged through MQTT over TLS | Every value arrives unchanged, the client recovers from lost connections, and memory stays bounded in a long run |
| **8. Gateway server** | Registers clients, then receives, stores and returns their values | Stored values match what the clients sent, including after reconnects and overload |

**The gateway is the first real program.** It needs byte-level protocol code, timers, device state, TLS and a server, so it covers both systems and backend work. The devices and their data are virtual, and the message format is our own. It is written in TypeScript, and we record the mistakes agents make while building it. An existing library handles TLS. Running the client on a microcontroller such as the ESP32 is a later option.

**A new language feature also keeps context cheap.** It is finished only when its parts have IDs, `context` reports their references, and tests cover both. The [context rules](docs/design.md#context--맥락-조회) give the details.

### Stages 1 to 3, step by step

1. **Add keyed tables.** ✅ Let a program store and report values by a key such as channel and device address.
2. **Complete the edit commands.** ✅ Support adding, removing and editing every part of a program by ID, including rules, state, totals, tables and reports.
3. **Complete `context`.** ✅ Show rule order, indirect references, references between files and the meaning of built-in names. Add `zera help` for the vocabulary and the format of each part.
4. **Check it in a new session.** ✅ Three changes chosen before the work started were all made correctly, but each session read every rule and more text than the program holds. They also read the sample log outside `zera`, which the test rule did not allow. The [results](docs/progress.md#stage-2-results--2단계-결과) give the details.
5. **Find parts without an ID.** ✅ In stage 2, every session read the whole `rules` section because no command could find the parts it needed. `find` prints only the parts that match every word. A program stays [one file](docs/design.md#one-program-one-file--프로그램-하나는-파일-하나).
6. **Test the idea on a large codebase first.** Zera can only build `watch` log analyzers today, so a larger one would say little about backend or systems work. Instead, agents change an existing TypeScript gateway, [zigbee2mqtt](https://github.com/Koenkk/zigbee2mqtt), with ordinary tools and with an added lookup tool. If lookup does not help there, the main goal of Zera needs another look. If it does, the next question is what a language adds that a tool cannot.
7. **Write the experiment down first.** The [conditions, measurements and limits](docs/progress.md#stage-3-experiment--3단계-실험) are fixed before the first run. Someone who has not seen the lookup tool writes the changes and hidden tests.
8. **Run it fairly.** Use the same model, budget and starting commit, a fresh session for each run and an alternating order.
9. **Decide.** Publish every result and follow the limits. In the first 48 runs every change was correct, and lookup lowered the cost by about 15%. That is less than the 30% needed to go on, so the lookup was improved and [tested once more](docs/progress.md#stage-3-repeat--3단계-재시험) with new changes. It then [saved about 23%](docs/progress.md#stage-3-repeat-results--3단계-재시험-결과), still less than 30%, and again every change was correct with ordinary tools too. The rule for that result was to stop adding to the language and review its goal, which led to the new one.

## Learn more

- [Design](docs/design.md): motivation, graph format, instructions and native compilation
- [Alpha review guide](docs/progress.md): how to reproduce the alpha results and review the plan
- [Log analyzer](docs/analyzer.md): exact behavior, acceptance criteria and benchmark method
- [check.mts](check.mts): an earlier experiment that checks whether a forbidden state is reachable. Run it with `node check.mts examples/frame.json examples/crc-rule.json`.
