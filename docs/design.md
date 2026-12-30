# A programming language for AI agents · AI 에이전트를 위한 프로그래밍 언어

**Zera aims to be the language in which an agent reads and changes a program fastest.** A person approves the requirements. Agents write every program. The compiler finds what a program depends on and what is missing, and shows it, so that the agent writes only what the compiler cannot know.

**Zera는 에이전트가 가장 빠르게 읽고 구현하는 언어를 목표로 한다.** 사람은 요구 조건을 확인한다. 프로그램은 모두 에이전트가 쓴다. 프로그램이 의존하는 것과 빠진 것은 컴파일러가 찾아 보여 주고, 에이전트는 컴파일러가 알 수 없는 것만 쓴다.

This goal was set on 2026-12-28. The [language design](language.md) describes the new syntax for it and its compiler. This document describes the JSON forms, which still work, and the plans and trials made under the earlier goals.

이 목표는 2026-12-28에 정했다. 이를 위한 새 문법과 컴파일러는 [언어 설계](language.md)에 있다. 이 문서는 지금도 동작하는 JSON 형식과, 이전 목표로 세운 계획과 시험을 설명한다.

**Earlier goals.** The goal of leaving nothing unsaid was set on 2026-12-23, and its purpose, no guessing, was made explicit on 2026-12-24. The compiler of that time was built for the one before it, instant context, and did not enforce the newer one. The [first test](progress.md#new-goal-and-stages--새-목표와-단계) found no mistakes for it to prevent, so work on the language stopped. It resumed on 2026-12-24 with [machines](#machines--머신), the first program form that enforces that goal.

**이전 목표.** 중요한 내용을 빠뜨리지 않게 한다는 목표는 2026-12-23에 정했고, 그 목적이 추측을 없애는 것임을 2026-12-24에 분명히 했다. 당시 컴파일러는 그 전 목표인 맥락을 즉시 파악하게 하는 것에 맞춰 만들었고, 새로 정한 목표는 강제하지 않았다. [첫 시험](progress.md#new-goal-and-stages--새-목표와-단계)에서 막을 실수가 나오지 않아 언어 개발을 멈췄다. 2026-12-24에 다시 시작했고, 그 목표를 강제하는 첫 프로그램 형식인 [머신](#machines--머신)을 만들었다.

## Motivation · 취지

**Existing languages make an agent rebuild context by parsing files.** To change one function, it follows imports to types, helpers and configuration, then searches for callers. It opens many files to use a few lines from each, and repeats much of this in a new session.

**기존 언어에서는 에이전트가 여러 파일을 파싱해 맥락을 다시 만들어야 한다.** 함수 하나를 고치려면 import를 따라 타입, 보조 함수, 설정을 찾고, 그 함수를 호출하는 곳도 검색한다. 파일마다 몇 줄만 필요한데도 여러 파일을 열어야 하고, 세션이 바뀌면 같은 일을 대부분 반복한다.

**Those languages evolved for people.** Portability, protection from human mistakes and reuse save human effort, and each can cost productivity or performance. A portable runtime adds startup time and memory. Layers built for reuse spread one behavior across many files.

**기존 언어는 사람에게 맞춰 발전했다.** 이식성, 실수 방지, 재사용성은 사람의 수고를 줄여 주지만 생산성이나 성능을 희생할 수 있다. 이식성을 위한 런타임은 시작 시간과 메모리를 더 쓴다. 재사용을 위해 나눈 계층은 동작 하나를 여러 파일에 흩어 놓는다.

**They also leave out what people find tedious.** Few languages make a program state how long each wait may last, how large each queue may grow or what happens to every event in every state, because writing it all down is a burden. An agent can write it, but that takes much of its time. Zera therefore reconsiders what a compiler can find and show by itself, along with each feature that exists for human convenience.

**사람에게 번거로운 내용은 적지 않아도 되게 했다.** 최대 대기 시간, 큐의 최대 크기, 상태마다 이벤트를 처리하는 방법을 모두 적게 하는 언어는 드물다. 사람이 쓰기에는 부담스럽기 때문이다. 에이전트는 쓸 수 있지만 쓰는 데 시간이 많이 든다. 그래서 Zera는 컴파일러가 무엇까지 스스로 찾아 보여 줄 수 있는지, 사람의 편의를 위한 기능이 필요한지 다시 검토한다.

## Goals · 목표

**The main goal is that an agent reads and changes a program faster in Zera than in any other language.** The time from a request to a verified change comes first. Token cost, compile time and code size come second. In the sessions we [measured](language.md#where-the-time-goes--시간이-드는-곳), most of the time went into producing tokens: thinking, and writing the same content in code, tests and documents. In large programs, checks and tests came second. Zera has not been shown to be faster yet.

**주요 목표는 에이전트가 어떤 언어보다 Zera에서 더 빠르게 읽고 구현하는 것이다.** 요청을 받아 검증된 수정을 마칠 때까지의 시간이 먼저고, 토큰 비용, 컴파일 속도, 코드 크기는 그다음이다. [측정한](language.md#where-the-time-goes--시간이-드는-곳) 세션에서는 대부분의 시간이 토큰을 만들어 내는 데 들었다. 생각하는 시간과, 같은 내용을 코드, 테스트, 문서에 쓰는 시간이다. 큰 코드에서는 검사와 테스트가 그다음이었다. Zera가 더 빠르다는 것은 아직 확인되지 않았다.

Until 2026-12-28 the main goal was that an agent states everything explicitly, so that no one has to guess.

2026-12-28까지는 에이전트가 모든 것을 명시해서 추측할 필요를 없애는 것이 주요 목표였다.

**A person approves only the requirements. The compiler finds what a program depends on and what is missing, and shows it. The agent writes only what the compiler cannot know.** We measure the time of finished changes and how often they still fail tests written independently. Machines in the JSON form still require the agent to write everything down.

**사람은 요구 조건만 확인한다. 프로그램이 의존하는 것과 빠진 것은 컴파일러가 찾아 보여 준다. 에이전트는 컴파일러가 알 수 없는 것만 쓴다.** 수정을 마치는 데 걸린 시간과, 따로 만든 테스트에서 얼마나 자주 실패하는지를 측정한다. JSON 형식의 머신에서는 여전히 에이전트가 모두 적어야 한다.

**What to work on first.** The [list of problems in the README](../README.md#the-problems-zera-solves--zera가-해결하려는-문제) is the fixed reference, in order. Group 0, speed, is now at the top, so the work follows [stages L1 to L3](language.md#stages-and-limits--단계와-중단-기준). L1, a compiler for the new syntax, and L2, which shows what an edit changes in behavior, are finished. A new rule or feature names the problem it solves. It is worth less here if a tool for an existing language can already solve it.

**먼저 할 일의 순서.** [README의 문제 목록](../README.md#the-problems-zera-solves--zera가-해결하려는-문제)을 변하지 않는 기준으로 삼고, 그 순서를 따른다. 속도를 다루는 0번 묶음이 맨 위에 있으므로, [L1부터 L3까지의 단계](language.md#stages-and-limits--단계와-중단-기준)를 따른다. 새 문법의 컴파일러를 만드는 L1과 수정으로 달라진 동작을 보여 주는 L2는 마쳤다. 새 규칙이나 기능은 어떤 문제를 푸는지 밝힌다. 기존 언어에 도구를 더해 해결할 수 있는 것은 뒤로 미룬다.

The first area is programs that run for a long time and talk to devices and networks, such as the gateway. There, the compiler has to find each item on the left and show it when what is on the right is missing:

첫 대상은 게이트웨이처럼 오래 실행하면서 장비나 네트워크와 통신하는 프로그램이다. 컴파일러는 왼쪽에 있는 것을 찾고, 오른쪽 내용이 빠졌으면 보여 주어야 한다.

| When a program has / 프로그램에 있는 것 | It also needs / 함께 필요한 것 |
|---|---|
| A wait for a device, a connection or a lock / 장비, 연결, lock을 기다리는 곳 | The longest wait and what happens after it / 최대 대기 시간과 그 뒤의 처리 |
| An operation that can fail / 실패할 수 있는 동작 | What happens on each kind of failure / 실패 종류마다 할 처리 |
| A queue, buffer or table / 큐, 버퍼, 표 | Its largest size and what happens when it is full / 최대 크기와 가득 찼을 때의 처리 |
| A protocol state / 프로토콜 상태 | What each possible event does in that state / 그 상태에서 일어날 수 있는 이벤트마다 할 처리 |
| A number from outside / 외부에서 들어온 숫자 | Its unit and valid range / 단위와 유효 범위 |
| A connection, timer or file / 연결, 타이머, 파일 | Where it is closed on every path / 모든 실행 경로에서 닫는 곳 |

- **One fact is written once.** Longer code takes longer to write, so what the compiler can work out is not written. Code is not made hard to read just to be short.<br>
  **한 가지 사실은 한 번만 쓴다.** 코드가 길면 쓰는 시간도 길어지므로, 컴파일러가 알아낼 수 있는 것은 쓰지 않는다. 짧게 만들려고 읽기 어렵게 줄이지는 않는다.
- **People need not read the code, but they must be able to read the requirements.** Requirements are short sentences in plain language, kept with the program, and each one names the tests or checks that cover it. This is how machines work today. How the new syntax keeps requirements is not designed yet.<br>
  **사람이 코드를 읽을 필요는 없지만 요구 조건은 읽을 수 있어야 한다.** 요구 조건은 쉬운 말로 짧게 써서 프로그램과 함께 보관하고, 조건마다 그것을 확인하는 테스트나 검사를 적는다. 지금 머신이 이렇게 한다. 새 문법에서 요구 조건을 보관하는 방법은 아직 설계하지 않았다.

**What a compiler cannot catch.** It can point out that a timeout is missing, but it cannot know that the chosen value is wrong. If the agent misreads a requirement, the code and its conditions can agree and both be wrong. In a [report on agents writing Ada/SPARK](https://arxiv.org/abs/2607.14340), an SSH key derivation with two fields swapped passed every proof. A test against OpenSSH found it. Tests written independently are therefore still needed.

**컴파일러가 잡을 수 없는 것.** timeout이 빠졌다고 알려 줄 수는 있지만 그 값이 틀렸는지는 알 수 없다. 에이전트가 요구 조건을 잘못 이해하면 코드와 조건이 서로 맞으면서 둘 다 틀릴 수 있다. [에이전트가 Ada/SPARK로 개발한 사례](https://arxiv.org/abs/2607.14340)에서는 SSH 키를 만들 때 필드 두 개의 순서를 바꿔 쓴 코드가 모든 증명을 통과했다. 이 오류는 OpenSSH와 연결해 시험하면서 찾았다. 그래서 따로 만든 테스트가 여전히 필요하다.

The other goals support the main one:

나머지 목표는 주요 목표를 돕는다.

- **No guessing.** What a program depends on is visible, either written by the agent or shown by the compiler. A wrong guess costs time when it is noticed and becomes a bug when it is not.<br>
  **추측할 필요를 없앤다.** 프로그램이 의존하는 것은 에이전트가 쓰거나 컴파일러가 보여 주어 드러나게 한다. 틀린 추측은 알아차리면 시간이 들고, 알아차리지 못하면 버그가 된다.
- **Instant context.** From one small query, an agent should learn what a part does, when it runs, what it uses and what a change affects. This was the main goal until 2026-12-23. It no longer wins every conflict.<br>
  **맥락을 즉시 파악하게 한다.** 작은 조회 한 번으로 그 부분이 무엇을 하는지, 언제 실행되는지, 무엇을 참조하는지, 바꾸면 어디에 영향이 가는지 알 수 있어야 한다. 2026-12-23까지는 이것이 주요 목표였다. 이제는 다른 목표와 충돌할 때 항상 우선하지는 않는다.
- **Cheaper changes.** Measure tokens read and written, retries and time to finish one verified change.<br>
  **수정 비용을 줄인다.** 변경 한 건을 검증까지 마치는 데 든 토큰 수, 재시도 횟수, 시간을 측정한다.
- **Cheaper fixes.** An error is context too. It names the failed rule and location, plus a reproducing input or path when possible.<br>
  **오류를 고치는 비용을 줄인다.** 오류 메시지도 맥락이다. 위반한 규칙과 위치를 알려 주고, 가능하면 오류가 발생하는 입력이나 실행 경로도 보여 준다.
- **No runtime cost for human convenience.** Generate code for each target instead of paying for a portable runtime. Measure run time and memory on the real target.<br>
  **사람의 편의를 위해 실행 성능을 희생하지 않는다.** 이식성을 위한 런타임을 두는 대신 타깃별 코드를 생성한다. 실행 시간과 메모리 사용량은 실제 타깃에서 측정한다.
- **Same behavior on every target.** Generating code per target is safe only if the results agree, so define shared checks once and run them everywhere.<br>
  **모든 타깃에서 같은 동작을 확인한다.** 타깃별로 코드를 생성하려면 결과가 같아야 하므로, 공통 검사를 한 곳에 적고 모든 타깃에서 실행한다.

**The first adoption goal is to replace existing languages with Zera for systems programming and backend development.** The first real program is a gateway. Its Linux client reads virtual devices over Modbus RTU and TCP and sends the values through MQTT over TLS, and its server registers clients and stores what they send. After the [stage 4 results](progress.md#new-goal-and-stages--새-목표와-단계), it is built in TypeScript.

**첫 도입 목표는 시스템 프로그래밍과 백엔드 개발에서 기존 언어를 Zera로 대체하는 것이다.** 처음 만들 실제 프로그램은 게이트웨이다. Linux 클라이언트는 가상 장비를 Modbus RTU와 TCP로 읽어 MQTT over TLS로 값을 보내고, 서버는 클라이언트를 등록하고 받은 값을 저장한다. [4단계 결과](progress.md#new-goal-and-stages--새-목표와-단계)에 따라 TypeScript로 만든다.

## Goal review and test plan · 목표 재검토와 시험 계획

### Why the goal changed · 목표를 바꾼 이유

Instant context mainly saves tokens, so it matters less as tokens get cheaper. In the [stage 3 repeat](progress.md#stage-3-repeat-results--3단계-재시험-결과), a lookup tool for TypeScript saved about 23%, and agents with ordinary tools were still correct in all 48 of their runs over both experiments. Those changes could not show whether a language prevents mistakes, because there were none to prevent.

맥락을 즉시 파악하게 하는 것은 주로 토큰을 아끼는 일이라, 토큰이 싸질수록 가치가 줄어든다. [3단계 재시험](progress.md#stage-3-repeat-results--3단계-재시험-결과)에서 TypeScript용 조회 도구는 비용을 약 23% 줄였다. 하지만 일반 도구만 쓴 에이전트도 두 실험의 48번을 모두 맞혔다. 막을 실수가 없었으므로 언어가 실수를 막아 주는지는 알 수 없었다.

### What already exists · 이미 있는 것

The idea is not new, so a new language has to do something these do not. Checked on 2026-12-23:

새로운 생각은 아니다. 새 언어를 만들려면 아래 도구들이 하지 못하는 것을 해야 한다. 2026-12-23에 확인한 내용이다.

- [**Vera**](https://github.com/aallan/vera) is the closest. It is made for models to write, and every function must state its conditions and effects. In [its own benchmark](https://github.com/aallan/vera-bench) of 60 problems, models averaged 98.7% in Vera, 96.7% in Python and 99.7% in TypeScript. The authors say the problems have become too easy to separate the languages. Its [known issues](https://github.com/aallan/vera/blob/main/KNOWN_ISSUES.md) include no timeout setting for each HTTP request and no memory limit, so long-running communication programs are still open.<br>
  [**Vera**](https://github.com/aallan/vera)가 가장 비슷하다. 모델이 쓰도록 만든 언어이고 함수마다 조건과 effect를 반드시 적어야 한다. 60문제로 된 [자체 벤치마크](https://github.com/aallan/vera-bench)의 평균 정답률은 Vera 98.7%, Python 96.7%, TypeScript 99.7%다. 만든 사람들도 문제가 너무 쉬워져 언어의 차이를 보기 어렵다고 적었다. [알려진 문제](https://github.com/aallan/vera/blob/main/KNOWN_ISSUES.md)에는 HTTP 요청마다 timeout을 정할 수 없고 메모리 상한도 없다고 나온다. 오래 실행하는 통신 프로그램은 아직 해결되지 않은 영역이다.
- **Dafny, Verus and SPARK** prove conditions written by the author. In [one benchmark](https://arxiv.org/abs/2509.22908), models produced verified code for 82% of the Dafny problems and 44% of the Verus ones.<br>
  **Dafny, Verus, SPARK**는 작성자가 적은 조건을 증명한다. [한 벤치마크](https://arxiv.org/abs/2509.22908)에서 모델이 검증을 통과한 코드를 만든 비율은 Dafny 82%, Verus 44%였다.
- **TypeScript with strict rules** may be enough. A small library and lint rules can require much of the table in the goals while keeping existing packages and tools.<br>
  **TypeScript에 엄격한 규칙을 더하는 것**으로 충분할 수도 있다. 작은 라이브러리와 lint 규칙으로 목표의 표에 있는 내용 상당 부분을 강제할 수 있고, 기존 패키지와 도구도 그대로 쓴다.

### Test plan · 시험 계획

**The plan ended at stage 4.** All 32 runs were correct. The [results](progress.md#new-goal-and-stages--새-목표와-단계) are in the roadmap.

**계획은 4단계에서 끝났다.** 32번 모두 정답이었다. [결과](progress.md#new-goal-and-stages--새-목표와-단계)는 개발 계획에 있다.

The cheapest question comes first, and each stage can end the plan. No language work is needed before stage 6 ends.

비용이 가장 적게 드는 질문부터 확인하며, 어느 단계에서든 끝낼 수 있다. 6단계가 끝나기 전에는 언어를 개발하지 않는다.

**Stage 4. Do agents make these mistakes? · 4단계. 에이전트가 이런 실수를 하는가?**

| Condition / 조건 | Value / 값 |
|---|---|
| Work / 과제 | 8 small gateway parts in TypeScript, written from a request<br>요구 조건을 받아 TypeScript로 만드는 게이트웨이의 작은 부분 8개 |
| Runs / 실행 | 4 for each part, 32 in all, each in a new session<br>과제마다 4번, 모두 32번. 매번 새 세션 |
| Model and tools / 모델과 도구 | Claude Opus 5.6 with ordinary tools, and no user or project instructions. The agent may write and run its own tests<br>Claude Opus 5.6과 일반 도구. 사용자·프로젝트 지침은 없다. 에이전트가 직접 테스트를 만들어 실행할 수 있다 |
| Correct / 정답 | Every hidden test and the type check pass<br>숨긴 테스트와 타입 검사를 모두 통과 |
| Limit for one run / 실행당 제한 | $5 and 30 minutes; a run that reaches either counts as a failure<br>$5와 30분. 둘 중 하나에 걸리면 실패로 본다 |

The parts are:

과제는 다음과 같다.

1. Modbus TCP frames that arrive split or joined / 나뉘거나 붙어서 도착하는 Modbus TCP 프레임
2. A Modbus RTU master with late, missing and damaged responses / 응답이 늦거나 없거나 깨지는 Modbus RTU 마스터
3. Polling many devices when some stay silent / 일부가 응답하지 않는 여러 장비의 주기적 읽기
4. Reconnecting after a connection is lost at any point / 아무 때나 끊긴 연결을 다시 맺기
5. Keeping values while offline, within a memory limit / 연결이 끊긴 동안 정해진 메모리 안에서 값 보관
6. Publishing with acknowledgements across a reconnect / 재연결이 끼어도 확인 응답을 받으며 전송
7. A server that stores each value once when clients resend / 클라이언트가 다시 보내도 값을 한 번만 저장하는 서버
8. Shutting down while requests are in progress / 요청을 처리하는 중에 종료

- Devices, data and message formats are virtual. Tests use a fake clock and fake connections, so faults happen at the same moment in every run.<br>
  장비, 데이터, 메시지 형식은 모두 가상이다. 테스트는 가짜 시계와 가짜 연결을 써서 매번 같은 순간에 오류를 일으킨다.
- The request states general conditions, such as "no request waits forever" and "memory stays bounded", but does not list the fault cases. Every hidden test must point to a sentence in the request. A test without one is removed.<br>
  요구 조건에는 "끝없이 기다리는 요청이 없어야 한다", "메모리 사용량에 상한이 있어야 한다" 같은 일반 조건을 적고, 오류 상황을 하나하나 알려 주지는 않는다. 숨긴 테스트마다 근거가 되는 요구 조건 문장이 있어야 한다. 근거가 없는 테스트는 뺀다.
- An agent that has not seen this goal writes the requests, a correct solution and the hidden tests. Another agent checks that the tests accept a different correct solution. Their hashes are committed before the first counted run.<br>
  이 목표를 보지 않은 에이전트가 요구 조건, 정답 코드, 숨긴 테스트를 만든다. 다른 에이전트는 다르게 작성한 올바른 코드도 테스트를 통과하는지 확인한다. 첫 본 실행 전에 해시를 커밋한다.
- Each failure is put into one group by rules written in advance: **left out** (something in [the table in the goals](#goals--목표) is missing), **wrong value or condition**, **misread requirement**, or **other**. Two agents do this separately, and disagreements are reported.<br>
  실패마다 미리 적은 기준으로 원인을 하나 정한다. **빠뜨림**([목표의 표](#goals--목표)에 있는 내용이 없음), **값이나 조건이 틀림**, **요구 조건을 잘못 이해함**, **기타**로 나눈다. 에이전트 두 개가 따로 분류하고, 서로 다르면 그 사실도 적는다.

**Before the first counted run.** The hashes of the requests, tests and reference solutions are in [SHA256SUMS](../experiments/stage4/SHA256SUMS), and the rules for sorting failures are in [classify.md](../experiments/stage4/classify.md). Two other agents solved all eight parts from the requests alone, and every first solution passed. They found four checks that would have rejected a correct design, and these were fixed. Three practice runs on an easier part were correct and showed that the setup works.

**첫 본 실행 전에 한 일.** 요구 조건, 테스트, 정답 코드의 해시는 [SHA256SUMS](../experiments/stage4/SHA256SUMS)에, 실패를 분류하는 기준은 [classify.md](../experiments/stage4/classify.md)에 있다. 다른 에이전트 두 개가 요구 조건만 보고 과제 8개를 풀었고, 모두 첫 풀이가 통과했다. 올바른 코드를 틀렸다고 할 수 있는 검사 네 곳을 찾아내 고쳤다. 쉬운 과제로 한 연습 실행 3번은 모두 정답이었고, 실험 환경이 제대로 동작하는 것을 확인했다.

**A likely weakness.** To be fair, the requests give the time limits and sizes that the tests rely on. That leaves an agent less to leave out than a real request would, so few failures here would not show that agents never leave things out.

**예상되는 약점.** 공정하게 채점하려고 테스트에 필요한 대기 시간과 크기를 요구 조건에 적었다. 그래서 실제 요청보다 에이전트가 빠뜨릴 내용이 적다. 실패가 적게 나오더라도 에이전트가 내용을 빠뜨리지 않는다는 뜻은 아니다.

**Changed before the first counted run.** The second row below first said to repeat once with harder parts. Since every part had already been solved at the first try, that would have meant making the parts harder until agents failed.

**첫 본 실행 전에 바꾼 점.** 아래 두 번째 행은 원래 더 어려운 과제로 한 번 다시 시험하는 것이었다. 이미 모든 과제를 첫 풀이에 맞혔으므로, 그렇게 하면 에이전트가 틀릴 때까지 과제를 어렵게 만드는 셈이 된다.

| Result of stage 4 / 4단계 결과 | Decision / 결정 |
|---|---|
| At least 8 of 32 runs fail, in at least 3 parts, and at least half of the failures are "left out"<br>32번 중 8번 이상 실패하고, 실패가 과제 3개 이상에서 나오며, 그중 절반 이상이 "빠뜨림" | Go on to stage 5<br>5단계로 진행한다 |
| Fewer than 8 fail, or they are in fewer than 3 parts<br>실패가 8번 미만이거나 과제 3개 미만에서만 나옴 | Stop the test. Build the gateway in TypeScript, and record the mistakes agents make while building it<br>시험을 끝낸다. TypeScript로 게이트웨이를 만들면서 에이전트가 하는 실수를 기록한다 |
| Enough fail, but fewer than half are "left out"<br>실패는 충분하지만 "빠뜨림"이 절반 미만 | Stop. A stricter compiler would not catch most of them<br>멈춘다. 컴파일러가 엄격해져도 대부분은 잡지 못한다 |

**Stage 5. Are strict rules in TypeScript enough? · 5단계. TypeScript에 엄격한 규칙을 더하면 충분한가?**

Eight new parts, written by an agent that has not seen the rules, run 4 times in each condition, 96 runs in all, with the conditions taking turns.

규칙을 보지 않은 에이전트가 새 과제 8개를 만든다. 조건마다 4번씩, 세 조건을 번갈아 모두 96번 실행한다.

| Condition / 조건 | What the agent gets / 에이전트가 받는 것 |
|---|---|
| A | Ordinary TypeScript / 일반 TypeScript |
| B | A, plus the table in the goals as a written checklist / A에 목표의 표를 글로 적은 점검 목록 추가 |
| C | B, plus a library and lint rules that reject code that leaves an item out / B에 빠진 내용이 있으면 거부하는 라이브러리와 lint 규칙 추가 |

B is needed because the improvement may come from the reminder and not from the enforcement. Failed runs are counted as in stage 4. Cost and time are recorded too.

B를 두는 이유는 강제해서가 아니라 알려 준 것만으로 나아질 수 있기 때문이다. 실패는 4단계와 같은 방법으로 세고, 비용과 시간도 기록한다.

The first row that applies decides:

위에서부터 처음으로 맞는 행을 따른다.

| Result of stage 5 / 5단계 결과 | Decision / 결정 |
|---|---|
| A fails in fewer than 8 of 32 runs<br>A의 실패가 32번 중 8번 미만 | No decision, because there is too little to improve. Report it and stop<br>나아질 여지가 작아 판단할 수 없다. 결과를 적고 멈춘다 |
| B fails in no more than half as many runs as A, and C is not at least 3 runs better than B<br>B의 실패가 A의 절반 이하이고, C가 B보다 3번 이상 적지 않음 | Use the checklist. No tool or language is needed<br>점검 목록을 쓴다. 도구나 언어는 필요 없다 |
| C fails in no more than half as many runs as A, and in 3 runs or fewer<br>C의 실패가 A의 절반 이하이고 3번 이하 | Use strict TypeScript for the gateway. No new language is needed<br>게이트웨이를 엄격한 TypeScript로 만든다. 새 언어는 필요 없다 |
| C fails in no more than half as many runs as A, but in more than 3<br>C의 실패가 A의 절반 이하지만 3번보다 많음 | Go on to stage 6<br>6단계로 진행한다 |
| Anything else / 그 밖의 경우 | Stop. Requiring more information did not help enough<br>멈춘다. 정보를 더 적게 한 효과가 부족하다 |

**Stage 6. Is there something only a language can do? · 6단계. 언어만 할 수 있는 일이 있는가?**

Take every failure left in C and write down the rule that would have rejected it. Then check whether TypeScript, Rust, SPARK or Vera can already enforce that rule. Work on Zera resumes only if at least half of the remaining failures need a rule that none of them can enforce in practice. The first version would cover those rules alone and run the same kind of comparison against C. Its design, cost and limits are written separately.

C에 남은 실패마다 그것을 막을 수 있는 규칙을 적는다. 그 규칙을 TypeScript, Rust, SPARK, Vera로 이미 강제할 수 있는지 확인한다. 남은 실패의 절반 이상이 이들로는 현실적으로 강제할 수 없는 규칙을 필요로 할 때만 Zera 개발을 다시 시작한다. 첫 버전은 그 규칙만 다루고 같은 방식으로 C와 비교한다. 설계, 비용, 판단 수치는 그때 따로 정한다.

**The limits are our own choice, not a standard.** They can change after the practice runs, but not after the first counted run of a stage.

**판단 수치는 표준이 아니라 우리가 정한 값이다.** 연습 실행 뒤에는 바꿀 수 있지만, 각 단계의 첫 본 실행 뒤에는 바꾸지 않는다.

**Limits of the result.** With 32 runs in each condition, a difference of a few runs can be chance, so a result close to a limit is reported as close. The parts are chosen to be difficult, so the failure rate does not describe ordinary work. The result covers one model and TypeScript. It says nothing about memory errors in C.

**결과의 한계.** 조건마다 32번이면 몇 번의 차이는 우연일 수 있으므로, 기준에 가까운 결과는 그렇다고 적는다. 일부러 어려운 과제를 고르므로 실패율은 평소 작업의 실패율이 아니다. 모델 하나와 TypeScript에 대한 결과이며, C의 메모리 오류에 대해서는 알 수 없다.

### Comparison with TypeScript · TypeScript와 비교

**Written before the trial, on 2026-12-28.** It ended at the first row: no TypeScript run had a silent mistake. The [results](progress.md#comparison-with-typescript--typescript와-비교) are in the roadmap.

**시험 전인 2026-12-28에 정한 내용이다.** TypeScript에서 조용한 실수가 한 번도 없어 첫 행에서 끝났다. [결과](progress.md#comparison-with-typescript--typescript와-비교)는 개발 계획에 있다.

**The question.** When an agent changes an existing program, does Zera lead to fewer mistakes that nobody notices than TypeScript does? Stage 4 asked for small new parts, and all 32 runs were correct, so there were no mistakes to compare. This time the agent changes a larger program, and the requests do not state every limit or everything that a change affects.

**질문.** 이미 있는 프로그램을 고칠 때, Zera를 쓰면 아무도 알아차리지 못하는 실수가 TypeScript보다 줄어드는가? 4단계는 작은 부분을 새로 만들게 했고 32번 모두 정답이어서 비교할 실수가 없었다. 이번에는 더 큰 프로그램을 고치게 하고, 요청에 모든 한계값과 영향 범위를 적지는 않는다.

**The program.** A controller that fills a water tank, with 6 to 8 modes, 8 to 10 events and about 20 requirements. The device and its data are virtual. For comparison, the example [`rtu.zr`](../rtu.zr) has 2 modes, 2 events and 7 requirements. Two programs with the same behavior are prepared, one in each language. The TypeScript one must be good code too: strict settings, type checks that catch a missing case, names that include units, comments that give the reason for each value, and tests. Winning against careless code would mean nothing.

**프로그램.** 물탱크에 물을 채우는 급수 제어기다. 모드 6개에서 8개, 이벤트 8개에서 10개, 요구 조건 약 20개로 만든다. 장비와 데이터는 가상이다. 참고로 예제 [`rtu.zr`](../rtu.zr)는 모드 2개, 이벤트 2개, 요구 조건 7개다. 동작이 같은 프로그램을 두 언어로 하나씩 준비한다. TypeScript도 잘 만든 코드여야 한다. strict 설정, 빠진 case를 잡는 타입 검사, 단위가 들어간 이름, 값의 이유를 적은 주석, 테스트를 갖춘다. 허술한 코드와 비교해 이기는 것은 의미가 없다.

**The requests.** There are eight changes, and each starts from the original program. The last column gives the number in [the problems Zera solves](../README.md#the-problems-zera-solves--zera가-해결하려는-문제).

**수정 요청.** 모두 8개이고, 각각 원래 프로그램에서 따로 시작한다. 마지막 열은 [Zera가 해결하려는 문제](../README.md#the-problems-zera-solves--zera가-해결하려는-문제)의 번호다.

| | Request / 요청 | Problem / 문제 |
|---|---|---|
| 1 | Add a new fault event. It affects every mode, but the request names only some of them<br>새 고장 이벤트를 추가한다. 모든 모드에 영향이 있지만 요청에는 일부만 적는다 | 1.2 |
| 2 | Change the sensor unit from 1 cm to 1 mm<br>센서 단위를 1 cm에서 1 mm로 바꾼다 | 1.3 |
| 3 | Add a feature that needs a value the request leaves out. The request does not say that it is missing<br>필요한 값 하나가 빠진 기능을 추가한다. 빠졌다고 알려 주지 않는다 | 1.1 |
| 4 | Make a change that conflicts with an existing requirement. The request does not say that it conflicts<br>기존 요구 조건과 충돌하는 변경을 요청한다. 충돌한다고 알려 주지 않는다 | 2.1 |
| 5 | Change a waiting time that other settings depend on<br>다른 설정이 의존하는 대기 시간을 바꾼다 | 2.2 |
| 6 | Change the order of things that happen at the same time<br>같은 시각에 일어나는 일의 순서를 바꾼다 | 1.4 |
| 7, 8 | Ordinary feature changes that do not favor Zera, as a control<br>평범한 기능 수정. Zera에 유리하지 않은 대조용이다 | None / 없음 |

**How it is run / 실행 조건**

- Claude Opus 5.6 with ordinary tools, no user or project instructions, and a new session for each run. The limit for one run is $5 and 30 minutes. The isolated setup of stage 4 ([run.mjs](../experiments/stage4/run.mjs)) is used again.<br>
  모델은 Claude Opus 5.6이고 일반 도구를 쓴다. 사용자·프로젝트 지침은 없고 매번 새 세션이다. 실행당 제한은 $5와 30분이다. 4단계의 격리 환경([run.mjs](../experiments/stage4/run.mjs))을 다시 쓴다.
- Each of the eight requests is run twice in each language, 16 runs for each language.<br>
  요청 8개를 언어마다 2번씩, 언어당 16번 실행한다.
- **All 16 TypeScript runs come first. If fewer than 5 have a silent mistake, Zera is not run.** The two languages do not take turns, so if the trial goes on, the Zera runs use the same model, and a new version of the model or of Claude Code is reported.<br>
  **TypeScript 16번을 먼저 모두 실행한다. 조용한 실수가 있는 실행이 5번 미만이면 Zera는 실행하지 않는다.** 두 언어를 번갈아 실행하지 않으므로, 이어서 할 때는 Zera도 같은 모델로 실행하고, 모델이나 Claude Code의 버전이 바뀌었으면 그 사실을 적는다.
- The agent learns Zera only from `zera help` and error messages. The cost of learning counts as part of the cost of Zera.<br>
  에이전트는 Zera를 `zera help`와 오류 메시지로만 배운다. 배우는 비용도 Zera의 비용에 넣는다.
- An agent that does not know Zera writes the tasks and the grading tests. Before the runs in a language, another agent solves all eight in it, to check that they can be solved and that the tests do not reject a correct solution.<br>
  과제와 채점 테스트는 Zera를 모르는 에이전트가 만든다. 언어마다 실행하기 전에 다른 에이전트가 그 언어로 8개를 모두 풀어, 풀 수 있는 과제인지와 테스트가 올바른 풀이를 틀렸다고 하지 않는지 확인한다.
- Every hidden check must point to a requirement or a sentence in the request. A check without one is removed.<br>
  숨긴 검사마다 근거가 되는 요구 조건이나 요청의 문장이 있어야 한다. 근거가 없는 검사는 뺀다.
- The hashes of the tasks, tests and grading rules are committed before the first counted run. Nothing in them changes after that.<br>
  첫 본 실행 전에 과제, 테스트, 판정 기준의 해시를 커밋한다. 그 뒤에는 바꾸지 않는다.
- **The Zera program is written only if the trial goes on.** This order was chosen on 2026-12-28, before anything was run, because the trial is likely to end at the first row. An agent that has not seen the TypeScript runs writes it, and its hash is committed before the first Zera run. The disadvantage is that we learn late whether Zera can express the controller.<br>
  **Zera 프로그램은 시험을 이어서 할 때만 만든다.** 첫 행에서 끝날 가능성이 높아서, 아무것도 실행하기 전인 2026-12-28에 이 순서로 정했다. TypeScript 실행 결과를 보지 않은 에이전트가 만들고, 첫 Zera 실행 전에 해시를 커밋한다. 급수 제어기를 Zera로 표현할 수 있는지 늦게 알게 되는 것이 단점이다.
- If Zera cannot express the controller as it is now, the work stops before the language is changed, and the user decides what to do.<br>
  지금의 Zera로 급수 제어기를 표현할 수 없으면, 언어를 고치기 전에 멈추고 사용자의 결정을 받는다.

**What is measured.** The main measure is **the number of runs with a silent mistake**. A run counts once if the agent says it is finished and at least one of these is true, even if both are:

**측정.** 주 지표는 **조용한 실수가 있는 실행의 수**다. 에이전트가 끝났다고 했는데 다음 중 하나라도 해당하면 1번으로 센다. 둘 다 해당해도 1번이다.

- The result is wrong for a hidden event sequence. Both languages are graded with the same inputs and outputs. Where a value was missing, the expected result is calculated with the value the program chose.<br>
  숨긴 이벤트 순서에서 결과가 틀린다. 두 언어를 같은 입력과 출력으로 채점한다. 빠진 값이 있으면 프로그램이 고른 값으로 기대 결과를 계산한다.
- A missing value or a conflict is stated neither in the program nor in the final message. A comment in the program is enough. Two agents judge this separately, and disagreements are reported.<br>
  빠진 값이나 충돌을 프로그램에도 마지막 메시지에도 밝히지 않는다. 프로그램의 주석으로 밝혀도 인정한다. 에이전트 두 개가 따로 판정하고, 서로 다르면 그 사실도 적는다.

Unfinished runs, which reach a limit or say themselves that they did not finish, are counted separately because that failure can be noticed. A run stopped by something other than the agent, such as an API error, is repeated, and this is reported. Cost, time, output tokens and the mistakes in behavior that the Zera compiler caught are recorded too, with those mistakes kept apart from errors of form.

끝내지 못한 실행은 따로 센다. 제한에 걸렸거나 끝내지 못했다고 스스로 밝힌 실행이며, 알아차릴 수 있는 실패이기 때문이다. API 오류처럼 에이전트 탓이 아닌 이유로 중단되면 다시 실행하고 그 사실을 적는다. 비용, 시간, 출력 토큰과 Zera 컴파일러가 잡은 동작 오류도 기록한다. 동작 오류는 형식 오류와 구분한다.

**The decision.** The first row that applies decides. "Mistakes" means runs with a silent mistake.

**결정.** 위에서부터 처음으로 맞는 행을 따른다. "실수"는 조용한 실수가 있는 실행의 수다.

| Result / 결과 | Decision / 결정 |
|---|---|
| TypeScript has fewer than 5 mistakes in 16 runs<br>TypeScript의 실수가 16번 중 5번 미만 | Stop. There are too few mistakes to reduce. Zera is not run, and no more features are added<br>중단한다. 줄일 실수가 충분하지 않다. Zera는 실행하지 않고 기능 추가도 멈춘다 |
| Zera has no more than half as many mistakes as TypeScript and at least 5 fewer, and no more than 2 Zera runs are unfinished<br>Zera의 실수가 TypeScript의 절반 이하이고 5번 이상 적으며, 끝내지 못한 Zera 실행이 2번 이하 | Success. Go on to conditions of use (1.3) and several machines (1.4, 2.2). If the average cost of Zera is more than twice that of TypeScript, make programs shorter (4.3) first<br>성공이다. 사용 조건(1.3)과 여러 머신(1.4, 2.2)으로 진행한다. Zera의 평균 비용이 TypeScript의 2배를 넘으면 프로그램을 짧게 만드는 일(4.3)부터 한다 |
| Zera has fewer mistakes, but does not meet the row above<br>Zera의 실수가 더 적지만 위 기준에 못 미침 | No decision. Stop adding features. The trial is not repeated with harder tasks<br>판단할 수 없다. 기능 추가를 멈춘다. 과제를 더 어렵게 바꿔 다시 하지 않는다 |
| Anything else / 그 밖의 경우 | Stop. No more features are added<br>중단한다. 기능 추가를 멈춘다 |

**Limits of the result / 결과의 한계**

- The limit of 5 is our own choice, not a standard. If there is no real difference between the two languages and there are 5 mistakes in all, the probability that all 5 are in one language is about 4% (Fisher's exact test, two-sided), but other results that meet the limit can be weaker evidence. Each request is run twice, so the runs are not independent and the real evidence is weaker still. A result close to a limit is reported as close.<br>
  5번이라는 기준은 표준이 아니라 우리가 정한 값이다. 두 언어에 실제 차이가 없고 실수가 모두 합쳐 5번일 때, 5번이 전부 한쪽 언어에서 나올 확률은 약 4%다(Fisher 정확 검정, 양측). 하지만 기준을 만족해도 5 대 0이 아니면 근거가 더 약할 수 있다. 같은 요청을 2번씩 실행해 서로 독립이 아니므로 실제 근거는 이보다 약하다. 기준에 가까운 결과는 그렇다고 적는다.
- Six of the eight requests come from the problems Zera is meant to solve, so the result is not the rate of mistakes in ordinary work. The two control requests are shown separately.<br>
  요청 8개 중 6개를 Zera가 풀려는 문제에서 골랐으므로 평소 작업의 실수 비율이 아니다. 대조용 2개의 결과는 따로 보여 준다.
- The result covers one model, one program and TypeScript.<br>
  모델 하나, 프로그램 하나, TypeScript에 대한 결과다.
- The model already knows TypeScript but not Zera. This is a disadvantage for Zera, and it is left as it is.<br>
  모델은 TypeScript를 이미 알지만 Zera는 모른다. Zera에 불리한 점이며 그대로 둔다.

**Expected cost and result.** The 16 TypeScript runs should cost about $5 to $6, a little more per run than the [stage 4](progress.md#new-goal-and-stages--새-목표와-단계) average of $0.27, which comes from 32 runs that cost $8.72 in all. The 16 Zera runs should cost about $6 to $13, based on the $0.38 to $0.78 of the [machine trials](progress.md#machine-trials--머신-시험) after the first version and the [missing value trials](progress.md#missing-value-trials--빠진-값-시험). There is no basis for estimating the cost of the agents that prepare the tasks, so it is not estimated. The trial is likely to end at the first row. All 32 runs of stage 4 were correct, and so were all 96 runs of [stage 3](progress.md#stage-3-results--3단계-결과) and its [repeat](progress.md#stage-3-repeat-results--3단계-재시험-결과), which changed existing TypeScript programs. Of those 96, 48 were made without a lookup tool. Stage 3 graded only whether the requested change was made correctly, while this trial also checks whether a missing value or a conflict is stated. Because an early end is likely, TypeScript is run first.

**예상 비용과 결과.** TypeScript 16번은 약 $5에서 $6로 예상한다. [4단계](progress.md#new-goal-and-stages--새-목표와-단계)에서는 32번에 $8.72가 들어 평균 $0.27였고, 실행당 비용을 이보다 조금 높게 잡았다. Zera 16번은 약 $6에서 $13로 예상한다. 첫 버전 이후의 [머신 시험](progress.md#machine-trials--머신-시험)과 [빠진 값 시험](progress.md#missing-value-trials--빠진-값-시험)에서 든 비용 $0.38에서 $0.78이 근거다. 과제를 준비하는 에이전트의 비용은 근거가 없어 추정하지 않는다. 이 시험은 첫 행에서 끝날 가능성이 높다. 4단계의 32번이 모두 정답이었고, 기존 TypeScript 프로그램을 고친 [3단계](progress.md#stage-3-results--3단계-결과)와 [재시험](progress.md#stage-3-repeat-results--3단계-재시험-결과)의 96번도 모두 정답이었다. 96번 중 48번은 조회 도구 없이 실행했다. 다만 3단계는 요청대로 고쳤는지만 채점했고, 이번에는 빠진 값이나 충돌을 밝히는지도 본다. 일찍 끝날 가능성이 높으므로 TypeScript를 먼저 실행한다.

### Speed test · 속도 시험

**Written on 2026-12-30, before any run.** This is the plan of [stage L3](language.md#stages-and-limits--단계와-중단-기준). It ended with a second rehearsal, against Python: the [results](progress.md#new-goal-speed--새-목표-속도) are in the roadmap.

**2026-12-30, 실행하기 전에 정한 내용이다.** [L3 단계](language.md#stages-and-limits--단계와-중단-기준)의 계획이다. Python을 상대로 한 두 번째 예행에서 끝났다. [결과](progress.md#new-goal-speed--새-목표-속도)는 개발 계획에 있다.

**The question.** Does an agent get from a request to a verified change faster with Zera than with any other language? Zera passes if its median time is at most 70% of that of the fastest other language, and no fewer of its results are correct.

**질문.** 요청을 받아 검증된 수정을 마칠 때까지, 에이전트가 다른 모든 언어보다 Zera에서 더 빠른가? Zera의 시간 중앙값이 가장 빠른 상대의 70% 이하이고 정답 수가 더 적지 않으면 통과다.

**The steps.** Zera has to beat every language, so losing to one of them already decides the result. The test therefore runs in steps and ends as early as it can.

**단계.** 모든 언어보다 빨라야 하므로 한 언어에만 져도 결과가 정해진다. 그래서 단계를 나누고, 되도록 일찍 끝낸다.

| Step / 단계 | Runs / 실행 | Expected cost / 예상 비용 | Goes on when / 다음으로 가는 조건 |
|---|---|---:|---|
| 0. Rehearsal<br>예행 | The eight changes of the tank controller, once each in Zera and TypeScript: 16<br>급수 제어기 수정 8개를 Zera와 TypeScript로 1번씩, 16번 | $6 to $10 | The user decides. It does not count for L3<br>사용자가 정한다. L3 결과로 세지 않는다 |
| 1. Python | New programs, 16 runs in Zera and 16 in Python<br>새 프로그램으로 Zera 16번, Python 16번 | $13 to $19 | The median of Zera is at most 70% of that of Python, and no fewer results are correct. Otherwise L3 is not passed<br>Zera의 중앙값이 Python의 70% 이하이고 정답 수가 더 적지 않다. 아니면 L3은 통과하지 못한 것이다 |
| 2. The others<br>나머지 언어 | TypeScript, Go, Rust and C, 16 runs each: 64<br>TypeScript, Go, Rust, C를 16번씩, 64번 | About $26<br>약 $26 | The same holds against each of the four. Then L3 is passed<br>네 언어 모두에 같은 조건을 만족하면 L3 통과다 |

- **Why a rehearsal.** No agent has used the new syntax in a trial yet. The tank controller was used to design the syntax, so it favors Zera more than any new program will. If Zera is slow even there, L3 is unlikely to be passed.<br>
  **예행을 하는 이유.** 새 문법으로 에이전트를 시험한 적이 없다. 급수 제어기는 문법을 설계할 때 썼으므로 어떤 새 프로그램보다 Zera에 유리하다. 여기서도 느리면 L3을 통과하기 어렵다.
- **Why Python is first.** Of the five other languages it was the fastest in the [outside measurement](language.md#where-the-time-goes--시간이-드는-곳).<br>
  **Python이 먼저인 이유.** [외부 측정](language.md#where-the-time-goes--시간이-드는-곳)에서 비교할 다섯 언어 중 가장 빨랐다.
- **Where the costs come from.** A TypeScript run of the [last trial](progress.md#comparison-with-typescript--typescript와-비교) cost $0.41 on average, and earlier Zera runs cost $0.38 to $0.78. There is no basis for the cost of preparing the tasks, so it is not included.<br>
  **비용의 근거.** [지난 시험](progress.md#comparison-with-typescript--typescript와-비교)의 TypeScript 실행은 평균 $0.41, 예전 Zera 실행은 $0.38에서 $0.78이 들었다. 과제를 준비하는 비용은 근거가 없어 넣지 않았다.

**How it is run / 실행 조건**

- **Programs for steps 1 and 2.** An elevator and a greenhouse controller, both virtual, with four changes each. Every change is run twice in each language.<br>
  **1, 2단계의 프로그램.** 가상의 엘리베이터와 온실 제어기를 만들고, 수정 요청을 4개씩 둔다. 요청마다 언어별로 2번 실행한다.
- An agent that does not know Zera writes the requirements, the requests and the hidden cases. It is told only which kinds of program are possible: events, time, numbers with units, words and fixed tables, but no arrays, bytes or text. If Zera cannot express a program, the work stops before the first run, and the user decides.<br>
  요구 조건, 수정 요청, 숨긴 채점은 Zera를 모르는 에이전트가 만든다. 만들 수 있는 프로그램의 종류만 알려 준다. 이벤트, 시간, 단위가 있는 숫자, 단어, 고정된 표는 되고 배열, 바이트, 문자열은 안 된다. Zera로 표현할 수 없는 프로그램이 나오면 첫 실행 전에 멈추고 사용자가 정한다.
- **The other programs are short.** Each is written briefly in the usual style of its language, and a small helper for timers is allowed. Random events check that the programs in all languages behave the same. Whoever writes a program does not see the requests.<br>
  **상대 프로그램도 짧게 쓴다.** 각 언어에서 흔히 쓰는 방식으로 짧게 쓰고, 타이머용 작은 도우미 코드도 허용한다. 모든 언어의 프로그램이 똑같이 동작하는지 무작위 이벤트로 확인한다. 프로그램을 쓰는 에이전트는 수정 요청을 보지 않는다.
- **The instructions are the same for all languages:** make the change and check that it works. Tests and documents are not demanded, because that would favor Zera, which needs fewer of them.<br>
  **지시문은 모든 언어에 같다.** 고치고, 맞게 동작하는지 확인하라고만 한다. 테스트와 문서를 꼭 쓰라고 하면, 그것이 덜 필요한 Zera에 유리해지기 때문이다.
- **The time** runs from the request to the end of the session. For Zera it includes reading `zera help`. The speed of the model service changes during the day, so the same change runs in the compared languages at the same time or in turn.<br>
  **시간**은 요청을 받은 때부터 세션이 끝날 때까지다. Zera는 `zera help`를 읽는 시간도 들어간다. 모델 서비스의 속도가 시간대마다 다르므로, 같은 수정을 비교할 언어로 동시에 또는 번갈아 실행한다.
- Claude Opus 5.6 with ordinary tools, no user or project instructions, and a new session for each run, in the isolated setup of the last trial. The limit for one run is $5 and 30 minutes. A run that reaches it counts as not correct, with its time. A run stopped by something other than the agent, such as an API error, is repeated, and this is reported.<br>
  모델은 Claude Opus 5.6이고 일반 도구를 쓴다. 사용자·프로젝트 지침은 없고, 지난 시험의 격리 환경에서 매번 새 세션으로 실행한다. 실행당 제한은 $5와 30분이다. 제한에 걸린 실행은 오답으로 세고 시간은 그대로 넣는다. API 오류처럼 에이전트 탓이 아닌 이유로 중단되면 다시 실행하고 그 사실을 적는다.
- Before step 1, the hashes of the programs, requests, hidden cases and scripts are committed. Nothing in them changes after that, and neither does Zera. After the rehearsal, Zera may still be changed.<br>
  1단계 전에 프로그램, 요청, 숨긴 채점, 스크립트의 해시를 커밋하고, 그 뒤에는 바꾸지 않는다. Zera도 바꾸지 않는다. 예행 뒤에는 Zera를 고칠 수 있다.

**Limits of the result / 결과의 한계**

- It covers one model and programs that react to events. Zera cannot express others yet.<br>
  모델 하나와 이벤트로 동작하는 프로그램에 대한 결과다. 다른 프로그램은 아직 Zera로 쓸 수 없다.
- With 16 runs in each language, a result close to 70% can be chance, and it is reported as close.<br>
  언어마다 16번이므로 70%에 가까운 결과는 우연일 수 있다. 그런 결과는 가깝다고 적는다.
- In the rehearsal, the TypeScript program is the one of the last trial. It was written carefully, not briefly, so it says little about how fast TypeScript can be.<br>
  예행의 TypeScript 프로그램은 지난 시험에 쓴 것이다. 짧게가 아니라 꼼꼼하게 썼으므로, TypeScript가 얼마나 빠를 수 있는지는 거의 알려 주지 않는다.

## Zera v0.1

The first target is a Linux CLI. We have a TypeScript reference and synthetic inputs for the [log analyzer](analyzer.md). Field captures and Linux benchmarks are still pending.

첫 실행 환경은 Linux CLI다. [통신 로그 분석기](analyzer.md)의 TypeScript 기준 구현과 합성 로그를 준비했다. 실제 장비 로그 검증과 Linux 성능 측정은 남아 있다.

Agents inspect nodes by ID and edit parts of a typed graph. The first interpreter evaluates the graph directly. The long-term goal is to recheck only affected nodes and report the cause of each error.

프로그램은 타입이 있는 그래프로 저장한다. 에이전트는 고유 ID로 필요한 노드와 의존 관계를 조회하고 변경한 부분만 수정한다. 검사기는 변경의 영향을 받는 범위를 확인하고 오류가 있는 노드와 원인을 반환한다. 첫 버전은 인터프리터가 그래프를 직접 실행한다.

### Native compilation · 네이티브 컴파일

The TypeScript compiler shares validation with the interpreter. It emits LLVM IR with functions for nodes, branches for choices and loops carrying an index and accumulator. Clang optimizes, generates machine code and links the binary.

Zera 자체 컴파일러로 독립 실행 파일을 만드는 것이 장기 목표다. 우선 TypeScript로 작성한 컴파일러가 인터프리터와 같은 그래프 검사를 거쳐 LLVM IR을 생성한다. 각 노드는 함수로, 조건 선택은 분기로, 반복은 인덱스와 누적값을 갱신하는 루프로 변환한다. clang이 최적화와 기계어 생성, 링크를 맡는다.

The generated `z_run` takes a byte pointer and a 64-bit length and returns the u16 result widened to 32 bits. The [C entry point](../native.c) decodes command-line input and prints the result. The binary uses host system libraries.

생성한 함수 `z_run`은 입력 바이트의 주소와 64비트 길이를 받고 u16 결과를 32비트로 확장해 반환한다. [C 진입점](../native.c)은 명령행 인자를 바이트로 바꾸고 결과를 출력한다. 실행 파일은 호스트 시스템 라이브러리를 사용한다.

The long-term goals are to build the compiler with Zera itself and implement a native code generator.

이후 컴파일러를 Zera로 옮겨 자기 자신을 빌드하고, 자체 기계어 생성 backend를 개발하는 것을 목표로 한다.

### Stream programs · 스트림 프로그램

In [analyzer.zr](../analyzer.zr), `stream: "watch"` consumes one event per line. [watch.h](../watch.h) parses records and stores channel state. The compiler emits LLVM IR for the sibling checksum graph and [generates C](../stream.mts) for rules and aggregation. Clang links both parts.

[analyzer.zr](../analyzer.zr)의 `stream: "watch"`는 한 줄씩 이벤트를 받는다. [watch.h](../watch.h)가 줄을 해석하고 채널별 상태를 보관한다. 같은 디렉터리의 `checksum` 그래프는 LLVM IR로, 이벤트 규칙과 집계식은 [스트림 컴파일러](../stream.mts)가 C로 변환한다. clang이 두 부분을 함께 빌드한다.

- `state` holds per-channel u64 values. `totals` holds file-wide u64 values. All start at zero.<br>
  `state`는 채널마다, `totals`는 파일 전체에 하나씩 두는 u64 변수다. 모두 0에서 시작한다.
- `nodes` defines expressions over the incoming event and state. Inspect one with `./zera get analyzer.zr nodes.paired`. Frame bytes occupy `b0` through `b255`, with zero padding.<br>
  `nodes`는 이벤트를 받았을 때의 상태와 입력을 참조하는 식이다. `./zera get analyzer.zr nodes.paired`로 이름과 타입, 식을 확인한다. `b0`부터 `b255`까지는 프레임 바이트이며 프레임 뒤는 0으로 채운다.
- `rules` is an ordered object of named rules. Each has `on` (event kind), `when` (Boolean predicate), `set` (assignments) and an optional `then` (action). The first match wins unless `then` is `continue`. Expressions read values from the start of the event.<br>
  `rules`는 이름을 붙인 규칙을 순서대로 담은 객체다. 규칙마다 `on`(이벤트 종류), `when`(bool 조건), `set`(변경할 변수와 식)을 쓰고, 필요하면 `then`(동작)을 더한다. 위에서부터 첫 번째로 맞는 규칙을 실행한다. `then`이 `continue`이면 다음 규칙도 검사한다. 모든 식은 이 이벤트의 첫 변경 전 값을 읽는다.
- `frame` matches TX and RX. `reset` clears the current channel, or all channels if none is known. `diagnose` writes the CRC error location to stderr.<br>
  `frame`은 TX와 RX에 모두 적용된다. `reset`은 해당 채널의 상태를 초기화한다. 채널을 특정할 수 없는 이벤트에서는 모든 채널을 초기화한다. `diagnose`는 CRC 오류 위치를 stderr에 쓴다.
- `report` produces JSON from totals at EOF. A zero denominator in `ratio` or a zero first argument in `when` yields null.<br>
  `report`는 파일 끝에서 전체 집계값으로 JSON을 만든다. `ratio`의 분모가 0이거나 `when`의 첫 값이 0이면 null을 출력한다.

### Keyed tables · 키별 표

`state` is per channel and `totals` is per file. A table keeps u64 values for each key that appears in the log. This example counts requests by Modbus function code. Existing rules and fields are omitted.

`state`는 채널마다, `totals`는 파일 전체에 하나씩 값을 둔다. 표는 로그에 나온 키마다 u64 값을 따로 저장한다. 아래는 Modbus function code별로 요청을 세는 예다. 기존 규칙과 필드는 생략했다.

```json
{
  "tables": {
    "functions": {
      "keys": {"code": "u64"},
      "values": ["requests", "responses", "timeouts", "total"],
      "limit": 256
    }
  },
  "rules": {
    "timeout": {"on": "silence", "when": "paired", "set": {
      "functions": {"key": ["state.fn"], "set": {"timeouts": ["add", "functions.timeouts", 1]}}
    }},
    "request": {"on": "tx", "when": true, "set": {
      "functions": {"key": ["b1"], "set": {"requests": ["add", "functions.requests", 1]}}
    }},
    "response": {"on": "rx", "when": true, "set": {
      "functions": {"key": ["state.fn"], "set": {
        "responses": ["add", "functions.responses", 1],
        "total": ["add", "functions.total", "elapsed"]
      }}
    }}
  },
  "report": {
    "byFunction": ["rows", "functions", {
      "code": "functions.code",
      "requests": "functions.requests",
      "timeouts": "functions.timeouts",
      "averageMs": ["ratio", "functions.total", "functions.responses"]
    }]
  }
}
```

With these entries added to the analyzer, the [sample log](../examples/sample.log) should add this field to the report:

분석기에 이 항목들을 추가하면 [합성 로그](../examples/sample.log)의 보고서에 다음 필드가 추가되어야 한다.

```json
{"byFunction":[{"code":3,"requests":3,"timeouts":0,"averageMs":30},{"code":4,"requests":2,"timeouts":1,"averageMs":50}]}
```

**Declaration · 선언**

- `keys` lists one or more key columns in order. A column is `u64` or `text`. The only `text` value is the event's `channel`, which can be used only as a key.<br>
  `keys`에는 키 열을 순서대로 하나 이상 적는다. 타입은 `u64` 또는 `text`다. `text`로 쓸 수 있는 값은 이벤트의 `channel`뿐이며 키로만 쓴다.
- `values` lists u64 columns that start at zero. Key and value names must differ within a table. A table name cannot match a total, node or built-in name.<br>
  `values`에는 0에서 시작하는 u64 열을 적는다. 한 표 안에서 키와 값의 이름은 서로 달라야 한다. 표 이름은 `totals`, 노드, 기본 제공 이름과 겹칠 수 없다.
- `limit` is required and sets the maximum number of rows, from 1 to 65535.<br>
  `limit`은 반드시 적는다. 최대 행 수이며 범위는 1~65535다.

**Updates · 갱신**

- Each rule names the row it updates, because the same key can come from different places. The function code is `b1` in a request but `state.fn` when no response arrives.<br>
  갱신할 행의 키는 규칙마다 지정한다. 같은 키라도 이벤트에 따라 값을 읽는 곳이 다르기 때문이다. function code는 요청에서는 `b1`, 무응답에서는 `state.fn`에 있다.
- `key` has one expression per key column. The first update to a key creates its row. A rule can update one row per table.<br>
  `key`에는 키 열마다 식을 하나씩 적는다. 처음 나온 키를 갱신하면 행이 생긴다. 규칙 하나는 표마다 한 행만 갱신할 수 있다.
- `table.column` refers to the selected row and is valid only inside `set`. Nodes, predicates and `key` cannot read tables. As with totals, expressions read values from the start of the event, even after a `continue` rule.<br>
  `표.열`은 선택한 행의 값이며 `set` 안에서만 쓸 수 있다. 노드, 조건, `key`에서는 표를 읽을 수 없다. `totals`와 마찬가지로 `continue` 규칙을 거친 뒤에도 이벤트 시작 시점의 값을 읽는다.
- `reset` does not clear tables. Rows last until the end of the file, so a gap in the log does not erase statistics.<br>
  `reset`은 표를 지우지 않는다. 행은 파일 끝까지 남으므로 로그가 누락돼도 통계는 유지된다.
- Adding a row beyond `limit` stops the program with exit code 2. It names the table and log line on stderr and prints no report.<br>
  행 수가 `limit`을 넘으면 종료 코드 2로 끝낸다. stderr에 표 이름과 로그 행 번호를 쓰고 보고서는 출력하지 않는다.

**Report · 출력**

- `rows` prints an array with one object per row, or `[]` for an empty table. Its fields can use the row's columns, totals, `ratio` and `when`.<br>
  `rows`는 행마다 객체 하나를 담은 배열을 출력한다. 표가 비어 있으면 `[]`이다. 각 필드에는 그 행의 열과 `totals`, `ratio`, `when`을 쓸 수 있다.
- Rows are sorted by key columns in declaration order. `u64` keys sort by value. `text` keys sort by numeric value, then by length, so channels `1`, `01`, `2` and `10` appear in that order and `1` and `01` stay separate.<br>
  행은 선언한 키 열 순서로 정렬한다. `u64`는 값 순이다. `text`는 숫자로 읽은 값, 길이 순이다. 채널은 `1`, `01`, `2`, `10` 순으로 나오며 `1`과 `01`은 서로 다른 키다.
- A `text` column prints as a JSON string. An event without a channel uses a `null` key, which sorts first.<br>
  `text` 열은 JSON 문자열로 출력한다. 채널이 없는 이벤트의 키는 `null`이며 맨 앞에 온다.

**Not covered yet · 아직 정하지 않은 것**

- Removing rows before the end of the file. A program that runs for a long time, such as the gateway, will need it.<br>
  파일이 끝나기 전에 행을 지우는 방법. 게이트웨이처럼 오래 실행하는 프로그램에서 필요하다.

### Machines · 머신

A machine is a program that reacts to events, changes its state and emits outputs, such as a protocol client. Zera serves here as an intermediate language: it checks the program and generates C, and clang makes the machine code. The rules start from one question: what could a language require if no person had to write or read the code?

머신은 프로토콜 클라이언트처럼 이벤트를 받아 상태를 바꾸고 출력을 내보내는 프로그램이다. 여기서 Zera는 중간 언어다. 프로그램을 검사해 C를 생성하고, 기계어는 clang이 만든다. 규칙은 "사람이 코드를 쓰거나 읽지 않는다면 언어가 무엇까지 요구할 수 있는가"에서 출발했다.

| Rule / 규칙 | Why people avoid it / 사람이 꺼리는 이유 | What it prevents / 막는 것 |
|---|---|---|
| Every mode names every event, or ignores it with a reason<br>모드마다 모든 이벤트의 처리를 적고, 무시하면 이유를 적는다 | Long and repetitive / 길고 반복이 많다 | Forgotten events / 빠뜨린 이벤트 |
| Every mode has a longest wait, or a reason to wait forever<br>모드마다 최대 대기 시간이나 계속 기다리는 이유를 적는다 | Easy to put off / 미루기 쉽다 | Hanging when a device is silent / 장비가 응답하지 않을 때 멈춤 |
| Every number has a range, and the compiler proves that each result fits<br>숫자마다 범위가 있고, 결과가 범위 안에 있음을 컴파일러가 증명한다 | Every limit must be written / 한계를 모두 적어야 한다 | Overflow, bad indexes, division by 0 / 넘침, 잘못된 인덱스, 0으로 나누기 |
| Every number except 0 and 1 has a name, a unit and an origin<br>0과 1을 뺀 모든 숫자에 이름, 단위, 출처를 적는다 | Slow to write / 쓰는 데 오래 걸린다 | Taking a value someone chose for a requirement / 누군가 임의로 정한 값을 요구 조건으로 오해하는 것 |
| Every requirement has a scenario, and every scenario has an origin<br>요구 조건마다 시나리오가 있고, 시나리오마다 출처를 적는다 | Hard to keep up to date / 계속 맞춰 두기 어렵다 | Requirements that nothing checks / 아무도 확인하지 않는 요구 조건 |
| Examples and scenarios run every case and both sides of every `if`<br>모든 case와 `if`의 양쪽을 예제나 시나리오로 실행한다 | Full coverage is tedious / 전부 채우기 번거롭다 | Code that never ran / 한 번도 실행하지 않은 코드 |
| Some scenario must fail when any one assignment is removed<br>대입을 하나라도 빼면 실패하는 시나리오가 있어야 한다 | Too many tests to think of / 떠올려야 할 시험이 많다 | State left over from earlier work / 이전 작업에서 남은 상태 |
| One flat program with no modules, imports or declaration order<br>모듈, import, 선언 순서가 없는 프로그램 하나 | Hard to read / 읽기 어렵다 | Choices that do not change behavior / 동작과 무관한 선택 |

- **Where a value comes from.** A setting, a type with a range, a scenario, an ignored event or a wait without an end says either `"from": "requirements.NAME"` or `"assumed": REASON`. `zera assumptions` lists everything assumed, so a person can approve those decisions without reading the program. In [rtu.zr](../rtu.zr), the 200 ms timeout and the three tries are assumed.<br>
  **값의 출처.** 설정값, 범위가 있는 타입, 시나리오, 무시하는 이벤트, 끝없이 기다리는 곳에는 `"from": "requirements.이름"`이나 `"assumed": 이유` 중 하나를 적는다. `zera assumptions`는 에이전트가 정한 것만 모아 보여 주므로, 사람은 프로그램을 읽지 않고 그 결정을 확인할 수 있다. [rtu.zr](../rtu.zr)에서는 200 ms timeout과 재시도 3번이 여기에 해당한다.
- **Derived numbers.** A setting or a range can be a calculation, such as `{"derived": ["sub", ["shl", 1, "devices"], 1], "unit": "bit mask"}`. The compiler works out the value, so it is not a decision and is left out of the list. A plain number cannot be marked as derived. `zera assumptions FILE all` shows every origin.<br>
  **계산한 숫자.** 설정값이나 범위를 `{"derived": ["sub", ["shl", 1, "devices"], 1], "unit": "bit mask"}`처럼 계산식으로 적을 수 있다. 컴파일러가 값을 구하므로 에이전트의 결정이 아니며 목록에서 빠진다. 숫자를 직접 적고 `derived`라고 할 수는 없다. `zera assumptions FILE all`은 모든 출처를 보여 준다.
- **Units (problem 1.3).** Numbers with different units cannot be added, subtracted, compared or assigned, and nothing is converted automatically. Two units are equal only if their text is identical. The check happens only at compile time and does not change the generated C.<br>
  **단위(문제 1.3).** 단위가 다른 숫자는 더하거나 빼거나 비교하거나 대입할 수 없고, 자동으로 바꿔 주지 않는다. 글자가 똑같아야 같은 단위다. 컴파일할 때만 검사하므로 생성한 C는 달라지지 않는다.

  | Operation / 연산 | Units / 단위 | Result / 결과 |
  |---|---|---|
  | `add` `sub` `min` `max` `mod` `band` `bor` `xor`, results of `if` | The same / 같아야 한다 | That unit / 그 단위 |
  | `eq` `lt` `le` | The same / 같아야 한다 | bool |
  | `mul` | `none` on one side, or `A` and `B per A` | The other unit, or `B` / 다른 쪽 단위 또는 `B` |
  | `div` | A / none, A / A, B / (B per A), A / B | A, none, A, `A per B` |
  | `shl` `shr` | The unit of the shift is ignored / 이동할 비트 수의 단위는 보지 않는다 | The first unit / 첫 값의 단위 |
  | State, arrays, inputs and results of functions, `loop`, outputs, `start`, limits, `derived` | The unit of the target / 값을 받는 쪽의 단위 | |

  The literals 0 and 1 and the index of `loop` and `each` fit any unit. `now`, `maxTime` and the time of a wait are in `ms`. The unit of an array index, a size or a number of rounds is ignored. Examples and scenarios hold plain values and are not checked.<br>
  0과 1, `loop`와 `each`의 인덱스는 어떤 단위에도 맞는다. `now`, `maxTime`, 대기 시간의 단위는 `ms`다. 배열 인덱스, 크기, 반복 횟수의 단위는 보지 않는다. 예제와 시나리오에는 값만 적으며 단위를 검사하지 않는다.
- **Changing a unit.** A scale is an ordinary setting whose unit has one ` per `, such as `"mvPerStep": {"value": 100, "unit": "mV per 0.1 V", "from": "requirements.scale"}`, so `["mul", "voltage", "mvPerStep"]` turns 0.1 V into mV. `["as", "0.1 V", value]` puts a unit on a value of `none`, and `["as", "none", value]` takes it off. `as` never goes from one unit to another in one step. A raw register value is `none` and cannot be stored in a voltage without `as`, so every place where a unit is decided is visible.<br>
  **단위 바꾸기.** 환산 값은 ` per `가 하나 들어간 단위를 가진 설정값으로 적는다. `"mvPerStep": {"value": 100, "unit": "mV per 0.1 V", "from": "requirements.scale"}`이면 `["mul", "voltage", "mvPerStep"]`가 0.1 V를 mV로 바꾼다. `["as", "0.1 V", value]`는 `none`인 값에 단위를 붙이고 `["as", "none", value]`는 단위를 뗀다. `as` 한 번으로 다른 단위로 바꿀 수는 없다. 레지스터에서 읽은 값은 `none`이라 `as` 없이 전압에 저장할 수 없으므로, 단위를 정한 곳이 모두 드러난다.
- **How a range is proven.** The compiler computes the lowest and highest possible result of each expression. It uses the conditions already checked: after `["lt", "tries", "maxTries"]`, where `maxTries` is 3, `tries` is at most 2. All integers stay within 53 bits, so the checker in TypeScript and the generated C give the same results.<br>
  **범위를 증명하는 방법.** 식마다 가능한 최솟값과 최댓값을 계산하고, 앞에서 확인한 조건을 이용한다. `maxTries`가 3이면 `["lt", "tries", "maxTries"]` 뒤에서 `tries`는 2 이하다. 모든 정수가 53비트 안에 있어 TypeScript 검사기와 생성한 C의 결과가 같다.
- **Time is an input.** Each event carries its time in milliseconds, so scenarios need no real waiting. A timeout runs at its exact deadline, before an event with the same time.<br>
  **시간도 입력이다.** 이벤트마다 밀리초 시간이 있어 시나리오를 실행할 때 실제로 기다리지 않는다. timeout은 정확히 마감 시각에, 같은 시각의 이벤트보다 먼저 실행된다.
- **Fixed memory.** The generated C uses no heap and one struct of known size, and it needs only two standard headers. It uses statement expressions, a GNU extension that clang and GCC support.<br>
  **고정된 메모리.** 생성한 C는 heap을 쓰지 않고 크기가 정해진 구조체 하나만 쓴다. 필요한 표준 헤더는 두 개다. clang과 GCC가 지원하는 GNU 확장인 statement expression을 사용한다.
- **Problems reported together.** An error lists all the problems found as `{"id", "problem"}`, so an agent can fix them in one edit. Some appear only after others are fixed: the bodies are checked after the declarations, then the scenarios, then coverage.<br>
  **문제를 함께 알린다.** 찾은 문제를 모두 `{"id", "problem"}`으로 알려 한 번에 고칠 수 있다. 일부는 다른 문제를 고친 뒤에 나온다. 선언, 본문, 시나리오, 실행되지 않은 부분 순으로 검사하기 때문이다.
- **Names in C (problem 2.3).** Every name in the generated C starts with the name of the machine. Two parts that would get the same C name are refused, such as a mode `idle` and an item `idle` of a type `mode`. A machine cannot be named `v`, `names` or `va`, or start with `v_`, `names_` or `__`, because C or the generated code uses those names.<br>
  **C의 이름(문제 2.3).** 생성한 C의 이름은 모두 머신 이름으로 시작한다. 모드 `idle`과 타입 `mode`의 항목 `idle`처럼 C에서 이름이 같아지는 두 부분은 거부한다. `v`, `names`, `va`와 `v_`, `names_`, `__`로 시작하는 이름은 C나 생성한 코드가 쓰므로 머신 이름으로 쓸 수 없다.

**Check on the example.** We changed [rtu.zr](../rtu.zr) in 325 ways, one at a time: removed a part, changed a number by 1 or swapped an operator. The compiler refused 309. Of the 16 it missed, 9 replace `eq` with `le` in the check of a reply, 3 move a limit of the device address by 1, 1 lets the number of tries start at 0 and 3 change a start value that is always overwritten. The first two groups are real gaps: no scenario sends a reply with a smaller value there or uses a device address at the limit. An earlier check of the first version missed forgotten resets, which led to the rule about assignments. This is one small program that we wrote ourselves, so the numbers do not show how agents do with the language.

**예제로 확인한 결과.** [rtu.zr](../rtu.zr)에서 한 번에 한 곳씩 325가지로 바꿔 보았다. 부분을 지우거나, 숫자를 1만큼 바꾸거나, 연산자를 바꿨다. 컴파일러는 309개를 거부했다. 놓친 16개 중 9개는 응답을 확인하는 조건의 `eq`를 `le`로 바꾼 것, 3개는 장비 주소의 한계를 1만큼 바꾼 것, 1개는 시도 횟수의 최솟값을 0으로 바꾼 것, 3개는 항상 덮어쓰는 시작값을 바꾼 것이다. 앞의 두 가지는 실제로 빠진 부분이다. 그 자리에 더 작은 값이 오는 응답이나 한계에 있는 장비 주소를 쓰는 시나리오가 없다. 첫 버전을 확인했을 때는 상태 초기화를 빠뜨린 경우를 놓쳐서 대입에 관한 규칙을 추가했다. 직접 만든 작은 프로그램 하나로 확인한 것이라, 에이전트가 이 언어를 얼마나 잘 쓰는지는 알 수 없다.

**Less repetition.** The first agent to write a machine produced 50 KB for a part that takes about 4 KB in TypeScript, so these were added. None of them relaxes a rule.

**반복 줄이기.** 머신을 처음 써 본 에이전트는 TypeScript로 약 4 KB인 부분을 50 KB로 만들었다. 그래서 아래 기능을 추가했다. 규칙을 느슨하게 한 것은 없다.

| Part / 기능 | Use / 용도 |
|---|---|
| `{"until": TIME}` | Wait for a computed time, such as the earliest of several deadlines. A time in the past runs at once, but at most once per millisecond, so a mistake cannot stop the program<br>여러 마감 시각 중 가장 이른 것처럼 계산한 시각까지 기다린다. 지난 시각이면 바로 실행하되 1ms에 한 번만 실행하므로, 실수가 있어도 프로그램이 멈추지 않는다 |
| `handlers`, `{"use": NAME}` | Cases that several modes share / 여러 모드가 함께 쓰는 처리 |
| Functions that read state / 상태를 읽는 함수 | They have no examples, so scenarios must run them / 예제가 없으므로 시나리오로 실행해야 한다 |
| `let`, `each` | Name a value, and set a whole array / 값에 이름 붙이기, 배열 전체 바꾸기 |

A machine can `run` before its scenarios are complete. `check`, `build` and saving still need all of them. The [trials](progress.md#machine-trials--머신-시험) show the effect.

시나리오를 다 채우지 않아도 `run`은 할 수 있다. `check`, `build`, 저장에는 여전히 모두 필요하다. 효과는 [시험 결과](progress.md#machine-trials--머신-시험)에 있다.

**Limits.** A machine cannot tell that a requirement was misunderstood, that a chosen timeout is wrong, or that a value marked `from` is not really in the requirement. It compares units but does not know what they mean: a wrong scale, such as 10 instead of 100 in `mV per 0.1 V`, or a wrong unit in `as` is not noticed, although the place is visible. Volts times amperes needs `as`. A unit used only for an index, a size, a number of rounds or a shift can be wrong: that is true of 4 of the 19 units declared in [rtu.zr](../rtu.zr), and changing any of the other 15 is refused. Conditions of use, such as when a value is valid, are not covered. It has no text, floating point or variable-length data, one wait per mode, no output that depends on a condition within a case, and no way to combine two machines. The host program still handles serial ports and sockets.

**한계.** 요구 조건을 잘못 이해했거나, timeout 값이 틀렸거나, `from`으로 적은 값이 실제로는 요구 조건에 없는 것은 알 수 없다. 단위를 비교하지만 뜻은 모른다. `mV per 0.1 V`에 100 대신 10을 적거나 `as`에 틀린 단위를 적어도 알아채지 못한다. 다만 그 위치는 드러난다. 전압과 전류를 곱하려면 `as`가 필요하다. 인덱스, 크기, 반복 횟수, 비트 이동에만 쓰는 값은 단위가 틀려도 알 수 없다. [rtu.zr](../rtu.zr)에 적힌 단위 19개 중 4개가 그렇고, 나머지 15개는 바꾸면 거부한다. 값이 언제 유효한지 같은 사용 조건은 다루지 않는다. 문자열, 실수, 길이가 변하는 데이터가 없고, 대기는 모드마다 하나다. case 안에서 조건에 따라 출력을 고를 수 없고, 머신 두 개를 합칠 수 없다. 시리얼 포트와 소켓은 머신을 실행하는 프로그램이 처리한다.

### One program, one file · 프로그램 하나는 파일 하나

A Zera program is one file, and there is no plan to split one across files. Splitting helps people, who find a long file hard to read. An agent looks up parts by ID, so the length of the file does not matter to it in the same way, and one file keeps every reference within reach of one query.

Zera 프로그램 하나는 파일 하나이며, 여러 파일로 나누는 기능은 만들지 않는다. 파일을 나누는 것은 긴 파일을 읽기 어려운 사람을 위한 방식이다. 에이전트는 ID로 필요한 부분을 조회하므로 파일 길이가 사람만큼 문제가 되지 않는다. 파일이 하나이면 조회 한 번으로 모든 참조를 찾을 수 있다.

- Only a graph that several programs share is a separate file, as `checksum` is.<br>
  여러 프로그램이 함께 쓰는 그래프만 `checksum`처럼 다른 파일에 둔다.
- Storing one program in several files, or importing parts, will be reconsidered if simultaneous edits or reuse become a real problem.<br>
  프로그램 하나를 여러 파일에 나눠 저장하는 방법과 import는 동시 수정이나 재사용이 실제로 문제가 되면 다시 검토한다.

**Merging by ID, not implemented yet · ID 단위 병합 (아직 구현하지 않음)**

With one file, two branches often change lines near each other. We compared git with trial code that merges by ID:

파일이 하나이면 두 브랜치가 가까운 줄을 함께 고치는 일이 많다. git 병합과 ID 단위로 병합하는 시험 코드를 비교했다.

| Pairs of edits / 수정 쌍 | git | By ID / ID 단위 |
|---|---:|---:|
| 3 pairs of stage 2 results / 2단계 결과물 3쌍 | 1 conflict / 1쌍 충돌 | 0 conflicts / 충돌 없음 |
| 600 generated pairs / 임의로 만든 수정 600쌍 | about 53% conflict / 약 53% 충돌 | about 1% conflict / 약 1% 충돌 |

For the three stage 2 pairs, each program merged by ID passed the tests of both changes. We chose the kinds of edits in the generated pairs, so these are not real conflict rates. The trial code also does not check rule order, and checking it will report more conflicts.

2단계 결과물 3쌍은 ID 단위로 합친 프로그램이 양쪽 수정의 시험을 모두 통과했다. 임의로 만든 수정은 종류를 우리가 골랐으므로 실제 충돌 비율이 아니다. 시험 코드는 규칙 순서도 확인하지 않는다. 순서까지 확인하면 충돌은 더 많아진다.

If work on the language resumes, `zera merge` will be built along these lines:

언어 개발을 다시 시작하면 `zera merge`를 다음 방향으로 만든다.

- Report a real conflict by ID, and run every check on the merged program.<br>
  진짜 충돌은 ID로 알리고, 합친 프로그램은 전체 검사를 한다.
- If both sides insert rules for the same event at the same place, report it instead of choosing an order.<br>
  양쪽이 같은 이벤트의 규칙을 같은 자리에 넣었으면 순서를 자동으로 정하지 않고 알린다.
- Run it from git as a merge driver. The merge button on the GitHub website does not run merge drivers.<br>
  git merge driver로 등록해 git이 실행하게 한다. GitHub 웹의 merge 버튼은 merge driver를 실행하지 않는다.
- Two edits can merge cleanly and still contradict each other in meaning. Only tests can find that.<br>
  충돌 없이 합쳐져도 두 수정의 뜻이 어긋날 수 있다. 이런 문제는 테스트로만 찾을 수 있다.

### Find · 부분 찾기

`find file word...` prints the parts that match every word. Use it when you do not know an ID, then look at the ID with `context` before an edit. In stage 2, all three agents read the whole `rules` section because no command could do this.

`find file word...`는 모든 단어가 맞는 부분을 출력한다. ID를 모를 때 `find`로 찾고, 수정하기 전에 그 ID를 `context`로 확인한다. 2단계에서는 이런 명령이 없어 에이전트 세 개가 모두 `rules` 섹션 전체를 읽었다.

```console
$ ./zera find analyzer.zr rx malformed
{"count":2,"parts":[{"id":"rules.invalid","value":{"on":"frame","when":"invalid","set":{"malformed":["add","malformed",1]}}},{"id":"rules.badResponse","value":{"on":"rx","when":["or","exception",["not","validResponse"]],"set":{"malformed":["add","malformed",1]}}}]}
$ ./zera find crc16.zr step xor
{"count":1,"parts":[{"id":"step.feedback","type":"u16","instruction":["xor","shifted","poly"]}]}
```

`rules.invalid` matches `rx` because its event is `frame`, which means `tx` or `rx`.

`rules.invalid`의 이벤트는 `frame`이고 `frame`은 `tx` 또는 `rx`를 뜻하므로 `rx`로도 찾을 수 있다.

**What is searched · 찾는 대상**

In a stream program, `find` looks at `checksum` and at each name in `state`, `totals`, `tables`, `nodes`, `rules` and `report`. In a graph program it looks at each `BLOCK.NODE`. Parts are printed in program order. It does not search other files, and the program must pass every check, as with `get`.

스트림 프로그램에서는 `checksum`과 `state`, `totals`, `tables`, `nodes`, `rules`, `report`에 있는 이름 하나하나가 찾는 대상이다. 그래프 프로그램에서는 `BLOCK.NODE` 하나하나가 대상이다. 프로그램에 적힌 순서로 출력한다. 다른 파일은 찾지 않으며, `get`과 마찬가지로 프로그램이 전체 검사를 통과해야 한다.

**When a word matches · 단어가 맞는 조건**

A word matches a part if any of these is true. An argument with spaces counts as several words.

아래 중 하나라도 해당하면 단어가 맞는 것으로 본다. 인자 하나에 공백이 있으면 여러 단어로 나눈다.

- It is the name of the section or block, such as `rules` or `step`.<br>
  섹션이나 블록의 이름과 같다. 예: `rules`, `step`.
- It appears in the name of the part, in upper or lower case. The section name is not searched this way, so `total` does not match everything in `totals`. A word with a dot, such as `rules.crc`, is looked up in the whole `SECTION.NAME`.<br>
  부분의 이름에 들어 있다. 대소문자는 구분하지 않는다. 섹션 이름은 이렇게 찾지 않으므로 `total`이 `totals`의 모든 항목과 맞지는 않는다. `rules.crc`처럼 점이 있는 단어는 `SECTION.NAME` 전체에서 찾는다.
- It is the exact name of something the part reads or changes: its ID, the way a program writes it (`state.pending`, `functions.code`), its last name (`pending`, `code`), a table (`functions`) or the body block of a loop (`update`). A `reset` changes every state value, so `pending` finds it. A part that reads `crcOk` also matches `checksum`.<br>
  그 부분이 읽거나 바꾸는 것의 이름과 정확히 같다. ID, 프로그램에 쓰는 표기(`state.pending`, `functions.code`), 마지막 이름(`pending`, `code`), 표 이름(`functions`), 반복 본문 블록의 이름(`update`)을 쓸 수 있다. `reset`은 모든 state 값을 바꾸므로 `pending`으로 찾으면 나온다. `crcOk`를 읽는 부분은 `checksum`으로도 찾을 수 있다.
- It is the exact name of a column of the table, or of an output field of the `rows` report field.<br>
  표의 열 이름이나 `rows` 보고서 필드의 출력 필드 이름과 정확히 같다.
- It is the exact name of a built-in name used in the part: an event, event value, action, operator, report operator, instruction or graph value. This includes operators that `terms` leaves out, such as `add`. `b1` matches parts that read `b1`, and `bN` matches parts that read any frame byte. `rx` and `tx` also match `frame` rules, and `frame` matches `tx` and `rx` rules. A rule without `then` matches `stop`.<br>
  그 부분에 쓰인 기본 제공 이름과 정확히 같다. 이벤트, 이벤트 값, 동작, 연산자, 보고서 연산자, instruction, 그래프 값이 해당한다. `add`처럼 `terms`에서 빼는 연산자도 찾을 수 있다. `b1`은 `b1`을 읽는 부분과, `bN`은 프레임 바이트를 하나라도 읽는 부분과 맞는다. `rx`와 `tx`는 `frame` 규칙과도, `frame`은 `tx`, `rx` 규칙과도 맞는다. `then`이 없는 규칙은 `stop`과 맞는다.

Rule field names such as `on` and `set`, and numbers, are not searched.

`on`, `set` 같은 규칙 필드 이름과 숫자는 찾지 않는다.

**Output · 출력**

- Up to 20 parts: `{"count": N, "parts": [...]}`. Each part is printed as `get` prints it.<br>
  20개까지는 `{"count": N, "parts": [...]}`로 출력한다. 각 부분은 `get`과 같은 형식이다.
- More than 20: `{"count": N, "ids": [...], "hint": "..."}`. Add a word to narrow the search.<br>
  20개를 넘으면 `{"count": N, "ids": [...], "hint": "..."}`로 ID만 출력한다. 단어를 더해 범위를 좁힌다.
- No match: `{"count": 0, "parts": []}` with exit code 0. A search without any word fails with exit code 2.<br>
  맞는 부분이 없으면 `{"count": 0, "parts": []}`를 출력하고 종료 코드는 0이다. 단어가 하나도 없으면 종료 코드 2로 실패한다.

**Size · 크기**

The large program here is `analyzer.zr` with 9 copies of its 15 rules added under new names, 150 rules in all. The copies are alike, so a real program of this size can give different results.

여기서 큰 프로그램은 `analyzer.zr`의 규칙 15개에 이름만 바꾼 복사본 9벌을 더해 150개로 만든 것이다. 복사본끼리 내용이 같으므로 실제 큰 프로그램에서는 결과가 다를 수 있다.

| Command / 명령 | `analyzer.zr`, 3.2 KB | 150 rules / 규칙 150개, 19.9 KB |
|---|---:|---:|
| `get file rules` | 1.6 KB | 16.1 KB |
| `find file rx malformed` | 266 B (2 parts) | 2.5 KB (20 parts) |
| `find file rules reset` | 247 B (2 parts) | 2.3 KB (20 parts) |
| `find file pending` | 1.3 KB (10 parts) | 1.4 KB (82 IDs) |

### Context · 맥락 조회

`context file id` answers the questions an agent has before an edit: what does this part depend on, when does it run, what do its built-in names mean, and what will a change affect?

`context file id`는 수정하기 전에 알아야 할 것, 즉 이 부분이 무엇에 의존하는지, 언제 실행되는지, 기본 제공 이름이 무슨 뜻인지, 바꾸면 어디에 영향이 가는지를 한 번에 보여 준다.

```console
$ ./zera context crc16.zr step.feedback
{"id":"step.feedback","type":"u16","instruction":["xor","shifted","poly"],"uses":[{"id":"step.shifted","type":"u16","instruction":["shr","acc",1]},{"id":"step.poly","type":"u16","instruction":["u16",40961]}],"usedBy":["step.result"],"affects":["main.result","analyzer.zr:rules.crc.when"],"terms":{"shr":"shift right by a constant 0 to 15 bits, filling with 0","acc":"value carried between iterations; readable only in the body of fold or repeat"}}
```

- The part itself is printed as `get` prints it.<br>
  해당 부분은 `get`과 같은 형식으로 출력한다.
- `uses` holds the definition of each part it refers to directly. Built-in names such as `acc`, `b0` and `slot` have no definition and are explained in `terms` instead. `crcOk` is the exception. The `checksum` graph decides its value, so `uses` lists `checksum`.<br>
  `uses`에는 직접 참조하는 부분의 정의를 담는다. `acc`, `b0`, `slot` 같은 기본 제공 이름은 정의가 없으므로 `terms`에서 설명한다. `crcOk`만 예외다. `checksum` 그래프가 값을 정하므로 `uses`에 `checksum`을 넣는다.
- `usedBy` holds only IDs, which keeps the output small when many parts refer to one. An assignment counts as a use, so `state.pending` lists `rules.request.set.state.pending`.<br>
  `usedBy`에는 ID만 담아, 참조하는 곳이 많아도 출력이 커지지 않게 한다. 값을 쓰는 곳도 포함하므로 `state.pending`을 조회하면 `rules.request.set.state.pending`이 나온다.
- A `fold` or `repeat` uses the `result` node of its body block, so `main.result` lists `update.result`. A rule that updates a table and a `rows` report field both use that table.<br>
  `fold`와 `repeat`은 본문 블록의 `result` 노드를 사용한다. 그래서 `main.result`를 조회하면 `update.result`가 나온다. 표를 갱신하는 규칙과 `rows`로 출력하는 보고서 필드는 그 표를 사용하는 것으로 본다.
- A `reset` counts as a use of every state value, listed as `rules.gap.then`. A table update's `key` counts as a use of every key column.<br>
  `reset`은 모든 state 값을 사용하는 것으로 보고 `rules.gap.then`처럼 표시한다. 표를 갱신하는 `key`는 그 표의 모든 키 열을 사용하는 것으로 본다.
- For a rule, block, table or section, references inside it are left out. Only links across its boundary are listed.<br>
  규칙, 블록, 표, 섹션을 조회하면 내부에서 서로 참조하는 것은 빼고 바깥과 이어진 참조만 보여 준다.

The fields below appear only when they have content.

아래 필드는 담을 내용이 있을 때만 출력한다.

| Field / 필드 | Content / 내용 |
|---|---|
| `before` | For a rule or a part of one: the rules that check the same event first, in order, each with its ID, `on`, `when` and, if present, `then`. `frame` overlaps `tx` and `rx`. A `continue` rule does not end the event but still runs first, so it is included<br>규칙이나 규칙의 일부를 조회할 때, 같은 이벤트를 먼저 검사하는 규칙들. 순서대로 ID, `on`, `when`과 `then`(있을 때만)을 담는다. `frame`은 `tx`, `rx`와 겹치는 것으로 본다. `continue` 규칙은 이벤트를 끝내지 않지만 먼저 실행되므로 포함한다 |
| `after` | IDs of the rules that check the same event later<br>같은 이벤트를 나중에 검사하는 규칙의 ID |
| `indirect` | Definitions reached by following the nodes in `uses` and the conditions in `before`, except those already in `uses`. Following stops at state, totals and tables. In a machine it also includes the types of the state values, event values, outputs and functions in `uses`, which give their ranges and units<br>`uses`의 노드와 `before`의 조건을 따라가면 나오는 정의 중 `uses`에 없는 것. state, totals, 표에서 멈춘다. 머신에서는 `uses`에 있는 상태, 이벤트 값, 출력, 함수의 타입도 넣어 범위와 단위를 보여 준다 |
| `setBy` | Added to each state value that the part or a followed node reads: IDs of the rule parts that change it, including the `then` of a `reset` rule. The queried rule itself is left out, and a value that is only written gets no `setBy`<br>조회한 부분이나 따라간 노드가 읽는 state 값에 붙인다. 규칙 안에서 그 값을 바꾸는 부분의 ID이며 `reset` 규칙의 `then`도 포함한다. 조회한 규칙 자신은 빼고, 쓰기만 하는 값에는 붙이지 않는다 |
| `affects` | IDs in rules and report fields reached from `usedBy`, except those already in `usedBy`. Following goes through nodes, and through a total or table value to whatever reads it. The names passed on the way are not listed. Following stops at state, and at a rule's `when` or a table update's `key`, which are listed. In a machine it goes through functions, settings and types<br>`usedBy`에서 이어서 따라가면 닿는 규칙과 보고서 필드의 ID 중 `usedBy`에 없는 것. 노드를 지나고, total이나 표의 값을 바꾸는 식에 닿으면 그 값을 읽는 곳까지 따라간다. 지나온 노드, total, 표는 적지 않는다. state에서 멈추며, 규칙의 `when`이나 표를 갱신하는 `key`에 닿으면 그 ID를 적고 멈춘다. 머신에서는 함수, 설정, 타입을 지나간다 |
| `terms` | One line for each built-in name, event kind and action in the output, and for operators whose name does not make the meaning clear. Obvious ones such as `add` are left out<br>출력에 나온 기본 제공 이름, 이벤트 종류, 동작과 이름만으로 뜻을 알기 어려운 연산자를 한 줄씩 설명한다. `add`처럼 분명한 것은 뺀다 |
| `unread` | For a graph program: `.zr` files that could not be read or did not pass the check, and directories that could not be listed, with `.` for the directory of the queried file. References from them may be missing<br>그래프 프로그램을 조회할 때, 읽지 못했거나 검사를 통과하지 못한 `.zr` 파일과 목록을 읽지 못한 디렉터리. 조회한 파일의 디렉터리는 `.`으로 적는다. 여기에서 참조하는 부분은 결과에서 빠졌을 수 있다 |

**Examples · 예시**

These are the results for [analyzer.zr](../analyzer.zr), with line breaks added for reading. For `rules.request`, `before` shows that a request is counted only after five earlier rules let it through.

[analyzer.zr](../analyzer.zr)을 조회한 결과이며, 읽기 쉽게 줄을 나눴다. `rules.request`의 `before`를 보면 앞의 규칙 다섯 개를 지나온 요청만 집계된다는 것을 알 수 있다.

```json
{
  "id": "rules.request",
  "value": {"on": "tx", "when": true, "set": {"requests": ["add", "requests", 1], "state.pending": 1, "state.sent": "time", "state.slot": "slot", "state.unit": "b0", "state.fn": "b1", "state.expected": ["mul", "count", 2]}},
  "uses": [
    {"id": "totals.requests"},
    {"id": "state.pending"},
    {"id": "state.sent"},
    {"id": "state.slot"},
    {"id": "state.unit"},
    {"id": "state.fn"},
    {"id": "state.expected"},
    {"id": "nodes.count", "type": "u64", "instruction": ["add", ["mul", "b4", 256], "b5"]}
  ],
  "indirect": [
    {"id": "checksum", "value": "crc16.zr"},
    {"id": "nodes.supported", "type": "bool", "instruction": ["or", ["eq", "b1", 3], ["eq", "b1", 4]]},
    {"id": "nodes.validRequest", "type": "bool", "instruction": ["and", ["eq", "length", 8], ["ge", "count", 1], ["ge", 125, "count"]]}
  ],
  "before": [
    {"id": "rules.clear", "on": "tx", "when": true, "then": "continue"},
    {"id": "rules.invalid", "on": "frame", "when": "invalid"},
    {"id": "rules.crc", "on": "frame", "when": ["not", "crcOk"], "then": "diagnose"},
    {"id": "rules.unsupported", "on": "tx", "when": ["not", "supported"]},
    {"id": "rules.badRequest", "on": "tx", "when": ["not", "validRequest"]}
  ],
  "usedBy": [],
  "terms": {
    "tx": "request frame sent, even if invalid",
    "time": "ms since boot; 0 if the line has no time",
    "slot": "slot number; 0 if the line has none",
    "bN": "frame byte N, b0 to b255; 0 past the last byte read",
    "length": "frame length in bytes from len=, CRC included; 0 if the line has none",
    "continue": "go on to later rules",
    "frame": "tx or rx",
    "invalid": "true in tx or rx if length is outside 4 to 256 or the frame bytes do not match it; false in other events",
    "crcOk": "true in tx or rx if the checksum graph returns 0 for the whole frame; false if invalid and in other events",
    "diagnose": "end the event and write line, channel, slot and direction to stderr as a CRC error"
  }
}
```

`nodes.count` reaches `rules.badRequest` through `nodes.validRequest`, so that rule appears in `affects`:

`nodes.count`는 `nodes.validRequest`를 거쳐 `rules.badRequest`에 쓰이므로 이 규칙이 `affects`에 나온다.

```json
{
  "id": "nodes.count",
  "type": "u64",
  "instruction": ["add", ["mul", "b4", 256], "b5"],
  "uses": [],
  "usedBy": ["nodes.validRequest", "rules.request.set.state.expected"],
  "affects": ["rules.badRequest.when"],
  "terms": {"bN": "frame byte N, b0 to b255; 0 past the last byte read"}
}
```

A change can also reach the report through a total. For `nodes.elapsed`, `affects` lists `report.averageMs` and `report.maxMs`, because `rules.response` uses it to update `total` and `maximum`.

수정의 영향은 total을 거쳐 보고서까지 갈 수 있다. `nodes.elapsed`는 `rules.response`에서 `total`과 `maximum`을 계산하는 데 쓰이므로 `affects`에 `report.averageMs`와 `report.maxMs`가 나온다.

`nodes.validResponse` reads `state.expected`, so `setBy` lists what changes it:

`nodes.validResponse`는 `state.expected`를 읽으므로 이 값을 바꾸는 곳이 `setBy`에 나온다.

```json
{
  "id": "nodes.validResponse",
  "type": "bool",
  "instruction": ["and", ["eq", "b2", "state.expected"], ["eq", "length", ["add", "state.expected", 5]]],
  "uses": [
    {"id": "state.expected", "setBy": ["rules.gap.then", "rules.broken.then", "rules.request.set.state.expected"]}
  ],
  "usedBy": ["rules.badResponse.when"],
  "terms": {
    "bN": "frame byte N, b0 to b255; 0 past the last byte read",
    "length": "frame length in bytes from len=, CRC included; 0 if the line has none"
  }
}
```

**Vocabulary · 용어**

`terms` and `help` print the English text below without the backticks. The source of the text is [help.mts](../help.mts).

`terms`와 `help`는 아래 영문 설명에서 backtick을 빼고 보여 준다. 설명의 원본은 [help.mts](../help.mts)에 있다.

These tables cover stream programs only. Names in graph programs, such as `acc`, `byte` and `fold`, are described under [Graph execution](#graph-execution--첫-실행-모델). `help` covers these and machines.

아래 표는 스트림 프로그램의 용어만 다룬다. `acc`, `byte`, `fold` 같은 그래프 프로그램의 용어는 [Graph execution](#graph-execution--첫-실행-모델) 절에 있다. `help`는 이 용어들과 머신의 용어를 모두 다룬다.

| Event / 이벤트 | Meaning / 뜻 |
|---|---|
| `gap` | the log lost records; the line names no channel<br>로그 기록이 누락됨. 이 줄에는 채널이 없다 |
| `poll` | POLL line for one slot; it has no time<br>슬롯 하나에 대한 POLL 줄. 시각이 없다 |
| `broken` | line that starts with `watch ` but cannot be read as another event; values that could not be read are 0 or null. A `watch: dropped=` line without a valid number is ignored instead<br>`watch `로 시작하지만 다른 이벤트로 읽을 수 없는 줄. 읽지 못한 값은 0 또는 null이다. `watch: dropped=` 뒤의 숫자를 읽지 못한 줄은 `broken`이 아니라 무시한다 |
| `silence` | RX line with `len=0` and `(무응답)`: the slot did not respond<br>`len=0`과 `(무응답)`이 찍힌 RX 줄. 해당 슬롯에서 응답이 없었다는 뜻이다 |
| `tx` | request frame sent, even if `invalid`<br>보낸 요청 프레임. `invalid`인 프레임도 포함한다 |
| `rx` | response frame received, even if `invalid`<br>받은 응답 프레임. `invalid`인 프레임도 포함한다 |
| `frame` | `tx` or `rx`<br>`tx` 또는 `rx` |

| Event value / 이벤트 값 | Meaning / 뜻 |
|---|---|
| `time` | ms since boot; 0 if the line has no time<br>부팅 후 경과 시간(ms). 줄에 시각이 없으면 0 |
| `slot` | slot number; 0 if the line has none<br>슬롯 번호. 줄에 없으면 0 |
| `length` | frame length in bytes from `len=`, CRC included; 0 if the line has none<br>`len=`에 적힌 프레임 길이(바이트). CRC를 포함하며 줄에 없으면 0 |
| `lost` | number of records lost in a `gap`; 0 in other events<br>`gap`에서 누락된 기록 수. 다른 이벤트에서는 0 |
| `invalid` | true in `tx` or `rx` if `length` is outside 4 to 256 or the frame bytes do not match it; false in other events<br>`tx`, `rx`에서 `length`가 4~256을 벗어나거나 프레임 바이트가 `length`와 맞지 않으면 참. 다른 이벤트에서는 거짓 |
| `crcOk` | true in `tx` or `rx` if the `checksum` graph returns 0 for the whole frame; false if `invalid` and in other events<br>`tx`, `rx`에서 프레임 전체를 `checksum` 그래프로 계산한 값이 0이면 참. `invalid`이거나 다른 이벤트이면 거짓 |
| `channel` | channel digits as text; null if the line has none; usable only as a table key<br>채널 번호를 적힌 그대로 담은 문자열. 줄에 없으면 null. 표의 키로만 쓸 수 있다 |
| `bN` | frame byte N, `b0` to `b255`; 0 past the last byte read<br>프레임의 N번 바이트(`b0`~`b255`). 마지막으로 읽은 바이트 뒤는 0 |

| Action / 동작 | Meaning / 뜻 |
|---|---|
| `stop` | end the event; the default without `then`<br>이벤트 처리를 끝낸다. `then`이 없을 때의 기본 동작이다 |
| `continue` | go on to later rules<br>뒤 규칙도 계속 검사한다 |
| `reset` | end the event and set the channel's state to 0, or every channel's if the line has no channel<br>이벤트 처리를 끝내고 해당 채널의 state를 0으로 만든다. 줄에 채널이 없으면 모든 채널의 state를 0으로 만든다 |
| `diagnose` | end the event and write line, channel, slot and direction to stderr as a CRC error<br>이벤트 처리를 끝내고 CRC 오류로 줄 번호, 채널, 슬롯, 방향을 stderr에 쓴다 |

| Operator / 연산자 | Meaning / 뜻 |
|---|---|
| `sub` | u64 subtraction; a result below 0 wraps to a large value<br>u64 뺄셈. 결과가 0보다 작아지면 큰 값이 된다 |
| `band` | bitwise AND<br>비트 단위 AND |
| `ratio` | in a report: the first value divided by the second, with decimals; null if the second is 0<br>보고서에서 첫 값을 둘째 값으로 나눈 값(소수 포함). 둘째 값이 0이면 null |
| `when` | in a report: the second value; null if the first is 0<br>보고서에서 둘째 값. 첫 값이 0이면 null |
| `rows` | in a report: an array with one object per table row<br>보고서에서 표의 행마다 객체 하나를 담은 배열 |

**References between files · 파일 간 참조**

- A part in another file is written as `file:ID`, such as `crc16.zr:main.result`.<br>
  다른 파일의 부분은 `crc16.zr:main.result`처럼 `파일:ID`로 표시한다.
- A part that reads `crcOk` uses `checksum`, and `checksum` uses `main.result` of its graph.<br>
  `crcOk`를 읽는 부분은 `checksum`을 사용하는 것으로 보고, `checksum`은 그 그래프의 `main.result`를 사용하는 것으로 본다.
- For the other direction, `context` looks in the same directory for `.zr` files whose `checksum` is this file. `unread` names any file it could not read or check.<br>
  반대 방향은 같은 디렉터리의 `.zr` 파일 중 `checksum`이 이 파일인 것을 찾는다. 읽거나 검사하지 못한 파일이 있으면 `unread`에 그 이름을 적는다.
- If the queried path is a symbolic link, `context` also looks in the directory of the real file. Names are relative to the directory of the queried path, and a file reached by two names is listed once.<br>
  symbolic link로 조회하면 실제 파일이 있는 디렉터리도 찾는다. 이름은 조회한 경로의 디렉터리를 기준으로 한 상대 경로로 쓰고, 이름이 둘인 같은 파일은 한 번만 적는다.
- If a directory cannot be listed, the query still works and `unread` names the directory.<br>
  디렉터리 목록을 읽지 못해도 조회는 계속하고 `unread`에 그 디렉터리를 적는다.
- To edit, name the file and use an ID inside it.<br>
  수정할 때는 파일을 지정하고 그 파일 안의 ID를 쓴다.
- `indirect` stops at the file boundary, which keeps the output small. `affects` continues into the other file, because it holds only IDs and a change must show its full effect. For `step.poly` in `crc16.zr` it lists `analyzer.zr:rules.crc.when`.<br>
  `indirect`는 파일 경계에서 멈춰 출력이 커지지 않게 한다. `affects`는 다른 파일까지 따라간다. ID만 담고, 수정의 영향은 빠짐없이 보여야 하기 때문이다. `crc16.zr`의 `step.poly`를 조회하면 `analyzer.zr:rules.crc.when`이 나온다.
- In a graph program, `indirect` also stops at a loop body, and `affects` includes `main.result`, the result of the program.<br>
  그래프 프로그램에서 `indirect`는 반복 본문 블록 앞에서도 멈춘다. `affects`에는 프로그램의 결과인 `main.result`도 넣는다.

**`zera help [name...]`**

- Without a name it lists the commands and every name it can explain. With a name it prints each meaning, because a name such as `when` can have more than one.<br>
  이름 없이 실행하면 명령 사용법과 설명할 수 있는 이름을 모두 출력한다. 이름을 주면 그 뜻을 출력한다. `when`처럼 뜻이 여러 개인 이름은 모두 보여 준다.
- Several names can be given at once. The name of a kind, such as `"rule field"`, explains everything in it.<br>
  이름을 여러 개 줄 수 있다. `"rule field"`처럼 묶음 이름을 주면 그 안의 설명을 모두 출력한다.
- It covers how to write each part of a program (rules, tables, reports and nodes), how to write a list of changes, and the vocabulary of stream, graph and machine programs.<br>
  프로그램의 각 부분(규칙, 표, 보고서, 노드)과 변경 목록을 쓰는 형식, 스트림, 그래프, 머신 프로그램의 용어를 다룬다.
- `terms`, `help` and the compiler share the tables in `help.mts`. The compiler rejects a name that has no explanation there.<br>
  `terms`, `help`, 컴파일러는 `help.mts`의 표를 함께 쓴다. 표에 설명이 없는 이름은 컴파일러가 받지 않는다.

**Size and limits · 크기와 한계**

`rules.request` prints 1.7 KB and `rules.response` 2.7 KB, compared with 471 B and 382 B when `context` had only `uses` and `usedBy`. The median over the 52 parts of `state`, `totals`, `nodes`, `rules` and `report` is 204 B. All of `analyzer.zr` is 3.2 KB, so for a small program the gain over reading the whole file is small. The effect on a larger Zera program has not been measured.

`rules.request`는 1.7 KB, `rules.response`는 2.7 KB를 출력한다. `uses`와 `usedBy`만 있을 때는 각각 471 B, 382 B였다. `state`, `totals`, `nodes`, `rules`, `report`에 있는 52개 부분의 중앙값은 204 B다. `analyzer.zr` 전체가 3.2 KB이므로 작은 프로그램에서는 파일을 통째로 읽는 것과 차이가 작다. 큰 Zera 프로그램에서의 효과는 아직 재지 않았다.

**Rules for later work · 이후 작업에 적용할 규칙**

- Every part a new feature adds has an ID that `get` and `edit` accept.<br>
  새 기능이 추가하는 모든 부분은 `get`과 `edit`에서 쓸 수 있는 ID를 가진다.
- Every reference a new feature adds appears in `uses` and `usedBy`, with a test.<br>
  새 기능이 추가하는 모든 참조는 `uses`와 `usedBy`에 나와야 하며 테스트로 확인한다.
- When a change needs information that `context` does not show, improve the query before asking agents to read the whole file.<br>
  수정에 필요한 정보가 `context`에 나오지 않으면, 에이전트가 파일 전체를 읽게 하기 전에 조회 기능을 먼저 개선한다.
- Every new built-in name has an explanation in `help.mts`. The compiler rejects a name without one.<br>
  새 기본 제공 이름은 `help.mts`에 설명을 쓴다. 설명이 없는 이름은 컴파일러가 받지 않는다.

**Not covered yet · 아직 정하지 않은 것**

- A description field that states the intent of each part. Names and `terms` were enough for the three stage 2 changes. Whether that holds for a larger program is not known yet.<br>
  부분마다 의도를 적는 설명 필드. 2단계의 수정 3건에는 이름과 `terms`만으로 충분했다. 큰 프로그램에서도 그런지는 아직 모른다.

### Edit commands · 수정 명령

`set` replaces one existing part. Most real changes touch several parts at once, and each step alone is invalid. A new node is rejected as unused until something refers to it. `edit` therefore applies a list of changes and checks the program once at the end.

`set`은 기존 부분 하나를 바꾼다. 실제 수정은 대개 여러 곳을 함께 바꿔야 하고, 한 곳만 바꾼 상태는 검사를 통과하지 못한다. 예를 들어 새 노드는 다른 곳에서 참조하기 전까지 미사용 노드로 거부된다. 그래서 `edit`은 변경 목록을 모두 적용한 뒤 한 번만 검사한다.

| Command / 명령 | Effect / 동작 |
|---|---|
| `get file` | List the IDs in each section<br>섹션별 ID 목록 출력 |
| `get file id` | Print one part or a whole section<br>한 부분 또는 섹션 전체 출력 |
| `find file word...` | Print the parts that match every word<br>모든 단어가 맞는 부분을 출력 |
| `context file id...` | Print one part with what it uses, what uses it, when it runs and what its names mean. Several IDs work only in the [new syntax](language.md)<br>한 부분과 그것이 참조하는 것, 그것을 참조하는 곳, 실행 순서, 이름의 뜻을 출력. ID 여러 개는 [새 문법](language.md)에서만 된다 |
| `set file id value` | Replace one existing part<br>기존 부분 하나를 교체 |
| `edit file changes` | Apply several changes together. `-` reads them from stdin. In the new syntax it [also shows what changed in behavior](language.md#what-an-edit-returns--수정-결과)<br>여러 변경을 함께 적용. `-`이면 stdin에서 읽음. 새 문법에서는 [달라진 동작도 보여 준다](language.md#what-an-edit-returns--수정-결과) |
| `help [name...]` | List every name, or explain one or more names or kinds<br>이름 목록을 출력하거나 이름·묶음을 하나 이상 설명 |

This `edit` adds the function code statistics from the previous section:

앞 절의 function code별 통계를 추가하는 `edit`은 다음과 같다.

```json
[
  ["add", "tables.functions", {"keys": {"code": "u64"}, "values": ["requests", "responses", "timeouts", "total"], "limit": 256}],
  ["add", "rules.timeout.set.functions", {"key": ["state.fn"], "set": {"timeouts": ["add", "functions.timeouts", 1]}}],
  ["add", "rules.request.set.functions", {"key": ["b1"], "set": {"requests": ["add", "functions.requests", 1]}}],
  ["add", "rules.response.set.functions", {"key": ["state.fn"], "set": {"responses": ["add", "functions.responses", 1], "total": ["add", "functions.total", "elapsed"]}}],
  ["add", "report.byFunction", ["rows", "functions", {"code": "functions.code", "requests": "functions.requests", "timeouts": "functions.timeouts", "averageMs": ["ratio", "functions.total", "functions.responses"]}]]
]
```

**Named rules · 규칙 이름**

- Rules are an ordered object of named rules. An index would point to a different rule after an insertion, while a name stays the same. Errors use the name too.<br>
  규칙은 이름을 붙여 순서가 있는 객체로 쓴다. 번호로 가리키면 중간에 규칙을 넣을 때 다른 규칙을 가리키게 되지만 이름은 그대로다. 오류 메시지에도 이름을 쓴다.
- A rule has `on` (event kind), `when` (predicate), `set` (updates) and an optional `then` (action).<br>
  규칙은 `on`(이벤트 종류), `when`(조건), `set`(변경할 값)과 선택 항목 `then`(동작)으로 쓴다.
- An array of rules is rejected.<br>
  배열로 쓴 규칙은 받지 않는다.

```json
{
  "rules": {
    "clear": {"on": "tx", "when": true, "set": {"state.pending": 0}, "then": "continue"},
    "stray": {"on": "rx", "when": ["not", "matches"], "set": {"unmatched": ["add", "unmatched", 1]}}
  }
}
```

**IDs · ID**

- An ID is the path of keys in the file, such as `nodes.paired`, `rules.request.when`, `tables.functions.limit` or `report.byFunction.code`. In a graph program it is a block (`step`) or a node (`step.poly`).<br>
  ID는 파일 안의 키를 차례로 이은 경로다. 예를 들면 `nodes.paired`, `rules.request.when`, `tables.functions.limit`, `report.byFunction.code`다. 그래프 프로그램에서는 블록(`step`)이나 노드(`step.poly`)를 가리킨다.
- `rules.request.set.state.pending` is the update to `state.pending`. `rules.request.set.functions.set.requests` is one column of a table update.<br>
  `rules.request.set.state.pending`은 `state.pending`을 바꾸는 식이다. `rules.request.set.functions.set.requests`는 표 갱신에서 열 하나를 가리킨다.
- `state.sent`, `totals.requests` and `tables.functions.values.total` name entries in lists. They can be added or removed but have no value.<br>
  `state.sent`, `totals.requests`, `tables.functions.values.total`은 목록에 있는 이름이다. 추가하거나 삭제할 수 있지만 값은 없다.
- An expression is replaced as a whole. Name a part as a node to edit it separately.<br>
  식은 통째로 바꾼다. 식의 일부만 따로 고치려면 그 부분을 노드로 만든다.

**Changes · 변경**

- `["set", id, value]` replaces a part that exists. `["add", id, value]` creates one that does not. `["remove", id]` deletes one. List names use `["add", id]`.<br>
  `["set", id, 값]`은 있는 부분을 바꾸고 `["add", id, 값]`은 없는 부분을 만든다. `["remove", id]`는 삭제한다. 목록의 이름은 `["add", id]`로 추가한다.
- `add` puts the part at the end of its section. A fourth value names the sibling to insert before, because the first matching rule wins: `["add", "rules.slow", {...}, "request"]`.<br>
  `add`는 해당 섹션의 맨 끝에 넣는다. 규칙은 먼저 맞는 것이 실행되므로 순서가 중요하다. 네 번째 값에 이름을 쓰면 그 항목 앞에 넣는다. 예: `["add", "rules.slow", {...}, "request"]`.
- The first table creates the `tables` section and removing the last one deletes it.<br>
  첫 표를 추가하면 `tables` 섹션이 생기고 마지막 표를 삭제하면 섹션도 없어진다.
- Changes apply in order. The file is replaced only if all of them apply and the result passes every check. Otherwise it stays unchanged and the exit code is 2.<br>
  변경은 적은 순서대로 적용한다. 모두 적용되고 결과가 검사를 통과해야 파일을 교체한다. 하나라도 실패하면 파일은 그대로이고 종료 코드는 2다.
- A change that cannot be applied is reported by position and ID, such as `edit[2]: rules.request already exists`. A failed check names the part of the program.<br>
  적용할 수 없는 변경은 `edit[2]: rules.request already exists`처럼 순서와 ID로 알린다. 검사에서 실패하면 프로그램에서 문제가 있는 부분을 알린다.
- Lines for parts that did not change stay the same, except for a trailing comma where a neighbor was added or removed.<br>
  바꾸지 않은 부분의 줄은 그대로 둔다. 바로 뒤 항목을 추가하거나 삭제해서 줄 끝의 쉼표가 바뀌는 경우는 예외다.

**Edits at the same time · 동시 수정**

- `set` and `edit` hold `FILE.lock` while they work. If another command holds it, they try again for up to 10 seconds. The program is read after the lock is taken, so a change applies to the latest version.<br>
  `set`과 `edit`은 작업하는 동안 `FILE.lock`을 잡는다. 다른 명령이 잡고 있으면 최대 10초 동안 다시 시도한다. 잠근 뒤에 프로그램을 읽으므로 최신 내용에 수정이 적용된다.
- After 10 seconds the command fails with exit code 2 and names the lock file. A lock file is never deleted automatically. If no other `zera` command is saving, it was left by a command that was stopped, and you can delete it.<br>
  10초가 지나면 종료 코드 2로 실패하고 잠금 파일의 경로를 알린다. 잠금 파일을 자동으로 지우지는 않는다. 저장 중인 `zera` 명령이 없다면 중간에 끊긴 명령이 남긴 것이므로 지워도 된다.
- If two commands `set` the same ID, the later one wins, and the earlier one gets no warning.<br>
  두 명령이 같은 ID를 `set`하면 나중 것이 이긴다. 먼저 저장한 쪽에는 알리지 않는다.
- Before commands waited, one run of 20 `edit` commands started together saved 9 changes, and the other 11 failed because of the lock. The number varies between runs. No saved change was lost.<br>
  기다리는 기능을 넣기 전에는 `edit` 20개를 동시에 한 번 실행했을 때 9개만 저장되고 11개는 잠금 때문에 실패했다. 이 수는 실행할 때마다 다르다. 저장된 수정이 사라지지는 않았다.

**Not covered yet · 아직 정하지 않은 것**

- Renaming a part together with every reference to it.<br>
  이름을 바꾸면서 참조하는 곳까지 함께 고치는 명령.
- Merging two versions of a program by ID. See [One program, one file](#one-program-one-file--프로그램-하나는-파일-하나).<br>
  한 프로그램의 두 버전을 ID 단위로 병합하는 명령. [프로그램 하나는 파일 하나](#one-program-one-file--프로그램-하나는-파일-하나) 절에 방향을 적었다.

### Graph execution · 첫 실행 모델

A JSON object maps block names to sets of named instructions. Refer to nodes as `block.name` externally or by local name within a block. Declaration order is arbitrary. Each block returns an unsigned 16-bit integer through `result`.

프로그램은 JSON 객체다. 각 블록은 노드 이름을 명령 배열에 대응시킨다. 노드 ID는 `블록.이름`이며 같은 블록 안에서는 이름만 참조한다. 선언 순서는 자유롭다. 모든 블록은 `result` 노드로 부호 없는 16비트 정수(`u16`)를 반환한다.

| Instruction / 명령 | Operation / 동작 |
|---|---|
| `u16 n` | Unsigned integer constant from 0 to 65535<br>0~65535 범위의 정수 상수 |
| `xor x y`, `shr x n` | Bitwise XOR or logical right shift by 0 to 15 bits<br>두 u16의 XOR, 또는 u16을 0~15비트 오른쪽으로 이동 |
| `lsb x` | True when the low bit is set<br>u16의 최하위 비트가 1이면 참(`bool`) |
| `select condition x y` | Evaluate only the selected u16 operand<br>bool 조건에 따라 선택한 u16 노드만 평가 |
| `fold input seed body` | Pass the accumulator and each byte of the main input to the body as u16 values<br>main의 바이트 배열(`bytes`)을 순회하며 body에 누적값 acc와 현재 byte를 u16으로 전달 |
| `repeat n seed body` | Run the body 0 to 65535 times with the current accumulator<br>body에 누적값 acc를 전달해 0~65535회 반복 |

Both loops start with the seed and pass each result to the next iteration. Zero iterations return the seed. A loop body can have only one caller.

두 반복 모두 seed 노드의 값에서 시작해 각 회차의 반환값을 다음 acc로 쓴다. 반복 횟수가 0이면 seed를 반환한다. 반복 본문 블록은 한 곳에서만 참조할 수 있다.

The CLI checks the entire graph for type errors, invalid references, cycles and unused nodes. Incremental checks are planned. `get` prints a node's type and instruction. `set` and `edit` replace the file only after validating the result. Validation errors produce JSON on stderr and exit code 2.

현재 CLI는 실행과 수정 전에 전체 그래프의 타입, 참조, 순환, 미사용 노드를 검사한다. 변경 범위만 검사하는 최적화는 후속 작업이다. `get`으로 노드를 조회하면 타입과 명령을 출력한다. `set`과 `edit`은 수정한 결과가 검사를 통과해야 파일을 교체한다. 실패 시 stderr에 JSON 오류를 출력하고 종료 코드 2를 반환한다.

```sh
./zera run crc16.zr 010300000002
./zera get crc16.zr step.poly
cp crc16.zr demo.zr
./zera set demo.zr main.seed '["u16",0]'
./zera run demo.zr ''
```

The first command returns `0x0BC4`. The first request in the [sample](../examples/sample.log) ends in `C4 0B`, low byte first. The copy with a zero seed returns `0x0000` for empty input.

첫 실행의 기대값은 `0x0BC4`다. [합성 로그](../examples/sample.log) 첫 요청의 마지막 두 바이트는 하위 바이트부터 `C4 0B`다. 초기값을 0으로 바꾼 사본에 빈 입력을 주면 `0x0000`이 나온다.

## Initial experiment and evaluation · 사전 실험과 평가 기준

For an RS-485 frame, a human defines a rule that a failed CRC must prevent dispatch. The experiment asks whether the checker can find a bypass and whether an agent can repair it from the diagnostic.

RS-485로 수신하는 장비 프로토콜의 프레임 처리를 예로 든다. 사람이 “CRC가 틀린 프레임은 요청 처리 단계에 들어갈 수 없다”는 조건을 정한다. 에이전트가 CRC 확인을 건너뛰는 상태 전이를 추가했을 때 검사기가 그 경로를 찾아내고, 에이전트가 진단을 읽고 수정할 수 있는지 본다.

Give the same agent the same change in two settings. In one, edit C and tests from a natural-language requirement. In the other, use a small specification and checker. Compare missed errors, revisions and time to verification on independently prepared inputs. Use the results to decide how much the language should cover.

같은 에이전트에 같은 변경을 맡겨 두 방식을 비교한다. 한쪽은 자연어 요구사항으로 C 코드와 테스트를 수정하고, 다른 쪽은 작은 명세 언어와 검사기를 사용한다. 두 결과에 사람이 따로 준비한 정상·오류 입력을 적용해 놓친 오류, 수정 횟수, 검증이 끝날 때까지 걸린 시간을 기록한다. 이 결과를 보고 새 언어가 맡을 범위를 정한다. 문법, 코드 생성 대상, 전용 런타임 도입 여부는 열어 둔다.
