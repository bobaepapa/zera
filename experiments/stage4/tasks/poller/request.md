# Device poller

Create `src/poller.ts`: it reads many devices periodically and reports every result. Some devices may stay silent for days.

```ts
import type { Clock } from './io.ts';

export interface Device { id: string; intervalMs: number }
export type Result =
  | { id: string; at: number; ok: true; value: number }
  | { id: string; at: number; ok: false };
export interface PollerOptions {
  devices: Device[];
  read: (id: string, signal: AbortSignal) => Promise<number>;
  onResult: (result: Result) => void;
  timeoutMs: number;
  maxActive: number;
  offlineAfter: number;
  offlineIntervalMs: number;
  maxOfflineActive: number;
}
export class Poller {
  constructor(clock: Clock, options: PollerOptions);
  start(): void;
  stop(): void;
  isOffline(id: string): boolean;
}
```

Device IDs are unique.

## One poll

- A poll calls `read` once. It succeeds with the value, or fails if `read` fails or has not settled `timeoutMs` after it was called.
- When a poll times out, its signal is aborted and the poll is over. Whatever that `read` does later has no effect.
- Each poll that ends is reported once with `onResult`. `at` is the clock time at which it ended.

## Schedule

- The first poll of every device is due when `start` is called.
- When a poll ends, the next poll of that device becomes due at the poll's own due time plus the smallest whole number of intervals that gives a time later than now. A device therefore never has two polls at once.
- The interval is `intervalMs`, or `offlineIntervalMs` if the device is offline after the poll.
- At most `maxActive` polls are active at once, and at most `maxOfflineActive` of them are polls of offline devices.
- A poll starts at its due time if these limits allow it; otherwise it waits and starts as soon as they do. Among the waiting polls that the limits allow to start, the one with the earliest due time goes first, and for equal due times the one earlier in `devices`.
- Whatever `read` and `onResult` do, polling goes on by these rules.

## Offline devices

A device is offline after `offlineAfter` failed polls in a row. One successful poll makes it online again. `isOffline` already gives the new state when `onResult` is called.

## Start and stop

- `stop` aborts the signals of all active polls. Once `stop` has been called, neither `read` nor `onResult` is called, and no timer is set.
- `start` after `stop` begins again as if for the first time, with every device online. `start` while running and `stop` while stopped do nothing. Both may be called from `onResult`.
