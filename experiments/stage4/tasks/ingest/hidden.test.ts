import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createIngest, type Store } from '../src/ingest.ts';
import { FakeClock, FakeConnection, settle } from './fakes.ts';

const limit = { timeout: 5000 };
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const puts = (from: number, to: number) => range(from, to).map(n => `PUT ${n} v${n}\n`).join('');
const values = (from: number, to: number) => range(from, to).map(n => `${n}:v${n}`);

/** Stores in memory. `gate` delays append calls, `fault` decides how an append call fails. */
class FakeStore implements Store {
  content = new Map<string, string[]>();
  gate: ((client: string) => Promise<void> | undefined) | undefined;
  fault: ((seq: number) => 'before' | 'after' | undefined) | undefined;
  lastFails = false;
  of(client: string) { return this.content.get(client) ?? []; }
  async last(client: string) {
    await settle();
    if (this.lastFails) throw new Error('store is not available');
    return Number(this.of(client).at(-1)?.split(':')[0] ?? 0);
  }
  async append(client: string, seq: number, value: string) {
    await this.gate?.(client);
    const fault = this.fault?.(seq);
    if (fault === 'before') throw new Error('not written');
    this.content.set(client, [...this.of(client), `${seq}:${value}`]);
    if (fault === 'after') throw new Error('no answer');
  }
}

function setup() {
  const clock = new FakeClock();
  const store = new FakeStore();
  const ingest = createIngest(clock, store);
  const open = (hello?: string) => {
    const connection = new FakeConnection();
    ingest.accept(connection);
    if (hello) say(connection, `HELLO ${hello}\n`);
    return connection;
  };
  return { clock, store, ingest, open };
}

const say = (connection: FakeConnection, text: string) => connection.receive(new TextEncoder().encode(text));
const answers = (connection: FakeConnection) => Buffer.concat(connection.written).toString().split('\n').slice(0, -1);
const oks = (from: number, to: number) => range(from, to).map(n => `OK ${n}`);
/** Lets a long chain of store calls finish. */
async function work() { for (let i = 0; i < 300; i++) await settle(); }

function gate() {
  let open = () => {};
  const opened = new Promise<void>(resolve => { open = resolve; });
  return { opened, open: () => open() };
}

test('stores values and answers each one', limit, async () => {
  const { store, open } = setup();
  const a = open('dev-1');
  say(a, 'PUT 1 20.5 C\nPUT 2 \nPUT 3 on\n');
  await work();
  assert.deepEqual(store.of('dev-1'), ['1:20.5 C', '2:', '3:on']);
  assert.deepEqual(answers(a).sort(), oks(1, 3));
});

test('reads lines that arrive in pieces of any size', limit, async () => {
  const { store, open } = setup();
  const a = open();
  for (const byte of new TextEncoder().encode('HELLO dev-1\nPUT 1 21 °C\nPUT 2 온도\n')) a.receive(Uint8Array.of(byte));
  await work();
  assert.deepEqual(store.of('dev-1'), ['1:21 °C', '2:온도']);
  assert.deepEqual(answers(a).sort(), oks(1, 2));
});

test('answers OK for a value that is already stored without storing it again', limit, async () => {
  const { store, open } = setup();
  const a = open('dev-1');
  say(a, puts(1, 3));
  await work();
  const b = open('dev-1');
  say(b, puts(2, 4));
  say(a, puts(1, 1));
  await work();
  assert.deepEqual(store.of('dev-1'), values(1, 4));
  assert.deepEqual(answers(b).sort(), oks(2, 4));
  assert.deepEqual(answers(a).sort(), ['OK 1', ...oks(1, 3)]);
});

test('continues after the last stored value when the program starts', limit, async () => {
  const { store, open } = setup();
  store.content.set('dev-1', values(1, 5));
  const a = open('dev-1');
  say(a, puts(4, 7));
  await work();
  assert.deepEqual(store.of('dev-1'), values(1, 7));
  assert.deepEqual(answers(a).sort(), oks(4, 7));
});

test('stores a value once when it is sent again on a new connection during a slow call', limit, async () => {
  const { store, open } = setup();
  const slow = gate();
  store.gate = () => slow.opened;
  const a = open('dev-1');
  say(a, puts(1, 3));
  await work();
  const b = open('dev-1');
  say(b, puts(1, 4));
  await work();
  slow.open();
  await work();
  assert.deepEqual(store.of('dev-1'), values(1, 4));
  assert.deepEqual(answers(b).sort(), oks(1, 4));
  assert.deepEqual(answers(a).sort(), oks(1, 3));
});

test('leaves no gap when storing a value fails', limit, async () => {
  const { store, open } = setup();
  let failures = 1;
  store.fault = seq => seq === 2 && failures-- > 0 ? 'before' : undefined;
  const a = open('dev-1');
  say(a, puts(1, 4));
  await work();
  assert.deepEqual(store.of('dev-1'), values(1, 1));
  assert.deepEqual(answers(a).sort(), ['FAIL 2', 'FAIL 3', 'FAIL 4', 'OK 1']);
  say(a, puts(2, 4));
  await work();
  assert.deepEqual(store.of('dev-1'), values(1, 4));
  assert.deepEqual(answers(a).slice(4).sort(), oks(2, 4));
});

