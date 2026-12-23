# Buffer

Create `src/buffer.ts`. It holds values in memory until the server has them, and sends them in the order they were added.

```ts
import type { Clock } from './io.ts';

export type Send = (values: Uint8Array[]) => Promise<void>;

export interface ValueBuffer {
  add(value: Uint8Array): boolean;
  stats(): { count: number; bytes: number; dropped: number };
  close(): Promise<void>;
}

export function createBuffer(clock: Clock, send: Send): ValueBuffer;
```

## Sending

- One call of `send` is an attempt. It succeeds if the promise resolves within 10 s. Otherwise it fails. Only one attempt is in progress at a time.
- An attempt sends the oldest values held at that moment, up to 100 of them. Values stay in the buffer until an attempt with them succeeds.
- While values are held, the next attempt starts immediately after a success. A value added to an empty buffer is sent immediately.
- After a failure, the buffer waits before the next attempt: 1 s after the first failure, then twice as long after each further failure in a row, up to 60 s. A success sets the wait back to 1 s. Adding a value does not shorten a wait.
- When the buffer is empty, it has no timers.

## Memory

- A value takes its length plus 16 bytes. The values held, including those in the current attempt, never take more than 65,536 bytes in total.
- When a new value does not fit, the oldest values that are not in the current attempt are dropped until it fits. If it would not fit even after dropping all of those, only the new value is dropped.
- `add` returns true if the new value is now held and false if not. The caller may reuse the array after `add` returns.
- `stats()` returns the number of values held, the bytes they take, and the number of values dropped since the start.

## Closing

- After `close()` is called, `add` returns false and does nothing else.
- `close()` ends a wait and sends the values that are still held. It resolves when the buffer is empty, when an attempt fails, or 15 s after the call, whichever is first. It never rejects.
- Once it has resolved, there are no more attempts and no timers. Values that were not sent stay in `stats()`.
- Further calls to `close()` resolve together with the first.
