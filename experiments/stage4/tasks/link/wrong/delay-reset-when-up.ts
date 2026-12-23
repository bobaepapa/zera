import type { Clock, Connect, Connection, Timer } from './io.ts';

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
  #clock: Clock;
  #connect: Connect;
  #options: LinkOptions;
  #running = false;
  #attempt: object | undefined;
  #connection: Connection | undefined;
  #upSince = 0;
  #delay = 0;
  #queue: Uint8Array[] = [];
  /** Connect limit, wait before the next attempt or idle limit: only one applies at a time. */
  #timer: Timer | undefined;

  constructor(clock: Clock, connect: Connect, options: LinkOptions) {
    this.#clock = clock;
    this.#connect = connect;
    this.#options = options;
  }

  get up(): boolean { return this.#connection !== undefined; }

  start() {
    if (this.#running) return;
    this.#running = true;
    this.#delay = this.#options.minDelayMs;
    this.#open();
  }

  stop() {
    if (!this.#running) return;
    const connection = this.#connection;
    this.#running = false;
    this.#attempt = undefined;
    this.#connection = undefined;
    this.#queue = [];
    this.#setTimer();
    if (connection) {
      connection.close();
      this.#options.onState(false);
    }
  }

  send(message: Uint8Array) {
    if (!this.#running) return;
    this.#flush();
    if (!this.#running) return;
    this.#queue.push(message.slice());
    this.#flush();
    while (this.#queue.length > this.#options.maxQueued) this.#queue.shift();
  }

  #setTimer(callback?: () => void, ms = 0) {
    if (this.#timer) this.#clock.clearTimeout(this.#timer);
    this.#timer = callback && this.#clock.setTimeout(() => {
      this.#timer = undefined;
      callback();
    }, ms);
  }

  #open() {
    const attempt = this.#attempt = {};
    const fail = () => {
      if (this.#attempt !== attempt) return;
      this.#attempt = undefined;
      this.#retry();
    };
    this.#setTimer(fail, this.#options.connectTimeoutMs);
    new Promise<Connection>(resolve => resolve(this.#connect())).then(connection => {
      if (this.#attempt !== attempt) return connection.close();
      this.#attempt = undefined;
      this.#opened(connection);
    }, fail);
  }

  #retry() {
    this.#setTimer(() => this.#open(), this.#delay);
    this.#delay = Math.min(this.#delay * 2, this.#options.maxDelayMs);
  }

  #opened(connection: Connection) {
    this.#connection = connection;
    this.#upSince = this.#clock.now();
    this.#delay = this.#options.minDelayMs;
    connection.onClose(() => this.#lost(connection));
    connection.onData(data => {
      if (this.#connection !== connection) return;
      this.#watch(connection);
      this.#options.onData(data);
    });
    this.#watch(connection);
    this.#options.onState(true);
    this.#flush();
  }

  #watch(connection: Connection) { this.#setTimer(() => this.#lost(connection), this.#options.idleMs); }

  #lost(connection: Connection) {
    if (this.#connection !== connection) return;
    this.#connection = undefined;
    connection.close();
    if (this.#clock.now() - this.#upSince >= this.#options.stableMs) this.#delay = this.#options.minDelayMs;
    this.#retry();
    this.#options.onState(false);
  }

  #flush() {
    while (this.#connection && this.#queue.length > 0) {
      const connection = this.#connection;
      try {
        connection.write(this.#queue[0]!);
      } catch {
        this.#lost(connection);
        return;
      }
      this.#queue.shift();
    }
  }
}
