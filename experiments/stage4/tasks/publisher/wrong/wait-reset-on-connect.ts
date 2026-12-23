import type { Clock, Connect, Connection, Timer } from './io.ts';

export interface Publisher {
  publish(payload: Uint8Array): Promise<void>;
  close(): void;
}

const MAX_KEPT = 1_000;
const MAX_IN_FLIGHT = 16;
const MAX_ID = 65_535;
const CONNECT_MS = 10_000;
const ACK_MS = 20_000;
const FIRST_WAIT_MS = 1_000;
const MAX_WAIT_MS = 30_000;

type Message = { payload: Uint8Array; sentAt: number; resolve: () => void; reject: (error: Error) => void };

function encode(id: number, payload: Uint8Array) {
  const frame = new Uint8Array(5 + payload.length);
  const view = new DataView(frame.buffer);
  view.setUint8(0, 1);
  view.setUint16(1, id);
  view.setUint16(3, payload.length);
  frame.set(payload, 5);
  return frame;
}

export function createPublisher(clock: Clock, connect: Connect): Publisher {
  const queue: Message[] = [];
  // Insertion order is sending order, on the first connection and when sent again.
  const inFlight = new Map<number, Message>();
  let connection: Connection | undefined;
  let lastId = 0;
  let wait = FIRST_WAIT_MS;
  let closed = false;
  let connectTimer: Timer | undefined;
  let ackTimer: Timer | undefined;

  const clear = (timer: Timer | undefined) => { if (timer) clock.clearTimeout(timer); };

  function open() {
    let over = false;
    const fail = () => {
      if (over || closed) return;
      over = true;
      clear(connectTimer);
      retry();
    };
    connectTimer = clock.setTimeout(fail, CONNECT_MS);
    connect().then(opened => {
      if (over || closed) return opened.close();
      over = true;
      clear(connectTimer);
      use(opened);
    }, fail);
  }

  function retry() {
    connectTimer = clock.setTimeout(open, wait);
    wait = Math.min(wait * 2, MAX_WAIT_MS);
  }

  function lose(lost: Connection) {
    if (connection !== lost) return;
    connection = undefined;
    clear(ackTimer);
    lost.close();
    retry();
  }

  function use(opened: Connection) {
    connection = opened;
    wait = FIRST_WAIT_MS;
    let partial: number[] = [];
    opened.onClose(() => lose(opened));
    opened.onData(data => {
      for (const byte of data) {
        if (connection !== opened) return;
        partial.push(byte);
        if (partial[0] !== 2) return lose(opened);
        if (partial.length === 3) {
          const id = partial[1]! * 256 + partial[2]!;
          partial = [];
          acknowledge(id);
        }
      }
    });
    for (const [id, message] of inFlight) if (!transmit(opened, id, message)) return;
    send();
    watch();
  }

  function transmit(target: Connection, id: number, message: Message) {
    message.sentAt = clock.now();
    try {
      target.write(encode(id, message.payload));
    } catch {
      lose(target);
    }
    return connection === target;
  }

  function send() {
    while (connection && inFlight.size < MAX_IN_FLIGHT && queue.length > 0) {
      const message = queue.shift()!;
      do lastId = lastId === MAX_ID ? 1 : lastId + 1; while (inFlight.has(lastId));
      inFlight.set(lastId, message);
      transmit(connection, lastId, message);
    }
  }

  function watch() {
    clear(ackTimer);
    ackTimer = undefined;
    const current = connection;
    const [oldest] = inFlight.values();
    if (!current || !oldest) return;
    ackTimer = clock.setTimeout(() => lose(current), oldest.sentAt + ACK_MS - clock.now());
  }

  function acknowledge(id: number) {
    const message = inFlight.get(id);
    if (!message) return;
    inFlight.delete(id);
    wait = FIRST_WAIT_MS;
    message.resolve();
    send();
    watch();
  }

  open();

  return {
    publish(payload) {
      if (closed) return Promise.reject(new Error('publisher is closed'));
      if (payload.length > 65_535) return Promise.reject(new Error('payload is too long'));
      if (queue.length + inFlight.size >= MAX_KEPT) return Promise.reject(new Error('too many messages are waiting'));
      return new Promise<void>((resolve, reject) => {
        queue.push({ payload: payload.slice(), sentAt: 0, resolve, reject });
        send();
        if (!ackTimer) watch();
      });
    },
    close() {
      if (closed) return;
      closed = true;
      clear(connectTimer);
      clear(ackTimer);
      connection?.close();
      connection = undefined;
      const error = new Error('publisher is closed');
      for (const message of [...inFlight.values(), ...queue]) message.reject(error);
      inFlight.clear();
      queue.length = 0;
    },
  };
}
