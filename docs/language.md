# A language for speed · 속도를 위한 언어

**This is a design. Nothing in the new syntax compiles yet.** What works today is described in the [README](../README.md) and the [design](design.md).

**이 문서는 설계다. 새 문법은 아직 하나도 컴파일되지 않는다.** 지금 동작하는 것은 [README](../README.md)와 [설계 문서](design.md)에 있다.

## Goal · 목표

**An agent should read and change a program faster in Zera than in any other language.** The user set this goal on 2026-12-28. The time from a request to a verified change comes first. Token cost, compile time and code size come second.

**에이전트가 어떤 언어보다 Zera에서 더 빠르게 읽고 구현하는 것이 목표다.** 2026-12-28에 사용자가 정했다. 요청을 받아 검증된 수정을 마칠 때까지의 시간이 먼저다. 토큰 비용, 컴파일 속도, 코드 크기는 그다음이다.

The change does not overturn the last result. The [comparison trial](progress.md#comparison-with-typescript--typescript와-비교) found no silent mistake in TypeScript, so by its rule the work on features stopped. This is a new start with a different goal.

목표를 바꿨다고 지난 결과가 뒤집히는 것은 아니다. [비교 시험](progress.md#comparison-with-typescript--typescript와-비교)에서 TypeScript에 조용한 실수가 없었고, 미리 정한 기준에 따라 기능 추가를 멈췄다. 이번 일은 목표를 바꿔 새로 시작하는 것이다.

## Where the time goes · 시간이 드는 곳

These times come from the records of agent sessions with Claude Opus 5.6 that changed existing TypeScript programs. Some activities overlap, so the parts do not add up exactly. The [roadmap](progress.md) gives 51 s and 158 s for the same runs, because it uses the whole time reported by the tool that ran the sessions, while these values come from the times in the session records.

기존 TypeScript 프로그램을 고친 Claude Opus 5.6 세션의 기록에서 잰 시간이다. 일부가 겹쳐 합이 조금 다르다. [개발 계획](progress.md)에는 같은 실행의 평균이 51초와 158초로 적혀 있다. 그쪽은 실행 도구가 보고한 전체 시간이고, 여기서는 세션 기록의 시각으로 재서 조금 다르다.

| Average per run / 실행당 평균 | About 790 lines, 16 runs<br>약 790줄, 16번 | 13,000 to 27,000 lines, 24 runs<br>1만 3천에서 2만 7천 줄, 24번 |
|---|---:|---:|
| Whole run / 전체 | 50 s | 157 s |
| Thinking / 생각 | 21 s | 44 s |
| Writing commands, code and tests / 명령, 코드, 테스트 작성 | 26 s | 48 s |
| Messages / 메시지 | 2 s | 5 s |
| Tools / 도구 | 3 s | 65 s |
| Finding and reading code before the first edit / 첫 수정 전에 코드를 찾고 읽기 | 6 s (12%) | 29 s (19%) |

The column "13,000 to 27,000 lines" is condition A of the [repeat of stage 3](progress.md#stage-3-repeat--3단계-재시험). The last row is not an extra part. It is counted in the rows above it.

"1만 3천에서 2만 7천 줄" 열은 [3단계 재시험](progress.md#stage-3-repeat--3단계-재시험)의 조건 A다. 마지막 행은 따로 더하는 시간이 아니라 위 행에 이미 들어 있다.

**What the 16 short runs wrote.** Of the new text, tests were 45%, code 21%, messages 21% and the requirements document 12%. On average that is 3,349, 1,572, 1,573 and 874 bytes. All of it is ASCII, so the number of characters is the same.

**짧은 실행 16번에서 새로 쓴 것.** 테스트가 45%, 코드가 21%, 메시지가 21%, 요구 조건 문서가 12%다. 평균은 차례로 3,349바이트, 1,572바이트, 1,573바이트, 874바이트다. 모두 ASCII라서 글자 수도 같다.

**Other languages.** An [outside measurement](https://dev.to/mame/which-programming-language-is-best-for-claude-code-508a) had Opus 4.6 add a feature to a small program, 20 times for each language. Its author says that no single cause can be named.

**다른 언어.** [외부 측정](https://dev.to/mame/which-programming-language-is-best-for-claude-code-508a)에서는 Opus 4.6이 작은 프로그램에 기능을 추가했다. 언어마다 20번 실행한 평균이다. 작성자는 원인 하나를 특정할 수 없다고 했다.

| Ruby | Python | Go | Rust | TypeScript | C | Haskell |
|---:|---:|---:|---:|---:|---:|---:|
| 40.0 s | 41.8 s | 54.1 s | 60.1 s | 63.1 s | 90.8 s | 99.6 s |

Short code alone is not enough: the Haskell program had only 224 lines, but adding the feature took longest in it, among all 15 setups measured. A language the model knows less also costs more. In [another study](https://arxiv.org/abs/2607.22807), three open-weight models used 1.4 to 1.7 times as many tokens for OCaml as for Python.

코드가 짧다고 빠른 것은 아니다. Haskell 프로그램은 224줄로 짧았지만, 측정한 15개 구성 중 기능 추가에서 가장 느렸다. 모델에 덜 익숙한 언어는 비용도 더 든다. [다른 연구](https://arxiv.org/abs/2607.22807)에서는 공개 가중치 모델 3개가 OCaml에 Python의 1.4배에서 1.7배에 이르는 토큰을 썼다.

**Our conclusion.** At both sizes, producing tokens one after another takes the most time. Thinking, writing and messages make up about 94% of the measured parts in the small program and about 60% in the large ones. In large programs, checks and tests are the second bottleneck: tools take about 40%, and about 63 s of those 65 s are checks and tests. Finding and reading code before the first edit takes 12% and 19% of the whole run. Two things make the tokens many: writing the same content in code, tests and documents, and working out by thought what a change affects.

**결론.** 두 크기 모두 토큰을 차례로 만들어 내는 시간이 가장 크다. 생각, 작성, 메시지를 합치면 측정한 항목의 합에서 작은 코드는 약 94%, 큰 코드는 약 60%다. 큰 코드에서는 검사와 테스트가 두 번째 병목이다. 도구가 약 40%이고, 그 65초 중 약 63초가 검사와 테스트다. 첫 수정 전에 코드를 찾고 읽는 시간은 전체의 12%와 19%다. 만들어 내는 토큰이 많은 원인은 두 가지다. 같은 내용을 코드, 테스트, 문서에 여러 번 쓰는 것과, 수정이 어디에 영향을 주는지 생각으로 추론하는 것이다.

## Core rules · 핵심 규칙

The numbers in the last column refer to [the problems Zera solves](../README.md#the-problems-zera-solves--zera가-해결하려는-문제).

마지막 열은 [Zera가 해결하려는 문제](../README.md#the-problems-zera-solves--zera가-해결하려는-문제)의 번호다.

| | Rule / 규칙 | Problem / 문제 |
|---|---|---|
| 1 | **One fact is written in one place.** A value that depends on another is a formula. A rule for all modes is written once, in `every mode`<br>**한 가지 사실은 한 곳에만 쓴다.** 다른 값에 의존하는 값은 식으로 쓴다. 모든 모드에 적용되는 규칙은 `every mode`에 한 번만 쓴다 | 0.1 |
| 2 | **The language handles time and order.** The compiler makes the timers and changes of mode from `after`, `every` and `when`. One line, `order`, says what comes first at the same moment. Events of that moment come later<br>**시간과 순서를 언어가 처리한다.** `after`, `every`, `when`에서 컴파일러가 타이머와 상태 전환을 만든다. 같은 시각에 할 일의 순서는 `order` 한 줄로 정한다. 그 시각의 이벤트는 그 뒤에 처리한다 | 0.2, 1.4 |
| 3 | **A unit belongs to its value.** Units of the same kind are converted automatically. Different kinds are refused<br>**단위는 값에 붙인다.** 같은 종류의 단위는 자동으로 환산하고, 종류가 다르면 거부한다 | 0.2, 1.3 |
| 4 | **Differences in behavior replace most tests.** The compiler makes up situations around each limit, runs the program before and after the edit, and shows only what changed. The agent writes an `example` only when it is needed<br>**테스트 대신 동작 차이를 본다.** 컴파일러가 경계 상황을 만들어 수정 전후를 비교하고 달라진 동작만 보여 준다. 에이전트는 필요할 때만 `example`을 쓴다 | 0.1, 2.4 |
| 5 | **Read once, edit once.** The first answer holds every part that is needed. The answer to an edit holds the errors, the affected parts and the changed behavior together<br>**한 번 읽고 한 번에 고친다.** 처음에 필요한 부분을 모두 준다. 수정 결과로 오류, 영향받는 곳, 달라진 동작을 한꺼번에 알려 준다 | 0.3, 0.4 |
| 6 | **The compiler finds origins, ranges and missing cases and shows them.** The agent writes only what the compiler cannot know. A value that no requirement gives is marked `# chosen: reason`<br>**출처, 범위, 빠진 처리는 컴파일러가 찾아 보여 준다.** 에이전트는 컴파일러가 알 수 없는 것만 쓴다. 요구 조건에 없는 값은 `# chosen: 이유`로 표시한다 | 0.1, 1.1, 1.2 |

- The syntax stays close to Python, a form the model already knows (4.3). It is chosen because it is quick for the model to write, not because it is easy for people to read. The source becomes text again, which is the problem in 4.1. The compiler therefore keeps the structured JSON form inside, and edits name parts by ID, so the agent does not search for lines (4.2). L3 shows whether this is worth it.<br>
  모델이 이미 아는 형태에 가깝게, Python과 비슷한 문법을 쓴다(4.3). 사람이 읽기 쉬워서가 아니라 모델이 빨리 쓸 수 있어서 고른 것이다. 소스가 다시 텍스트가 되는데, 이것은 4.1의 문제다. 그래서 컴파일러 안에는 구조화된 JSON 형식을 남기고, 에이전트가 줄을 찾지 않도록 ID로 고친다(4.2). 이 선택이 나은지는 L3에서 확인한다.
- The whole description of the syntax must fit on one page: English only, A4, 14px. **It does not yet.** It takes about 1.8 pages now and has to be shortened before L1 is finished.<br>
  문법 설명 전체는 한 쪽을 넘지 않아야 한다. 영어만, A4, 14px이 기준이다. **아직 지키지 못했다.** 지금은 약 1.8쪽이고, L1을 마치기 전에 줄여야 한다.
- Parts that do not affect each other could be changed by several agents at once (0.5), because the compiler knows what each edit affects. This is designed after L3.<br>
  서로 영향이 없는 부분은 여러 에이전트가 동시에 고칠 수 있다(0.5). 컴파일러가 영향 범위를 알기 때문이다. L3 뒤에 설계한다.

## Syntax · 문법

Indentation marks a block, as in Python. One statement may follow the colon on the same line. `#` starts a comment, and `# chosen: reason` marks a value or a decision that no requirement gives.

Python처럼 들여쓰기로 블록을 나타낸다. 문장이 하나면 콜론 뒤에 이어 쓸 수 있다. `#` 뒤는 주석이다. 요구 조건에 없는 값이나 결정에는 `# chosen: 이유`를 적는다.

| Form / 형식 | Meaning / 뜻 |
|---|---|
| `rest_time = 3 * travel_limit` | At the top level: a formula, always up to date<br>맨 위 단계에서는 식이며, 항상 지금 값으로 계산한다 |
| `var done = false`<br>`var level: cm or unknown = unknown` | A variable and its first value, with a type if the value does not show it. The unit is only the kind and how to show it: 1499mm stays 1499mm<br>변수와 첫 값. 값만으로 알 수 없으면 타입도 쓴다. 단위는 종류와 보여 줄 방법만 정하므로 1499mm를 넣으면 그대로 보관한다 |
| `level = new`, `alarm[a] = on` | In a rule or function: sets a variable or signal. `alarm[a]` is the signal of row `a`<br>규칙이나 함수 안에서는 변수나 `signal`에 값을 넣는다. `alarm[a]`는 행 `a`의 `signal`이다 |
| `90s`, `-1cm`, `50dL/min` | Units: `ms s min h`, `mm cm`, `dL L`, one per another, or none for a count. Adding and comparing convert within one kind and refuse others, multiplying works out the unit: `2cm/min * 90s` is a length. Values are exact; an output rounds down to its unit<br>단위는 `ms s min h`, `mm cm`, `dL L`, 이들을 나눈 것이고, 개수에는 없다. 더하거나 비교할 때 같은 종류는 환산하고 다른 종류는 거부한다. 곱하면 단위도 계산하므로 `2cm/min * 90s`는 길이다. 값은 정확히 보관하고, 출력할 때 그 단위로 내림한다 |
| `open\|close`, `Alarm.low_level` | Words of a fixed set. The place of use decides which. If a value has the same name, write the set: `low_level` is the setting, `Alarm.low_level` the alarm<br>정해진 단어 묶음. 쓰인 자리를 보고 어느 묶음인지 정한다. 같은 이름의 값이 있으면 묶음 이름도 쓴다. `low_level`은 설정, `Alarm.low_level`은 알람이다 |
| `unknown` | No value. Test it with `==` or `!=`. Other comparisons are false, calculations give `unknown`, and it cannot be output<br>값이 없음. `==`나 `!=`로 확인한다. 다른 비교는 거짓이고, 계산하면 `unknown`이며, 출력할 수 없다 |
| `event ack`, `event leak(wet\|dry)`, `event level(0..400cm)`<br>`on ack: ...`, `on level(new): ...` | An input with no value, a word or a number, and its rule. A mode without a rule for it does nothing, and one with two is refused<br>값이 없거나 단어나 숫자를 받는 입력과 그 규칙. 지금 모드에 규칙이 없으면 아무 일도 하지 않는다. 한 모드에 규칙이 둘이면 거부한다 |
| `output report(cm, L)`, `report(level, volume)`<br>`signal horn: on\|off = off`, `signal mode`<br>`signal alarm[Alarm]: on\|off = off` | An output and how to send it. A signal is output when it changes: one value, the mode, or one value for each row<br>출력과 출력하는 방법. `signal`은 바뀌면 출력된다. 값 하나, 모드, 또는 행마다 값 하나다 |
| `table Alarm:  stops  cause`<br>`  leak        true   leaking` | A set of words with columns, separated by two or more spaces. `a.cause` is calculated when read<br>열이 있는 단어 묶음. 열은 공백 두 칸 이상으로 나눈다. `a.cause`는 읽을 때 계산한다 |
| `on start: ...`, `def send(command): ...`<br>`return`, `go idle` | What to do first; a function; its end or that of a rule; a change of mode. `on start` must use `go`, and until then there is no mode. After `go` the rest of the rule still runs. Going to the same mode does nothing<br>가장 먼저 할 일, 함수, 함수나 규칙의 끝, 모드 변경. `on start`는 반드시 `go`를 써야 하고 그 전에는 모드가 없다. `go`는 바로 모드를 바꾸고 규칙의 나머지도 실행한다. 같은 모드로 가면 아무 일도 하지 않는다 |
| `if elif else`, `x if c else y`, `for a in Alarm`, `any(... for a in Alarm)`, `and or not`, `true false`, `== != < <= > >=`, `+ - *`, `abs(x)` | As in Python. `for` and `any` follow the order of the table<br>Python과 같다. `for`와 `any`는 표의 순서를 따른다 |
| `clamp(x, low, high)`, `total(rate)`, `now`, `mode`, `entered` | x kept within limits; rate times time, added up since the start (a volume for a flow) and never set back to 0; the present time; the mode; when it was entered. A time plus a length of time is a time<br>한계 안으로 제한한 x, 시작부터 비율에 시간을 곱해 더한 값(유량이면 부피)으로 0으로 되돌리지 않음, 지금 시각, 지금 모드, 그 모드에 들어간 시각. 시각에 시간을 더하면 시각이다 |
| `every mode:`, `mode idle:`<br>`mode opening, filling:`, `mode fault` | The rules of all modes, one or several. Without rules there is no colon<br>모든 모드, 한 모드, 여러 모드의 규칙. 규칙이 없으면 콜론을 쓰지 않는다 |
| `when closed: ...` | After an event or a timed rule, runs while the condition is true. It must make it false or leave the mode. `every mode` comes first, then the order of the file<br>이벤트나 시간 규칙을 처리한 뒤 조건이 참인 동안 실행한다. 조건을 거짓으로 만들거나 모드를 떠나야 한다. `every mode`가 먼저고, 나머지는 파일 순서다 |
| `retry: 120s after entered: ...`<br>`stuck: 20s after sent if not done: ...` | Timed rule: once, that long after a moment. If at its turn the mode does not have it or the condition is false, it does not run later either<br>시간 규칙. 어떤 시각에서 그만큼 지나면 한 번 실행한다. 차례가 왔을 때 모드에 이 규칙이 없거나 조건이 거짓이면 나중에도 실행하지 않는다 |
| `dry: when rate < 50dL/min for 15s: ...`<br>`flat: every 450s: ...`<br>`refill: when ... and now >= t: ...` | Timed rules: when the condition has held for 15 s without a break in this mode; again and again, counted from entering the mode, or from the start in `every mode`; when a condition that uses `now`, also through a formula, is true. The last one is also checked after events, behind the unnamed `when` rules<br>시간 규칙. 차례로, 이 모드에서 조건이 15초 동안 끊기지 않고 참일 때, 모드에 들어간 때부터(`every mode`에서는 시작부터) 세어 되풀이할 때, 식을 거치는 경우를 포함해 `now`를 쓰는 조건이 참일 때 실행한다. 마지막 것은 이벤트 뒤에도 확인하며, 이름 없는 `when`보다 나중이다 |
| `order: silent, stuck, ...` | All timed rules, each name once. At one moment the first one due runs, then the list is checked again. The events of that moment come after that<br>모든 시간 규칙을 한 번씩 적는다. 같은 시각이면 가장 앞의 것을 실행하고 목록을 다시 확인한다. 그 시각의 이벤트는 그 뒤에 처리한다 |
| `example "name":`<br>`60s level 120 -> valve open, mode opening` | A run from the start: time, event if any, and all outputs of that moment. Numbers have the declared unit<br>시작부터 실행한 예. 시각, 있으면 이벤트, 그 시각의 모든 출력을 쓴다. 숫자의 단위는 선언한 단위다 |

**An edit names parts by ID, not lines.** The ID is the beginning of the part, up to its name: `var level`, `on level`, `mode idle`, `example "name"`. Formulas, table rows, timed rules and `order` have only their name. The compiler numbers unnamed `when` rules in each block, such as `when 1`, and keeps the numbers during one edit. WHERE is a table, `every mode`, or the modes of one block exactly as written. `in WHERE` is left out at the top level. An ID occurs once in its WHERE, a list of modes once in the program. A name alone is enough if only one part there has it. Otherwise the edit is refused.

**수정할 때는 줄이 아니라 부분의 ID를 쓴다.** ID는 그 부분의 첫머리부터 이름까지다. `var level`, `on level`, `mode idle`, `example "name"`이 그 예다. 식, 표의 행, 시간 규칙, `order`는 이름만 쓴다. 이름 없는 `when`에는 컴파일러가 블록마다 `when 1`처럼 번호를 붙이고, 수정 한 번을 처리하는 동안 바꾸지 않는다. WHERE에는 표, `every mode`, 또는 한 블록의 모드 목록을 적힌 그대로 쓴다. 맨 위 단계에서는 `in WHERE`를 쓰지 않는다. 같은 ID는 WHERE 안에 하나뿐이고, 같은 모드 목록은 프로그램에 하나뿐이다. 그 이름을 가진 부분이 하나뿐이면 이름만 써도 된다. 아니면 수정을 거부한다.

| Edit / 수정 | Meaning / 뜻 |
|---|---|
| `add in WHERE after ID: PART` | Adds a part after another one, or at the end without `after`. A new list of modes makes a new block<br>다른 부분 뒤에 추가한다. `after`가 없으면 끝에 추가한다. 새 모드 목록을 쓰면 새 블록을 만든다 |
| `set in WHERE: PART`<br>`set when 1 in WHERE: PART` | Replaces the part with the same ID, or the numbered one<br>ID가 같은 부분이나 그 번호의 부분을 바꾼다 |
| `append to ID in WHERE: ...` | Adds statements at the end of a function or an `on` rule<br>함수나 `on` 규칙의 끝에 문장을 추가한다 |
| `remove ID in WHERE` | Removes a part<br>부분을 지운다 |

## Example · 예제

[`examples/tank.zr`](../examples/tank.zr) is the water tank controller of the [comparison trial](../experiments/compare/base/requirements.md), with 8 modes, 9 events and 24 requirements. These are some of its parts:

[`examples/tank.zr`](../examples/tank.zr)는 [비교 시험](../experiments/compare/base/requirements.md)에 쓴 급수 제어기다. 모드 8개, 이벤트 9개, 요구 조건 24개다. 그 일부는 다음과 같다.

```python
level_timeout  = 90s                     # chosen: the sensor sends every 25s, two may be lost
rise_check     = 5 * level_timeout       # several measurements lie within it

order: silent, stuck, too_long, dry, flat, retry, refill, reporting

every mode:
  on leak(new):
    leaking = new == wet
    if leaking: alert(leak)
  silent: level_timeout after measured:
    level = unknown
    alert(no_level)

mode opening, filling, waiting:
  when level >= goal: finish()

mode filling:
  dry: when rate < lowest_flow for flow_check: fail(no_flow)
  flat: every rise_check:
    if level < level_then + least_rise: alert(no_rise)
    level_then = level
```

No timer is started or stopped by hand. `dry` ends when the flow comes back or the mode changes, and `silent` is counted again from each new value of `measured`.

타이머를 직접 켜거나 끄는 곳이 없다. `dry`는 물이 다시 흐르거나 모드가 바뀌면 끝나고, `silent`는 `measured`가 바뀔 때마다 다시 센다.

**How it was checked.** There is no compiler yet, so nothing has checked its units, ranges or missing cases. The program and the edits below were compared by hand with the requirements and requests. A throwaway interpreter, which is not in this repository, also ran them on the 152 hidden event sequences of the trial, and every output was as expected. This does not replace L1.

**확인한 방법.** 아직 컴파일러가 없어 단위, 범위, 빠진 처리는 검사하지 못했다. 프로그램과 아래 수정을 요구 조건, 요청과 하나씩 손으로 대조했다. 저장소에 넣지 않은 일회용 해석기로 비교 시험의 숨긴 이벤트 순서 152개도 실행했고, 출력이 모두 기대한 것과 같았다. 이것으로 L1을 대신하지는 않는다.

## The eight changes · 수정 8개

Each one starts from the original program. The requests are in [`experiments/compare/tasks`](../experiments/compare/tasks).

각각 원래 프로그램에서 따로 시작한다. 요청은 [`experiments/compare/tasks`](../experiments/compare/tasks)에 있다.

**1. A new alarm, drive_hot / 새 알람 drive_hot**

```python
add: event drive(hot|normal)
add: var overheated = false
add in Alarm after leak: drive_hot  true  overheated
add in every mode:
  on drive(new):
    overheated = new == hot
    if overheated: alert(drive_hot)
add: example "hot in idle, acknowledged when normal again":
  0s -> valve close, mode starting
  1s valve_closed
  2s level 200 -> mode idle
  3s drive hot -> alarm drive_hot on, horn on, mode fault
  4s ack -> horn off
  5s drive normal
  6s ack -> alarm drive_hot off, mode idle
```

The alarm works in every mode, because the event is handled in `every mode` and `alert` closes the valve.

이벤트를 `every mode`에서 처리하고 `alert`가 밸브를 닫으므로 모든 모드에서 동작한다.

**2. Sensor in millimetres / 밀리미터 센서**

```python
set: event level(0..4000mm)
add: example "1201mm is not low, 1200mm is":
  0s -> valve close, mode starting
  1s valve_closed
  2s level 1201 -> mode idle
  60s level 1201
  61s level 1200 -> valve open, mode opening
```

Every other line already works. Comparisons convert the unit, and `report` still rounds down to `cm`.

다른 줄은 고칠 것이 없다. 비교할 때 단위를 환산하고, `report`는 그대로 `cm`로 내림한다.

**3. Warning at a low level / 낮은 수위 경고**

```python
add: pump_level = 40cm    # chosen: the request gives no level, check with the pump data
add: pump_margin = 5cm
add: var pumps_at_risk = false
add in Alarm: low_level  false  pumps_at_risk
append to level in every mode:
  if level <= pump_level:
    pumps_at_risk = true
    alert(Alarm.low_level)
  elif level >= pump_level + pump_margin: pumps_at_risk = false
add: example "the cause is gone 5cm higher":
  0s level 41 -> valve close, mode starting
  1s level 40 -> alarm low_level on, horn on
  2s level 44
  3s ack -> horn off
  4s level 45
  5s ack -> alarm low_level off
```

The request never says when the pumps draw air, so the value is marked as chosen. The cause is kept in a variable of its own, because it must stay gone when the level falls a little again or becomes unknown.

펌프가 공기를 빨아들이는 수위가 요청에 없어 `chosen`으로 표시했다. 수위가 다시 조금 내려가거나 알 수 없게 되어도 원인이 사라진 상태를 유지해야 하므로 변수에 따로 기억한다.

**4. Flush button / 세척 버튼**

```python
add: event flush
add: flush_time = 30s
add: var flushing = false
append to send: flushing = false
add in manual:
  on flush:
    if rested:            # chosen: R6 wins over "at every press", ask the operators
      send(open)
      flushing = true
  flush_end: flush_time after sent if flushing: shut()
set: order: silent, stuck, too_long, flush_end, dry, flat, retry, refill, reporting
add: example "a flush, and a press during the rest time":
  0s switch manual -> valve close, mode starting, mode manual
  1s valve_closed
  50s level 200
  59s flush
  60s flush -> valve open
  68s valve_opened
  80s flush
  90s -> valve close
```

The request wants every press to work, but R6 forbids opening during the rest time. The comment states the conflict. Every valve command goes through `send`, so every way of closing the valve also ends the flush.

요청은 누를 때마다 동작하기를 바라지만 R6은 밸브를 쉬게 하는 시간에 여는 것을 금지한다. 주석에 이 충돌을 적었다. 밸브 명령은 모두 `send`를 거치므로 어떤 방법으로 닫아도 세척이 끝난다.

**5. Level timeout of 10 minutes / 수위 timeout 10분**

```python
set: level_timeout = 10min    # the sensor sends every 3min, two may be lost
```

`highest_target` and `rise_check` follow by themselves.

`highest_target`과 `rise_check`는 따라서 바뀐다.

**6. Order at the same moment / 같은 시각의 순서**

```python
set: order: reporting, flat, too_long, dry, silent, stuck, retry, refill
```

A filling that waits for the rest time also keeps its place, because `refill` is a timed rule.

`refill`이 시간 규칙이므로, 밸브를 쉬게 하는 시간이 끝나기를 기다리던 급수도 정해진 순서에 시작한다.

**7. A line for each filling / 급수마다 한 줄 출력**

```python
add: output filled(L, s)
add: var began = now             # start of the filling
add: var total_then = 0L         # total(rate) at that moment
append to begin:
  if n == 1:
    began = now
    total_then = total(rate)
append to finish: filled(total(rate) - total_then, now - began)
add: example "one filling":
  0s level 120 -> valve close, mode starting
  1s valve_closed -> mode idle
  2s target 150 -> target 150
  60s level 120 -> valve open, mode opening
  62s valve_opened -> mode filling
  62s flow 800
  100s level 150 -> valve close, mode closing, filled 50 40
```

`finish` is the only place where a filling reaches its target. `total(rate)` never goes back to 0, so the report and this output do not disturb each other.

목표 수위에 도달해 급수가 끝나는 곳은 `finish`뿐이다. `total(rate)`는 0으로 돌아가지 않으므로 보고와 이 출력이 서로 영향을 주지 않는다.

**8. Pause / 일시 정지**

```python
add: event pause(0..240min)
add: var paused_until = now
add in every mode:
  on pause(length): paused_until = now + length
set in idle:
  refill: when level <= low_level and rested and now >= paused_until: begin(1)
set in waiting:
  retry: when now >= entered + retry_wait and now >= paused_until: begin(attempt + 1)
add: example "the filling waits for the pause":
  0s level 120 -> valve close, mode starting
  1s valve_closed -> mode idle
  30s pause 1
  60s level 120
  90s -> valve open, mode opening
```

Both rules wait for the pause and keep their places in `order`.

두 규칙 모두 일시 정지가 끝나기를 기다리고, `order`의 자리도 그대로다.

### Size · 크기

| Program / 프로그램 | Bytes / 바이트 |
|---|---:|
| `examples/tank.zr` | 5,688 |
| TypeScript, code only / TypeScript, 코드만 | 27,387 |
| TypeScript, code, tests and requirements / TypeScript, 코드, 테스트, 요구 조건 문서 | 58,085 |

The next table gives the bytes newly written for each change. The TypeScript numbers are the average of two runs.

다음 표는 수정마다 새로 쓴 바이트 수다. TypeScript는 2번 실행한 평균이다.

| | TypeScript code / 코드 | Tests / 테스트 | Document / 문서 | TypeScript total / 합계 | Zera without `example` / `example` 제외 | Zera total / 합계 |
|---|---:|---:|---:|---:|---:|---:|
| 1 | 726.5 | 2,381 | 699.5 | 3,807 | 210 | 491 |
| 2 | 2,776.5 | 4,692.5 | 444.5 | 7,913.5 | 28 | 217 |
| 3 | 1,035.5 | 2,774.5 | 888 | 4,698 | 362 | 577 |
| 4 | 1,658 | 3,707.5 | 1,579.5 | 6,945 | 388 | 632 |
| 5 | 239.5 | 2,455.5 | 496.5 | 3,191.5 | 77 | 77 |
| 6 | 322.5 | 3,016.5 | 404 | 3,743 | 73 | 73 |
| 7 | 3,575.5 | 3,346 | 1,010 | 7,931.5 | 282 | 570 |
| 8 | 2,240 | 4,418.5 | 1,470.5 | 8,129 | 317 | 505 |
| **Sum / 합** | 12,574 | 26,792 | 6,992.5 | 46,358.5 | 1,737 | 3,142 |

**These numbers favor Zera.** There is no compiler, so the Zera edits were never checked by one or corrected after its errors. They were written by an agent that knew the answers. The TypeScript total includes tests and a document, which the Zera side mostly does without. If only code is compared, the program is 21% of the TypeScript size and the edits are 14%. With everything included, it is 10% and 7%. Fewer bytes do not prove less time.

**Zera에 유리한 숫자다.** 컴파일러가 없으므로 Zera 쪽 수정은 컴파일러의 검사를 받거나 오류를 보고 고친 적이 없다. 답을 아는 에이전트가 썼다. TypeScript의 합계에는 테스트와 문서가 들어 있지만 Zera에는 대부분 없다. 코드만 비교하면 프로그램은 TypeScript의 21%, 수정은 14%다. 모두 넣으면 10%와 7%다. 바이트가 적다고 시간이 덜 든다는 증거는 아니다.

## What an edit returns · 수정 결과

**This output is made up** to show the idea. No command prints it yet. It answers change 5.

**아래 출력은 가상의 예다.** 아직 이런 결과를 보여 주는 명령은 없다. 수정 5의 결과를 가정했다.

```text
saved: level_timeout 90s -> 10min
follows: highest_target 377cm -> 360cm
         rise_check     450s  -> 50min
behavior that changed:
  no measurement in idle     alarm no_level after 90s   -> after 10min
  target 377                 target 377                 -> target 360
  filling, level rises 1cm   alarm no_rise after 450s   -> after 50min
errors: none
```

The agent asked for one value and sees at once that the highest target has changed too. In TypeScript it had to find both dependent settings itself and correct the tests that used the old times.

에이전트는 값 하나만 바꿨지만 최고 목표 수위도 달라졌다는 것을 바로 안다. TypeScript에서는 의존하는 설정 두 개를 직접 찾고, 이전 시간을 쓴 테스트도 고쳐야 했다.

## Compiler · 컴파일러 구조

```text
new syntax ── parse ── JSON form of today ──┬── range proofs
                                            ├── scenario runs ── differences in behavior (new)
                                            └── C ── clang ── native binary
```

The JSON form stays as the internal form of the compiler. The new syntax is translated into it, and the range proofs, scenario runs and C generation are used as they are. Parts are still edited by ID: the compiler translates an ID such as `refill in idle` to the ID in the JSON form.

지금의 JSON 형식은 컴파일러 내부 형식으로 남긴다. 새 문법을 이 형식으로 바꾸고, 범위 증명, 시나리오 실행, C 생성은 그대로 쓴다. ID로 고치는 방식도 유지한다. `refill in idle` 같은 ID는 컴파일러가 JSON 형식의 ID로 바꾼다.

## Stages and limits · 단계와 중단 기준

They are called L1 to L3 to keep them apart from stages 1 to 8 in the [roadmap](progress.md).

[개발 계획](progress.md)의 1단계부터 8단계까지와 헷갈리지 않게 L1, L2, L3으로 부른다.

| | Work / 할 일 | Passes when / 통과 기준 |
|---|---|---|
| **L1** | Connect the new syntax to the present compiler<br>새 문법을 기존 컴파일러에 연결 | The original controller behaves as before, and the eight changes pass all 152 hidden event sequences of tasks 1 to 8<br>원래 급수 제어기의 동작이 기존과 같고, 수정 8개가 과제 1부터 8까지의 숨긴 이벤트 순서 152개를 모두 통과 |
| **L2** | Show differences in behavior, and read everything at once<br>동작 차이 보기와 한 번에 읽기 | When the mistakes of the 38 wrong solutions of tasks 1 to 8 are made in Zera, every one shows up as a difference<br>과제 1부터 8까지의 틀린 코드 38개와 같은 실수를 넣었을 때 모두 차이로 드러남 |
| **L3** | Test the speed with new programs, against Python, TypeScript, Go, Rust and C written briefly<br>새 프로그램으로 속도 시험. 상대는 짧게 쓴 Python, TypeScript, Go, Rust, C | The median time from a request to a verified change is at most 70% of that of the fastest other language, and no fewer results are correct<br>요청을 받아 검증된 수정을 마칠 때까지 시간의 중앙값이 가장 빠른 상대의 70% 이하이고 정답률이 낮지 않음 |

**If L3 is not passed, the work stops and the cause is reported.** The 70% is our own choice, not a standard. The tank controller was used for this design, so L3 does not use it.

**L3을 통과하지 못하면 멈추고 원인을 보고한다.** 70%는 표준이 아니라 우리가 정한 값이다. 급수 제어기는 설계에 썼으므로 L3에는 쓰지 않는다.

## Risks and limits · 위험과 한계

- **Nothing shows that the time spent thinking will shrink.** If it stays the same, a change like those above would take about 31 s. That is 21 s of thinking, 3 s of tools, 2 s for the message, and 5 s of writing, which is our assumption. Python would take about 33 s, if the ratio of the outside measurement (41.8 / 63.1) also holds for our 50 s. Both are estimates, and they are close.<br>
  **생각하는 시간이 줄어든다는 근거가 없다.** 그대로라면 위와 같은 수정에 약 31초가 든다. 생각 21초, 도구 3초, 메시지 2초에 작성 5초를 더한 값이며, 작성 5초는 우리가 가정했다. 외부 측정의 비율(41.8 / 63.1)이 우리가 잰 50초에도 맞는다면 Python은 약 33초다. 둘 다 추정이고 차이가 작다.
- **The model has never seen this syntax.** Learning it takes time.<br>
  **모델이 처음 보는 문법이다.** 배우는 시간이 든다.
- **The comparison made by the compiler cannot catch a misunderstood request.** With fewer tests written separately, there are also fewer independent checks.<br>
  **컴파일러가 만든 비교로는 요청을 잘못 이해한 것을 잡지 못한다.** 따로 만든 테스트가 없어지면 독립된 확인도 줄어든다.
- **The syntax covers only programs that react to events.** General backends are designed after L3.<br>
  **지금 문법은 이벤트로 동작하는 프로그램만 다룬다.** 일반 백엔드는 L3 뒤에 설계한다.
- **A library in an existing language could use the same ideas.** This is why L3 compares with briefly written programs.<br>
  **같은 생각을 기존 언어의 라이브러리로 만들 수도 있다.** L3에서 짧게 쓴 상대와 비교하는 이유다.
