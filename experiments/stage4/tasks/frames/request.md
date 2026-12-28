# Modbus TCP client

Create `src/frames.ts`: a client that sends Modbus requests over one open connection and matches the responses to them.

```ts
import type { Clock, Connection } from './io.ts';

export class ModbusError extends Error { readonly code: number }
export interface FramesOptions { timeoutMs: number; maxOutstanding: number }
export class ModbusTcpClient {
  constructor(clock: Clock, connection: Connection, options: FramesOptions);
  request(unit: number, pdu: Uint8Array): Promise<Uint8Array>;
  close(): void;
}
```

A frame has the same layout in both directions: transaction ID (2 bytes), protocol ID (2 bytes, always 0), length (2 bytes), unit (1 byte), PDU. Numbers are big-endian. The length is the number of bytes after the length field, so the unit plus the PDU. A PDU is 1 to 253 bytes: a function code (1 byte), then data.

## Requests

- `request` writes the frame before it returns. It does not wait for earlier requests to finish.
- Transaction IDs count up by one for each frame, starting at 0. After 65535 comes 0. Two outstanding requests never have the same ID.
- A request is outstanding from the write until its promise settles. While `maxOutstanding` requests are outstanding, a further call rejects and writes nothing.
- A call also rejects and writes nothing if the unit is not an integer from 0 to 255, the PDU length is not 1 to 253, or the function code is not 1 to 127.
- `request` never throws; every failure is a rejection. Every call settles.

## Responses

- A response answers the outstanding request that has the same transaction ID, the same unit and the same function code. The promise resolves with the response PDU, including the function code.
- An exception response has the request's function code plus 0x80, followed by one byte, the exception code. The promise rejects with a `ModbusError` whose `code` is that byte.
- A well-formed frame that answers no outstanding request is ignored.
- A request rejects if its response has not arrived `timeoutMs` after the call. The connection stays in use.
- If a received header has a protocol ID other than 0, or a length outside 2 to 254, frame boundaries can no longer be trusted. The client closes as soon as that field has arrived. Complete frames received before it still count.

## Closing

- The client closes when `close` is called, when the connection ends, or when the stream is broken as described above. It then closes the connection, and all outstanding requests and all later calls reject.
- When no request is outstanding, the client has no timer set.
