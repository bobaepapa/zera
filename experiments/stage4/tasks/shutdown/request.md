# Shutdown

Create `src/shutdown.ts`, a service that answers requests on connections and can be stopped while it is working.

```ts
import type { Clock, Connection } from './io.ts';

export type Handler = (text: string, signal: AbortSignal) => Promise<string>;

export interface Service {
  accept(connection: Connection): void;
  stop(): Promise<number>;
}

export function createService(clock: Clock, handler: Handler): Service;
```

`accept` is called for each new connection.

## Requests

Requests and answers are lines of UTF-8 text, each ended by `\n`. A request is `<id> <text>`: the id is 1 to 9 digits, and the text is the rest of the line and may be empty. A request is received when its `\n` arrives. Clients choose the ids, and different connections can use the same ones.

Each request gets one answer on its connection, as soon as it is known:

- `<id> ok <result>` when the handler resolves. Results have no line breaks.
- `<id> error` when the handler rejects or throws.
- `<id> busy` when too many requests are waiting.
- `<id> stopping` when the service stops before the request is finished.

At most 8 handler calls run at a time in the whole service. A call runs until its promise settles. Further requests wait and start in the order received. At most 100 requests wait. When 100 are waiting, a new one is answered `busy`.

A request line longer than 4,096 bytes without the `\n`, or not in this format, closes the connection. When a connection ends, from either side, its waiting requests are discarded and the signals of its running calls are aborted.

## Stopping

- Requests received before `stop()`, running or waiting, are still completed. A request received later is answered `stopping` and not handled.
- A connection passed to `accept` after `stop()` is closed immediately.
- Each connection is closed as soon as all requests received on it before `stop()` are answered, so one without such requests is closed immediately.
- `stop()` resolves with 0 when all connections are closed and no handler call is running.
- If that has not happened 10 s after `stop()`, the remaining requests, running or waiting, are answered `stopping`, the signals of the running calls are aborted, and all connections are closed. `stop()` then resolves immediately with the number of requests answered `stopping` at that moment. No handler call starts after this.
- Further calls to `stop()` have no effect of their own and resolve together with the first, with the same number.
- After `stop()` has resolved, the service has no timers.
