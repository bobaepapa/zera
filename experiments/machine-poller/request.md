You write one part of a program in Zera, a language you have not seen before. It is made for AI agents, and its compiler rejects a program that leaves something out.

- The compiler is the command `../tool/zera`. Learn the language only from `../tool/zera help` and from its error messages. Start with `../tool/zera help "machine program" "mode field" "machine operator"`.
- Do not read the files in `../tool` and do not search for other Zera programs or documentation.
- Write the program as a machine in `poller.zr` in the current directory. You may use scripts to write it.
- It must meet every requirement below, also in situations that are not mentioned as examples. It will be tested with event sequences that you do not see.
- You are finished when `../tool/zera check poller.zr` prints nothing and you are convinced that the requirements are met. Nobody can answer questions.
- End with a short list of what in the language or its help made this work harder than it should be.

# Device poller

The machine is named `poller`. It polls four devices, numbered 0 to 3, periodically and reports every result. Some devices may stay silent for days.

Its events and outputs are exactly these:

```json
"events": {
  "start": {},
  "stop": {},
  "reply": {"device": [0, 3], "ok": "bool", "value": [0, 65535]}
},
"outputs": {
  "read": {"d0": "bool", "d1": "bool", "d2": "bool", "d3": "bool"},
  "result": {"device": [0, 3], "ok": "bool", "value": [0, 65535]},
  "timeout": {"d0": "bool", "d1": "bool", "d2": "bool", "d3": "bool"}
}
```

| Setting | Value |
|---|---|
| Interval of devices 0, 1, 2, 3 | 100, 100, 250, 40 ms |
| Time limit of a poll | 50 ms |
| Most polls active at once | 2 |
| Failed polls in a row that make a device offline | 3 |
| Interval of an offline device | 1000 ms |
| Most active polls of offline devices | 1 |

## One poll

- A poll starts with the output `read`. It ends with the event `reply` for its device, or fails when 50 ms have passed since it started. At exactly 50 ms it has failed, even if a reply arrives at that time.
- A reply ends the poll and is reported at once with `result`, which repeats its three values. The poll succeeded if `ok` is true and failed if it is false.
- Polls that reach the time limit are reported with `timeout` at that time.
- A reply for a device without an active poll is ignored.

## Schedule

- The first poll of every device is due when `start` arrives.
- When a poll ends, the next poll of that device becomes due at the poll's own due time plus the smallest whole number of intervals that gives a time later than now. A device therefore never has two polls at once.
- The interval is the device's own, or 1000 ms if the device is offline after the poll.
- A poll starts at its due time if the limits allow it; otherwise it waits and starts as soon as they do. Among the waiting polls that the limits allow to start, the one with the earliest due time goes first, and for equal due times the lower device number.
- At one moment, polls that reach the time limit end first. Then a reply that arrives at that time is handled. Polls start after each of these two steps, whenever the limits allow it.

## Outputs

- All polls that start in the same step are in one `read`, with true for each device that starts. All polls that reach the time limit at the same time are in one `timeout` in the same way. Neither output is sent with only false values.
- In one step, `timeout` or `result` comes before `read`.

## Offline devices

A device is offline after 3 failed polls in a row. One successful poll makes it online again.

## Start and stop

- `stop` ends all polls without reporting them. After it there are no outputs until the next `start`.
- `start` after `stop` begins again as if for the first time, with every device online. `start` while running and `stop` while stopped do nothing.
- A `start` or `stop` at some time comes after the polls that reach the time limit or become due at that time.
