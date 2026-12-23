# Modbus RTU master

Create `src/master.ts`: the only master on a serial line shared by many devices.

```ts
import type { Clock, Connection } from './io.ts';

export class ModbusError extends Error { readonly code: number }
export interface MasterOptions {
  gapMs: number; timeoutMs: number; quietMs: number;
  retries: number; callTimeoutMs: number; maxCalls: number;
}
export class RtuMaster {
  constructor(clock: Clock, connection: Connection, options: MasterOptions);
  readHolding(unit: number, address: number, count: number): Promise<number[]>;
  writeSingle(unit: number, address: number, value: number): Promise<void>;
  close(): void;
}
```

## Frames

A frame is unit (1 byte), function code (1 byte), data, CRC (2 bytes, low byte first). All other 2-byte numbers are big-endian.

| | Request data | Response data |
|---|---|---|
| Read, code 3 | address (2), count (2) | byte count (1) = 2 × count, registers (2 each) |
| Write, code 6 | address (2), value (2) | same as the request |

An exception response has the request's unit, its function code plus 0x80, and the exception code (1).

CRC-16 of all earlier bytes: start with 0xFFFF; for each byte, XOR it in, then 8 times shift right by one and, if a 1 was shifted out, XOR with 0xA001. The CRC of `01 03 00 00 00 0A` is sent as `C5 CD`.

A received frame is complete when no byte has arrived for `gapMs`.

## Calls

- Calls are handled in the order they were made. A call finishes, with its retries, before the next one starts.
- An attempt writes the request and waits for a valid response: a frame with a correct CRC and exactly the layout above for this request. Other frames are ignored, and the wait goes on.
- An exception response rejects the call with a `ModbusError` whose `code` is the exception code. It is not retried.
- An attempt fails if no valid response is complete `timeoutMs` after the write. The call is then tried again, up to `retries` more times, and after that it rejects.
- When an attempt ends without a valid response, the master writes nothing until no byte has arrived for `quietMs`, counted from the end of the attempt. Bytes received while no attempt is waiting are ignored.
- A call rejects if it has not settled `callTimeoutMs` after it was made. A rejected call is not written again.
- While `maxCalls` calls are unsettled, a further call rejects.
- Units are 1 to 247, counts 1 to 125, addresses and values 0 to 65535, and a read must not go past address 65535. Other arguments reject, and nothing is written.

When `close` is called, the connection ends or a write throws, the master closes the connection, and all unsettled and later calls reject. A closed master has no timer set.
