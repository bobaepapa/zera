import type { Clock, Connection, Timer } from '../src/io.ts';

/** Lets every promise callback that is ready run. */
export const settle = () => new Promise<void>(done => setImmediate(done));

export class FakeClock implements Clock {
  #now = 0;
  #next = 1;
  #timers = new Map<number, { at: number; callback: () => void }>();
  now() { return this.#now; }
  setTimeout(callback: () => void, ms: number): Timer {
    const id = this.#next++;
    this.#timers.set(id, { at: this.#now + Math.max(0, ms), callback });
    return { id };
  }
  clearTimeout(timer: Timer) { this.#timers.delete(timer.id); }
  /** Timers that have not fired or been cleared. */
  get pending() { return this.#timers.size; }
  /** Moves time forward, firing timers in order and settling promises after each. */
  async advance(ms: number) {
    const end = this.#now + ms;
    await settle();
    for (;;) {
      const due = [...this.#timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!due) break;
      this.#timers.delete(due[0]);
      this.#now = Math.max(this.#now, due[1].at);
      due[1].callback();
      await settle();
    }
    this.#now = end;
  }
}

export class FakeConnection implements Connection {
  written: Uint8Array[] = [];
  closed = false;
  #data: (data: Uint8Array) => void = () => {};
  #close: (error?: Error) => void = () => {};
  write(data: Uint8Array) {
    if (this.closed) throw new Error('connection is closed');
    this.written.push(data.slice());
  }
  close() { this.closed = true; }
  onData(handler: (data: Uint8Array) => void) { this.#data = handler; }
  onClose(handler: (error?: Error) => void) { this.#close = handler; }
  /** Delivers bytes from the other side. */
  receive(data: Uint8Array) { if (!this.closed) this.#data(data); }
  /** Ends the connection from the other side. */
  drop(error?: Error) { if (!this.closed) { this.closed = true; this.#close(error); } }
}
