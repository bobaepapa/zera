import type { Clock, Timer } from './io.ts';

export interface Device { id: string; intervalMs: number }
export type Result =
  | { id: string; at: number; ok: true; value: number }
  | { id: string; at: number; ok: false };
export interface PollerOptions {
  devices: Device[];
  read: (id: string, signal: AbortSignal) => Promise<number>;
  onResult: (result: Result) => void;
  timeoutMs: number;
  maxActive: number;
  offlineAfter: number;
  offlineIntervalMs: number;
  maxOfflineActive: number;
}

interface Entry {
  device: Device;
  order: number;
  due: number;
  failures: number;
  waiting: boolean;
  timer: Timer | undefined;
  abort: AbortController | undefined;
}

export class Poller {
  #clock: Clock;
  #options: PollerOptions;
  #entries: Entry[] = [];
  #running = false;

  constructor(clock: Clock, options: PollerOptions) {
    this.#clock = clock;
    this.#options = options;
  }

  start() {
    if (this.#running) return;
    this.#running = true;
    const due = this.#clock.now();
    this.#entries = this.#options.devices.map((device, order) =>
      ({ device, order, due, failures: 0, waiting: true, timer: undefined, abort: undefined }));
    this.#fill(this.#entries);
  }

  stop() {
    if (!this.#running) return;
    this.#running = false;
    const entries = this.#entries;
    this.#entries = [];
    for (const entry of entries) if (entry.timer) this.#clock.clearTimeout(entry.timer);
    for (const entry of entries) entry.abort?.abort();
  }

  isOffline(id: string): boolean {
    const entry = this.#entries.find(entry => entry.device.id === id);
    return entry !== undefined && this.#offline(entry);
  }

  #offline(entry: Entry) { return entry.failures >= this.#options.offlineAfter; }

  /** Starts every waiting poll that the limits allow. `entries` identifies the run it belongs to. */
  #fill(entries: Entry[]) {
    while (this.#entries === entries) {
      const active = entries.filter(entry => entry.abort);
      if (active.length >= this.#options.maxActive) return;
      const offlineFull = active.filter(entry => this.#offline(entry)).length >= this.#options.maxOfflineActive;
      const next = entries
        .filter(entry => entry.waiting && !(offlineFull && this.#offline(entry)))
        .sort((a, b) => a.due - b.due || a.order - b.order)[0];
      if (!next) return;
      this.#poll(entries, next);
    }
  }

  #poll(entries: Entry[], entry: Entry) {
    const { id } = entry.device, abort = new AbortController();
    entry.waiting = false;
    entry.abort = abort;
    const end = (value?: number) => {
      if (this.#entries !== entries || entry.abort !== abort) return;
      if (entry.timer) this.#clock.clearTimeout(entry.timer);
      entry.abort = undefined;
      entry.failures = value === undefined ? entry.failures + 1 : this.#offline(entry) ? 0 : entry.failures;
      const at = this.#clock.now();
      this.#schedule(entries, entry, at);
      try {
        this.#options.onResult(value === undefined ? { id, at, ok: false } : { id, at, ok: true, value });
      } catch {
        // The receiver's failure must not stop polling.
      }
      this.#fill(entries);
    };
    entry.timer = this.#clock.setTimeout(() => {
      end();
      abort.abort();
    }, this.#options.timeoutMs);
    new Promise<number>(resolve => resolve(this.#options.read(id, abort.signal))).then(value => end(value), () => end());
  }

  #schedule(entries: Entry[], entry: Entry, now: number) {
    const interval = this.#offline(entry) ? this.#options.offlineIntervalMs : entry.device.intervalMs;
    entry.due += interval * (Math.floor((now - entry.due) / interval) + 1);
    entry.timer = this.#clock.setTimeout(() => {
      entry.timer = undefined;
      entry.waiting = true;
      this.#fill(entries);
    }, entry.due - now);
  }
}
