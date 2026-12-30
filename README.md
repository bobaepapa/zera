# Zera

**A programming language that aims to let AI agents read and change programs faster than any other.**
(AI 에이전트가 어떤 언어보다 빠르게 읽고 구현하는 것을 목표로 하는 프로그래밍 언어)

[![Linux](https://github.com/bobaepapa/zera/actions/workflows/linux.yml/badge.svg)](https://github.com/bobaepapa/zera/actions/workflows/linux.yml) · Alpha · [MIT](LICENSE)

An agent looks up any part of a Zera program by ID together with the definitions it uses, changes it, and gets the edit checked before the file is saved. The same program compiles to a native binary. There are two forms: a [new syntax](docs/language.md) close to Python, and the older one, a typed graph stored as JSON.

> **The goal changed on 2026-12-28.** Speed now comes first, and a [new syntax](docs/language.md) is made for it. Its compiler works since stage L1, and since L2 an edit also shows what it changes in behavior. Whether it makes agents faster is not measured yet.
>
> **Zera is now an intermediate language.** It checks a program far more strictly than a person would put up with, then generates C for clang. [Machines](#machines) are the first program form built this way. In a [first trial](docs/progress.md#machine-trials--머신-시험), an agent learned it from the built-in help and wrote a correct program at a cost close to TypeScript. Whether it prevents mistakes that agents make is not yet known. An [earlier test](docs/progress.md#new-goal-and-stages--새-목표와-단계) found no mistakes for a stricter language to prevent in small, fully specified parts.

## Background

In 2016, AlphaGo beat Lee Sedol, one of the greatest Go players in the world. It had learned from human games, and people could still study and debate its moves. In 2017 came AlphaGo Zero, trained only by playing against itself, with no human games at all. It beat the version that had defeated Lee **100 to 0**. Its play was far beyond human strength, and its moves were often hard for people to explain.

Programming languages today are like the first AlphaGo: built on human experience. They evolved to be convenient for people and to prevent human mistakes. Zera started from the expectation that a different kind of language is coming: **one made only for AI agents.**

## The problems Zera solves · Zera가 해결하려는 문제

Existing languages evolved for people. This is what makes them hard for an agent, most important first. **This list is the fixed reference of the project.** Plans, program forms and features may change, but each must solve a problem on this list. The user added group 0 at the top on 2026-12-28, together with the new goal. The order is our judgment, not a measurement: speed comes first, and in groups 1 to 4 a mistake that nobody notices comes before one that costs a retry.

기존 언어는 사람에게 맞춰 발전했다. 아래는 그 때문에 에이전트가 겪는 문제를 중요한 순서로 정리한 것이다. **이 목록은 프로젝트의 변하지 않는 기준이다.** 계획, 프로그램 형식, 기능은 바뀔 수 있지만 모두 이 목록의 문제를 풀어야 한다. 2026-12-28에 사용자가 목표를 바꾸면서 맨 위에 0번 묶음을 추가했다. 순서는 측정한 결과가 아니라 판단이다. 속도를 가장 앞에 두었고, 1번부터 4번 묶음에서는 아무도 알아차리지 못하는 실수를 다시 하면 되는 실수보다 앞에 두었다.

| | Problem / 문제 | What happens to an agent / 에이전트가 겪는 일 | Zera today / 지금 Zera |
|---|---|---|---|
| | **0. It is slow / 느리다** | | |
| 0.1 | The same content is written several times<br>같은 내용을 여러 번 쓴다 | Writes one fact in the code, the tests and the documents<br>한 가지 사실을 코드, 테스트, 문서에 각각 쓴다 | 🔶 In the new syntax, dependent values follow by themselves and a rule for all modes is written once. An edit shows what changed in behavior, so fewer tests need writing. Whether agents write fewer is not measured<br>새 문법에서는 의존하는 값이 저절로 따라 바뀌고, 모든 모드의 규칙을 한 번만 쓴다. 수정하면 달라진 동작을 보여 주므로 직접 쓸 테스트가 줄어든다. 에이전트가 실제로 덜 쓰는지는 측정하지 않았다 |
| 0.2 | Effects are worked out by thought<br>영향을 생각으로 추론한다 | Follows timers, order and dependent values in its head before each edit<br>고치기 전에 타이머, 순서, 의존하는 값을 머릿속으로 따라간다 | 🔶 In the new syntax, the compiler makes the timers, and an edit lists the parts it affects and shows situations in which the program now does something else. It does not find every one<br>새 문법에서는 컴파일러가 타이머를 만들고, 수정하면 영향받는 부분과 동작이 달라지는 상황을 보여 준다. 모든 상황을 찾지는 못한다 |
| 0.3 | Reading takes several rounds<br>여러 번 나눠 읽는다 | Searches, reads, and searches again before the first edit<br>첫 수정 전에 찾고 읽는 일을 되풀이한다 | 🔶 `context` shows one or more parts with what they use in one answer. The agent still has to know which parts to ask for<br>`context`가 부분 하나나 여러 개를 그것이 쓰는 것과 함께 한 번에 보여 준다. 어떤 부분을 볼지는 에이전트가 정해야 한다 |
| 0.4 | It waits for checks<br>검사를 기다린다 | Runs type checks and tests one after another, and again after each fix<br>타입 검사와 테스트를 차례로 실행하고, 고칠 때마다 다시 실행한다 | 🔶 One `edit` checks the program and runs its examples before saving, and compares the behavior after it. Separate tests are still needed for what it does not reach<br>`edit` 한 번으로 저장하기 전에 프로그램을 검사하고 `example`을 실행하며, 저장한 뒤에는 동작을 비교한다. 비교가 닿지 못한 곳에는 별도의 테스트가 필요하다 |
| 0.5 | Work is done only in sequence<br>차례로만 작업한다 | Cannot tell which parts several agents could change at once<br>여러 에이전트가 동시에 고쳐도 되는 부분을 알 수 없다 | ❌ Design only<br>설계만 있다 |
| | **1. It has to guess / 추측해야 한다** | | |
| 1.1 | Reasons are not written down<br>값과 결정의 이유가 없다 | Cannot tell whether `timeout = 200` was required or made up<br>`timeout = 200`이 요구 조건인지 임의로 정한 값인지 모른다 | ✅ Every number except 0 and 1 has an origin<br>0과 1을 뺀 모든 숫자에 출처를 적는다 |
| 1.2 | Missing cases are not reported<br>빠뜨린 처리를 알려 주지 않는다 | An event, timeout or failure nobody handled still compiles<br>이벤트, timeout, 실패 처리가 빠져도 컴파일된다 | ✅ Every mode handles every event and has a longest wait<br>모드마다 모든 이벤트와 최대 대기 시간을 적는다 |
| 1.3 | Units, limits and conditions of use are not in the declaration<br>단위, 범위, 사용 조건이 선언에 없다 | Reads the whole implementation, or mixes 0.1 V with 1 V<br>구현까지 읽거나 0.1 V와 1 V를 혼동한다 | 🔶 Ranges are proven and units are compared. Whether a scale is right is not checked, and conditions of use are not covered<br>범위는 증명하고 단위는 비교한다. 환산 값이 맞는지는 확인하지 못하고, 사용 조건은 아직 다루지 않는다 |
| 1.4 | Time and order are hidden<br>시간과 실행 순서가 드러나지 않는다 | Late replies and races are hard to see and to repeat<br>늦게 온 응답이나 경쟁 상태를 알아보거나 재현하기 어렵다 | 🔶 Time is an input, but only within one machine<br>시간을 입력으로 다루지만 머신 하나 안에서만 된다 |
| | **2. Things disagree without notice / 모르는 사이에 어긋난다** | | |
| 2.1 | Requirements, code and tests are kept apart<br>요구 조건, 구현, 테스트가 흩어져 있다 | Has to check separately whether they still agree<br>서로 맞는지 따로 확인해야 한다 | 🔶 Kept in one program, and each requirement needs a scenario. Whether the scenario really shows it is not checked<br>한 프로그램에 있고 요구 조건마다 시나리오가 필요하다. 시나리오가 그 조건을 제대로 보여 주는지는 확인하지 못한다 |
| 2.2 | Dependencies are implicit<br>의존 관계가 드러나지 않는다 | Has to work out what a change affects, through globals, pointers and callbacks<br>전역 상태, 포인터, callback을 따라가며 영향 범위를 추론한다 | 🔶 `context` shows them, within one program<br>`context`로 볼 수 있지만 프로그램 하나 안에서만 된다 |
| 2.3 | Errors are allowed silently<br>잘못된 동작을 조용히 허용한다 | Overflow, conversions and uninitialized values give wrong results<br>overflow, 형 변환, 초기화 누락으로 결과가 틀린다 | ✅ Refused by the compiler<br>컴파일러가 거부한다 |
| 2.4 | Passing tests do not show what was not tested<br>테스트를 통과해도 무엇을 확인하지 않았는지 모른다 | Cannot tell whether a change is really correct<br>제대로 고쳤는지 확신할 수 없다 | 🔶 Every case, both sides of every `if` and every assignment are tested, but not every limit<br>모든 case, `if`의 양쪽, 대입을 시험하지만 모든 한계값을 시험하지는 않는다<br>🔶 In the new syntax, an edit names the changed lines that no situation shows<br>새 문법에서는 수정한 줄 가운데 어떤 상황으로도 확인하지 못한 줄을 알려 준다 |
| | **3. It has to read again / 다시 읽어야 한다** | | |
| 3.1 | Code is managed in files<br>코드를 파일 단위로 관리한다 | Opens many files to change one function<br>함수 하나를 고치려고 여러 파일을 읽는다 | ✅ One program without modules, read by part<br>모듈 없는 프로그램 하나를 부분별로 읽는다 |
| 3.2 | Context is limited<br>컨텍스트에 한계가 있다 | Reads the same code again, in every new session<br>이미 읽은 코드를 새 세션마다 다시 읽는다 | 🔶 `find` and `context` return only the related parts. Large programs are not measured<br>`find`와 `context`가 관련된 부분만 보여 준다. 큰 프로그램에서는 측정하지 않았다 |
| 3.3 | Compiler errors need interpretation<br>컴파일 오류를 해석해야 한다 | One cause gives many errors, or a new one after each fix<br>원인 하나에 오류가 여러 개 나거나, 고칠 때마다 새 오류가 나온다 | 🔶 Problems are listed together with their IDs. Some appear only after others are fixed<br>문제를 ID와 함께 한꺼번에 알린다. 일부는 다른 문제를 고친 뒤에 나온다 |
| | **4. The form gets in the way / 표현 방식이 방해된다** | | |
| 4.1 | Source code is text<br>소스 코드가 텍스트다 | Works out syntax and structure again each time<br>문법과 구조를 반복해서 해석한다 | ✅ The program is structured data (JSON)<br>프로그램이 구조화된 데이터(JSON)다<br>🔶 The new syntax is text again, but every part has an ID<br>새 문법은 다시 텍스트지만 부분마다 ID가 있다 |
| 4.2 | Edits match strings<br>문자열을 찾아 수정한다 | Searches for the place and writes nearby code again<br>위치를 찾고 주변 코드를 다시 쓴다 | ✅ Edits name an ID and are checked before saving<br>ID로 수정하고 저장하기 전에 검사한다 |
| 4.3 | Syntax is made for people<br>문법이 사람 중심이다 | Spends tokens on readability<br>가독성을 위한 표현에 토큰을 쓴다 | 🔶 The JSON form is longer because of its strict rules. The new syntax is short and close to one the model knows<br>JSON 형식은 엄격한 규칙 때문에 오히려 길어진다. 새 문법은 짧고 모델이 아는 형태에 가깝다 |

✅ enforced or available · 🔶 partly · ❌ not solved. The marks for group 0 are about the [new syntax](docs/language.md), and those for groups 1 and 2 about [machines](#machines) in JSON. The new syntax does not have all rules of machines. It shows what an edit changes, but [refuses less](docs/language.md#risks-and-limits--위험과-한계). The marks describe what the compiler does, **not a measured benefit**: no trial has yet shown that agents make fewer mistakes with Zera.

✅ 적용됨 · 🔶 일부 · ❌ 미해결. 0번 묶음의 표시는 [새 문법](docs/language.md)이, 1번과 2번 묶음은 JSON 형식의 [머신](#machines)이 기준이다. 새 문법에는 머신의 규칙이 모두 있지는 않다. 수정으로 달라진 동작을 보여 주지만 [거부하는 것은 더 적다](docs/language.md#risks-and-limits--위험과-한계). 표시는 컴파일러가 하는 일을 나타낸 것이며 **효과를 측정한 결과가 아니다.** 에이전트의 실수가 실제로 줄었다고 확인한 시험은 아직 없다.

Stricter languages and better tools solve part of this list too. They also have to suit people, who leave out what is tedious to write. An agent can write it down, but writing is where much of its time goes. **Zera asks how much a compiler can find and show, so that the agent writes only what the compiler cannot know.**

## Goals

**The main goal is that an agent reads and changes a program faster in Zera than in any other language.** It answers group 0 of the [problems](#the-problems-zera-solves--zera가-해결하려는-문제) and was set on 2026-12-28. Token cost, compile time and code size come second. In the sessions we measured, most of the time went into producing tokens. In large programs, checks and tests came second. The [language design](docs/language.md) gives the measurements, the new syntax and the limits. No result shows yet that Zera is faster.

**A person approves only the requirements. The compiler finds what a program depends on and what is missing, and shows it. The agent writes only what the compiler cannot know.** If a program does not say how long a wait may last and what follows it, how a failure is handled, how large a queue may grow, or what an event does in some state, the compiler has to find that and show it. The [design](docs/design.md#goals--목표) has the full list and explains what a compiler cannot catch. Machines in the present JSON form still require the agent to write all of this down.

The first adoption goal is to replace existing languages with Zera in two areas: **systems programming** and **backend development**.

| Goal | How we measure it |
|---|---|
| **Fastest to read and change** | Median time from a request to a verified change, compared with the fastest other language, and the share of correct results |
| Nothing left to guess | How often finished programs still fail tests written independently |
| Instant context | Tokens and lookups needed before the first correct edit, including documentation |
| Cheaper edits | Tokens, retries and time to finish one verified change |
| Cheaper fixes | Whether an error gives the location and, where possible, a failing input |
| Fast programs | Run time and peak memory on the real target |
| Same behavior everywhere | One set of checks, run on every target |

The aim is practical: replace existing languages early, one real workload at a time. Zera starts with a single workload, compares it with an existing language, and expands only when the results justify it. The [roadmap](#roadmap) breaks this into milestones, each with a condition for moving on.

## Machines

This section describes the older JSON form. The [new syntax](docs/language.md) also describes programs that react to events, with other rules. Its example is [examples/tank.zr](examples/tank.zr).

A machine reacts to events, changes its state and emits outputs. [rtu.zr](rtu.zr) reads a register over Modbus RTU, with a CRC check, a timeout and retries. The compiler refuses a machine unless:

- every mode says what every event does and how long it may wait,
- every number except 0 and 1 has a name, a unit and an origin: a requirement, an assumption with its reason, or a calculation from other numbers,
- every ignored event and every wait without an end has an origin too,
- every requirement has a scenario that shows it,
- numbers that are added, subtracted, compared or assigned have the same unit, and every change of unit is written in the program,
- every number has a range, and every calculation, array index and assignment is proven to stay inside it,
- examples and scenarios run every case and both sides of every `if`,
- every assignment matters: the compiler removes each one in turn, and some scenario must then fail.

There are no modules, imports or declaration order. Problems are reported together, each with the ID of its part. Some appear only after others are fixed. The [design](docs/design.md#machines--머신) explains the rules and their limits.

```console
$ ./zera build rtu.zr -o rtu
$ printf '0 request 1 16\n1000\n' | ./rtu
0 send 1 3 0 16 0 1 133 207
200 send 1 3 0 16 0 1 133 207
400 send 1 3 0 16 0 1 133 207
600 failed 1 16 timeout
$ ./zera build rtu.zr -o rtu.c     # C to include in another program
$ ./zera assumptions rtu.zr        # what no requirement says, for a person to approve
{"count":3,"assumptions":[{"id":"settings.replyTimeout","value":200,"unit":"ms","assumed":"no requirement or device manual gives a time; 200 ms was chosen for the example"},...]}
```

## What works today

| Part | Status |
|---|---|
| Editing by ID | Read, add, replace or remove any part of a program, including rules, tables and reports. Several changes can be applied together. Types, references and cycles are checked before saving. If another command is saving the same file, an edit waits for up to 10 seconds. |
| Finding parts | `find` prints the parts that match every given word, such as a name, an event or a value they read or change. More than 20 matches print only IDs. |
| Context by ID | `context` returns one part, or in the new syntax several at once, the definitions it uses, the rules that run before and after it, the meaning of its built-in names and what a change affects, including across files. For a machine it includes the range and unit of every value the part uses. |
| Built-in help | `help` explains every built-in name, how to write each part and how to write a list of changes. |
| New syntax | [examples/tank.zr](examples/tank.zr) is checked (names, units, ranges, `unknown`, order), edited by ID, run and compiled through C. An edit changes only the lines of its parts and prints what it affects and in which situations the program now does something else. The native program must repeat every example before the build succeeds. |
| Machines | Checked, simulated and compiled through C. The native program must repeat every scenario before the build succeeds. |
| CRC-16 program | [crc16.zr](crc16.zr) runs in the interpreter or as a native binary built through LLVM IR. |
| Log analyzer | [analyzer.zr](analyzer.zr) matches Modbus RTU requests with responses and reports errors and latency. |
| Reference | [analyze.mts](analyze.mts) implements the same analyzer in TypeScript. Tests compare the two. |

**Current limits**

- The [new syntax](docs/language.md#risks-and-limits--위험과-한계) has no arrays, no operations on bytes and bits and no functions that return a value, so it cannot replace [rtu.zr](rtu.zr) yet. An edit shows what it changes in behavior, but [not everything](docs/language.md#risks-and-limits--위험과-한계).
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

# The new syntax
./zera help syntax                           # all of it, on one page
cp examples/tank.zr tank-demo.zr
./zera context tank-demo.zr refill           # the rule, what it uses with ranges, and what uses it
./zera context tank-demo.zr refill retry level   # several at once; what they share is shown once
./zera edit tank-demo.zr 'set: level_timeout = 10min'   # prints what changed, also in behavior
printf '0\n1000 valve_closed\n2000 level 120\n60000\n' > events.txt
./zera run tank-demo.zr events.txt
./zera build tank-demo.zr -o tank-demo.c     # C to include in another program

# Test
node --test test.mjs analyze.test.mjs zera.test.mjs machine.test.mjs language.test.mjs compare.test.mjs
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
rtu.zr ─────── check ───── C ────────┤
tank.zr ────── check ──┬── C ────────┘
                       └── interpreter
```

## Roadmap

**Work on the language resumed on 2026-12-24** with [machines](#machines). The gateway in stages 7 and 8 is on hold. On 2026-12-28, agents changed an existing TypeScript program 16 times [without a mistake that would go unnoticed](docs/progress.md#comparison-with-typescript--typescript와-비교). By the [limits set in advance](docs/design.md#comparison-with-typescript--typescript와-비교), no more features are added. On the same day the user changed the [goal](#goals) to speed, and work started again from L1. This is a new decision, not a result of the trial. L1 and L2 are [finished](docs/progress.md#new-goal-speed--새-목표-속도), and L3 was not started: in a [rehearsal](docs/progress.md#new-goal-speed--새-목표-속도) on 2026-12-30, agents took 114% of the time they took with a short Python program, so by the limit set before it the work on the language stopped.

| Stage | Build | Done when |
|---|---|---|
| **L1. New syntax** ✅ | A compiler for the [new syntax](docs/language.md) | The eight changes of the tank controller pass all 152 hidden event sequences of the comparison trial, and all nine programs behave like TypeScript on 8,000 random sequences each |
| **L2. Differences in behavior** ✅ | Show what an edit changes in behavior, and give everything needed in one read | The mistakes of the 38 wrong solutions of the trial show up, as far as Zera can express them (36) |
| **L3. Speed test** | New programs, compared with Python, TypeScript, Go, Rust and C written briefly | The median time to a verified change is at most 70% of that of the fastest other language, and no fewer results are correct |

L3 was not started, as the rehearsal showed no chance of passing it. The stages below are the earlier plan.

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

- [Language design](docs/language.md): the goal of speed, the measurements behind it, the new syntax, its compiler and stages L1 to L3
- [Design](docs/design.md): motivation, graph format, instructions and native compilation
- [Alpha review guide](docs/progress.md): how to reproduce the alpha results and review the plan
- [Log analyzer](docs/analyzer.md): exact behavior, acceptance criteria and benchmark method
- [check.mts](check.mts): an earlier experiment that checks whether a forbidden state is reachable. Run it with `node check.mts examples/frame.json examples/crc-rule.json`.
