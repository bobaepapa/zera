import type { Clock, Connection, Timer } from './io.ts';

export type Handler = (text: string, signal: AbortSignal) => Promise<string>;

export interface Service {
  accept(connection: Connection): void;
  stop(): Promise<number>;
}

const MAX_RUNNING = 8;
const MAX_WAITING = 100;
const MAX_LINE = 4_096;
const STOP_MS = 10_000;

type Client = { connection: Connection; open: boolean; partial: Uint8Array; requests: Set<Request> };
type Request = { client: Client; id: string; text: string; abort: AbortController };

export function createService(clock: Clock, handler: Handler): Service {
  const clients = new Set<Client>();
  const running = new Set<Request>();
  let waiting: Request[] = [];
  let stopped: Promise<number> | undefined;
  let resolveStop: ((cut: number) => void) | undefined;
  let stopTimer: Timer | undefined;

  function end(client: Client) {
    if (!client.open) return;
    client.open = false;
    clients.delete(client);
    client.partial = new Uint8Array(0);
    client.connection.close();
    waiting = waiting.filter(request => request.client !== client);
    const requests = [...client.requests];
    client.requests.clear();
    for (const request of requests) request.abort.abort();
    check();
  }

  function answer(client: Client, line: string) {
    if (!client.open) return;
    try {
      client.connection.write(new TextEncoder().encode(`${line}\n`));
    } catch {
      end(client);
    }
  }

  function finish(cut: number) {
    if (!resolveStop) return;
    if (stopTimer) clock.clearTimeout(stopTimer);
    resolveStop(cut);
    resolveStop = undefined;
  }

  function check() {
    if (!stopped) return;
    for (const client of clients) if (client.requests.size === 0) return end(client);
    if (clients.size === 0 && running.size === 0) finish(0);
  }

  function cutOff() {
    const left = new Set([...running, ...waiting]);
    waiting = [];
    // Resolves first, because closing the last connection would otherwise count as a normal end.
    finish(left.size);
    for (const { client, id } of left) answer(client, `${id} stopping`);
    for (const client of [...clients]) end(client);
  }

  function startNext() {
    while (running.size < MAX_RUNNING) {
      const request = waiting.shift();
      if (!request) return;
      running.add(request);
      void run(request);
    }
  }

  async function run(request: Request) {
    const { client, id, text, abort } = request;
    let line: string;
    try {
      line = `${id} ok ${await handler(text, abort.signal)}`;
    } catch {
      line = `${id} error`;
    }
    running.delete(request);
    if (client.requests.delete(request)) answer(client, line);
    startNext();
    check();
  }

  function receive(client: Client, line: Uint8Array) {
    const match = /^([0-9]{1,9}) (.*)$/s.exec(new TextDecoder().decode(line));
    if (line.length > MAX_LINE || !match) return end(client);
    const id = match[1]!;
    if (stopped) return answer(client, `${id} stopping`);
    if (running.size >= MAX_RUNNING && waiting.length >= MAX_WAITING) return answer(client, `${id} busy`);
    const request = { client, id, text: match[2]!, abort: new AbortController() };
    client.requests.add(request);
    waiting.push(request);
    startNext();
  }

  return {
    accept(connection) {
      if (stopped) return connection.close();
      const client: Client = { connection, open: true, partial: new Uint8Array(0), requests: new Set() };
      clients.add(client);
      connection.onClose(() => end(client));
      connection.onData(data => {
        if (!client.open) return;
        const all = new Uint8Array(client.partial.length + data.length);
        all.set(client.partial);
        all.set(data, client.partial.length);
        let start = 0;
        for (let stop = all.indexOf(10); stop >= 0; stop = all.indexOf(10, start)) {
          receive(client, all.subarray(start, stop));
          if (!client.open) return;
          start = stop + 1;
        }
        client.partial = all.slice(start);
        if (client.partial.length > MAX_LINE) end(client);
      });
    },
    stop() {
      if (!stopped) {
        stopped = new Promise<number>(resolve => { resolveStop = resolve; });
        stopTimer = clock.setTimeout(cutOff, STOP_MS);
        const refused = waiting;
        waiting = [];
        for (const request of refused) {
          request.client.requests.delete(request);
          answer(request.client, `${request.id} stopping`);
        }
        check();
      }
      return stopped;
    },
  };
}
