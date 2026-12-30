# A language for speed · 속도를 위한 언어

**The syntax on this page compiles since stage L1.** `zera` checks, edits, runs and builds programs written in it. Since stage L2, an edit also shows what it changes in behavior. It is not faster: in the [rehearsal of stage L3](progress.md#new-goal-speed--새-목표-속도), agents took 114% of the time they took with Python, and the work on the language stopped. The older JSON form is described in the [design](design.md).

**이 문서의 문법은 L1 단계부터 컴파일된다.** `zera`로 검사, 수정, 실행, 빌드를 할 수 있다. L2 단계부터는 수정하면 달라진 동작도 보여 준다. 이 언어가 더 빠르지는 않다. [L3 단계의 예행](progress.md#new-goal-speed--새-목표-속도)에서 에이전트가 Python을 쓸 때의 114%가 걸렸고, 언어 개발을 멈췄다. 이전의 JSON 형식은 [설계 문서](design.md)에 있다.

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
| 2 | **The language handles time and order.** The compiler makes the timers from `when` and `every`. One line, `order`, says what comes first at the same moment. Events of that moment come later<br>**시간과 순서를 언어가 처리한다.** `when`과 `every`에서 컴파일러가 타이머를 만든다. 같은 시각에 할 일의 순서는 `order` 한 줄로 정한다. 그 시각의 이벤트는 그 뒤에 처리한다 | 0.2, 1.4 |
| 3 | **A unit belongs to its value.** Units of the same kind are converted automatically. Different kinds are refused<br>**단위는 값에 붙인다.** 같은 종류의 단위는 자동으로 환산하고, 종류가 다르면 거부한다 | 0.2, 1.3 |
| 4 | **Differences in behavior replace most tests.** The compiler makes up situations around each limit, runs the program before and after the edit, and shows what changed and what the changed code does. The agent writes an `example` only when it is needed<br>**테스트 대신 동작 차이를 본다.** 컴파일러가 경계 상황을 만들어 수정 전후를 비교하고, 달라진 동작과 바뀐 코드가 하는 일을 보여 준다. 에이전트는 필요할 때만 `example`을 쓴다 | 0.1, 0.2, 2.4 |
| 5 | **Read once, edit once.** The first answer holds every part that is needed. `context` takes several IDs. The answer to an edit holds the errors, or the affected parts and the changed behavior, together<br>**한 번 읽고 한 번에 고친다.** 처음에 필요한 부분을 모두 준다. `context`에 ID를 여러 개 넣을 수 있다. 수정 결과로 오류나, 영향받는 곳과 달라진 동작을 한꺼번에 알려 준다 | 0.3, 0.4 |
| 6 | **The compiler finds origins, ranges and missing cases and shows them.** The agent writes only what the compiler cannot know. A value that no requirement gives is marked `# chosen: reason`<br>**출처, 범위, 빠진 처리는 컴파일러가 찾아 보여 준다.** 에이전트는 컴파일러가 알 수 없는 것만 쓴다. 요구 조건에 없는 값은 `# chosen: 이유`로 표시한다 | 0.1, 1.1, 1.2 |

- The syntax stays close to Python, a form the model already knows (4.3). It is chosen because it is quick for the model to write, not because it is easy for people to read. The source becomes text again, which is the problem in 4.1. Every part therefore keeps an ID, and edits name parts by ID, so the agent does not search for lines (4.2). L3 shows whether this is worth it.<br>
  모델이 이미 아는 형태에 가깝게, Python과 비슷한 문법을 쓴다(4.3). 사람이 읽기 쉬워서가 아니라 모델이 빨리 쓸 수 있어서 고른 것이다. 소스가 다시 텍스트가 되는데, 이것은 4.1의 문제다. 그래서 부분마다 ID를 두고, 에이전트가 줄을 찾지 않도록 ID로 고친다(4.2). 이 선택이 나은지는 L3에서 확인한다.
- The whole description of the syntax must fit on one page: English only, A4, 14px, margins of 10mm. It does: the section below, printed from `zera help syntax`, is one page.<br>
  문법 설명 전체는 한 쪽을 넘지 않아야 한다. 영어만, A4, 14px, 여백 10mm가 기준이다. 지금은 지킨다. `zera help syntax`가 출력하는 아래 설명이 한 쪽이다.
- Parts that do not affect each other could be changed by several agents at once (0.5), because the compiler knows what each edit affects. This is designed after L3.<br>
  서로 영향이 없는 부분은 여러 에이전트가 동시에 고칠 수 있다(0.5). 컴파일러가 영향 범위를 알기 때문이다. L3 뒤에 설계한다.

## Syntax · 문법

As in Python: indentation, `if elif else`, `x if c else y`, `for a in Alarm`, `any(... for a in Alarm)`, `and or not`, `== != < <= > >=`, `+ - *`, `abs(x)`, `return`, `#`. Write `# chosen: reason` after a value or decision that no requirement gives.

- `rest_time = 3 * travel_limit`: At the top level: a formula, always up to date. In a rule or function: sets a variable or signal
- `var level: cm or unknown = unknown`: A variable and its first value. The type (a unit, `count`, words or a table) is needed only if the value does not show it. `unknown` is no value: test it with `==`; other comparisons with it are false. A number that can grow without a limit is refused: use `clamp` or a condition
- `90s`, `50dL/min`: `ms s min h`, `mm cm`, `dL L`, one per another, or none for a count. Units of one kind convert, other kinds are refused, `*` works out the unit, a time minus a time is a time. Values are exact; an output rounds down
- `open|close`, `Alarm.leak`: Words. Write the table (or `mode`) in front if a value has the same name
- `event leak(wet|dry)`, `event level(0..400cm)`, `event ack`: An input with a word, a number or nothing
- `output valve(open|close)`, `output report(cm, L)`: An output of words or numbers. `valve(open)` or `report(level, volume)` sends it
- `signal horn: on|off = off`, `signal alarm[Alarm]: ...`, `signal mode`: Output when it changes: one value, one per row (`alarm[a] = on`), or the mode
- `table Alarm:  stops  cause` `  leak        true   leaking`: A set of words with columns, two or more spaces apart. `a.cause` is calculated when read
- `def send(command): ...`, `on start: ...`: A function. What to do first; it must use `go`
- `go idle`: Changes the mode at once; the rest of the rule still runs. No effect if already there
- `every mode:`, `mode opening, filling:`: The rules of all or some modes. `mode fault` has none of its own
- `on level(new): ...`: Runs at an event. Without a rule in the mode, it does nothing; two rules are refused
- `when closed: ...`: Runs after every event and named rule, as long as it is true. It must make it false or leave the mode. `every mode` comes first, then the order of the file. 1000 runs without an end stop the program
- `stuck: when not done and now >= sent + 20s: ...`: A named rule runs once each time its condition becomes true. Entering the mode counts as new, except in `every mode`. A condition uses `now` only as `now >= X`
- `dry: when rate < 50dL/min for 15s: ...`: The same, once it has been true for 15s without a break
- `flat: every 450s: ...`: Again and again, counted from entering the mode, or from the start in `every mode`
- `order: silent, stuck, dry`: All named rules. The first one due runs, then the list is checked again. Events of that moment come later
- `now`, `entered`, `mode`, `clamp(x, low, high)`, `total(rate)`: The time, when the mode was entered, the mode, x within limits, rate times time since the start
- `example "name":` `  60s level 120 -> valve open, mode opening`: Time from the start, event if any, and all outputs of that moment, in the declared units

**Edits name parts by ID**: the words a part begins with, up to its name, such as `var level`, `on level` or `example "name"`. Formulas, rows, named rules and `order` have only a name, and unnamed `when` rules a number that one edit keeps, `when 1`. The name alone is enough where it is the only one. WHERE is a table, `every mode` or a list of modes as written; leave out `in WHERE` at the top level. Several edits can go in one text; all or none are saved.

- `add in WHERE after ID: PART`: Adds one or more parts, at the end without `after`. A new list of modes makes a new block
- `set in WHERE: PART`, `set when 1 in WHERE: PART`: Replaces the part with that ID, which can also stand after `set`
- `append to ID in WHERE: ...`: Adds statements to a function or an `on` rule
- `remove ID in WHERE`: Removes a part

## Details · 자세한 규칙

`zera help syntax` prints the section above, and a test keeps the two the same. This section says what the page leaves out.

위 설명은 `zera help syntax`가 출력하는 내용이고, 둘이 같은지 테스트로 확인한다. 여기에는 한 쪽에 넣지 못한 규칙을 적는다.

**Order at one moment / 같은 시각의 순서**

1. Time moves to the next moment at which a named rule can be due.<br>
   이름 있는 규칙이 실행될 수 있는 다음 시각으로 옮긴다.
2. The first rule in `order` that is due runs. Then unnamed `when` rules run until none is true. Then the list is checked again from the beginning.<br>
   `order`에서 실행할 때가 된 첫 규칙을 실행한다. 이어서 이름 없는 `when`을 참인 것이 없을 때까지 실행하고, 목록을 처음부터 다시 확인한다.
3. The events of that moment come next, one after another. After each one, the unnamed `when` rules run, and then the list is checked in the same way.<br>
   그 시각의 이벤트를 하나씩 처리한다. 이벤트마다 이름 없는 `when`을 실행하고, 같은 방법으로 목록을 확인한다.

**Named rules / 이름 있는 규칙**

- A named `when` runs again only after the program has checked its condition and found it false. The check happens where step 2 looks at the list. The same is true with `for`: the rule runs once, and time is counted again after the condition was false.<br>
  이름 있는 `when`은 조건을 확인해 거짓이었던 적이 있어야 다시 실행한다. 확인하는 때는 2번에서 목록을 볼 때다. `for`가 있어도 같다. 한 번 실행하고, 조건이 거짓이 된 뒤에 시간을 다시 센다.
- Leaving a mode and entering it, also within one rule, starts its rules anew. This is also true for a move between two modes of one block: after `go b` from `a`, the rules of `mode a, b:` count from the beginning. The rules of `every mode` go on.<br>
  모드를 떠났다가 들어가면, 한 규칙 안에서 그렇게 해도 그 모드의 규칙은 새로 시작한다. 한 블록에 함께 적은 모드 사이를 옮겨도 같다. `a`에서 `go b`를 하면 `mode a, b:`의 규칙은 처음부터 다시 센다. `every mode`의 규칙은 이어진다.
- The time in `for` and `every` is a fixed length, at least 1ms. For a time that changes, use `now >= X`.<br>
  `for`와 `every`의 시간은 1ms 이상의 고정된 길이다. 바뀌는 시간에는 `now >= X`를 쓴다.
- The compiler has to know when a condition becomes true, so it accepts `now` in the condition of a rule only as `now >= X`, also inside a formula. `not now >= X` works too. `total` is not accepted there. In the statements of a rule there is no such limit.<br>
  컴파일러가 조건이 참이 되는 시각을 알아야 하므로, 규칙의 조건에서는 `now`를 `now >= X`로만 쓸 수 있다. 식을 거쳐도 된다. `not now >= X`도 된다. `total`은 쓸 수 없다. 규칙 안의 문장에는 이 제한이 없다.
- **Rules cannot run forever.** After one event, or at one moment that a rule waited for, 1,000 rules can run. Before the next one the program stops with an error that names that rule. The count starts again with each event and each such moment, also if the clock shows the same time. This holds in examples and in the generated C, where the functions then return `false` and `stopped` is set.<br>
  **규칙이 끝없이 돌 수 없다.** 이벤트 하나를 처리하는 동안, 또는 규칙이 기다리던 한 시각에 규칙은 1,000번까지 실행된다. 1,001번째를 실행하기 전에 그 규칙을 알려 주고 오류로 멈춘다. 횟수는 이벤트마다, 시각마다 처음부터 센다. `example`과 생성한 C에서 모두 같다. C에서는 함수가 `false`를 돌려주고 `stopped`에 값이 들어간다.

**Values / 값**

- A number is kept as a whole number times an exact scale that the compiler chooses, so nothing is rounded before an output. Outputs round down, also below zero: -1mm is -1cm.<br>
  숫자는 정수와 컴파일러가 고른 정확한 비율의 곱으로 보관하므로 출력하기 전에는 반올림이나 내림을 하지 않는다. 출력할 때 내림하고, 음수도 내림한다. -1mm는 -1cm로 출력한다.
- A moment and a length of time are the same kind of value: moment minus moment is a length, and moment plus length is a moment. The compiler does not notice when the two are mixed up.<br>
  시각과 시간은 같은 종류의 값이다. 시각에서 시각을 빼면 시간이고, 시각에 시간을 더하면 시각이다. 둘을 잘못 섞어 써도 컴파일러는 알아차리지 못한다.
- `unknown == unknown` is true, and `true` and `false` have no `unknown`. A value that can be `unknown` cannot be output, or stored in a variable without `or unknown`, until a condition shows that it is known: `level != unknown`, or a comparison that is false for `unknown`, such as `level > 3cm` or `level == 3cm`. This works for a variable, a value given to a function and a cell such as `a.cause`, alone or in a calculation with `+`, `-`, `abs` or times a fixed number, also through a formula. A condition on `clamp(...)`, on `X if C else Y` or on a formula made of them tells the compiler nothing. Check the value inside instead: `if level != unknown: report(clamp(level, 0cm, 9cm))`.<br>
  `unknown == unknown`은 참이고, 참과 거짓에는 `unknown`이 없다. `unknown`일 수 있는 값은 알려진 값이라는 것을 조건으로 확인하기 전에는 출력하거나 `or unknown`이 없는 변수에 넣을 수 없다. 조건은 `level != unknown`이나, `level > 3cm`, `level == 3cm`처럼 `unknown`이면 거짓인 비교다. 변수, 함수가 받은 값, `a.cause` 같은 표의 칸을 확인할 수 있다. 그대로 적어도 되고, `+`, `-`, `abs`나 고정된 수를 곱하는 계산 안에 있어도 되며, 식의 이름을 거쳐도 된다. `clamp(...)`나 `X if C else Y`, 또는 이것으로 만든 식을 확인하면 컴파일러는 아무것도 알아내지 못한다. 그때는 안에 든 값을 확인한다. `if level != unknown: report(clamp(level, 0cm, 9cm))`처럼 쓴다.
- The compiler finds the lowest and highest value of every variable in every mode. It refuses a value for which it finds no limit, and a calculation that can leave the 53-bit integers. It looks at one variable at a time, so it can refuse a correct program whose limit depends on a relation between two of them, such as `done` in `if left > 0:` with `left = left - 1` and `done = done + 1`, or on steps greater than 1 meeting an exact value. A `clamp` or a condition with `<` or `>=` solves this.<br>
  컴파일러는 모드마다 변수의 최솟값과 최댓값을 찾는다. 한계를 찾지 못한 값과 53비트 정수를 넘을 수 있는 계산은 거부한다. 변수를 하나씩 따로 보므로, `if left > 0:` 안에서 `left = left - 1`과 `done = done + 1`을 하는 `done`처럼 한계가 두 변수의 관계에 달렸거나, 2 이상씩 늘다가 정확한 값에서 멈추는 프로그램은 맞아도 거부할 수 있다. `clamp`나 `<`, `>=` 조건을 쓰면 된다.
- `mode` cannot be written as a type: `var m = mode.idle` works, `var m: mode = mode.idle` does not. A cell of a table cannot be read through another cell, as in `h.c.size`; pass `h.c` to a function instead.<br>
  `mode`는 타입으로 적을 수 없다. `var m = mode.idle`은 되지만 `var m: mode = mode.idle`은 안 된다. `h.c.size`처럼 표의 칸을 거쳐 다른 칸을 읽을 수 없으므로 `h.c`를 함수에 넘긴다.
- Times are 0 to 2^42 ms, about 139 years. Later times are refused in examples and in the generated C alike. `total` must stay within 53 bits for all of that time.<br>
  시각은 0부터 2^42 ms까지이고 약 139년이다. 그보다 늦은 시각은 `example`과 생성한 C에서 똑같이 거부한다. `total`은 그동안 53비트를 넘지 않아야 한다.

**Parts / 부분**

- The full ID of a part in a block ends with its WHERE, such as `refill in idle` or `leak in Alarm`. `zera get` lists all IDs. `get` and `context` also accept the name alone. `context` takes several IDs and describes what the parts share only once. A name that several parts have, such as `level`, stands for all of them there. Every other command refuses it.<br>
  블록 안에 있는 부분의 전체 ID는 `refill in idle`, `leak in Alarm`처럼 WHERE로 끝난다. `zera get`이 모든 ID를 보여 준다. `get`과 `context`에는 이름만 써도 된다. `context`는 ID를 여러 개 받고, 함께 쓰는 부분은 한 번만 보여 준다. `level`처럼 여러 부분이 같이 쓰는 이름을 넣으면 `context`는 모두 보여 주고, 다른 명령은 거부한다.
- The first value of a variable cannot read another variable. A formula, variable, function, table, output, signal or event that nothing uses is refused, and so is a mode that no rule goes to. A mode that is entered and left within one rule is allowed only without rules of its own, because they could never run.<br>
  변수의 첫 값은 다른 변수를 읽을 수 없다. 아무 데서도 쓰지 않는 식, 변수, 함수, 표, 출력, `signal`, 이벤트와 아무 규칙도 들어가지 않는 모드는 거부한다. 한 규칙 안에서 들어갔다가 나오기만 하는 모드는 자기 규칙이 없을 때만 쓸 수 있다. 규칙이 있어도 실행될 수 없기 때문이다.
- Between two words or signs of a line, any number of spaces and tabs means the same, and IDs are shown with one space. Two exceptions: a line is indented with spaces only, and in a table two or more spaces or a tab separate two cells. A line that no part reads is refused.<br>
  한 줄 안에서 낱말과 기호 사이에는 공백과 탭을 몇 개 써도 뜻이 같고, ID는 공백 한 칸으로 보여 준다. 예외는 두 가지다. 들여쓰기에는 공백만 쓰고, 표에서는 두 칸 이상의 공백이나 탭이 칸을 나눈다. 어느 부분에도 속하지 않는 줄은 거부한다.
- An example starts at 0. After `->` come the outputs as the program prints them.<br>
  `example`은 0에서 시작한다. `->` 뒤에는 프로그램이 출력하는 그대로 적는다.
- An edit changes only the lines of the named parts. Comments, blank lines and everything else stay exactly as they are. `set` replaces the comment at the end of the old line too. If a `# chosen` mark is lost that way, the answer names the part in `chosenRemoved`. `remove` leaves the comment lines above the part. They then belong to the part below, and `changed` names it. If no part is left below in the block, they belong to the block, or to what follows the block if they are not indented. If they are not indented and nothing follows in the file, they belong to nothing, and `changed` names no part. Correct a `# chosen` line there by hand.<br>
  수정은 이름을 댄 부분의 줄만 바꾼다. 주석, 빈 줄, 나머지 줄은 한 글자도 바꾸지 않는다. `set`은 줄 끝의 주석까지 바꾼다. 그래서 `# chosen` 표시가 없어지면 결과의 `chosenRemoved`에 그 부분을 알려 준다. `remove`는 그 부분 위에 있는 주석 줄을 남긴다. 그 주석은 바로 아래 부분의 것이 되고, `changed`에 그 부분이 나온다. 블록 안에서 아래에 남은 부분이 없으면 블록의 것이 되고, 들여쓰지 않은 주석이면 블록 다음에 오는 부분의 것이 된다. 들여쓰지 않은 주석인데 파일에서 뒤에 오는 부분이 없으면 어느 부분에도 속하지 않고, `changed`에도 나오지 않는다. 거기에 `# chosen`이 있으면 직접 고쳐야 한다.
- **Where a comment line belongs.** A comment belongs to the part below it. If it is indented deeper than the next written line, it ends the part or block above instead, and `set` and `remove` take it along with that part. An edit saves its comments in the same way. A comment after the last part of `add` or `set` is indented below that part, so that it does not pass to what follows in the file. A comment that has no place is refused: one that is the whole content of an edit, one at `remove`, and one at the left margin between two edits.<br>
  **주석 줄이 속하는 곳.** 주석은 바로 아래 부분에 속한다. 다음에 쓴 줄보다 더 들여썼으면 위에 있는 부분이나 블록의 끝에 속하고, 그 부분을 `set`이나 `remove`로 고치면 함께 바뀌거나 지워진다. 수정에 적은 주석도 똑같이 저장한다. `add`나 `set`의 마지막 부분 뒤에 적은 주석은 파일의 다음 부분으로 넘어가지 않도록 그 부분 아래로 들여쓴다. 둘 곳이 없는 주석은 거부한다. 주석만 있는 수정, `remove`에 붙인 주석, 두 수정 사이에 들여쓰지 않고 적은 주석이 그렇다.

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
  silent: when now >= measured + level_timeout:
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

**How it was checked.** The compiler checks the program and the eight edits below, and tests run them against the [comparison trial](../experiments/compare/README.md). Both the interpreter and the generated C give the expected output for its 152 hidden event sequences. The original and the eight changed programs also behave like the TypeScript solutions on random events: 8,000 sequences for each of the nine programs without a difference, and one in five of them ran in C too. Before L1, a throwaway interpreter outside this repository had shown that the design works.

**확인한 방법.** 컴파일러가 이 프로그램과 아래 수정 8개를 검사하고, 테스트가 [비교 시험](../experiments/compare/README.md)의 결과와 비교한다. 숨긴 이벤트 순서 152개에서 실행기와 생성한 C가 모두 기대한 출력을 낸다. 원래 프로그램과 수정한 프로그램 8개는 무작위 이벤트에서도 TypeScript 정답과 똑같이 동작한다. 프로그램 9개마다 8,000개씩 비교해 차이가 없었고, 그중 5분의 1은 C로도 실행했다. L1 전에는 저장소 밖의 일회용 해석기로 설계가 동작하는지 먼저 확인했다.

## The eight changes · 수정 8개

Each one starts from the original program and is given to `zera edit` as it is. The requests are in [`experiments/compare/tasks`](../experiments/compare/tasks).

각각 원래 프로그램에서 따로 시작하며, 적힌 그대로 `zera edit`에 넣는다. 요청은 [`experiments/compare/tasks`](../experiments/compare/tasks)에 있다.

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
  flush_end: when flushing and now >= sent + flush_time: shut()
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
| `examples/tank.zr` | 5,648 |
| TypeScript, code only / TypeScript, 코드만 | 27,387 |
| TypeScript, code, tests and requirements / TypeScript, 코드, 테스트, 요구 조건 문서 | 58,085 |

The next table gives the bytes newly written for each change. The TypeScript numbers are the average of two runs.

다음 표는 수정마다 새로 쓴 바이트 수다. TypeScript는 2번 실행한 평균이다.

| | TypeScript code / 코드 | Tests / 테스트 | Document / 문서 | TypeScript total / 합계 | Zera without `example` / `example` 제외 | Zera total / 합계 |
|---|---:|---:|---:|---:|---:|---:|
| 1 | 726.5 | 2,381 | 699.5 | 3,807 | 210 | 491 |
| 2 | 2,776.5 | 4,692.5 | 444.5 | 7,913.5 | 28 | 217 |
| 3 | 1,035.5 | 2,774.5 | 888 | 4,698 | 362 | 577 |
| 4 | 1,658 | 3,707.5 | 1,579.5 | 6,945 | 397 | 641 |
| 5 | 239.5 | 2,455.5 | 496.5 | 3,191.5 | 77 | 77 |
| 6 | 322.5 | 3,016.5 | 404 | 3,743 | 73 | 73 |
| 7 | 3,575.5 | 3,346 | 1,010 | 7,931.5 | 282 | 570 |
| 8 | 2,240 | 4,418.5 | 1,470.5 | 8,129 | 317 | 505 |
| **Sum / 합** | 12,574 | 26,792 | 6,992.5 | 46,358.5 | 1,746 | 3,151 |

**These numbers favor Zera.** The Zera edits were written by an agent that knew the answers, before there was a compiler, so they contain no attempts that a compiler refused. The TypeScript total includes tests and a document, which the Zera side mostly does without. If only code is compared, the program is 21% of the TypeScript size and the edits are 14%. With everything included, it is 10% and 7%. Fewer bytes do not prove less time.

**Zera에 유리한 숫자다.** Zera 쪽 수정은 컴파일러가 없을 때 답을 아는 에이전트가 썼다. 그래서 컴파일러가 거부해 다시 쓴 양이 들어 있지 않다. TypeScript의 합계에는 테스트와 문서가 들어 있지만 Zera에는 대부분 없다. 코드만 비교하면 프로그램은 TypeScript의 21%, 수정은 14%다. 모두 넣으면 10%와 7%다. 바이트가 적다고 시간이 덜 든다는 증거는 아니다.

## What an edit returns · 수정 결과

After it saves an edit, `zera edit` runs the program from before the edit and the new one on the same inputs and shows where they send something else. `values` lists the fixed formulas with a new value, and `differs` the situations, one for each kind of difference. This is the start of the answer to change 5:

`zera edit`는 수정을 저장한 뒤, 수정 전 프로그램과 새 프로그램에 같은 입력을 넣어 출력이 달라지는 곳을 보여 준다. `values`에는 값이 바뀐 상수 식이, `differs`에는 달라지는 상황이 종류마다 하나씩 나온다. 수정 5의 결과 앞부분은 다음과 같다.

```json
{
 "changed": ["level_timeout"],
 "affects": ["highest_target", "rise_check", "silent in every mode", "on target in every mode", "flat in filling"],
 "chosenRemoved": ["level_timeout"],
 "compared": "the program was run before and after the edit on 35432 inputs in 8 of 8 modes, also around each changed limit. Every kind of difference found is in differs or counted in notShown. If the lines are what was asked, the edit is checked. Run it yourself only for what unchecked names or a requested case that no line shows",
 "values": ["level_timeout 90s -> 10min", "highest_target 377cm -> 360cm", "rise_check 450s -> 3000s"],
 "differs": [
  "fault 90s (20s [fault]): alarm no_level on -> nothing",
  "starting 1s (1s target 400): target 377 -> target 360",
  "fault 90s (20s [fault], 90s ack): alarm no_level on, alarm valve_stuck off, horn off -> alarm valve_stuck off, horn off, valve close, mode starting",
  "fault 90s (20s [fault], 90s target 400): alarm no_level on, target 377 -> target 360",
  "idle 92s (1s valve_closed, 2s level 300 [idle], 92s switch manual): alarm no_level on, horn on, mode fault -> mode manual",
  "waiting 91s (1s valve_closed, 1s level 49 [idle], 60s [opening], 80s [waiting], 91s level 100): alarm no_level on, horn on, mode fault -> alarm level_jump on, horn on"
 ]
}
```

It goes on with 30 more lines in `differs` and `"notShown":20`. The agent asked for one value and sees at once that the highest target has changed too. In TypeScript it had to find both dependent settings itself and correct the tests that used the old times.

이 뒤에 `differs`가 33줄 더 있고 `"notShown":20`이 있다. 에이전트는 값 하나만 바꿨지만 최고 목표 수위도 달라졌다는 것을 바로 안다. TypeScript에서는 의존하는 설정 두 개를 직접 찾고, 이전 시간을 쓴 테스트도 고쳐야 했다.

**How to read a line.** `starting 90s (1s valve_closed, 90s leak wet): OLD -> NEW` means: just before 90s the mode is `starting`. Since the start at 0s, the events in the parentheses came at these times. At 90s the old program sends OLD and the new one NEW. `[idle]` in the parentheses says that the mode changed to `idle` then, and `level 120 every 60s from 6812s until 7200s` is an event that comes again and again. A time after NEW is a later moment and what the new program sends then. The line is enough to repeat the situation, or to write an `example`, which also needs the outputs at the other moments.

**한 줄 읽는 법.** `starting 90s (1s valve_closed, 90s leak wet): OLD -> NEW`는 이런 뜻이다. 90초 바로 전의 모드는 `starting`이다. 0초에 시작한 뒤 괄호 안의 이벤트가 적힌 시각에 들어왔다. 90초에 이전 프로그램은 OLD를, 새 프로그램은 NEW를 출력한다. 괄호 안의 `[idle]`은 그때 모드가 `idle`로 바뀌었다는 뜻이고, `level 120 every 60s from 6812s until 7200s`는 되풀이해서 들어오는 이벤트다. NEW 뒤에 시각이 또 나오면 그 시각에 새 프로그램이 출력하는 것이다. 이 줄만으로 같은 상황을 다시 만들 수 있다. `example`로 옮기려면 다른 시각의 출력도 적어야 한다.

This is the whole answer to change 6, which moves the rules in `order`:

`order`의 규칙 순서를 바꾸는 수정 6의 결과 전체다.

```json
{
 "changed": ["order"],
 "affects": [],
 "compared": "the program was run before and after the edit on 35366 inputs in 8 of 8 modes, also around each changed limit. Every kind of difference found is in differs or counted in notShown. If the lines are what was asked, the edit is checked. Run it yourself only for what unchecked names or a requested case that no line shows",
 "differs": [
  "filling 7200s (1s valve_closed, 6s switch manual [manual], level 1 every 60s from 66s until 6744s, 6749s switch auto [opening], 6750s valve_opened [filling], 6751s flow 50, level 1 every 20s from 6771s until 7200s): alarm no_rise on, horn on, valve close, mode fault, report 1 37 -> report 1 37, alarm no_rise on, horn on, valve close, mode fault",
  "filling 91s (1s level 0, 2s valve_closed [idle], 60s [opening], 76s valve_opened [filling]): alarm no_level on, horn on, valve close, mode fault -> valve close, mode waiting, alarm no_level on, horn on, mode fault"
 ],
 "does": [
  "manual 91s (1s level 0, 7s valve_closed [idle], 60s [opening], 70s switch manual [manual], 71s button close, 91s valve_opened): alarm no_level on, horn on, mode fault, alarm valve_stuck on"
 ],
 "unchecked": [
  "order: order: reporting, flat, too_long, dry, silent, stuck, retry, refill | flat in filling before too_long in every mode; too_long in every mode before dry in filling; 1 more"
 ]
}
```

- **`compared`** says on how many inputs both programs were run, and in how many modes. An agent that knows this does not have to run the program again on inputs of its own, except for what `unchecked` names and for a requested case that no line shows.<br>
  **`compared`**는 두 프로그램을 입력 몇 개로, 모드 몇 개에서 실행해 비교했는지 알려 준다. 이것을 아는 에이전트는 입력을 직접 만들어 다시 실행하지 않아도 된다. `unchecked`에 나온 것과, 요청에 있는데 어느 줄에도 나오지 않은 경우만 확인하면 된다.
- **`does`** shows other situations in which the changed code matters. To find them, the compiler makes each changed condition, statement, value, cell of a table and place in `order` wrong on purpose, one at a time, and looks for inputs on which the wrong program sends something else. A new event is shown in every mode. A mistake can be seen here too, because the line says what the code does and not what was meant.<br>
  **`does`**는 바뀐 코드가 영향을 주는 다른 상황이다. 컴파일러가 바뀐 조건, 문장, 값, 표의 칸, `order`의 순서를 하나씩 일부러 틀리게 바꾸고, 그때 출력이 달라지는 입력을 찾는다. 새 이벤트는 모드마다 보여 준다. 이 줄은 의도가 아니라 코드가 실제로 하는 일을 보여 주므로 실수도 여기서 드러날 수 있다.
- **`unchecked`** names the changed lines for which no such input was found. What stands after `|` was made wrong without a visible difference. Either it can never matter, or the search did not get there. An event, an output, a signal or a variable is named too if its declaration changed and no situation shows a difference that comes from it. `(not tried)` means that the work ran out before: the edit is big, a rule runs again after a short time, or the program is slow to compile. Three things are never tried and always have this mark: values that an event no longer takes, another value of a constant that is not a number, and a place in `order` next to an independent rule, such as a lamp that always blinks.<br>
  **`unchecked`**는 그런 입력을 찾지 못한 줄이다. `|` 뒤에 적은 대로 틀리게 바꿔도 달라지는 출력을 찾지 못했다. 영향이 없는 부분이거나, 탐색이 거기까지 가지 못한 것이다. 이벤트, 출력, 신호, 변수의 선언을 고쳤는데 그 때문에 달라진 상황을 찾지 못한 경우에도 나온다. `(not tried)`는 작업량이 먼저 한도에 이르러 시험하지 못했다는 뜻이다. 수정이 크거나, 짧은 주기로 실행하는 규칙이 있거나, 컴파일이 느린 프로그램일 때 나온다. 다음 세 가지는 아예 시험하지 않으므로 항상 이 표시가 붙는다. 이벤트가 더 받지 않게 된 값, 숫자가 아닌 상수의 다른 값, 항상 깜박이는 램프처럼 다른 것과 서로 영향이 없는 규칙 옆의 `order` 순서다.
- Outputs that come again and again are written once, as in `999 times report 1`, and `36 more outputs` stands for some that are left out. If only the new program `stops with an error`, that situation comes first, once for each rule at which it stops. An event that the edit removed still appears in the inputs, where the new program only waits.<br>
  되풀이되는 출력은 `999 times report 1`처럼 한 번만 적고, `36 more outputs`는 출력 36개를 줄였다는 뜻이다. 새 프로그램만 오류로 멈추는 상황(`stops with an error`)은 멈추는 규칙마다 하나씩 맨 앞에 나온다. 수정으로 없앤 이벤트도 입력에 나오며, 새 프로그램에서는 그동안 시간만 흐른다.
- `{"saved":FILE}` comes on stderr as soon as the file is saved, because the comparison takes some seconds and can be interrupted. An edit of comments or examples only is not compared. If the comparison fails, `notCompared` gives the reason, and the edit stays saved. `zera help "edit result"` explains every field.<br>
  비교에는 몇 초가 걸리고 도중에 끊길 수 있으므로, 파일을 저장하면 바로 stderr에 `{"saved":FILE}`을 출력한다. 주석이나 `example`만 고치면 비교하지 않는다. 비교하지 못하면 `notCompared`에 이유가 나오고, 저장한 수정은 그대로 남는다. 필드 설명은 `zera help "edit result"`에 있다.

An edit can move the numbers of unnamed `when` rules. A rule that only got another number is not in `changed`. `renumbered` gives its old and new ID instead, such as `{"when 2 in idle":"when 1 in idle"}`. `removed` uses the numbers from before the edit, and everything else the new ones.

이름 없는 `when`의 번호는 수정하면서 밀리거나 당겨질 수 있다. 번호만 달라진 규칙은 `changed`에 넣지 않고, `renumbered`에 이전 ID와 새 ID를 알려 준다. `{"when 2 in idle":"when 1 in idle"}`과 같은 형태다. `removed`에는 수정하기 전의 번호를, 나머지에는 새 번호를 쓴다.

A refused edit leaves the file as it was and lists all problems of that step, each with the ID and the line.

거부된 수정은 파일을 그대로 두고, 그 단계에서 찾은 문제를 모두 ID, 해당 줄과 함께 알려 준다.

## Compiler · 컴파일러 구조

```text
.zr text ── syntax.mts ── parts ── program.mts ──┬── names, types, units
              │                                  ├── scales and ranges
              └── edits by ID                    ├── interpreter ── examples
                                                 └── C ── clang ── native binary ── examples again
```

- **It is a compiler of its own.** The plan was to translate the syntax into the [JSON form of machines](design.md#machines--머신). That does not work: such a machine has one wait for each mode, cannot choose an output by a condition within a case, and has no `unknown` and no conversion of units. The one rule `ack` would need at least 512 cases, for eight alarms and the horn.<br>
  **따로 만든 컴파일러다.** 원래는 새 문법을 [머신의 JSON 형식](design.md#machines--머신)으로 바꾸려고 했지만 되지 않는다. JSON 머신은 모드마다 대기가 하나이고, case 안에서 조건에 따라 출력을 고를 수 없으며, `unknown`과 단위 환산이 없다. `ack` 규칙 하나만 해도 알람 8개와 경적 때문에 case가 최소 512개 필요하다.
- **It ends in the same place.** `zera run` and `zera build`, the check of the native program and the way to call the generated C are shared with JSON machines. A file that starts with `{` is JSON, any other is in the new syntax.<br>
  **마지막 단계는 같다.** `zera run`, `zera build`, 네이티브 프로그램 확인, 생성한 C를 부르는 방법은 JSON 머신과 함께 쓴다. `{`로 시작하는 파일은 JSON이고, 나머지는 새 문법이다.
- **The generated C** uses one struct and no heap. A number takes 64 bits. It needs gcc or clang, because `any` becomes a GNU statement expression, `({ ... })`, which is not standard C. Its names begin with the name of the file: `tank.zr` gives `tank_start`, `tank_event_level`, `tank_advance` and `tank_deadline`. Only this name depends on the file. A link leads to the name of the file it points to. If two generated names would be the same, the program is refused.<br>
  **생성한 C**는 구조체 하나를 쓰고 heap은 쓰지 않는다. 숫자 하나는 64비트를 차지한다. `any`를 표준 C가 아닌 GNU 확장 `({ ... })`로 만들기 때문에 gcc나 clang이 필요하다. 이름은 파일 이름으로 시작한다. `tank.zr`이면 `tank_start`, `tank_event_level`, `tank_advance`, `tank_deadline`이다. 파일에 따라 달라지는 것은 이 이름뿐이다. 링크로 열면 원래 파일의 이름을 쓴다. 생성한 이름이 겹치면 프로그램을 거부한다.
- **The comparison after an edit is `compare.mts`.** It tries inputs step by step in both programs and keeps the states that are new: another mode, another result of a condition, or nearer to its limit. It works out values next to each limit and waits until the moments at which rules are due. Then it searches on from there for each part that was made wrong, and shortens what it finds. The random numbers are fixed and the limits count work, not time, so the same edit gives the same answer on every computer. The file is not locked meanwhile.<br>
  **수정한 뒤의 비교는 `compare.mts`가 한다.** 두 프로그램에 입력을 한 단계씩 넣어 보면서 새로운 상태를 남긴다. 모드나 조건의 결과가 다르거나 한계값에 더 가까운 상태다. 한계값 바로 옆의 값을 계산해 넣고, 규칙이 실행될 시각까지 기다린다. 그다음 일부러 틀리게 바꾼 부분마다 거기서부터 더 찾고, 찾은 상황을 짧게 줄인다. 난수는 고정했고 한도는 시간이 아니라 작업량으로 정하므로, 같은 수정이면 어느 컴퓨터에서나 결과가 같다. 비교하는 동안 파일은 잠그지 않는다.
- **Every build of a native program runs the examples again** in it and compares the output. With `-o NAME.c` there is no native program yet, so the examples run only in the interpreter.<br>
  **네이티브 프로그램을 빌드할 때마다** 그 프로그램으로 `example`을 다시 실행해 출력을 비교한다. `-o NAME.c`로 빌드하면 아직 네이티브 프로그램이 없으므로 `example`은 실행기에서만 돌린다.
- **The compiler always ends.** It gives up with a problem and an ID if a value is still growing after 3,000 rounds of the range search, if nested functions or formulas make more than 20 million steps, or if an example wakes the rules more than 200,000 times.<br>
  **컴파일러는 반드시 끝난다.** 범위를 3,000번 다시 계산해도 값이 계속 커지거나, 겹친 함수나 식 때문에 계산이 2천만 단계를 넘거나, `example` 하나가 규칙을 200,000번 넘게 깨우면 ID와 문제를 알리고 그만둔다.

## Stages and limits · 단계와 중단 기준

They are called L1 to L3 to keep them apart from stages 1 to 8 in the [roadmap](progress.md).

[개발 계획](progress.md)의 1단계부터 8단계까지와 헷갈리지 않게 L1, L2, L3으로 부른다.

| | Work / 할 일 | Passes when / 통과 기준 |
|---|---|---|
| **L1** ✅ | A compiler for the new syntax<br>새 문법의 컴파일러 | The eight changes pass all 152 hidden event sequences of tasks 1 to 8, and the original controller and the eight changed ones behave like TypeScript on 8,000 random sequences each<br>수정 8개가 과제 1부터 8까지의 숨긴 이벤트 순서 152개를 모두 통과하고, 원래 급수 제어기와 수정한 프로그램 8개가 무작위 이벤트 순서 8,000개씩에서 TypeScript와 똑같이 동작 |
| **L2** ✅ | Show differences in behavior, and read everything at once<br>동작 차이 보기와 한 번에 읽기 | When the mistakes of the 38 wrong solutions of tasks 1 to 8 are made in Zera, every one that can be written shows up in a printed situation. 36 can<br>과제 1부터 8까지의 틀린 코드 38개 가운데 Zera로 쓸 수 있는 실수가 모두 출력된 상황에서 드러남. 쓸 수 있는 것은 36개 |
| **L3** | Test the speed with new programs, against Python, TypeScript, Go, Rust and C written briefly<br>새 프로그램으로 속도 시험. 상대는 짧게 쓴 Python, TypeScript, Go, Rust, C | The median time from a request to a verified change is at most 70% of that of the fastest other language, and no fewer results are correct<br>요청을 받아 검증된 수정을 마칠 때까지 시간의 중앙값이 가장 빠른 상대의 70% 이하이고 정답률이 낮지 않음 |

L1 and L2 are finished. The [roadmap](progress.md#new-goal-speed--새-목표-속도) has their results. The [design](design.md#speed-test--속도-시험) has the plan of L3, which was not started.

L1과 L2는 마쳤다. 결과는 [개발 계획](progress.md#new-goal-speed--새-목표-속도)에 있다. L3의 계획은 [설계 문서](design.md#speed-test--속도-시험)에 있고, 시작하지 않았다.

**If L3 is not passed, the work stops and the cause is reported.** The 70% is our own choice, not a standard. The tank controller was used for this design, so L3 does not use it.

**L3을 통과하지 못하면 멈추고 원인을 보고한다.** 70%는 표준이 아니라 우리가 정한 값이다. 급수 제어기는 설계에 썼으므로 L3에는 쓰지 않는다.

## Risks and limits · 위험과 한계

- **Nothing shows that the time spent thinking will shrink.** If it stays the same, a change like those above would take about 31 s. That is 21 s of thinking, 3 s of tools, 2 s for the message, and 5 s of writing, which is our assumption. Python would take about 33 s, if the ratio of the outside measurement (41.8 / 63.1) also holds for our 50 s. Both are estimates, and they are close.<br>
  **생각하는 시간이 줄어든다는 근거가 없다.** 그대로라면 위와 같은 수정에 약 31초가 든다. 생각 21초, 도구 3초, 메시지 2초에 작성 5초를 더한 값이며, 작성 5초는 우리가 가정했다. 외부 측정의 비율(41.8 / 63.1)이 우리가 잰 50초에도 맞는다면 Python은 약 33초다. 둘 다 추정이고 차이가 작다.
- **Nothing is refused for being untested.** A JSON machine is refused until scenarios run every branch and need every assignment. In the new syntax an edit is saved, and the agent has to read `differs`, `does` and `unchecked`. The modes that ignore an event are only listed by `zera assumptions`.<br>
  **확인하지 않았다고 거부하지는 않는다.** JSON 머신은 시나리오가 모든 분기를 실행하고 모든 대입이 필요하다는 것을 보여 줄 때까지 거부된다. 새 문법에서는 수정이 저장되고, 에이전트가 `differs`, `does`, `unchecked`를 읽어야 한다. 이벤트를 무시하는 모드는 `zera assumptions`에 보여 주기만 한다.
- **The comparison does not find everything.** These mistakes can stay hidden:<br>
  **비교로 모든 것을 찾지는 못한다.** 다음 실수는 드러나지 않을 수 있다.
  - **Something that was forgotten.** A statement, a constant or a cell of a table that should have been changed and was not looks like the old program. There is nothing to try.<br>
    **빠뜨린 것.** 고쳐야 할 문장, 상수, 표의 칸을 고치지 않으면 이전 프로그램과 같으므로 시험해 볼 것이 없다.
  - **A long count.** A situation has at most 40 inputs, so a limit such as 50 cars in a car park is not reached.<br>
    **오래 세어야 하는 것.** 상황 하나에는 입력이 40개까지 들어간다. 주차장의 자동차 50대 같은 한계값에는 가지 못한다.
  - **A long wait next to a rule with a short time.** During one input the rules can wake 60,000 times if the search waits for a changed rule or for one that reads a changed value, and 2,000 times otherwise. With a rule that runs every 10ms, that is 10 minutes and 20 seconds. The long waits of the first search share 300,000, and those of the search for each thing that was made wrong share 60,000, so with such a rule even a wait of 90 seconds can be missed. A rule that nothing else depends on and that depends on nothing else, such as a lamp that always blinks, does not count in the search. It has to run for the lines, though. If that takes too much work, they are left out and counted in `notShown`, and a mistake that only they would show is not in `unchecked`. If not even one difference can be shown, `differsNotShown` comes instead of `differs` and tells in how many situations the programs differ.<br>
    **짧은 주기 규칙이 있을 때의 긴 대기.** 입력 하나를 처리하는 동안 규칙이 깨어나는 횟수에는 한도가 있다. 바뀐 규칙이나 바뀐 값을 읽는 규칙을 기다릴 때는 60,000번, 그 밖에는 2,000번이다. 10ms마다 실행하는 규칙이 있으면 각각 10분과 20초다. 긴 대기는 처음 탐색에서 모두 합쳐 300,000번, 일부러 틀리게 바꾼 부분을 하나씩 찾을 때는 각각 60,000번까지다. 그래서 이런 규칙이 있으면 90초 대기도 놓칠 수 있다. 항상 깜박이는 램프처럼 다른 것과 서로 영향이 없는 규칙은 탐색할 때 세지 않는다. 다만 결과 줄을 만들 때는 이 규칙도 실행해야 한다. 작업이 너무 많으면 그 줄을 빼고 `notShown`에 센다. 그 줄에서만 드러나는 실수는 `unchecked`에도 나오지 않는다. 달라진 상황을 한 줄도 보여 주지 못하면 `differs` 대신 `differsNotShown`에 그런 상황이 몇 개인지 나온다.
  - **Most mistakes next to a rule with a short time that reads something else.** Such a rule uses up the work. With one added to the tank controller, which reads `level`, 18 to 20 of the 36 mistakes show if it runs every 1s, 13 to 15 with 100ms and 11 with 10ms, instead of 36. If it also counts to 1,000 and compares the count with one number, compiling takes 1.5 s and leaves less work: 15, 9 and 9 show. Next to a lamp that only blinks, 35 show with 10ms.<br>
    **다른 것을 읽는 짧은 주기 규칙이 있을 때의 실수 대부분.** 이런 규칙이 작업량을 다 써 버린다. 급수 제어기에 `level`을 읽는 규칙을 하나 넣으면 실수 36개 가운데 1s마다 실행할 때 18개에서 20개, 100ms에서 13개에서 15개, 10ms에서 11개만 드러난다. 그 규칙이 1,000까지 세면서 센 값을 숫자 하나와 비교하면 컴파일에 1.5초가 걸려 작업량이 더 줄고, 각각 15개, 9개, 9개가 드러난다. 깜박이기만 하는 램프가 있으면 10ms에서 35개가 드러난다.
  - **What a shorter situation leaves out.** Every situation is made as short as possible, also the time between inputs. A mistake that shows only after a longer time can disappear that way.<br>
    **상황을 줄이면서 빠지는 것.** 상황은 입력 사이의 시간까지 최대한 짧게 줄인다. 시간이 더 지나야 드러나는 실수는 이때 가려질 수 있다.
  - **A mistake of a kind that the compiler does not try.** `unchecked` names a line if one of the wrong variants of it shows nowhere. If all of them show and the mistake is another one, the line is not named, so a missing name proves nothing.<br>
    **컴파일러가 시험하지 않는 종류의 실수.** `unchecked`는 일부러 틀리게 바꾼 것 가운데 하나라도 드러나지 않은 줄을 알려 준다. 모두 드러났는데 실제 실수는 다른 종류라면 그 줄은 나오지 않는다. `unchecked`에 없다고 맞다는 뜻은 아니다.
  - **Values that an event no longer takes.** If an edit makes the range or the words of an event smaller, the values that were dropped are not tried. `unchecked` names the event then. A removed event is tried.<br>
    **이벤트가 더 받지 않게 된 값.** 이벤트의 범위나 단어를 줄이면 없어진 값은 시험하지 않고, 그 이벤트를 `unchecked`에 알려 준다. 이벤트를 통째로 없앤 경우는 시험한다.
  - **A declaration that changed together with something else.** A constant that is not a number, such as `true` or a word, is named in `unchecked` only if the whole edit shows no difference. A new first value of a variable that is 0, `unknown` or a word is not named if the variable differs in a situation that shows another change. To check such a constant or first value, change it in an edit of its own.<br>
    **다른 것과 함께 고친 선언.** `true`나 단어처럼 숫자가 아닌 상수는 수정 전체에서 달라진 상황이 하나도 없을 때만 `unchecked`에 나온다. 변수의 첫 값을 0, `unknown`, 단어로 바꾼 것은, 다른 변경을 보여 주는 상황에서 그 변수의 값이 다르기만 하면 나오지 않는다. 이런 상수나 첫 값은 그것만 따로 수정하면 확인할 수 있다.
  - **What there is no work left for.** The work runs out for a very large edit, next to a rule with a short time, and if the program is slow to compile. `unchecked` marks what was not tried.<br>
    **작업량이 모자라 시험하지 못한 것.** 수정이 아주 크거나, 짧은 주기 규칙이 있거나, 컴파일이 느린 프로그램이면 작업량이 한도에 이른다. 시험하지 못한 것은 `unchecked`에 표시한다.
- **It costs time and tokens.** The 44 edits of the tank controller that we tried took about 2 s in the middle and 3.5 s at most, and printed up to 6 KB. A larger edit can take longer. With the slow program above it is up to 4.5 s. An edit compiles twice, so it takes more than 5 s if compiling once takes more than about 2 s: up to 6.0 s at 2.5 s, and up to 10.0 s at 4.3 s, the slowest program we found that still compiles. These times, and the numbers of mistakes above, were measured before the first search was made half as long on 2026-12-30.<br>
  **시간과 토큰이 든다.** 급수 제어기로 시험한 수정 44개는 중앙값 약 2초, 최대 약 3.5초가 걸렸고 6 KB까지 출력했다. 더 큰 수정은 더 걸릴 수 있다. 위의 컴파일이 느린 프로그램에서는 최대 4.5초다. 수정할 때 두 번 컴파일하므로, 컴파일 한 번에 약 2초가 넘으면 전체가 5초를 넘는다. 한 번에 2.5초면 최대 6.0초였고, 컴파일되는 프로그램 가운데 우리가 찾은 가장 느린 것은 한 번에 4.3초, 수정에 최대 10.0초가 걸렸다. 이 시간들과 위에 적은 실수의 개수는 2026-12-30에 첫 탐색을 절반으로 줄이기 전에 잰 값이다.
- **It cannot replace `rtu.zr` yet.** There are no arrays, no operations on bytes and bits, and no functions that return a value, so a protocol such as Modbus RTU cannot be written.<br>
  **아직 `rtu.zr`을 대신할 수 없다.** 배열, 바이트·비트 연산, 값을 돌려주는 함수가 없어서 Modbus RTU 같은 통신 프로그램은 쓸 수 없다.
- **The model has never seen this syntax.** Learning it takes time.<br>
  **모델이 처음 보는 문법이다.** 배우는 시간이 든다.
- **The comparison made by the compiler cannot catch a misunderstood request.** With fewer tests written separately, there are also fewer independent checks.<br>
  **컴파일러가 만든 비교로는 요청을 잘못 이해한 것을 잡지 못한다.** 따로 만든 테스트가 없어지면 독립된 확인도 줄어든다.
- **The syntax covers only programs that react to events.** General backends are designed after L3.<br>
  **지금 문법은 이벤트로 동작하는 프로그램만 다룬다.** 일반 백엔드는 L3 뒤에 설계한다.
- **A library in an existing language could use the same ideas.** This is why L3 compares with briefly written programs.<br>
  **같은 생각을 기존 언어의 라이브러리로 만들 수도 있다.** L3에서 짧게 쓴 상대와 비교하는 이유다.
