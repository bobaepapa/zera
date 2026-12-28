import type { Clock, Connection, Timer } from './io.ts';

export class ModbusError extends Error {
  readonly code: number;
  constructor(code: number) {
    super(`Modbus exception ${code}`);
    this.name = 'ModbusError';
    this.code = code;
  }
}

export interface MasterOptions {
  gapMs: number; timeoutMs: number; quietMs: number;
  retries: number; callTimeoutMs: number; maxCalls: number;
}

interface Call {
  frame: Uint8Array;
  accept: (response: Uint8Array) => boolean;
  reject: (error: Error) => void;
  failures: number;
  timer: Timer;
}

const MAX_FRAME = 256;

function crc(bytes: Uint8Array): number {
  let value = 0xffff;
  for (const byte of bytes) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >> 1) ^ 0xa001 : value >> 1;
  }
  return value;
}

const within = (value: number, min: number, max: number) => Number.isInteger(value) && value >= min && value <= max;

export class RtuMaster {
  #clock: Clock;
  #connection: Connection;
  #options: MasterOptions;
  #calls: Call[] = [];
  #attempt: Timer | undefined;
  #gap: Timer | undefined;
  #quiet: Timer | undefined;
  #received: number[] = [];
  #closed = false;

  constructor(clock: Clock, connection: Connection, options: MasterOptions) {
    this.#clock = clock;
    this.#connection = connection;
    this.#options = options;
    connection.onData(data => this.#receive(data));
    connection.onClose(error => this.#shut(error ?? new Error('connection ended')));
  }

  readHolding(unit: number, address: number, count: number): Promise<number[]> {
    const valid = within(address, 0, 0xffff) && within(count, 1, 125) && address + count <= 0x10000;
    return this.#call(valid, unit, 3, address, count, response => {
      if (response.length !== 5 + 2 * count || response[2] !== 2 * count) return undefined;
      return Array.from({ length: count }, (_, i) => response[3 + 2 * i]! * 256 + response[4 + 2 * i]!);
    });
  }

  async writeSingle(unit: number, address: number, value: number): Promise<void> {
    const valid = within(address, 0, 0xffff) && within(value, 0, 0xffff);
    await this.#call(valid, unit, 6, address, value, (response, request) =>
      response.length === request.length && response.every((byte, i) => byte === request[i]) ? true : undefined);
  }

  close() { this.#shut(new Error('master is closed')); }

  #call<T>(valid: boolean, unit: number, code: number, first: number, second: number,
    parse: (response: Uint8Array, request: Uint8Array) => T | undefined): Promise<T> {
    return new Promise((resolve, reject) => {
      if (this.#closed) throw new Error('master is closed');
      if (!valid || !within(unit, 1, 247)) throw new Error('invalid argument');
      if (this.#calls.length >= this.#options.maxCalls) throw new Error('too many calls');
      const body = Uint8Array.of(unit, code, first >> 8, first & 255, second >> 8, second & 255);
      const sum = crc(body);
      const frame = Uint8Array.of(...body, sum & 255, sum >> 8);
      const accept = (response: Uint8Array) => {
        if (response[0] !== unit) return false;
        if (response[1] === (code | 0x80) && response.length === 5) {
          reject(new ModbusError(response[2]!));
          return true;
        }
        const value = response[1] === code ? parse(response, frame) : undefined;
        if (value === undefined) return false;
        resolve(value);
        return true;
      };
      const timer = this.#clock.setTimeout(() => this.#expire(call), this.#options.callTimeoutMs);
      const call: Call = { frame, accept, reject, failures: 0, timer };
      this.#calls.push(call);
      this.#next();
    });
  }

  #next() {
    const call = this.#calls[0];
    if (!call || this.#closed || this.#attempt || this.#quiet) return;
    this.#received = [];
    try {
      this.#connection.write(call.frame);
    } catch (error) {
      this.#shut(error instanceof Error ? error : new Error(String(error)));
      return;
    }
    this.#attempt = this.#clock.setTimeout(() => {
      call.failures++;
      if (call.failures > this.#options.retries) this.#remove(call, new Error('no valid response'));
      this.#endAttempt();
      this.#waitForQuiet();
    }, this.#options.timeoutMs);
  }

  #expire(call: Call) {
    const attempting = this.#attempt !== undefined && this.#calls[0] === call;
    this.#remove(call, new Error('call timed out'));
    if (attempting) {
      this.#endAttempt();
      this.#waitForQuiet();
    }
  }

  #remove(call: Call, error?: Error) {
    this.#clock.clearTimeout(call.timer);
    this.#calls.splice(this.#calls.indexOf(call), 1);
    if (error) call.reject(error);
  }

  #endAttempt() {
    if (this.#attempt) this.#clock.clearTimeout(this.#attempt);
    if (this.#gap) this.#clock.clearTimeout(this.#gap);
    this.#attempt = this.#gap = undefined;
    this.#received = [];
  }

  #waitForQuiet() {
    if (this.#quiet) this.#clock.clearTimeout(this.#quiet);
    this.#quiet = this.#clock.setTimeout(() => {
      this.#quiet = undefined;
      this.#next();
    }, this.#options.quietMs);
  }

  #receive(data: Uint8Array) {
    if (this.#closed || data.length === 0) return;
    if (this.#quiet) return this.#waitForQuiet();
    if (!this.#attempt) return;
    // One byte over the maximum marks the frame as too long.
    for (const byte of data) if (this.#received.length <= MAX_FRAME) this.#received.push(byte);
    if (this.#gap) this.#clock.clearTimeout(this.#gap);
    this.#gap = this.#clock.setTimeout(() => this.#complete(), this.#options.gapMs);
  }

  #complete() {
    this.#gap = undefined;
    const frame = Uint8Array.from(this.#received), call = this.#calls[0];
    this.#received = [];
    if (!call || frame.length < 5 || frame.length > MAX_FRAME) return;
    const sum = crc(frame.subarray(0, -2));
    if (frame.at(-2) !== (sum & 255) || frame.at(-1) !== sum >> 8) {
      this.#remove(call, new Error('damaged response'));
      this.#endAttempt();
      this.#waitForQuiet();
      return;
    }
    if (!call.accept(frame)) return;
    this.#remove(call);
    this.#endAttempt();
    this.#next();
  }

  #shut(error: Error) {
    if (this.#closed) return;
    this.#closed = true;
    this.#endAttempt();
    if (this.#quiet) this.#clock.clearTimeout(this.#quiet);
    this.#quiet = undefined;
    for (const call of [...this.#calls]) this.#remove(call, error);
    this.#connection.close();
  }
}
