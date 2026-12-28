# Permanent link

Create `src/link.ts`: it keeps one connection to a server open, opens a new one whenever that is lost, and sends messages over it.

```ts
import type { Clock, Connect } from './io.ts';

export interface LinkOptions {
  connectTimeoutMs: number;
  minDelayMs: number;
  maxDelayMs: number;
  stableMs: number;
  idleMs: number;
  maxQueued: number;
  onData: (data: Uint8Array) => void;
  onState: (up: boolean) => void;
}
export class Link {
  constructor(clock: Clock, connect: Connect, options: LinkOptions);
  start(): void;
  stop(): void;
  send(message: Uint8Array): void;
  get up(): boolean;
}
```

## Connecting

- `start` calls `connect` at once. The attempt fails if `connect` fails or has not settled `connectTimeoutMs` after the call.
- The link is up from the moment an attempt succeeds until the connection is lost or `stop` is called. A connection is lost when it ends, when a write throws, or when no data has arrived for `idleMs`, counted from the last data or, before any data, from when the link came up.
- After a failed attempt or a lost connection, the link waits and then calls `connect` again. It never gives up. The first wait is `minDelayMs`, and each further wait is twice the one before, but at most `maxDelayMs`. When a connection that was up for `stableMs` or longer is lost, the waits begin again at `minDelayMs`.
- The link uses one connection at a time. It closes every connection that it does not use or no longer uses.
- `onData` gets the data received on the current connection. `onState` is called once for each change of `up`, with the new value, and `up` already has that value then.

## Sending

- While the link is up, `send` writes the message before it returns. While it is down, the message is queued, and the queue is written when the link comes up. Each message is one `write`.
- Messages are written in the order of the `send` calls.
- The queue holds up to `maxQueued` messages. When a message is added to a full queue, the oldest one is dropped.
- A message whose write throws has not been sent. It stays first in line for the next connection.
- `send` never throws, and the caller may change the array after it returns.

## Stopping

- `stop` closes the connection and empties the queue. Once `stop` has returned, neither `connect`, `onData` nor `onState` is called, and no timer is set.
- `start` after `stop` begins again as if for the first time. `start` while running does nothing. While the link is stopped, `send` does nothing.
- `send` and `stop` may be called from `onData` and `onState`.
