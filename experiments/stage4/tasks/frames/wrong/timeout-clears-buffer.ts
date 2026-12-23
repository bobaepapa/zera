import type { Clock, Connection, Timer } from './io.ts';

export class ModbusError extends Error {
  readonly code: number;
  constructor(code: number) {
    super(`Modbus exception ${code}`);
    this.name = 'ModbusError';
    this.code = code;
  }
}

export interface FramesOptions { timeoutMs: number; maxOutstanding: number }

interface Waiting {
  unit: number;
  code: number;
  timer: Timer;
  resolve: (pdu: Uint8Array) => void;
  reject: (error: Error) => void;
}

export class ModbusTcpClient {
  #clock: Clock;
  #connection: Connection;
  #options: FramesOptions;
  #waiting = new Map<number, Waiting>();
  #nextId = 0;
  #buffer = new Uint8Array(0);
  #closed = false;

  constructor(clock: Clock, connection: Connection, options: FramesOptions) {
    this.#clock = clock;
    this.#connection = connection;
    this.#options = options;
    connection.onData(data => this.#receive(data));
    connection.onClose(error => this.#shut(error ?? new Error('connection ended')));
  }

  request(unit: number, pdu: Uint8Array): Promise<Uint8Array> {
    return new Promise((resolve, reject) => {
      const code = pdu[0] ?? 0;
      if (this.#closed) throw new Error('client is closed');
      if (!Number.isInteger(unit) || unit < 0 || unit > 255) throw new Error('invalid unit');
      if (pdu.length < 1 || pdu.length > 253) throw new Error('invalid PDU length');
      if (code < 1 || code > 127) throw new Error('invalid function code');
      if (this.#waiting.size >= this.#options.maxOutstanding) throw new Error('too many outstanding requests');
      let id = this.#nextId;
      while (this.#waiting.has(id)) id = (id + 1) & 0xffff;
      const frame = new Uint8Array(7 + pdu.length);
      const view = new DataView(frame.buffer);
      view.setUint16(0, id);
      view.setUint16(4, 1 + pdu.length);
      frame[6] = unit;
      frame.set(pdu, 7);
      this.#connection.write(frame);
      this.#nextId = (id + 1) & 0xffff;
      const timer = this.#clock.setTimeout(() => {
        this.#waiting.delete(id);
        this.#buffer = new Uint8Array(0);
        reject(new Error('request timed out'));
      }, this.#options.timeoutMs);
      this.#waiting.set(id, { unit, code, timer, resolve, reject });
    });
  }

  close() { this.#shut(new Error('client is closed')); }

  #shut(error: Error) {
    if (this.#closed) return;
    this.#closed = true;
    this.#buffer = new Uint8Array(0);
    for (const waiting of this.#waiting.values()) {
      this.#clock.clearTimeout(waiting.timer);
      waiting.reject(error);
    }
    this.#waiting.clear();
    this.#connection.close();
  }

  #receive(data: Uint8Array) {
    if (this.#closed) return;
    const bytes = new Uint8Array(this.#buffer.length + data.length);
    bytes.set(this.#buffer);
    bytes.set(data, this.#buffer.length);
    const view = new DataView(bytes.buffer);
    let at = 0;
    for (;;) {
      const left = bytes.length - at;
      if (left >= 4 && view.getUint16(at + 2) !== 0) return this.#shut(new Error('invalid protocol ID'));
      if (left < 6) break;
      const length = view.getUint16(at + 4);
      if (length < 2 || length > 254) return this.#shut(new Error('invalid length'));
      if (left < 6 + length) break;
      this.#frame(view.getUint16(at), bytes[at + 6]!, bytes.slice(at + 7, at + 6 + length));
      at += 6 + length;
    }
    this.#buffer = bytes.slice(at);
  }

  #frame(id: number, unit: number, pdu: Uint8Array) {
    const waiting = this.#waiting.get(id);
    if (!waiting || waiting.unit !== unit) return;
    const failed = pdu[0] === (waiting.code | 0x80) && pdu.length === 2;
    if (!failed && pdu[0] !== waiting.code) return;
    this.#waiting.delete(id);
    this.#clock.clearTimeout(waiting.timer);
    if (failed) waiting.reject(new ModbusError(pdu[1]!));
    else waiting.resolve(pdu);
  }
}
