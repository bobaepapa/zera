import type { Clock, Timer } from './io.ts';

export type Send = (values: Uint8Array[]) => Promise<void>;

export interface ValueBuffer {
  add(value: Uint8Array): boolean;
  stats(): { count: number; bytes: number; dropped: number };
  close(): Promise<void>;
}

const MAX_BYTES = 65_536;
const OVERHEAD = 16;
const MAX_BATCH = 100;
const ATTEMPT_MS = 10_000;
const FIRST_WAIT_MS = 1_000;
const MAX_WAIT_MS = 60_000;
const CLOSE_MS = 15_000;

const sizeOf = (values: Uint8Array[]) => values.reduce((sum, value) => sum + value.length + OVERHEAD, 0);

export function createBuffer(clock: Clock, send: Send): ValueBuffer {
  const held: Uint8Array[] = [];
  let bytes = 0;
  let dropped = 0;
  let sending = 0;
  let failed: Uint8Array[] | undefined;
  let wait = FIRST_WAIT_MS;
  let waitTimer: Timer | undefined;
  let attemptTimer: Timer | undefined;
  let closeTimer: Timer | undefined;
  let closing: Promise<void> | undefined;
  let resolveClose = () => {};
  let ended = false;

  const clear = (timer: Timer | undefined) => { if (timer) clock.clearTimeout(timer); };

  function finish() {
    ended = true;
    clear(attemptTimer);
    clear(waitTimer);
    clear(closeTimer);
    resolveClose();
  }

  function next() {
    if (ended || sending > 0 || waitTimer) return;
    if (held.length === 0) {
      if (closing) finish();
      return;
    }
    const batch = failed ?? held.slice(0, MAX_BATCH);
    sending = batch.length;
    let over = false;
    const settle = (ok: boolean) => {
      if (over || ended) return;
      over = true;
      clear(attemptTimer);
      attemptTimer = undefined;
      sending = 0;
      failed = ok ? undefined : batch;
      if (ok) {
        bytes -= sizeOf(held.splice(0, batch.length));
        wait = FIRST_WAIT_MS;
        next();
      } else if (closing) {
        finish();
      } else {
        waitTimer = clock.setTimeout(() => { waitTimer = undefined; next(); }, wait);
        wait = Math.min(wait * 2, MAX_WAIT_MS);
      }
    };
    attemptTimer = clock.setTimeout(() => settle(false), ATTEMPT_MS);
    try {
      send(batch).then(() => settle(true), () => settle(false));
    } catch {
      settle(false);
    }
  }

  return {
    add(value) {
      if (closing) return false;
      const size = value.length + OVERHEAD;
      if (sizeOf(held.slice(0, sending)) + size > MAX_BYTES) {
        dropped++;
        return false;
      }
      while (bytes + size > MAX_BYTES) {
        bytes -= sizeOf(held.splice(sending, 1));
        dropped++;
      }
      held.push(value.slice());
      bytes += size;
      next();
      return true;
    },
    stats: () => ({ count: held.length, bytes, dropped }),
    close() {
      if (!closing) {
        closing = new Promise<void>(resolve => { resolveClose = resolve; });
        clear(waitTimer);
        waitTimer = undefined;
        closeTimer = clock.setTimeout(finish, CLOSE_MS);
        next();
      }
      return closing;
    },
  };
}