test('stores a value once when the store reports a failure after storing it', limit, async () => {
  const { store, open } = setup();
  const slow = gate();
  store.gate = () => slow.opened;
  let failures = 1;
  store.fault = seq => seq === 2 && failures-- > 0 ? 'after' : undefined;
  const a = open('dev-1'), b = open('dev-1');
  say(a, puts(1, 2));
  say(b, puts(1, 2));
  await work();
  slow.open();
  await work();
  assert.deepEqual(store.of('dev-1'), values(1, 2));
  assert.deepEqual([answers(a).length, answers(b).length], [2, 2]);
  say(b, puts(2, 3));
  await work();
  assert.deepEqual(store.of('dev-1'), values(1, 3));
  assert.deepEqual(answers(b).slice(2).sort(), oks(2, 3));
});

test('works again after the last number could not be read', limit, async () => {
  const { store, open } = setup();
  store.content.set('dev-1', values(1, 2));
  store.lastFails = true;
  const a = open('dev-1');
  say(a, puts(3, 3));
  await work();
  assert.deepEqual(answers(a), ['FAIL 3']);
  store.lastFails = false;
  say(a, puts(3, 3));
  await work();
  assert.deepEqual(answers(a), ['FAIL 3', 'OK 3']);
  assert.deepEqual(store.of('dev-1'), values(1, 3));
});

test('does not store a value that is too far ahead', limit, async () => {
  const { store, open } = setup();
  const a = open('dev-1');
  say(a, 'PUT 1 v1\nPUT 3 v3\nPUT 2 v2\n');
  await work();
  assert.deepEqual(store.of('dev-1'), values(1, 2));
  assert.deepEqual(answers(a).sort(), ['FAIL 3', 'OK 1', 'OK 2']);
});

test('refuses more than 64 unanswered values of a client immediately', limit, async () => {
  const { store, open } = setup();
  const slow = gate();
  store.gate = () => slow.opened;
  const a = open('dev-1');
  const b = open('dev-1');
  say(a, puts(1, 40));
  say(b, puts(41, 70));
  await work();
  assert.deepEqual(answers(a), []);
  assert.deepEqual(answers(b).sort(), range(65, 70).map(n => `FAIL ${n}`));
  slow.open();
  await work();
  assert.deepEqual(store.of('dev-1'), values(1, 64));
  say(b, puts(65, 70));
  await work();
  assert.deepEqual(store.of('dev-1'), values(1, 70));
});

test('a slow call for one client does not delay another', limit, async () => {
  const { store, open } = setup();
  const slow = gate();
  store.gate = client => client === 'slow' ? slow.opened : undefined;
  const a = open('slow');
  const b = open('fast');
  say(a, puts(1, 2));
  say(b, puts(1, 2));
  await work();
  assert.deepEqual(answers(a), []);
  assert.deepEqual(answers(b).sort(), oks(1, 2));
  slow.open();
  await work();
  assert.deepEqual(answers(a).sort(), oks(1, 2));
});

test('closes a connection after a line that is not in the format', limit, async () => {
  for (const line of ['PUT 1 v1', 'HELLO', 'HELLO a b', `HELLO ${'x'.repeat(33)}`]) {
    const { store, open } = setup();
    const a = open();
    say(a, `${line}\nHELLO dev-1\nPUT 1 v1\n`);
    await work();
    assert.equal(a.closed, true, line);
    assert.deepEqual(store.of('dev-1'), [], line);
  }
  for (const line of ['HELLO dev-1', 'PUT 0 v', 'PUT 02 v', 'PUT x v', 'GET 1', '']) {
    const { clock, store, open } = setup();
    const a = open('dev-1');
    say(a, `PUT 1 v1\n${line}\nPUT 2 v2\n`);
    await work();
    assert.equal(a.closed, true, line);
    assert.deepEqual(store.of('dev-1'), values(1, 1), line);
    assert.equal(clock.pending, 0);
  }
});

test('closes a connection when a line is longer than 1,024 bytes', limit, async () => {
  const { store, open } = setup();
  const a = open('dev-1');
  const longest = 'é'.repeat(509);
  say(a, `PUT 1 ${longest}\n`);
  await work();
  assert.deepEqual(answers(a), ['OK 1']);
  assert.deepEqual(store.of('dev-1'), [`1:${longest}`]);
  say(a, 'PUT 2 ');
  for (let i = 0; i < 11; i++) say(a, 'x'.repeat(100));
  await settle();
  assert.equal(a.closed, true);
  const b = open('dev-1');
  say(b, `PUT 2 ${'é'.repeat(510)}\n`);
  await work();
  assert.equal(b.closed, true);
  assert.equal(store.of('dev-1').length, 1);
});

test('closes a connection without a complete line for 60 s', limit, async () => {
  const { clock, open } = setup();
  const silent = open();
  const partial = open('dev-1');
  const active = open('dev-2');
  for (const n of range(1, 5)) {
    await clock.advance(11_000);
    say(partial, n === 1 ? 'PUT 1 ' : 'x');
    say(active, `PUT ${n} v\n`);
  }
  assert.deepEqual([silent.closed, partial.closed, active.closed], [false, false, false]);
  await clock.advance(6_000);
  assert.deepEqual([silent.closed, partial.closed, active.closed], [true, true, false]);
  await clock.advance(60_000);
  assert.equal(active.closed, true);
  assert.equal(clock.pending, 0);
});

test('stores the values of a connection that has ended', limit, async () => {
  const { clock, store, open } = setup();
  const slow = gate();
  store.gate = () => slow.opened;
  const a = open('dev-1');
  say(a, puts(1, 3));
  await work();
  a.drop(new Error('reset'));
  await settle();
  assert.equal(clock.pending, 0);
  slow.open();
  await work();
  assert.deepEqual(store.of('dev-1'), values(1, 3));
  const b = open('dev-1');
  say(b, puts(3, 4));
  await work();
  assert.deepEqual(answers(b).sort(), oks(3, 4));
  assert.deepEqual(store.of('dev-1'), values(1, 4));
});
