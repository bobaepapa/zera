# Ingest

Create `src/ingest.ts`, the server side of a value transfer. Clients number their values and send a value again when they do not know whether it was stored. Each value must end up in the store exactly once.

```ts
import type { Clock, Connection } from './io.ts';

export interface Store {
  /** The number of the last value stored for this client, or 0. */
  last(client: string): Promise<number>;
  /** Adds a value. It does not look for duplicates. If it rejects, the value may or may not have been stored. */
  append(client: string, seq: number, value: string): Promise<void>;
}

export interface Ingest {
  accept(connection: Connection): void;
}

export function createIngest(clock: Clock, store: Store): Ingest;
```

`accept` is called for each new connection. The store can be slow, but its promises always settle. It keeps its content when this program restarts. Nothing else writes to it.

## Format

Lines of UTF-8 text, each ended by `\n`, at most 1,024 bytes without the `\n`.

- `HELLO <client>`: the first line of a connection, sent only once. The client name is 1 to 32 letters, digits, `-` or `_`. There is no answer.
- `PUT <seq> <value>`: `seq` is a decimal number from 1 to 999999999999 without leading zeros. The value is the rest of the line, may contain spaces and may be empty. The space after `seq` is always present.

Each `PUT` gets one answer line on its own connection: `OK <seq>` if the value with that number is stored, or `FAIL <seq>` if it is not known to be stored. Answers can be in any order. A client sends a failed value again later.

## Storing

- The values of a client are stored in the order of their numbers, without gaps: value `n` is stored only when `n - 1` is the last one stored. A `PUT` that is too far ahead when its turn comes gets `FAIL`.
- A failed store call is not repeated for the same `PUT` line.
- The `PUT` lines of a client are handled one after another in the order received, across all its connections. A client can have several connections.
- At most 64 `PUT` lines of a client can be unanswered. A further one gets `FAIL` immediately and is not stored.
- Clients do not wait for each other.
- Values received before a connection ended are still stored.

## Connections

- A line that is too long or not in this format closes the connection, and nothing after it is read. This happens as soon as the line is known to be too long.
- A connection is closed when no complete line has arrived for 60 s.
- A connection that has ended has no timers.
