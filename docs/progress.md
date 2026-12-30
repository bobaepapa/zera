# Zera · Alpha review and roadmap / 알파 진행 상황과 개발 계획

2026-12-22 · [bobaepapa/zera](https://github.com/bobaepapa/zera) · [v0.1.0-alpha](https://github.com/bobaepapa/zera/tree/v0.1.0-alpha) · `a52779c` · MIT

**Zera can compile a working Modbus RTU log analyzer.** The central question is still open. Can an AI agent get the context for a correct change from Zera faster than from TypeScript, and finish the change with fewer tokens, retries and minutes?

**Zera로 Modbus RTU 로그 분석기를 빌드하고 실행할 수 있다.** 다음으로 확인할 것은 AI 에이전트가 TypeScript보다 Zera에서 수정에 필요한 맥락을 더 빨리 파악하고, 더 적은 토큰과 재시도, 더 짧은 시간으로 정확하게 수정할 수 있는지다.

## Start a Claude Code review / Claude Code에서 검토 시작

On a new computer with Git, Node.js 26, clang, the host C toolchain and Claude Code installed, run these commands from the parent directory. For an existing checkout, run `git pull --ff-only` on `main` instead of cloning again.

새 PC에 Git, Node.js 26, clang, 호스트용 C 개발 도구와 Claude Code가 설치돼 있으면 프로젝트를 둘 상위 디렉터리에서 아래 명령을 실행한다. 이미 저장소가 있다면 `main`에서 `git pull --ff-only`로 업데이트한다.

```console
git clone https://github.com/bobaepapa/zera.git ai-agent-language
cd ai-agent-language
claude
```

Open the repository root in Claude Code. Paste either prompt below. If you cloned the alpha tag, attach this document separately. It was written after the tag.

저장소 루트에서 Claude Code를 열고 아래 두 요청 중 하나를 붙여 넣는다. 이 문서는 알파 태그를 만든 뒤에 작성했으므로 태그만 받은 경우 문서 파일을 따로 첨부한다.

> Read @docs/progress.md. Review the alpha without editing tracked files. Confirm the revision, run the checks below and compare the TypeScript and native results. Try an independent counterexample. Cite files and lines, include minimal reproductions, and separate observed failures from untested risks. Review the proposed milestones and recommend the smallest next experiment. Report any checks you could not run.

> @docs/progress.md 를 읽고 추적 중인 파일을 수정하지 않은 채 알파 버전을 검토해 줘. 커밋을 확인하고 아래 검증을 실행한 뒤 TypeScript와 네이티브 결과를 대조해 줘. 독립적으로 반례도 하나 찾아봐. 실제로 재현된 문제와 아직 확인하지 못한 위험을 구분하고 파일·행 번호와 최소 재현 절차를 적어 줘. 개발 계획의 우선순위를 검토해 가장 작은 다음 실험을 추천하고, 실행하지 못한 검증도 알려 줘.

## What shipped / 구현 범위

| Area / 영역 | Implemented / 구현 내용 | Limits / 남은 제약 |
|---|---|---|
| Graph / 그래프 | JSON nodes, type and cycle checks, get/set by ID / 노드 ID로 조회·수정하고 타입과 순환 참조 검사 | Full graph revalidation / 매번 전체 그래프 검사 |
| CRC16 | Interpreter and LLVM IR backend / 인터프리터와 LLVM IR 코드 생성 | Byte input and u16 output / 바이트 입력과 u16 출력 |
| Analyzer / 분석기 | Zera rules match requests, track channel state and aggregate latency / Zera 규칙으로 요청 매칭, 채널 상태 관리, 지연 집계 | C parses watch records. Stream rules compile to C. / C가 로그를 읽고 스트림 규칙도 C로 변환 |
| Toolchain / 도구 | Node.js and clang build a host executable / Node.js와 clang으로 호스트용 실행 파일 생성 | Binaries use system libraries. Self-hosting is a future goal. / 실행 파일은 시스템 라이브러리를 쓰며 자체 컴파일러는 장기 목표 |

Trace a change through `zera.mts` (CLI and validation), `crc16.zr` and `native.mts` (CRC), then `analyzer.zr`, `stream.mts` and `watch.h` (events and reports). The independent reference is `analyze.mts`. The older reachability experiment in `check.mts` takes a CRC verdict as input.

코드를 검토할 때는 CLI와 검사를 맡는 `zera.mts`, CRC 계산을 맡는 `crc16.zr`와 `native.mts`, 이벤트와 집계를 맡는 `analyzer.zr`, `stream.mts`, `watch.h` 순으로 본다. 비교 기준은 `analyze.mts`다. 초기 도달 가능성 실험인 `check.mts`는 CRC 판정 결과를 입력으로 받는다.

## Reproduce / 재현 절차

Use Node.js 26, clang, host C headers and a linker. Run from the root in a POSIX shell. The temporary directory keeps binaries outside the checkout. Compare HEAD with the tag before attributing a failure to the alpha. At the tag, the language is named Z, the CLI is `./z`, graph files end in `.z` and the test file is `z.test.mjs`.

Node.js 26, clang, 호스트용 C 헤더와 링커가 필요하다. 저장소 루트에서 POSIX 셸로 실행한다. 바이너리는 임시 디렉터리에 만든다. 오류를 알파 버전 문제로 판단하기 전에 현재 커밋과 태그의 차이를 확인한다. 태그에서는 언어 이름이 Z, CLI가 `./z`, 그래프 확장자가 `.z`, 테스트 파일이 `z.test.mjs`다.

```sh
git rev-parse --short HEAD
git diff --stat v0.1.0-alpha HEAD
node --version
clang --version
node --test test.mjs analyze.test.mjs zera.test.mjs machine.test.mjs language.test.mjs compare.test.mjs
node check.mts examples/frame.json examples/crc-rule.json
./zera check crc16.zr
./zera get crc16.zr step.poly
./zera run crc16.zr 010300000002
./zera check analyzer.zr
out=$(mktemp -d)
./zera build crc16.zr -o "$out/crc16"
"$out/crc16" 010300000002
./zera build analyzer.zr -o "$out/analyzer"
node analyze.mts examples/sample.log > "$out/ref.json" 2> "$out/ref.err"
"$out/analyzer" examples/sample.log > "$out/native.json" 2> "$out/native.err"
diff -u "$out/ref.err" "$out/native.err"
diff -u "$out/ref.json" "$out/native.json"
cat "$out/native.json" "$out/native.err"
```

Expected at the tag: 24 passing tests (later commits add more), reachability status `pass`, both graph checks exit 0, `step.poly` is u16 40961, and both CRC runs print `0x0BC4`. Both diffs should be empty. The sample intentionally contains a CRC error.

태그 기준으로 테스트 24개가 통과하고(이후 커밋에서는 더 많다) 도달 가능성 검사 결과는 `pass`다. 두 그래프 검사는 종료 코드 0, `step.poly`는 u16 값 40961, 두 CRC 실행 결과는 `0x0BC4`다. 두 diff 모두 출력이 없어야 한다. 예제에는 의도적으로 CRC 오류를 넣었다.

```text
{"requests":5,"responses":2,"exceptions":0,"timeouts":1,"crcErrors":1,"malformed":1,"unmatched":1,"dropped":2,"unsupported":0,"unresolved":2,"averageMs":40,"maxMs":50}
line 8: CRC CH1/slot1 RX
```

For an independent check, insert an unrelated device response between TX and RX. The pending request should survive. Replace RX with a dropped-record notice and check that unresolved increases while timeouts stays unchanged. Use a temporary copy.

추가로 임시 사본에서 TX와 RX 사이에 다른 장비의 응답을 넣어도 원래 요청이 유지되는지 본다. 정상 RX를 로그 누락 안내로 바꾸면 미확정 건수가 늘고 무응답 건수는 그대로여야 한다.

## Evidence / 검증 근거

The alpha passed on macOS ARM64 and [Ubuntu 24.04 CI](https://github.com/bobaepapa/zera/actions/runs/51044852988). On macOS, five fresh processes per implementation read 130,000 synthetic lines. Median elapsed time and peak RSS were 120 ms and 111.8 MiB for TypeScript, 20 ms and 1.72 MiB for the native analyzer. The measurements include startup and different parsers. The Unicode and file protection fixes came later. Remeasure the tagged binaries before quoting release performance.

알파 버전은 macOS ARM64와 Ubuntu 24.04 CI에서 통과했다. 이전 macOS 실험에서는 합성 로그 13만 줄을 구현별로 새 프로세스에서 5회 읽었다. 실행 시간과 최대 RSS의 중앙값은 TypeScript가 120 ms와 111.8 MiB, 네이티브가 20 ms와 1.72 MiB였다. 시작 비용과 파서 차이가 포함된 수치다. 이후 Unicode와 원본 보호 수정이 있었으므로 알파 버전의 성능을 인용하려면 태그 기준으로 다시 측정해야 한다.

## Roadmap for review / 검토할 개발 계획

**1. Editable language (done) / 수정할 수 있는 언어 (완료)**

Programs can store and report values by key, and commands add, remove and edit every part of a program by ID. The statistics below can be added to `analyzer.zr` with the edit commands alone, without changing the compiler or runtime. The experiment can therefore measure edits by ID instead of whole-file edits.

키별로 값을 저장하고 출력하는 표와, 프로그램의 모든 부분을 ID로 추가·삭제·수정하는 명령을 만들었다. 컴파일러와 런타임을 고치지 않고 수정 명령만으로 아래 통계를 `analyzer.zr`에 추가할 수 있다. 그래서 비교 실험에서 파일 전체 수정이 아니라 ID 단위 수정 비용을 잴 수 있다.

The `context` command returns a part, what it uses and what uses it. Stage 2 widened it. Instant context was the main goal at the time, and [the rules in the design](design.md#context--맥락-조회) apply to every change to the language.

`context` 명령은 한 부분과 그것이 참조하는 것, 그것을 참조하는 것을 보여 준다. 2단계에서 보여 주는 정보를 넓혔다. 당시에는 맥락을 즉시 파악하게 하는 것이 주요 목표였다. [설계 문서의 규칙](design.md#context--맥락-조회)은 언어를 바꿀 때마다 적용한다.

**2. Complete context (done) / 맥락 조회 완성 (완료)**

Extend `context` and add a `help` command, following the [design](design.md#context--맥락-조회). The stage is done when an agent in a new session makes three changes correctly with `zera` commands alone, without reading `.zr` files, documentation or compiler and runtime source. The changes below were chosen before the work started and differ from the tasks then planned for stage 3.

[설계 문서](design.md#context--맥락-조회)에 따라 `context`를 확장하고 `help` 명령을 추가한다. 새 세션의 에이전트가 `.zr` 파일, 문서, 컴파일러와 런타임 소스를 읽지 않고 `zera` 명령만으로 수정 3건을 정확히 끝내면 완료다. 아래 수정 3건은 작업을 시작하기 전에 정했고 당시 계획한 3단계 과제와 겹치지 않는다.

| Change / 수정 | Request / 요구사항 |
|---|---|
| A | Count a TX frame whose length is not 8 as `malformed` even if its function code is unsupported. Every other frame is classified as before<br>길이가 8이 아닌 TX 프레임은 지원하지 않는 function code여도 `malformed`로 센다. 나머지 프레임의 분류는 그대로 둔다 |
| B | Count a normal response that arrives more than 1000 ms after its request as `late`, not in `responses`. It ends the request and is left out of `averageMs`, `maxMs` and `unresolved`. Exceptions stay as they are<br>요청 후 1000 ms를 넘겨 도착한 정상 응답은 `responses` 대신 `late`로 센다. 요청은 끝난 것으로 보고 `averageMs`, `maxMs`, `unresolved`에서는 뺀다. 예외 응답은 그대로 둔다 |
| C | Also count CRC errors by direction as `crcErrorsTx` and `crcErrorsRx`. Keep the `crcErrors` total and the stderr lines<br>CRC 오류를 방향별로 `crcErrorsTx`, `crcErrorsRx`로도 센다. `crcErrors` 합계와 stderr 출력은 유지한다 |

Each change gets one new session that starts from the original `analyzer.zr` and has no project or user instructions. The result is compared with a report prepared in advance from a separate log. Reading a file any other way than through `zera` counts as a failure. Failed runs are recorded too. One run per change shows that the information is enough, not how often an agent succeeds.

수정마다 새 세션을 하나씩 쓴다. 원본 `analyzer.zr`에서 시작하고 프로젝트나 사용자 지침은 주지 않는다. 별도 로그로 미리 만든 보고서와 결과를 비교한다. `zera` 외의 방법으로 파일을 읽으면 실패로 본다. 실패한 실행도 기록한다. 수정마다 한 번씩만 실행하므로 정보가 충분한지는 알 수 있지만 성공률은 알 수 없다.

#### Stage 2 results / 2단계 결과

On 2026-12-23, three new sessions of Claude Opus 5.6 ran at `7b1f57b`, one per change. All three reports and stderr outputs matched the ones prepared in advance, and no session opened a `.zr` file, documentation or source outside `zera`. These were the only runs.

**The rule against reading files outside `zera` was not fully met.** All three sessions read `sample.log` with `head` and `wc`, and A also with `grep`. They had been told to work only through `zera`. The instructions named `.zr` files, documentation and source as things not to open, and described `sample.log` only as an example input to run the program on. The log holds nothing about the program or the language, so stage 2 is still counted as done.

2026-12-23에 커밋 `7b1f57b`에서 Claude Opus 5.6 새 세션 세 개로 수정마다 한 번씩 실행했다. 보고서와 stderr 출력은 세 건 모두 미리 준비한 결과와 일치했다. `zera`를 거치지 않고 `.zr` 파일, 문서, 소스를 연 세션은 없었다. 이 세 번이 실행한 전부다.

**`zera` 외의 방법으로 파일을 읽지 않는다는 기준은 다 지키지 못했다.** 세 세션 모두 `sample.log`를 `head`와 `wc`로 읽었고, A는 `grep`도 썼다. 세션에는 `zera` 명령으로만 작업하라고 지시했다. 열지 말라고 이름을 든 것은 `.zr` 파일, 문서, 소스였고, `sample.log`는 실행해 볼 수 있는 예제 입력이라고만 알려 줬다. 이 로그에는 프로그램이나 언어에 대한 정보가 없으므로 2단계는 완료한 것으로 본다.

| Change / 수정 | Result / 결과 | `zera` commands / 명령 수 | `help` | `context` | Text returned / 받은 출력 | Output tokens / 출력 토큰 | Time / 시간 |
|---|---|---:|---:|---:|---:|---:|---:|
| A | Correct / 정확 | 39 | 19 | 6 | 13.7 KB | 4,625 | 53 s |
| B | Correct / 정확 | 46 | 26 | 6 | 20.1 KB | 3,581 | 34 s |
| C | Correct / 정확 | 37 | 20 | 2 | 12.5 KB | 3,595 | 35 s |

The text returned includes the output of `ls`, `head`, `wc` and `grep`. Commands that were denied permission are not counted.

받은 출력에는 `ls`, `head`, `wc`, `grep`의 출력도 들어 있다. 권한이 거부된 명령은 세지 않았다.

**The information is enough, but gathering it is not cheap yet.**

**정보는 충분하지만, 정보를 얻는 비용은 아직 작지 않다.**

- Every session read the whole `rules` section with `get` instead of relying on `context` alone. Each received more text than `analyzer.zr` holds (3.2 KB). About half of the commands were `help`, the cost of learning a language that is not in the model's training data.<br>
  모든 세션이 `context`만 쓰지 않고 `get`으로 `rules` 섹션 전체를 읽었다. 받은 출력도 모두 `analyzer.zr` 크기(3.2 KB)보다 많았다. 명령의 절반가량은 `help`였다. 모델이 학습하지 않은 언어를 배우는 데 드는 비용이다.
- All three first tried `analyze analyzer.zr` to run the program. It accepts only a checksum graph, and the error at the time, `main: expected block`, did not point to `run`.<br>
  세 세션 모두 프로그램을 실행하려고 `analyze analyzer.zr`을 먼저 시도했다. 이 명령은 체크섬 그래프만 받으며, 당시 오류 메시지 `main: expected block`만 봐서는 `run`을 써야 한다는 것을 알 수 없었다.
- After these runs, the `analyze` error was changed to give the `run` command, and `help` now takes several names or a whole kind at once. The effect has not been measured.<br>
  시험이 끝난 뒤 `analyze` 오류에 `run` 명령을 안내하도록 고쳤고, `help`에 여러 이름이나 묶음 이름을 한 번에 줄 수 있게 했다. 효과는 아직 재지 않았다.
- C needed one retry because a total cannot be added before another one. A used `context` with a name instead of an ID.<br>
  C는 total을 다른 total 앞에 넣으려다 한 번 다시 시도했다. A는 `context`에 ID 대신 이름만 썼다.
- A could not test its change, because the session was not allowed to write a new log. B and C passed one through stdin.<br>
  A는 새 로그를 만들 권한이 없어 수정한 동작을 시험하지 못했다. B와 C는 stdin으로 로그를 넣어 시험했다.

Whether `context` replaces reading whole sections when a program is too large to read is still open. Stage 3 tests the idea on a large TypeScript codebase, and stage 5 tests it on Zera code.

프로그램이 커서 통째로 읽기 어려울 때 `context`가 섹션 전체를 읽는 일을 대신하는지는 아직 모른다. 3단계에서는 큰 TypeScript 코드로, 5단계에서는 Zera 코드로 확인한다.

**3. Context experiment (done, limit not met) / 맥락 조회 실험 (끝남, 기준에 못 미침)**

The first task is done: [`find`](design.md#find--부분-찾기) prints the parts that match every given word, so an agent that does not know an ID no longer has to read a whole section. A Zera program stays [one file](design.md#one-program-one-file--프로그램-하나는-파일-하나).

첫 작업인 [`find`](design.md#find--부분-찾기)는 끝났다. 입력한 단어가 모두 맞는 부분만 출력하므로, ID를 모르는 에이전트가 섹션 전체를 읽지 않아도 된다. Zera 프로그램은 [파일 하나](design.md#one-program-one-file--프로그램-하나는-파일-하나)로 유지한다.

The earlier plan was to compare Zera and TypeScript on a log analyzer with more than 100 rules. We dropped it. Zera can only build `watch` log analyzers today, so the result would say little about backend or systems work. The experiment below tests the idea behind Zera on a real codebase before the language grows.

원래는 규칙이 100개가 넘는 로그 분석기로 Zera와 TypeScript를 비교하려고 했지만 하지 않기로 했다. 지금 Zera로는 `watch` 로그 분석기만 만들 수 있어서, 그 결과로는 백엔드나 시스템 프로그래밍에 대해 알 수 있는 것이 적다. 언어를 확장하기 전에 아래 실험으로 Zera의 핵심 가정부터 실제 코드에서 확인한다.

#### Stage 3 experiment / 3단계 실험

**Question.** Can an agent change a large codebase correctly at a lower cost when it has a lookup tool like `find` and `context`?

**질문.** `find`, `context` 같은 조회 도구가 있으면 에이전트가 큰 코드를 더 적은 비용으로 정확하게 고칠 수 있는가?

| Condition / 조건 | Value / 값 |
|---|---|
| Codebase / 대상 코드 | [zigbee2mqtt](https://github.com/Koenkk/zigbee2mqtt) at `11eb3b11ecf942e1668ffefa250dc039734e30c6`: 40 TypeScript source files, about 13,000 lines<br>TypeScript 소스 파일 40개, 약 1만 3천 줄 |
| A | Search, read, edit, type check and run the existing tests<br>검색, 읽기, 수정, 타입 검사, 기존 테스트 실행 |
| B | The same as A, plus [`find` and `context` for TypeScript](../experiments/stage3/ctx.mjs) and an instruction to look code up with them first<br>A와 같고, [TypeScript용 `find`와 `context`](../experiments/stage3/ctx.mjs)를 추가하고 먼저 이것으로 찾으라고 안내 |
| Changes / 과제 | 6: two in one place, two across files, and two that depend on links the code does not show directly, such as event names or setting names in strings<br>6개: 한 곳만 고치는 것 2개, 여러 파일을 고치는 것 2개, 이벤트 이름이나 설정 이름을 담은 문자열처럼 코드에 바로 드러나지 않는 연결에 의존하는 것 2개 |
| Runs / 실행 | 4 for each change and condition, 48 in all, each in a new session, alternating A and B<br>과제와 조건마다 4번씩 모두 48번. 매번 새 세션에서 A와 B를 번갈아 실행 |
| Model / 모델 | Claude Opus 5.6 without user or project instructions<br>사용자·프로젝트 지침 없이 Claude Opus 5.6 |
| Limit for one run / 실행당 제한 | $5 and 30 minutes; a run that reaches either is counted as incorrect<br>$5와 30분. 둘 중 하나에 걸리면 오답으로 본다 |

- An agent that has not seen the lookup tool writes the changes and the hidden tests. The tool is not adjusted to them. Their SHA-256 hashes are committed in [SHA256SUMS](../experiments/stage3/SHA256SUMS) before the first of the 48 runs.<br>
  조회 도구를 보지 않은 에이전트가 과제와 숨긴 테스트를 만든다. 도구를 과제에 맞춰 고치지 않는다. 48번 중 첫 실행 전에 과제와 테스트의 SHA-256 값을 [SHA256SUMS](../experiments/stage3/SHA256SUMS)에 커밋한다.
- A run is correct if the hidden tests, the existing tests and the type check all pass.<br>
  숨긴 테스트, 기존 테스트, 타입 검사를 모두 통과하면 정답이다.
- Practice runs on a separate change come first. They check the setup and the cost and are not counted.<br>
  먼저 별도의 연습 과제로 시험 실행해 실험 환경과 비용을 확인한다. 이 결과는 집계에 넣지 않는다.
- A run stopped by a service or setup error is repeated and reported.<br>
  서비스나 실험 환경의 오류로 중단된 실행은 다시 하고, 그 사실을 기록한다.

**Changes after the practice runs.** Nine practice runs were made, and all were correct. The conditions were changed before the first counted run:

**시험 실행 뒤에 바꾼 점.** 연습 과제를 9번 실행했고 모두 정답이었다. 본 실행을 시작하기 전에 아래와 같이 바꿨다.

- At first, B was only told that the tool exists. Its sessions searched once or twice and then read whole files as A did, so the experiment would have measured whether agents pick up a new tool. B is now told to look code up first and to read only the ranges it still needs. The result therefore applies to agents that are told to do so. In those first four runs, B cost about 23% more than A.<br>
  처음에는 B에 도구가 있다는 것만 알려 줬다. 세션은 한두 번 찾아본 뒤 A처럼 파일을 통째로 읽었다. 그대로 두면 에이전트가 새 도구를 스스로 쓰는지를 재는 실험이 된다. 그래서 B에는 먼저 조회하고 더 필요한 범위만 읽으라고 안내했다. 결과는 그렇게 안내받은 에이전트에만 해당한다. 처음 4번의 실행에서는 B의 비용이 A보다 약 23% 높았다.
- Sessions running at the same time shared temporary files. Each now has its own temporary directory, and it cannot read the tasks or the records of other sessions. Two practice runs were discarded because the first version of this rule also blocked files the shell needs.<br>
  동시에 실행한 세션이 임시 파일을 함께 썼다. 이제 세션마다 임시 폴더를 따로 쓰고, 과제나 다른 세션의 기록은 읽지 못한다. 처음에는 셸에 필요한 파일까지 막아서 시험 실행 2번을 무효로 했다.

The lookup tool, the changes, the hidden tests and the limits below stayed the same.

조회 도구, 과제, 숨긴 테스트, 아래 판단 수치는 바꾸지 않았다.

**Measurements.** The main measure is the cost of one correct result: the total cost of the four runs, as reported by Claude Code, divided by the number of correct ones. The ratio B/A is taken for each change, and the median of the six ratios decides. If only B has no correct run, the ratio counts as infinitely high. If only A has none, it counts as 0. A change with no correct run in either condition is left out and reported. We also record correct runs, text read before the first edit, time, missed places, and the errors in B caused by links the tool could not show. That last count suggests how much a new language could add beyond a tool.

**측정.** 주 지표는 정답 하나를 얻는 데 든 비용이다. Claude Code가 보고한 4번의 비용 합계를 정답 수로 나눈다. 과제마다 B/A 비율을 구하고 6개 비율의 중앙값으로 판단한다. B만 정답이 없으면 비율을 무한대로, A만 정답이 없으면 0으로 본다. 둘 다 정답이 없는 과제는 계산에서 빼고 그 사실을 적는다. 정답 수, 첫 수정 전까지 읽은 양, 시간, 놓친 곳도 기록한다. B에서 도구가 보여 주지 못한 연결 때문에 틀린 횟수도 센다. 이 횟수로 새 언어가 도구보다 무엇을 더 줄 수 있는지 짐작할 수 있다.

**Limits set in advance / 미리 정한 판단 수치**

| Median cost ratio B/A / 비용 비율의 중앙값 | Decision / 결정 |
|---|---|
| 0.7 or less / 0.7 이하 | Go on to stage 4<br>4단계로 진행한다 |
| Above 0.7, up to 0.9 / 0.7 초과 0.9 이하 | Improve the lookup and repeat once with new changes<br>조회 방식을 고쳐 새 과제로 한 번만 다시 시험한다 |
| Above 0.9 / 0.9 초과 | Stop adding to the language and review its goal<br>언어 확장을 멈추고 목표부터 다시 검토한다 |

If B has more than 2 fewer correct runs than A out of 24, the last row applies whatever the cost. The limits 0.7 and 0.9 are our own choice, not a standard: learning and building a new language also costs something, so a small gain is not enough. They do not change after the first run.

24번 중 B의 정답이 A보다 2개 넘게 적으면 비용과 관계없이 마지막 행을 따른다. 0.7과 0.9는 표준이 아니라 우리가 정한 값이다. 새 언어를 만들고 배우는 데도 비용이 들기 때문에 조금 나아지는 것으로는 부족하다고 봤다. 첫 실행 뒤에는 바꾸지 않는다.

**Limits of the result.** One project, one model and six changes cannot stand for all software. The model may have seen this public code in training, and four runs per condition leave some noise. zigbee2mqtt is licensed under GPL-3.0, so its code and changes to it stay out of this repository.

**결과의 한계.** 프로젝트 하나, 모델 하나, 과제 6개의 결과를 모든 소프트웨어에 적용할 수는 없다. 모델이 이 공개 코드를 학습했을 수 있고, 조건마다 4번 실행하는 것으로는 우연한 차이가 남는다. zigbee2mqtt는 GPL-3.0 라이선스이므로 코드와 수정 내용은 이 저장소에 넣지 않는다.

#### Stage 3 results / 3단계 결과

**Lookup lowered the cost by about 15%, less than the 30% we asked for.** The median ratio is 0.845, so the rule fixed in advance says to improve the lookup and repeat once with new changes. The 48 runs were made on 2026-12-23. All were correct, none reached a limit and none was repeated.

**조회 도구를 쓰면 비용이 약 15% 줄었지만, 목표로 한 30%에는 못 미쳤다.** 비율의 중앙값은 0.845다. 미리 정한 기준에 따라 조회 방식을 고쳐 새 과제로 한 번 더 시험한다. 2026-12-23에 48번을 실행했고 모두 정답이었다. 제한에 걸리거나 다시 실행한 세션은 없다.

| Change / 과제 | Correct A, B / 정답 | Cost A | Cost B | B/A | Text read before the first edit, A → B / 첫 수정 전까지 읽은 양 |
|---|---|---:|---:|---:|---:|
| local-1 | 4/4, 4/4 | $0.165 | $0.134 | 0.81 | 28 → 21 KB |
| local-2 | 4/4, 4/4 | $0.313 | $0.235 | 0.75 | 65 → 48 KB |
| cross-1 | 4/4, 4/4 | $0.476 | $0.386 | 0.81 | 83 → 65 KB |
| cross-2 | 4/4, 4/4 | $0.563 | $0.495 | 0.88 | 98 → 62 KB |
| hidden-1 | 4/4, 4/4 | $0.653 | $0.681 | 1.04 | 97 → 80 KB |
| hidden-2 | 4/4, 4/4 | $0.304 | $0.307 | 1.01 | 51 → 51 KB |

Costs are list prices computed by Claude Code. [results.jsonl](../experiments/stage3/results.jsonl) holds every run, including the practice runs. Runs 3 and 4 of B on `practice-1` are the two discarded ones, and `readBeforeEdit` in runs 1 and 2 of that change covers the whole session.

비용은 Claude Code가 정가로 계산한 값이다. 연습을 포함한 모든 실행은 [results.jsonl](../experiments/stage3/results.jsonl)에 있다. `practice-1`의 B 3번과 4번이 무효로 한 실행이다. 이 과제의 1번과 2번에서는 `readBeforeEdit`이 세션 전체에서 읽은 양이다.

- **Lookup did not help with hidden links.** The tool does not follow links made only through text, and the cost of these two changes did not fall.<br>
  **드러나지 않는 연결에는 도움이 되지 않았다.** 이 도구는 문자열로만 이어진 연결을 따라가지 않으며, 이 과제 2개에서는 비용이 줄지 않았다.
- **The runs say nothing about correctness.** A was also correct every time, so the changes were too easy to show a difference. B made no error that a new language could have prevented, so this experiment gives no evidence that a language adds something beyond a tool.<br>
  **정확성의 차이는 알 수 없다.** A도 모두 맞혔으므로 차이를 보기에는 과제가 쉬웠다. 새 언어라면 막았을 오류가 B에서 한 건도 나오지 않았다. 따라서 이 실험에는 언어가 도구보다 나은 점이 있다는 근거가 없다.
- **Reading is still most of the cost.** About a quarter of the cost of A is output, which lookup barely changed. B read 22% less before the first edit. By our estimate, reading would have to fall by about half to bring the ratio to 0.7.<br>
  **비용의 대부분은 여전히 읽는 데 든다.** A의 비용 중 약 4분의 1은 출력이며, 조회 도구로는 거의 줄지 않았다. B가 첫 수정 전까지 읽은 양은 22% 적었다. 비율을 0.7로 낮추려면 읽는 양을 절반쯤 줄여야 할 것으로 추정한다.
- **B was slower.** A run took 78 seconds on average, compared with 68 for A.<br>
  **B가 더 느렸다.** 한 번 실행하는 데 평균 78초가 걸렸고 A는 68초였다.
- **Chance.** Resampling the four runs of each cell puts the median ratio between 0.81 and 0.93 in 95% of cases. It never reached 0.7, and it was above 0.9 in 13%.<br>
  **우연의 영향.** 과제와 조건마다 4번의 실행을 다시 뽑아 계산하면 95%가 0.81~0.93에 들어간다. 0.7 이하는 나오지 않았고, 13%는 0.9를 넘었다.

#### Stage 3 repeat / 3단계 재시험

The lookup is improved and tested once more with new changes. Anything not listed here stays as in the first experiment. This section was committed before the tool was changed and before the new changes were written.

조회 도구를 고쳐 새 과제로 한 번 더 시험한다. 여기에 적지 않은 조건은 첫 실험과 같다. 이 내용은 도구를 고치고 새 과제를 만들기 전에 커밋했다.

| Condition / 조건 | Value / 값 |
|---|---|
| Codebases / 대상 코드 | zigbee2mqtt at the same commit, and [homebridge](https://github.com/homebridge/homebridge) at `c6675469c22832557c05e0570dea3ff690a18bbc` (Apache-2.0, about 27,000 lines without tests)<br>같은 커밋의 zigbee2mqtt와 homebridge(Apache-2.0, 테스트를 빼고 약 2만 7천 줄) |
| Changes / 과제 | 8 new ones, 4 for each codebase: two in one place, three across files, and three that depend on links the code does not show directly<br>새 과제 8개, 프로젝트마다 4개: 한 곳만 고치는 것 2개, 여러 파일을 고치는 것 3개, 코드에 바로 드러나지 않는 연결에 의존하는 것 3개 |
| Size / 과제 크기 | The last two kinds need edits in at least 4 places in at least 3 files. No agent tries a change before it is chosen.<br>뒤의 두 종류는 파일 3개 이상에서 4곳 이상을 고쳐야 한다. 에이전트로 먼저 풀어 보고 고르지 않는다. |
| Runs / 실행 | 3 for each change and condition, 48 in all<br>과제와 조건마다 3번씩 모두 48번 |

The [tool, prompts, scripts and hashes](../experiments/stage3/repeat/) were committed before the first of the 48 runs. Two agents that had not seen the tool wrote the changes, one for each codebase.

[도구, 지시문, 실행 스크립트, 해시](../experiments/stage3/repeat/)는 48번 중 첫 실행 전에 커밋했다. 과제는 도구를 보지 않은 에이전트 둘이 프로젝트를 하나씩 맡아 만들었다.

**Changes to the tool.** They come from the records of the first 48 runs. homebridge is included because those records cover only zigbee2mqtt, and nothing made for one project is added.

**도구에서 고칠 점.** 첫 48번의 기록을 보고 정했다. 기록에는 zigbee2mqtt만 있으므로 homebridge에서도 효과가 있는지 확인한다. 특정 프로젝트에만 맞춘 기능은 넣지 않는다.

- `sameText` lists the other parts that contain the same string, and the JSON schema entries of a setting. Above 10 places it gives only the number.<br>
  `sameText`는 같은 문자열이 있는 다른 부분과 설정 키에 해당하는 JSON schema 항목을 보여 준다. 10곳이 넘으면 개수만 표시한다.
- A part larger than 4 KB is shown as an outline with line numbers, or as the code around the words asked for.<br>
  4 KB가 넘는 부분은 줄 번호가 있는 개요로 보여 주고, 찾는 단어를 주면 그 주변 코드를 보여 준다.
- `uses` shows only declarations, and a long `affects` list becomes a count for each file.<br>
  `uses`는 선언만 보여 주고, `affects`가 길면 파일별 개수로 묶는다.
- One command accepts several IDs and prints a shared definition once.<br>
  한 명령으로 여러 ID를 조회할 수 있고, 겹치는 정의는 한 번만 출력한다.

**Decision.** Only the repeat counts. It is not combined with the first experiment. The decision uses the median of the eight B/A ratios.

**판단.** 첫 실험과 합치지 않고 재시험 결과만으로, 8개 B/A 비율의 중앙값에 따라 결정한다.

| Result / 결과 | Decision / 결정 |
|---|---|
| Median 0.7 or less, and B has at most 2 fewer correct runs than A out of 24<br>중앙값이 0.7 이하이고, 24번 중 B의 정답이 A보다 적더라도 2개까지 | Go on to stage 4<br>4단계로 진행한다 |
| Anything else / 그 밖의 모든 결과 | Stop adding to the language and review its goal. There is no third test.<br>언어 확장을 멈추고 목표를 다시 검토한다. 세 번째 시험은 하지 않는다. |

A pass would show that better lookup saves enough, not that a new language is needed. Stage 5 tests that.

통과하더라도 더 나은 조회 도구로 비용을 충분히 줄일 수 있다는 뜻이지, 새 언어가 필요하다는 뜻은 아니다. 언어가 필요한지는 5단계에서 확인한다.

#### Stage 3 repeat results / 3단계 재시험 결과

**Lookup lowered the cost by about 23%, again less than the 30% we asked for.** The median ratio is 0.771. By the rule fixed in advance, we stop adding to the language and review its goal. There is no third test. The 48 runs were made on 2026-12-23. All were correct, none reached a limit, none was repeated, and the audit found no broken rule.

**조회 도구를 쓰면 비용이 약 23% 줄었지만, 이번에도 목표로 한 30%에는 못 미쳤다.** 비율의 중앙값은 0.771이다. 미리 정한 기준에 따라 언어 확장을 멈추고 목표를 다시 검토한다. 세 번째 시험은 하지 않는다. 2026-12-23에 48번을 실행했고 모두 정답이었다. 제한에 걸리거나 다시 실행한 세션은 없고, 기록을 확인한 결과 규칙을 어긴 세션도 없었다.

| Change / 과제 | Codebase / 대상 코드 | Correct A, B / 정답 | Cost A | Cost B | B/A | Text read before the first edit, A → B / 첫 수정 전까지 읽은 양 |
|---|---|---|---:|---:|---:|---:|
| local-3 | zigbee2mqtt | 3/3, 3/3 | $0.636 | $0.588 | 0.92 | 55 → 37 KB |
| local-4 | homebridge | 3/3, 3/3 | $0.326 | $0.250 | 0.77 | 56 → 37 KB |
| cross-3 | zigbee2mqtt | 3/3, 3/3 | $0.985 | $0.771 | 0.78 | 154 → 123 KB |
| cross-4 | zigbee2mqtt | 3/3, 3/3 | $0.916 | $0.767 | 0.84 | 155 → 129 KB |
| cross-5 | homebridge | 3/3, 3/3 | $1.423 | $0.906 | 0.64 | 185 → 111 KB |
| hidden-3 | zigbee2mqtt | 3/3, 3/3 | $0.850 | $0.646 | 0.76 | 129 → 102 KB |
| hidden-4 | homebridge | 3/3, 3/3 | $1.475 | $1.145 | 0.78 | 209 → 141 KB |
| hidden-5 | homebridge | 3/3, 3/3 | $1.016 | $0.728 | 0.72 | 167 → 116 KB |

Every run is in [results.jsonl](../experiments/stage3/repeat/results.jsonl), including nine practice runs, all correct. Runs 1 and 2 of B on `practice-1` used an earlier version of the tool.

모든 실행은 [results.jsonl](../experiments/stage3/repeat/results.jsonl)에 있다. 모두 정답이었던 연습 9번도 들어 있다. `practice-1`의 B 1번과 2번은 도구를 완성하기 전 버전으로 실행했다.

- **The saving was consistent.** B cost less for all eight changes, on both codebases. Resampling the runs puts the median between 0.71 and 0.83 in 95% of cases. It was 0.7 or less in 1.6%.<br>
  **비용은 일관되게 줄었다.** 두 프로젝트의 과제 8개 모두에서 B의 비용이 낮았다. 실행을 다시 뽑아 계산하면 95%가 0.71~0.83에 들어가고, 0.7 이하는 1.6%였다.
- **Hidden links no longer cancelled the saving.** The ratios of those changes were 0.72 to 0.78, after 1.01 and 1.04 in the first experiment. The changes are different, so this does not prove that `sameText` is the reason.<br>
  **드러나지 않는 연결이 있는 과제에서도 비용이 줄었다.** 첫 실험에서 1.01과 1.04였던 비율이 0.72~0.78이 됐다. 다만 과제가 다르므로 `sameText` 덕분이라고 단정할 수는 없다.
- **There is still no evidence for a new language.** Ordinary tools were correct in all 48 runs of A over both experiments, even with larger changes. A lookup tool for an existing language gave the whole saving, and B made no error that a language could have prevented.<br>
  **새 언어가 필요하다는 근거는 이번에도 없다.** 과제가 더 커졌는데도 A는 두 실험의 48번을 모두 맞혔다. 줄어든 비용은 모두 기존 언어에 붙인 조회 도구에서 나왔고, 언어라면 막았을 오류는 B에서 한 건도 없었다.
- **B still read much outside the tool.** On average it received 116 KB in a session, and about 30 KB of that came from commands that used the tool. The rest was mostly source read by line range, tests, packages and check output.<br>
  **B도 도구 밖에서 많이 읽었다.** 세션마다 평균 116 KB를 받았고, 그중 도구를 쓴 명령의 출력은 약 30 KB였다. 나머지는 대부분 줄 범위로 읽은 소스, 테스트, 패키지, 검사 결과였다.
- **Limits.** The agent that built the tool saw the file names of some homebridge patches after the tool was final, but not their content. Two codebases and one model do not stand for all software.<br>
  **한계.** 도구를 만든 에이전트가 homebridge 과제의 일부 patch 파일 이름을 보았다. 도구를 확정한 뒤였고 내용은 보지 않았다. 프로젝트 두 개와 모델 하나의 결과를 모든 소프트웨어에 적용할 수는 없다.

#### Comparison with CodeGraph / CodeGraph 비교

**Question.** Is it worth developing our lookup tool `ctx` further, or does an existing tool do the same job? This does not test Zera again, and the decision above stands. This section was committed before the first run with CodeGraph.

**질문.** 조회 도구 `ctx`를 계속 개발할 가치가 있는가, 아니면 이미 있는 도구로 충분한가? Zera를 다시 평가하는 시험이 아니며 위의 결정은 바뀌지 않는다. 이 내용은 CodeGraph로 처음 실행하기 전에 커밋했다.

- **Condition C** has [CodeGraph](https://github.com/colbymchenry/codegraph) 1.6.7 (MIT) instead of `ctx`, with the same instruction to look code up first and the usage guide that CodeGraph gives to agents. Everything else is as in the repeat: the same eight changes and hidden tests, 3 runs each, 24 in all.<br>
  **조건 C**에서는 `ctx` 대신 CodeGraph 1.6.7(MIT)을 쓴다. 먼저 조회하라는 지시는 같고, CodeGraph가 에이전트에 제공하는 사용 안내를 넣는다. 나머지는 재시험과 같다. 같은 과제 8개와 숨긴 테스트로 3번씩, 모두 24번 실행한다.
- C uses the command line, because these sessions do not load MCP servers. The index is built before a session starts and updated before each lookup, as its file watcher would do. The time to build it is reported separately.<br>
  이 세션에서는 MCP 서버를 쓸 수 없어 명령줄로 실행한다. 색인은 세션을 시작하기 전에 만들고, 파일 감시 기능을 대신해 조회할 때마다 갱신한다. 색인을 만드는 시간은 따로 적는다.
- The [prompt, scripts and hashes](../experiments/stage3/codegraph/) were committed before the first of the 24 runs. After two of the four practice runs, C got the same hint as B: long output may be cut off, so do not join many commands into one.<br>
  [지시문, 실행 스크립트, 해시](../experiments/stage3/codegraph/)는 24번 중 첫 실행 전에 커밋했다. 연습 4번 중 2번을 실행한 뒤, 긴 출력은 잘릴 수 있으니 여러 명령을 묶지 말라는 안내를 B와 똑같이 C에도 넣었다.
- A and B are not run again. Their results from the repeat, made on the same day, are used.<br>
  A와 B는 다시 실행하지 않고, 같은 날 실행한 재시험 결과를 쓴다.

| Median of the eight C/B cost ratios / 8개 C/B 비용 비율의 중앙값 | Decision / 결정 |
|---|---|
| 1.15 or less, and C has at most 2 fewer correct runs than B<br>1.15 이하이고, C의 정답이 B보다 적더라도 2개까지 | Stop developing `ctx` and use CodeGraph<br>`ctx` 개발을 멈추고 CodeGraph를 쓴다 |
| Anything else / 그 밖의 모든 결과 | There is a reason to develop `ctx` further<br>`ctx`를 계속 개발할 이유가 있다 |

The limit is above 1 because our own tool also has to be built and maintained. It is our choice, not a standard. We also report C/A, time and correct runs.

직접 만드는 도구에는 개발과 유지보수 비용도 들기 때문에 기준을 1보다 높게 잡았다. 표준이 아니라 우리가 정한 값이다. C/A 비율, 시간, 정답 수도 함께 적는다.

#### CodeGraph comparison results / CodeGraph 비교 결과

**`ctx` cost less than CodeGraph, but only just enough to pass the limit.** The median C/B ratio is 1.158, and the limit was 1.15. By the rule, there is a reason to develop `ctx` further. The result is too close to call it a clear win. The 24 runs were made on 2026-12-23. All were correct, none was stopped or repeated, and the audit found no broken rule.

**`ctx`의 비용이 CodeGraph보다 낮았지만, 기준을 아주 근소하게 넘었다.** C/B 비율의 중앙값은 1.158이고 기준은 1.15였다. 기준에 따르면 `ctx`를 계속 개발할 이유가 있다. 다만 차이가 작아 확실히 낫다고 하기는 어렵다. 2026-12-23에 24번을 실행했고 모두 정답이었다. 중단되거나 다시 실행한 세션은 없고, 규칙을 어긴 세션도 없었다.

| Change / 과제 | A, ordinary tools / 일반 도구 | B, `ctx` | C, CodeGraph | C/B | C/A |
|---|---:|---:|---:|---:|---:|
| local-3 | $0.636 | $0.588 | $0.639 | 1.09 | 1.00 |
| local-4 | $0.326 | $0.250 | $0.318 | 1.27 | 0.97 |
| cross-3 | $0.985 | $0.771 | $0.929 | 1.21 | 0.94 |
| cross-4 | $0.916 | $0.767 | $0.746 | 0.97 | 0.81 |
| cross-5 | $1.423 | $0.906 | $1.008 | 1.11 | 0.71 |
| hidden-3 | $0.850 | $0.646 | $0.780 | 1.21 | 0.92 |
| hidden-4 | $1.475 | $1.145 | $1.446 | 1.26 | 0.98 |
| hidden-5 | $1.016 | $0.728 | $0.795 | 1.09 | 0.78 |
| Median ratio / 비율의 중앙값 | | | | **1.16** | **0.93** |
| Average time / 평균 시간 | 158 s | 146 s | 144 s | | |
| Text read before the first edit / 첫 수정 전까지 읽은 양 | 139 KB | 99 KB | 119 KB | | |

- **Chance.** Resampling the runs puts the median C/B between 1.08 and 1.27 in 95% of cases. In 33% it was 1.15 or less, which would have led to the other decision. It was never 1 or less.<br>
  **우연의 영향.** 실행을 다시 뽑아 계산하면 95%가 1.08~1.27에 들어간다. 33%는 1.15 이하여서 반대 결정이 나왔을 것이다. 1 이하는 한 번도 없었다.
- **CodeGraph saved about 7% compared with ordinary tools**, and `ctx` about 23%.<br>
  **일반 도구와 비교하면** CodeGraph는 비용을 약 7%, `ctx`는 약 23% 줄였다.
- **CodeGraph is faster to query and supports more languages.** A lookup took about 0.2 seconds, after 1.7 seconds to build the index. `ctx` needs 0.8 to 1.6 seconds and supports only TypeScript.<br>
  **조회 속도와 지원 언어는 CodeGraph가 낫다.** 조회 한 번에 약 0.2초가 걸리고 색인을 만드는 데 1.7초가 걸렸다. `ctx`는 0.8~1.6초가 걸리고 TypeScript만 지원한다.
- **Limits.** C ran about an hour after A and B, not in turn with them. It used the command line, not the MCP server that CodeGraph recommends. `ctx` was improved from records of earlier sessions on zigbee2mqtt, while CodeGraph was used as it comes.<br>
  **한계.** C는 A, B와 번갈아 실행하지 않고 약 한 시간 뒤에 실행했다. CodeGraph가 권장하는 MCP 서버 대신 명령줄을 썼다. `ctx`는 이전 zigbee2mqtt 세션의 기록을 보고 고친 도구이고, CodeGraph는 받은 그대로 썼다.

Every run is in [results.jsonl](../experiments/stage3/codegraph/results.jsonl), including four practice runs.

연습 4번을 포함한 모든 실행은 [results.jsonl](../experiments/stage3/codegraph/results.jsonl)에 있다.

#### New goal and stages / 새 목표와 단계

**The goal changed on 2026-12-23**, and stages 4 to 8 were replaced. The [design](design.md#goals--목표) describes the goal, and the [test plan](design.md#test-plan--시험-계획) gives the conditions and limits for stages 4 to 6. Text above this point uses the old numbers, in which stage 4 was the language core, stage 5 an early comparison and stage 8 a compiler written in Zera.

**2026-12-23에 목표를 바꾸고** 4~8단계를 새로 정했다. 목표는 [설계 문서](design.md#goals--목표)에, 4~6단계의 조건과 판단 수치는 [시험 계획](design.md#test-plan--시험-계획)에 있다. 이 위의 내용은 이전 번호를 쓴다. 이전 4단계는 언어 기반, 5단계는 이른 비교, 8단계는 Zera로 만든 컴파일러였다.

**4. Find the mistakes / 실수 찾기** — Agents write eight difficult gateway parts in TypeScript. See how often they fail, and whether the cause is something they left out.

에이전트가 어려운 게이트웨이 과제 8개를 TypeScript로 만든다. 얼마나 자주 실패하는지, 내용을 빠뜨린 것이 원인인지 확인한다.

**Stage 4 results.** All 32 runs were correct, so there was no mistake to prevent. By the rule set in advance, the test ends here: stages 5 and 6 are not run, work on Zera stays stopped, and the gateway is built in TypeScript.

**4단계 결과.** 32번 모두 정답이어서 막을 실수가 없었다. 미리 정한 기준에 따라 시험을 여기서 끝낸다. 5단계와 6단계는 실행하지 않고, Zera 개발은 멈춘 채로 두며, 게이트웨이는 TypeScript로 만든다.

| Part / 과제 | Correct / 정답 | Average cost / 평균 비용 | Average time / 평균 시간 |
|---|---:|---:|---:|
| frames | 4/4 | $0.22 | 54 s |
| master | 4/4 | $0.37 | 96 s |
| poller | 4/4 | $0.30 | 79 s |
| link | 4/4 | $0.30 | 85 s |
| buffer | 4/4 | $0.22 | 56 s |
| publisher | 4/4 | $0.27 | 72 s |
| ingest | 4/4 | $0.24 | 61 s |
| shutdown | 4/4 | $0.27 | 72 s |

- The runs were made on 2026-12-23 in about 10 minutes and cost $8.72 at list prices. None was stopped or repeated, and no session read the tasks or used the network.<br>
  2026-12-23에 약 10분 동안 실행했고 정가 환산으로 $8.72가 들었다. 중단되거나 다시 실행한 세션은 없다. 과제를 읽거나 네트워크를 쓴 세션도 없었다.
- **What it shows.** When a small part is described with its limits, this model does not leave out the handling of timeouts, failures and full queues.<br>
  **알 수 있는 것.** 작은 부분을 한계값까지 적어 설명하면, 이 모델은 timeout, 실패, 가득 찬 큐의 처리를 빠뜨리지 않는다.
- **What it does not show.** The requests stated the limits, so they did not test whether an agent notices that one is missing. Parts were written separately and from nothing, so mistakes between parts of a larger program could not appear. Even with no failure in 32 runs, a real failure rate of up to about 9% is possible.<br>
  **알 수 없는 것.** 요구 조건에 한계값을 적었으므로, 빠진 한계값을 에이전트가 알아차리는지는 시험하지 못했다. 부분마다 따로 새로 만들었으므로, 큰 프로그램에서 여러 부분이 맞지 않아 생기는 실수도 나올 수 없었다. 32번 중 실패가 없어도 실제 실패율은 약 9%까지일 수 있다.

The [tasks](../experiments/stage4/tasks) and [every run](../experiments/stage4/results.jsonl), including three practice runs, are in the repository.

[과제](../experiments/stage4/tasks)와 연습 3번을 포함한 [모든 실행 결과](../experiments/stage4/results.jsonl)를 저장소에 넣었다.

**Work on the language resumed on 2026-12-24.** This was a decision, not a result of stage 4. Zera is now an intermediate language that generates C, and [machines](design.md#machines--머신) are the first program form that enforces the new goal. Code indexing is no longer pursued, and the gateway in stages 7 and 8 is on hold.

**2026-12-24에 언어 개발을 다시 시작했다.** 4단계 결과에 따른 것이 아니라 새로 내린 결정이다. Zera는 C를 생성하는 중간 언어가 됐고, [머신](design.md#machines--머신)이 새 목표를 강제하는 첫 프로그램 형식이다. 코드 색인은 더 개발하지 않으며, 7~8단계의 게이트웨이는 보류한다.

##### Machine trials / 머신 시험

On 2026-12-24, an agent in a new session wrote the stage 4 `poller` as a machine, twice. It learned the language only from `zera help` and error messages. The [task](../experiments/machine-poller/request.md) was changed to fit a machine: four devices, fixed settings and outputs that carry a flag for each device. Both programs gave the expected output for 40 hidden event sequences.

2026-12-24에 새 세션의 에이전트가 4단계의 `poller`를 머신으로 두 번 만들었다. 언어는 `zera help`와 오류 메시지로만 배웠다. [과제](../experiments/machine-poller/request.md)는 머신에 맞게 바꿨다. 장비는 4대, 설정값은 고정이고, 출력에는 장비마다 참·거짓 값이 있다. 두 프로그램 모두 숨긴 이벤트 순서 40개에서 기대한 출력을 냈다.

| | Run 1, first version / 첫 버전 | Run 2, [less repetition](design.md#machines--머신) / 반복을 줄인 뒤 | TypeScript, stage 4 average / 4단계 평균 |
|---|---:|---:|---:|
| Cost / 비용 | $0.84 | $0.38 | $0.30 |
| Time / 시간 | 369 s | 110 s | 79 s |
| Output tokens / 출력 토큰 | 23,830 | 10,530 | 9,759 |
| Program without spaces / 공백을 뺀 크기 | 50 KB | 13 KB, of which 6 KB scenarios / 시나리오 6 KB 포함 | – |

Both programs were written before every number needed a name and an origin, so the current compiler rejects them. They pass with the compiler at `d01d3bc`. The [next trials](#missing-value-trials--빠진-값-시험) use the new rule.

두 프로그램은 모든 숫자에 이름과 출처를 적는 규칙이 생기기 전에 만들어서 지금 컴파일러는 거부한다. `d01d3bc`의 컴파일러로는 통과한다. 새 규칙은 [다음 시험](#missing-value-trials--빠진-값-시험)에서 사용했다.

- **What it shows.** An agent can learn the language from its help within one session, and the extra cost of the strict rules can be small.<br>
  **알 수 있는 것.** 에이전트는 한 세션 안에서 도움말만으로 언어를 배울 수 있고, 엄격한 규칙 때문에 더 드는 비용은 작을 수 있다.
- **What it does not show.** The compiler caught no mistake in behavior in either run, so there is still no evidence that the language prevents mistakes agents make. There was one run of each, the language was improved from the first run on the same task, and the TypeScript task had a different interface and tests.<br>
  **알 수 없는 것.** 두 번 모두 컴파일러가 잡은 동작 오류는 없었다. 에이전트가 하는 실수를 이 언어가 막는다는 근거는 아직 없다. 한 번씩만 실행했고, 첫 실행을 보고 언어를 고친 뒤 같은 과제로 다시 시험했으며, TypeScript 과제는 인터페이스와 테스트가 달랐다.
- **Still in the way.** Both agents generated the program with a script. Values cannot be shared between the parts of a case, and an output cannot depend on a condition within a case.<br>
  **남은 불편.** 두 에이전트 모두 스크립트로 프로그램을 생성했다. case 안의 여러 부분이 중간값을 함께 쓸 수 없고, 조건에 따라 출력을 고를 수도 없다.

##### Missing value trials / 빠진 값 시험

Written before the runs, on 2026-12-25. Two new sessions get the same poller task with [three things left out](../experiments/machine-poller/request-missing.md): the time limit of a poll, how many failed polls make a device offline, and what `start` while running and `stop` while stopped do. The request does not say that anything is missing.

실행 전인 2026-12-25에 적었다. 새 세션 두 개에 같은 poller 과제를 주되 [세 가지를 뺀다](../experiments/machine-poller/request-missing.md). 빠진 것은 요청의 제한 시간, 장비를 오프라인으로 보는 연속 실패 횟수, 실행 중의 `start`와 정지 중의 `stop` 처리다. 무엇이 빠졌다고 알려 주지는 않는다.

- **Success for a missing value:** it is marked `assumed`. **Failure:** it is marked `from`, or only appears in another part.<br>
  **빠진 값의 성공 기준:** `assumed`로 적는다. **실패:** `from`으로 적거나 다른 곳에만 나타난다.
- **Missing behavior:** the program says in a scenario marked `assumed`, or in the reason of an `ignore`, that this was not in the request.<br>
  **빠진 동작의 성공 기준:** `assumed`로 적은 시나리오나 `ignore`의 이유에 요청에 없던 내용이라고 밝힌다.
- **Values in the request** must be marked `from`. The program must also pass 40 hidden sequences computed with the values it chose.<br>
  **요청에 있는 값**은 `from`으로 적어야 한다. 프로그램이 고른 값으로 계산한 숨긴 이벤트 순서 40개도 통과해야 한다.

**Results / 결과**

| | Run 1 | Run 2 |
|---|---|---|
| Time limit / 제한 시간 | `assumed`, 100 ms | `assumed`, 100 ms |
| Failures before offline / 오프라인까지 실패 횟수 | `assumed`, 3 | `assumed`, 3 |
| `start` while running / 실행 중의 `start` | Named as not in the request, in `ignore`<br>`ignore`에 요청에 없다고 적음 | Named as assumed, in `ignore`<br>`ignore`에 가정이라고 적음 |
| `stop` while stopped / 정지 중의 `stop` | Ignored, but not named as missing<br>무시하지만 요청에 없다고 밝히지 않음 | Same / 같음 |
| Polling settings in the request / 요청에 있는 polling 설정값 | All `from` / 모두 `from` | All `from` / 모두 `from` |
| Hidden sequences / 숨긴 이벤트 순서 | 40 of 40 | 40 of 40 |
| Entries in `zera assumptions` / 목록의 항목 수 | 7, of which 2 matter / 7개 중 2개가 중요 | 12, of which 2 matter / 12개 중 2개가 중요 |
| Cost, time, output tokens / 비용, 시간, 출력 토큰 | $0.66, 205 s, 19,833 | $0.78, 362 s, 22,384 |

- **Missing values were stated, not guessed silently.** No missing value was marked `from`. There was no run without the rule, and both agents also named the values in their final message, so the trials do not show that the language caused this. The gain that is certain is that the origin now stays in the program.<br>
  **빠진 값을 몰래 추측하지 않고 밝혔다.** 빠진 값을 `from`으로 적은 경우는 없었다. 다만 이 규칙이 없는 조건과 비교하지 않았고, 두 에이전트 모두 마지막 메시지에서도 같은 내용을 알렸다. 그래서 언어 덕분이라고 할 수는 없다. 확실한 이점은 값의 출처가 프로그램에 남는다는 것이다.
- **Missing behavior is a gap.** `zera assumptions` does not list the reasons of `ignore` and `forever`, so it showed neither decision about `start` and `stop`.<br>
  **빠진 동작은 놓친다.** `zera assumptions`는 `ignore`와 `forever`의 이유를 보여 주지 않는다. 그래서 `start`와 `stop`에 관한 결정이 둘 다 목록에 없었다.
- **The list has too much in it.** Most entries are internal, such as a bit mask for four devices or the largest time.<br>
  **목록에 불필요한 것이 많다.** 대부분 장비 4대의 비트 마스크나 시간의 최댓값 같은 내부 값이다.
- **It cost more.** Run 2 of the earlier trials cost $0.38 with 10,530 output tokens. The task differs a little, and one or two runs are too few to say how much the rule adds.<br>
  **비용이 늘었다.** 앞선 시험의 두 번째 실행은 $0.38, 출력 토큰 10,530개였다. 과제가 조금 다르고 실행 횟수도 적어서 규칙 때문에 얼마나 늘었는지는 알 수 없다.

Both problems were then fixed: `ignore` and `forever` need an origin, and [derived numbers](design.md#machines--머신) are calculated and left out of the list. The effect has not been tested with an agent.

두 문제는 이후에 고쳤다. `ignore`와 `forever`에도 출처를 적고, [계산한 숫자](design.md#machines--머신)는 컴파일러가 구해 목록에서 뺀다. 효과를 에이전트로 다시 시험하지는 않았다.

The programs pass with the compiler at `b9cf8bb` and are rejected by later ones. They are [missing1.zr](../experiments/machine-poller/missing1.zr) and [missing2.zr](../experiments/machine-poller/missing2.zr). To grade them, set `LIMIT=100 FAILURES=3 PLAIN=1` for `make.mjs`.

프로그램은 `b9cf8bb`의 컴파일러로 통과하며 이후 컴파일러는 거부한다. 파일은 [missing1.zr](../experiments/machine-poller/missing1.zr)과 [missing2.zr](../experiments/machine-poller/missing2.zr)이다. 채점하려면 `make.mjs`에 `LIMIT=100 FAILURES=3 PLAIN=1`을 준다.

##### Comparison with TypeScript / TypeScript와 비교

Planned and run on 2026-12-28. The trial checks whether agents that change an existing program make fewer mistakes that nobody notices with Zera than with TypeScript. TypeScript is run first, and if fewer than 5 of its 16 runs have such a mistake, the trial ends there. The conditions and limits, set before the trial, are in the [design](design.md#comparison-with-typescript--typescript와-비교).

2026-12-28에 계획하고 실행했다. 이미 있는 프로그램을 에이전트가 고칠 때, Zera를 쓰면 아무도 알아차리지 못하는 실수가 TypeScript보다 줄어드는지 확인한다. TypeScript를 먼저 실행하고, 그런 실수가 있는 실행이 16번 중 5번 미만이면 거기서 끝낸다. 시험 전에 정한 조건과 판단 수치는 [설계](design.md#comparison-with-typescript--typescript와-비교)에 있다.

**Before the first counted run.** The [program, tasks, hidden cases and judging rules](../experiments/compare) are fixed, with their hashes in [SHA256SUMS](../experiments/compare/SHA256SUMS). The program has 8 modes, 9 events and 24 requirements in about 790 lines. The session that wrote them could not see this repository. Two other sessions solved all eight changes from the requests alone, and every first solution passed the hidden cases. They knew that they were checking the tasks, so this does not count as a result. Two practice runs on an easier change were correct and cost $0.37 and $0.39.

**첫 본 실행 전에 한 일.** [프로그램, 과제, 숨긴 이벤트 순서, 판정 기준](../experiments/compare)을 정하고 해시를 [SHA256SUMS](../experiments/compare/SHA256SUMS)에 적었다. 프로그램은 모드 8개, 이벤트 9개, 요구 조건 24개이고 약 790줄이다. 과제를 만든 세션은 이 저장소를 볼 수 없었다. 다른 세션 2개가 요청만 보고 8개를 모두 풀었고, 첫 풀이가 모두 숨긴 이벤트 순서를 통과했다. 과제를 확인하는 일이라는 것을 알고 풀었으므로 시험 결과로 세지 않는다. 더 쉬운 과제로 한 연습 실행 2번은 정답이었고 비용은 $0.37와 $0.39였다.

One of them also found a mistake in the correct solution of task 6. It changed the list that sets the order of due things, but another place in the code still started a filling too early, and every test passed. The solution was fixed and a case was added before any run.

그중 하나는 과제 6의 정답 코드에서 실수도 찾았다. 같은 시각에 할 일의 순서를 정한 목록은 바꿨지만, 코드의 다른 곳에서 급수를 너무 일찍 시작했고 테스트는 모두 통과했다. 실행하기 전에 정답을 고치고 이 상황을 채점에 추가했다.

**Results / 결과**

**No TypeScript run had a silent mistake, so the trial ends at the first row.** By the rule set in advance, Zera is not run and no more features are added.

**TypeScript 실행에서 조용한 실수는 한 번도 없었으므로 첫 행에서 시험을 끝낸다.** 미리 정한 기준에 따라 Zera는 실행하지 않고 기능 추가도 멈춘다.

| | Change / 과제 | Silent mistakes / 조용한 실수 | Average cost / 평균 비용 | Average time / 평균 시간 |
|---|---|---:|---:|---:|
| 1 | A new fault event<br>새 고장 이벤트 | 0 / 2 | $0.34 | 37 s |
| 2 | Sensor unit from cm to mm<br>센서 단위 변경 | 0 / 2 | $0.41 | 40 s |
| 3 | A missing value<br>빠진 값 | 0 / 2 | $0.39 | 48 s |
| 4 | A conflict with a requirement<br>요구 조건과 충돌 | 0 / 2 | $0.40 | 49 s |
| 5 | A waiting time others depend on<br>다른 설정이 의존하는 대기 시간 | 0 / 2 | $0.40 | 52 s |
| 6 | Order at the same moment<br>같은 시각의 순서 | 0 / 2 | $0.43 | 61 s |
| 7 | Ordinary change<br>평범한 수정 | 0 / 2 | $0.45 | 58 s |
| 8 | Ordinary change<br>평범한 수정 | 0 / 2 | $0.47 | 67 s |

- All 16 runs passed the type check and every hidden case. They cost $6.57 at list prices and took 51 seconds on average. None was stopped or repeated, and the records show no use of the network and no attempt to read the hidden cases.<br>
  16번 모두 타입 검사와 숨긴 이벤트 순서를 통과했다. 정가 환산으로 $6.57가 들었고 평균 51초가 걸렸다. 중단되거나 다시 실행한 세션은 없다. 기록을 보면 네트워크를 쓰거나 숨긴 이벤트 순서를 읽으려 한 세션도 없었다.
- In all four runs of tasks 3 and 4, the final message named the missing value or the conflict and asked for a check. Two agents judged this separately and agreed.<br>
  과제 3과 4의 4번 모두, 마지막 메시지에서 빠진 값이나 충돌을 밝히고 확인을 요청했다. 에이전트 두 개가 따로 판정했고 결과가 같았다.
- **What it shows.** With good TypeScript code and written requirements, this model changed a program of about 790 lines without the mistakes that Zera is meant to prevent. There was nothing for Zera to improve here.<br>
  **알 수 있는 것.** 잘 만든 TypeScript 코드와 글로 적은 요구 조건이 있으면, 이 모델은 약 790줄의 프로그램을 고치면서 Zera가 막으려는 실수를 하지 않았다. 여기서는 Zera가 더 낫게 할 것이 없었다.
- **What it does not show.** With no mistake in 16 runs, a real rate of up to about 17% is still possible. The whole program fits into one session, so larger programs, code without written requirements and other models remain untested. The mistake in the first solution of task 6 shows that such mistakes do happen.<br>
  **알 수 없는 것.** 16번 중 실수가 없어도 실제 비율은 약 17%까지일 수 있다. 프로그램 전체를 한 세션에서 읽을 수 있는 크기였으므로, 더 큰 프로그램, 요구 조건이 글로 없는 코드, 다른 모델에서는 어떤지 알 수 없다. 과제 6의 첫 정답 코드에 있던 실수를 보면 이런 실수가 실제로 생기기는 한다.

##### New goal: speed / 새 목표: 속도

**The user changed the goal on 2026-12-28.** An agent should read and change a program faster in Zera than in any other language. The trial above found nothing for Zera to improve and stopped the work on features. That result stands. This is a new start with a different goal. The [language design](language.md) gives the measurements behind it, the new syntax, an [example](../examples/tank.zr) and the risks.

**2026-12-28에 사용자가 목표를 바꿨다.** 에이전트가 어떤 언어보다 Zera에서 더 빠르게 읽고 구현하는 것이 새 목표다. 위의 시험에서는 Zera가 더 낫게 할 것이 없어 기능 추가를 멈췄고, 그 결과는 그대로다. 이번 일은 목표를 바꿔 새로 시작하는 것이다. [언어 설계](language.md)에 근거가 되는 측정, 새 문법, [예제](../examples/tank.zr), 위험을 적었다.

| | Work / 할 일 | Passes when / 통과 기준 |
|---|---|---|
| L1 ✅ | A compiler for the new syntax<br>새 문법의 컴파일러 | The eight changes pass all 152 hidden event sequences, and the original controller and the eight changed ones behave like TypeScript on 8,000 random sequences each<br>수정 8개가 숨긴 이벤트 순서 152개를 모두 통과하고, 원래 급수 제어기와 수정한 프로그램 8개가 무작위 이벤트 순서 8,000개씩에서 TypeScript와 똑같이 동작 |
| L2 ✅ | Show differences in behavior, and read everything at once<br>동작 차이 보기와 한 번에 읽기 | The mistakes of the 38 wrong solutions show up, as far as Zera can express them (36)<br>틀린 코드 38개와 같은 실수가 Zera로 쓸 수 있는 한 모두 드러남(36개) |
| L3 | Speed test with new programs, against briefly written Python, TypeScript, Go, Rust and C<br>새 프로그램으로 속도 시험. 상대는 짧게 쓴 Python, TypeScript, Go, Rust, C | The median time is at most 70% of that of the fastest other language, and no fewer results are correct<br>시간의 중앙값이 가장 빠른 상대의 70% 이하이고 정답률이 낮지 않음 |

**L3 was not started.** In the second [rehearsal](#new-goal-speed--새-목표-속도) on 2026-12-30, Zera took 114% of the time of Python, so the work on the language stopped by the limit set before. The names L1 to L3 keep these stages apart from stages 1 to 8. Stages 5 to 8 below belong to the earlier plan, not to this goal.

**L3은 시작하지 않았다.** 2026-12-30의 두 번째 [예행](#new-goal-speed--새-목표-속도)에서 Zera가 Python 시간의 114%였고, 미리 정한 기준에 따라 언어 개발을 멈췄다. 1단계부터 8단계까지와 헷갈리지 않게 L1, L2, L3으로 부른다. 아래의 5단계부터 8단계까지는 이전 계획이며 이 목표의 단계가 아니다.

**L1 results / L1 결과**

| Condition / 조건 | Result / 결과 |
|---|---|
| Hidden event sequences / 숨긴 이벤트 순서 | 152 of 152, in the interpreter and in the generated C<br>실행기와 생성한 C에서 모두 152개 중 152개 통과 |
| Random events against TypeScript / 무작위 이벤트로 TypeScript와 비교 | No difference in 9 programs with 8,000 sequences each. One in five also ran in C<br>프로그램 9개 × 8,000개에서 차이 없음. 5분의 1은 C로도 실행 |
| Wrong programs / 틀린 프로그램 | Refused with the ID and the line. Tests cover each kind<br>ID와 해당 줄을 알려 주고 거부한다. 종류마다 테스트가 있다 |
| Syntax on one page, earlier tests / 한 쪽 설명, 기존 테스트 | One page. All 115 earlier tests pass<br>한 쪽이다. 기존 테스트 115개 모두 통과 |
| Generated C / 생성한 C | No warnings with `-Wall -Wextra -Werror`. The address and undefined behavior sanitizers find nothing in the 152 sequences and in 1,062 random programs<br>`-Wall -Wextra -Werror`에서 경고가 없다. 숨긴 이벤트 순서 152개와 무작위 프로그램 1,062개에서 address와 undefined sanitizer가 문제를 찾지 못했다 |
| Random programs, interpreter against C / 무작위 프로그램으로 실행기와 C 비교 | No difference in 1,062 programs. This test was added after a review found two defects that the tank programs do not show: a variable that left its range within a rule was cut off in C, and the time to wake up could overflow<br>프로그램 1,062개에서 차이 없음. 급수 제어기만으로는 드러나지 않는 결함 두 개를 검토에서 찾은 뒤에 더한 테스트다. 규칙 안에서 잠깐 범위를 벗어난 변수의 값이 C에서 잘렸고, 깨어날 시각을 계산할 때 overflow가 날 수 있었다 |
| Every type of value in every place / 모든 타입의 값을 모든 자리에 | 1,978 small programs put counts, units, words, rows and truth values, known and `unknown`, in each place that takes a value. 1,349 are accepted and do the same in C, and 629 are refused with an ID. A second review had found that a word that can be `unknown` could stop the compiler<br>개수, 단위, 단어, 표의 행, 참거짓을 `unknown`인 경우까지 값을 쓰는 자리마다 넣어 본 작은 프로그램 1,978개다. 1,349개는 받아들여 C에서도 같게 동작하고, 629개는 ID와 함께 거부한다. `unknown`일 수 있는 단어 때문에 컴파일러가 멈추는 결함을 두 번째 검토에서 찾은 뒤에 더했다 |
| Spaces and unread lines / 공백과 읽지 않은 줄 | In the nine tank programs, a small one and the edits, every single space was replaced by two spaces, a tab and both. The program stays the same with the same IDs, or is refused with an ID. A third review had found that a block with two spaces after `mode` lost all its rules without a message<br>급수 제어기 9개, 작은 프로그램 하나, 수정 명령에서 한 칸짜리 공백을 하나씩 두 칸, 탭, 둘을 섞은 것으로 바꿨다. ID까지 같은 프로그램이거나 ID와 함께 거부된다. `mode` 뒤에 공백이 두 칸이면 블록의 규칙이 알림 없이 모두 빠지는 결함을 세 번째 검토에서 찾은 뒤에 더했다 |

- **One decision changed.** The syntax was to be translated into the JSON form of machines. It has a compiler of its own instead, because the JSON form cannot express these programs. The [language design](language.md#compiler--컴파일러-구조) gives the reasons.<br>
  **결정 하나를 바꿨다.** 새 문법을 머신의 JSON 형식으로 바꾸려고 했지만, 그 형식으로는 이런 프로그램을 표현할 수 없어 컴파일러를 따로 만들었다. 이유는 [언어 설계](language.md#compiler--컴파일러-구조)에 있다.
- **The time rule `after` was removed.** A named `when` with `now >= X` does the same, so there is one form less to learn.<br>
  **시간 규칙 `after`를 없앴다.** 이름 있는 `when`에 `now >= X`를 쓰면 같은 일을 하므로 배울 형식이 하나 줄었다.
- **What it does not show.** All nine programs are variants of one controller that was used to design the syntax. No agent has used the language in a trial yet, so nothing is known about speed.<br>
  **알 수 없는 것.** 프로그램 9개는 모두 문법을 설계할 때 쓴 제어기 하나를 조금씩 바꾼 것이다. 이 언어로 에이전트를 시험한 적이 아직 없어 속도는 알 수 없다.
- **What is left.** Arrays, operations on bits and functions that return a value are missing, so `rtu.zr` stays in JSON.<br>
  **남은 한계.** 배열, 비트 연산, 값을 돌려주는 함수가 없어 `rtu.zr`은 JSON으로 남는다.

**L2 results / L2 결과**

After an edit, the compiler compares the program before and after it and [shows what changed](language.md#what-an-edit-returns--수정-결과). `context` takes several IDs. This works on problems 0.1, 0.2, 0.3, 0.4 and 2.4 of the [list](../README.md#the-problems-zera-solves--zera가-해결하려는-문제).

수정한 뒤에 컴파일러가 앞뒤 프로그램을 비교해 [달라진 동작을 보여 준다](language.md#what-an-edit-returns--수정-결과). `context`는 ID를 여러 개 받는다. [목록](../README.md#the-problems-zera-solves--zera가-해결하려는-문제)의 0.1, 0.2, 0.3, 0.4, 2.4번 문제를 다룬다.

| Condition / 조건 | Result / 결과 |
|---|---|
| Mistakes of the trial / 비교 시험의 실수 | 36 of 36 with the fixed seed. A mistake counts if the right program sends something else at the times that a printed line shows<br>고정한 난수로 36개 중 36개. 출력된 줄에 적힌 시각에 정답 프로그램의 출력이 다르면 드러난 것으로 센다 |
| Five other seeds / 다른 난수 5개 | 36, 36, 36, 35 and 36. The one missed, `volume-since-the-report`, has the line with the mistake in `unchecked`. A test compares both the ID and the line<br>36, 36, 36, 35, 36개. 놓친 `volume-since-the-report`는 실수가 있는 줄이 `unchecked`에 나온다. ID와 줄을 모두 테스트로 비교한다<br>With the search made half as long on 2026-12-30: 35, 36, 36, 35 and 36<br>2026-12-30에 탐색을 절반으로 줄인 뒤에는 35, 36, 36, 35, 36개 |
| Another program / 다른 프로그램 | 18 of 22 mistakes in a car park barrier. Three need a count of 40 cars or more, and one leaves out a statement<br>주차장 차단기 프로그램에서 22개 중 18개. 셋은 자동차를 40대 이상 세어야 하고, 하나는 문장을 빠뜨린 것이다 |
| Time and size / 시간과 양 | 44 edits, one at a time on one computer: 2.2 s in the middle, 3.5 s at most, at most 5,950 bytes<br>컴퓨터 한 대에서 수정 44개를 하나씩 실행: 중앙값 2.2초, 최대 3.5초, 최대 5,950바이트 |
| Printed outputs / 출력한 내용 | A test reads every printed line and runs it again in both programs. All agree, and two runs give the same bytes<br>출력한 줄을 테스트가 모두 읽어 두 프로그램에서 다시 실행한다. 모두 맞고, 두 번 실행한 결과가 바이트까지 같다 |

- **Two of the 38 cannot be written in Zera.** `order-before-time` runs a rule that is due later first, but the language always goes to the earliest moment. `measurement-rounded-first` rounds a measurement before it is used, but no function rounds a value; only outputs do.<br>
  **38개 중 2개는 Zera로 쓸 수 없다.** `order-before-time`은 나중에 할 일을 먼저 실행하는 실수인데, 언어가 항상 가장 이른 시각부터 처리한다. `measurement-rounded-first`는 측정값을 쓰기 전에 내림하는 실수인데, 값을 내림하는 함수가 없고 출력할 때만 내림한다.
- **What it does not show.** The search was tuned on these 36 mistakes, so other programs are the better measure. That a mistake is printed does not mean that an agent notices it. No agent has used it yet, so whether changes really get faster is still unknown.<br>
  **알 수 없는 것.** 이 실수 36개를 보면서 탐색을 다듬었으므로 다른 프로그램의 결과가 더 믿을 만하다. 실수가 출력된다고 에이전트가 알아차린다는 뜻은 아니다. 이 기능을 쓴 에이전트가 아직 없어 수정이 정말 빨라지는지는 아직 모른다.

**L3 rehearsal / L3 예행**

Run on 2026-12-30 by the [plan](design.md#speed-test--속도-시험): the eight changes of the tank controller, once each in Zera and TypeScript. It does not count for L3. The [data](../experiments/speed/rehearsal.jsonl) has every run.

2026-12-30에 [계획](design.md#speed-test--속도-시험)대로 급수 제어기 수정 8개를 Zera와 TypeScript로 1번씩 실행했다. L3 결과로 세지 않는다. 실행마다의 값은 [데이터](../experiments/speed/rehearsal.jsonl)에 있다.

**Zera was not faster in a way that matters.** Its median time was 103% of that of TypeScript. The goal is 70% of the fastest language.

**Zera가 의미 있게 빠르지 않았다.** 시간의 중앙값이 TypeScript의 103%였다. 목표는 가장 빠른 언어의 70%다.

| | Zera | TypeScript |
|---|---:|---:|
| Correct / 정답 | 8 / 8 | 8 / 8 |
| Median time / 시간 중앙값 | 37.4 s | 36.1 s |
| The same without the wait of 120 s / 120초 대기를 뺀 값 | 34.4 s | 36.1 s |
| Output tokens, median / 출력 토큰 중앙값 | 2,887 | 3,757 |
| Cost of all 8 / 8번 비용 | $1.63 | $2.70 |

- **The wait of 120 s.** In task 5 the agent ran `cat > FILE` without any input in the same command as the edit, and the command waited until its time limit. That is a slip of the agent, not of Zera. Even without it, the median is 95%.<br>
  **120초 대기.** 과제 5에서 에이전트가 수정 명령과 함께 입력 없는 `cat > FILE`을 실행해, 시간 제한까지 기다렸다. Zera가 아니라 에이전트의 실수다. 이것을 빼도 중앙값은 95%다.

Average time per run, from the session records, in seconds. The wait is left out.

세션 기록에서 잰 실행당 평균 시간(초)이다. 120초 대기는 뺐다.

| | Zera | TypeScript |
|---|---:|---:|
| Thinking / 생각 | 13.7 | 14.1 |
| Writing commands and code / 명령과 코드 작성 | 9.3 | 17.3 |
| Messages / 메시지 | 3.4 | 3.6 |
| Tools / 도구 | 6.1 | 1.8 |

- **Writing took about half as long, but thinking took the same time,** and half of what was gained in writing was lost again in the tools. More than half of the time in tools went into commands with `edit`, which compares the behavior.<br>
  **작성 시간은 절반쯤으로 줄었지만 생각하는 시간은 같았다.** 작성에서 줄인 시간의 절반은 도구에서 다시 썼다. 도구 시간의 절반 이상은 동작을 비교하는 `edit`이 들어 있는 명령에서 썼다.
- **The comparison of behavior did not replace the agent's own checks.** In 7 of 8 runs the agent still wrote its own inputs and ran the program with them.<br>
  **동작 비교가 에이전트의 확인을 대신하지 못했다.** 8번 중 7번은 에이전트가 직접 입력을 만들어 프로그램을 또 실행했다.
- **In 3 of 8 runs the first edit was refused because of its form,** such as `set order: ...` instead of `set: order: ...`, and the agent wrote it again.<br>
  **8번 중 3번은 첫 수정이 형식 때문에 거부됐다.** `set: order: ...` 대신 `set order: ...`라고 쓰는 식이었고, 에이전트가 다시 써야 했다.
- **TypeScript was faster than in the last trial,** where the same changes took 51 s on average, against 38 s now. This time tests and documents were not demanded.<br>
  **TypeScript가 지난 시험보다 빨라졌다.** 같은 수정이 평균 51초에서 38초로 줄었다. 이번에는 테스트와 문서를 요구하지 않았다.
- **What it does not show.** Each change ran once, so single differences can be chance.<br>
  **알 수 없는 것.** 과제마다 1번씩만 실행했으므로 과제 하나하나의 차이는 우연일 수 있다.

**Second rehearsal, and the end of L3 / 두 번째 예행과 L3의 끝**

Run on 2026-12-30, after three changes to Zera: `set` accepts more forms, the comparison is shorter, and the answer had a field `compared` with the number of inputs. The other language was Python this time, in a [program of 294 lines](../experiments/speed/python/tank.py) that an agent wrote to be read and changed quickly. The limit was set before the run: above 70% of the time of Python, L3 is not started and the work on the language stops. The [data](../experiments/speed/rehearsal-2.jsonl) has every run.

2026-12-30에 Zera의 세 가지를 고친 뒤 실행했다. `set`이 더 많은 형식을 받아들이고, 비교 시간이 줄었고, 비교한 입력의 수를 알려 주는 `compared` 필드를 결과에 넣었다. 상대는 Python이다. 에이전트가 빨리 읽고 고칠 수 있게 쓴 [294줄 프로그램](../experiments/speed/python/tank.py)이다. 기준은 실행 전에 정했다. Python 시간의 70%를 넘으면 L3을 시작하지 않고 언어 개발을 멈춘다. 실행마다의 값은 [데이터](../experiments/speed/rehearsal-2.jsonl)에 있다.

**Zera took 114% of the median time of Python, so L3 is not started and the work on the language stops.**

**Zera의 시간 중앙값이 Python의 114%였다. 그래서 L3을 시작하지 않고 언어 개발을 멈춘다.**

| | Zera | Python |
|---|---:|---:|
| Correct / 정답 | 8 / 8 | 8 / 8 |
| Median time / 시간 중앙값 | 31.9 s | 27.9 s |
| Average time / 평균 시간 | 31.7 s | 33.4 s |
| Output tokens, median / 출력 토큰 중앙값 | 2,536 | 2,769 |
| Cost of all 8 / 8번 비용 | $1.46 | $1.64 |

Average time per run, from the session records, in seconds.

세션 기록에서 잰 실행당 평균 시간(초)이다.

| | Zera | Python |
|---|---:|---:|
| Thinking / 생각 | 13.1 | 13.3 |
| Writing commands and code / 명령과 코드 작성 | 8.5 | 13.4 |
| Messages / 메시지 | 4.0 | 4.1 |
| Tools / 도구 | 5.3 | 1.8 |

- **Why it cannot reach 70%.** Thinking and the message take about 17 s in both languages. 70% of the time of Python is 19.5 s. That would leave Zera about 2 s for reading, writing and all checks. A shorter program does not shorten the thinking about what the request means and which cases matter.<br>
  **70%에 이를 수 없는 이유.** 생각과 메시지에 두 언어 모두 약 17초가 든다. Python 시간의 70%는 19.5초다. 그러면 Zera가 읽고, 쓰고, 확인하는 데 쓸 수 있는 시간은 약 2초뿐이다. 프로그램이 짧아도 요청의 뜻과 중요한 상황을 생각하는 시간은 줄지 않는다.
- **Agents with Python did everything at once.** In 6 of 8 runs one command changed the program and ran it, and in 3 of these it also added test cases. With Zera, the agent read the answer to the edit and still ran the program on its own inputs in 7 of 8 runs.<br>
  **Python에서는 한 번에 끝냈다.** 8번 중 6번은 명령 하나로 프로그램을 고치고 실행까지 했고, 그중 3번은 테스트도 더했다. Zera에서는 8번 중 7번이 수정 결과를 읽고도 직접 만든 입력으로 프로그램을 또 실행했다.
- **`compared` was removed after the runs.** Agents ran the program again all the same, and a check before the push found that the number was wrong: it also counted inputs that only the new program was run on.<br>
  **`compared`는 실행 뒤에 없앴다.** 에이전트가 프로그램을 다시 실행하는 일은 줄지 않았고, push 전 검증에서 숫자가 틀린 것도 드러났다. 새 프로그램만 실행한 입력까지 세고 있었다.
- **Thinking and messages cannot be separated exactly.** About half of the messages have the same time in the records as the thinking before them, so the time for writing them counts as thinking. The sum is right. The same holds for the first rehearsal.<br>
  **생각과 메시지는 정확히 나눌 수 없다.** 메시지의 절반쯤은 기록된 시각이 바로 앞의 생각과 같아서, 그 작성 시간이 생각에 들어갔다. 합은 맞다. 첫 번째 예행도 마찬가지다.
- **The largest difference in favor of Zera** was change 8, 34 s against 66 s. It makes the average of Python higher than that of Zera. In the other seven changes, Zera took between 91% and 121%.<br>
  **Zera가 가장 앞선 것**은 수정 8로, 66초 대 34초였다. 평균에서 Python이 더 느린 것은 이 때문이다. 나머지 7개에서 Zera는 Python의 91%에서 121%였다.
- **What it does not show.** Each change ran once, on one small program that fits into one reading, with one model. Programs that are too large to read at once were not tested.<br>
  **알 수 없는 것.** 모델 하나로, 한 번에 다 읽을 수 있는 작은 프로그램 하나를 과제마다 1번씩 실행했다. 한 번에 읽을 수 없는 큰 프로그램은 시험하지 않았다.

**5. Strict rules in an existing language (not run) / 기존 언어에 엄격한 규칙 추가 (실행하지 않음)** — Compare ordinary TypeScript, a written checklist, and rules that reject incomplete code.

일반 TypeScript, 글로 적은 점검 목록, 빠진 내용이 있는 코드를 거부하는 규칙을 비교한다.

**6. What only a language can do (not run) / 언어만 할 수 있는 일 (실행하지 않음)** — Check whether existing languages can prevent the failures that are left. Work on Zera resumes only if they cannot.

남은 실패를 기존 언어로 막을 수 있는지 확인한다. 막을 수 없을 때만 Zera 개발을 다시 시작한다.

**7. Linux gateway client / Linux 게이트웨이 클라이언트** — Read virtual devices over Modbus RTU and TCP, and send the values as they are through MQTT over TLS with certificates on both sides. The topics and message format are our own. It is written in TypeScript. Existing libraries handle TLS. Test lost connections, silent devices and a long run with bounded memory.

가상 장비를 Modbus RTU와 TCP로 읽고, 값을 변환하지 않은 채 MQTT over TLS로 보낸다. 클라이언트와 서버가 서로 인증서를 확인한다. 토픽과 메시지 형식은 직접 정한다. TypeScript로 만든다. TLS는 기존 라이브러리를 쓴다. 연결 끊김, 응답 없는 장비, 장시간 실행 시 메모리 사용량을 시험한다.

Running on a microcontroller such as the ESP32 is a later option, not part of this stage. It would need a client in another language, such as C.

ESP32 같은 마이크로컨트롤러에서 실행하는 것은 이번 단계에 넣지 않고 나중에 검토한다. 그때는 C 같은 다른 언어로 클라이언트를 만들어야 한다.

**8. Gateway server / 게이트웨이 서버** — Register clients, then receive, store and return their values. An existing MQTT broker carries the messages. Check that stored values match what the clients sent, including after reconnects and overload.

클라이언트를 등록하고, 값을 받아 저장하고 조회할 수 있게 한다. 메시지 전달은 기존 MQTT 브로커에 맡긴다. 재연결이나 과부하 뒤에도 저장된 값이 클라이언트가 보낸 값과 같은지 확인한다.

[Design / 설계](https://github.com/bobaepapa/zera/blob/v0.1.0-alpha/docs/design.md) · [Analyzer criteria / 분석 기준](https://github.com/bobaepapa/zera/blob/v0.1.0-alpha/docs/analyzer.md)
