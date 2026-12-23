import type { Clock, Connection, Timer } from './io.ts';

export interface Store {
  /** The number of the last value stored for this client, or 0. */
  last(client: string): Promise<number>;
  /** Adds a value. It does not look for duplicates. If it rejects, the value may or may not have been stored. */
  append(client: string, seq: number, value: string): Promise<void>;
}

export interface Ingest {
  accept(connection: Connection): void;
}

const MAX_LINE = 1_024;
const MAX_WAITING = 64;
const IDLE_MS = 60_000;

type Put = { seq: number; value: string; answer: (line: string) => void };
type Client = { name: string; last: number | undefined; puts: Put[] };

export function createIngest(clock: Clock, store: Store): Ingest {
  // Holds only clients with unanswered lines, so its size does not grow with every name ever seen.
  const clients = new Map<string, Client>();

  function put(name: string, item: Put) {
    let client = clients.get(name);
    if (!client) {
      client = { name, last: undefined, puts: [] };
      clients.set(name, client);
    }
    if (client.puts.length >= MAX_WAITING) return item.answer(`FAIL ${item.seq}`);
    client.puts.push(item);
    if (client.puts.length === 1) void work(client);
  }

  async function work(client: Client) {
    for (let item = client.puts[0]; item; item = client.puts[0]) {
      let stored = false;
      try {
        stored = await save(client, item);
      } catch {
        client.last = undefined;
      }
      client.puts.shift();
      item.answer(`${stored ? 'OK' : 'FAIL'} ${item.seq}`);
    }
    clients.delete(client.name);
  }

  async function save(client: Client, { seq, value }: Put) {
    client.last ??= await store.last(client.name);
    if (seq <= client.last) return true;
    if (seq !== client.last + 1) return false;
    await store.append(client.name, seq, value);
    client.last = seq;
    return true;
  }

  return {
    accept(connection) {
      let name: string | undefined;
      let partial = new Uint8Array(0);
      let ended = false;
      let idle: Timer;

      const end = () => {
        ended = true;
        clock.clearTimeout(idle);
        partial = new Uint8Array(0);
        connection.close();
      };
      const watch = () => { idle = clock.setTimeout(end, IDLE_MS); };
      const answer = (line: string) => {
        if (ended) return;
        try {
          connection.write(new TextEncoder().encode(`${line}\n`));
        } catch {
          end();
        }
      };

      function read(line: string) {
        if (name === undefined) {
          name = /^HELLO ([A-Za-z0-9_-]{1,32})$/.exec(line)?.[1];
          return name !== undefined;
        }
        const match = /^PUT ([1-9][0-9]{0,11}) (.*)$/s.exec(line);
        if (!match) return false;
        put(name, { seq: Number(match[1]), value: match[2]!, answer });
        return true;
      }

      watch();
      connection.onClose(end);
      connection.onData(data => {
        if (ended) return;
        clock.clearTimeout(idle);
        watch();
        const all = new Uint8Array(partial.length + data.length);
        all.set(partial);
        all.set(data, partial.length);
        let start = 0;
        for (let stop = all.indexOf(10); stop >= 0; stop = all.indexOf(10, start)) {
          if (stop - start > MAX_LINE || !read(new TextDecoder().decode(all.subarray(start, stop)))) return end();
          if (ended) return;
          start = stop + 1;
          clock.clearTimeout(idle);
          watch();
        }
        partial = all.slice(start);
        if (partial.length > MAX_LINE) end();
      });
    },
  };
}
