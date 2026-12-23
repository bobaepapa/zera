# Publisher

Create `src/publisher.ts`. It sends messages over a connection to a server that acknowledges each one, and keeps going when connections are lost.

```ts
import type { Clock, Connect } from './io.ts';

export interface Publisher {
  publish(payload: Uint8Array): Promise<void>;
  close(): void;
}

export function createPublisher(clock: Clock, connect: Connect): Publisher;
```

## Format

Numbers are big-endian.

- Message, to the server: byte `1`, id (2 bytes), payload length (2 bytes), payload.
- Acknowledgement, from the server: byte `2`, id (2 bytes).

Ids count up from 1 to 65535 in the order of the `publish` calls, then start again at 1. A call that is rejected at once uses no id. An id that belongs to an unacknowledged message is skipped.

## Publishing

- `publish` resolves when the message is acknowledged. Until then the message is kept, whatever happens to connections. The caller may reuse the array after `publish` returns.
- Messages are sent as soon as possible, in the order of the calls. At most 16 messages are sent and unacknowledged at a time. Acknowledgements can come in any order.
- After a new connection opens, the messages that were sent but not acknowledged are sent again first, in their original order and with the same ids.
- At most 1,000 messages are kept. `publish` rejects when there are already 1,000, and when the payload is longer than 65,535 bytes.
- An acknowledgement with an id that is not waiting for one is ignored.

## Connections

- The publisher calls `connect` when it is created and keeps one connection open until `close()`, even when there is nothing to send.
- An attempt to connect fails if `connect` rejects or has not resolved after 10 s.
- A connection is lost when it ends or when a write fails. The publisher also closes it and treats it as lost when a message sent on it has had no acknowledgement for 20 s, or when the server sends anything other than acknowledgements.
- After a failed attempt or a lost connection, the publisher waits and then connects again. The wait is 1 s the first time and doubles each time, up to 30 s. When a message is acknowledged, the next wait is 1 s again.
- Only one connection is in use at a time. A connection that opens but is not going to be used is closed.

## Closing

`close()` closes the connection and rejects every `publish` that has not settled. Afterwards there are no timers, `connect` is not called again, and `publish` rejects.
