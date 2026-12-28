import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Connection } from '../src/io.ts';
import { Link, type LinkOptions } from '../src/link.ts';
import { FakeClock, FakeConnection, settle } from './fakes.ts';

const limit = { timeout: 5000 };
const message = (...values: number[]) => Uint8Array.from(values);
const sent = (connection: FakeConnection) => connection.written.map(data => [...data]);

/** Accepts a number of writes, then throws although it looks open. */
class FailingConnection extends FakeConnection {
  #left: number;
  constructor(writes: number) { super(); this.#left = writes; }
  override write(data: Uint8Array) {
    if (this.#left-- <= 0) throw new Error('write failed');
    super.write(data);
  }
}

function setup(options: Partial<LinkOptions> = {}) {
  const clock = new FakeClock(), states: boolean[] = [], received: number[][] = [];
  const attempts: { at: number; resolve: (connection: Connection) => void; reject: (error: Error) => void }[] = [];
  /** What the next attempts do; without an entry an attempt stays unsettled. */
  const plan: (FakeConnection | 'fail' | 'throw')[] = [];
  const link = new Link(clock, () => {
    const { promise, resolve, reject } = Promise.withResolvers<Connection>();
    attempts.push({ at: clock.now(), resolve, reject });
    const next = plan.shift();
    if (next === 'throw') throw new Error('connect threw');
    if (next === 'fail') reject(new Error('refused'));
    else if (next) resolve(next);
    return promise;
  }, {
    connectTimeoutMs: 500, minDelayMs: 100, maxDelayMs: 1000, stableMs: 5000, idleMs: 60_000, maxQueued: 3,
    onData: data => { received.push([...data]); }, onState: up => { states.push(up); }, ...options,
  });
  const times = () => attempts.map(attempt => attempt.at);
  return { clock, link, plan, attempts, times, states, received };
}

test('connects, reports the state and passes data on', limit, async () => {
  const { clock, link, plan, times, states, received } = setup();
  const connection = new FakeConnection();
  plan.push(connection);
  assert.equal(link.up, false);
  link.start();
  await clock.advance(10);
  assert.deepEqual([link.up, times(), states], [true, [0], [true]]);
  connection.receive(message(1, 2));
  link.send(message(3, 4));
  assert.deepEqual(received, [[1, 2]]);
  assert.deepEqual(sent(connection), [[3, 4]]);
});

test('waits longer after each failed attempt, up to the maximum', limit, async () => {
  const { clock, link, plan, times, states } = setup();
  plan.push('fail', 'throw', 'fail', 'fail', 'fail', 'fail', 'fail');
  assert.doesNotThrow(() => link.start());
  await clock.advance(3600);
  assert.deepEqual(times(), [0, 100, 300, 700, 1500, 2500, 3500]);
  assert.deepEqual(states, []);
});

test('gives up an attempt that does not settle and closes its late connection', limit, async () => {
  const { clock, link, attempts, times, states } = setup();
  link.start();
  await clock.advance(650);
  assert.deepEqual(times(), [0, 600]);
  const late = new FakeConnection(), current = new FakeConnection();
  attempts[0]!.resolve(late);
  await settle();
  assert.deepEqual([late.closed, link.up, states], [true, false, []]);
  attempts[1]!.resolve(current);
  await settle();
  assert.deepEqual([current.closed, link.up, states], [false, true, [true]]);
  await clock.advance(1000);
  assert.deepEqual(times(), [0, 600]);
});

test('a late failure of an abandoned attempt changes nothing', limit, async () => {
  const { clock, link, attempts, times } = setup();
  link.start();
  await clock.advance(650);
  attempts[0]!.reject(new Error('late'));
  await clock.advance(400);
  assert.deepEqual(times(), [0, 600]);
  await clock.advance(300);
  assert.deepEqual(times(), [0, 600, 1300]);
});

test('waits keep growing while connections are lost early', limit, async () => {
  const { clock, link, plan, attempts, times } = setup();
  const connections = Array.from({ length: 4 }, () => new FakeConnection()), waits: number[] = [];
  plan.push(...connections);
  link.start();
  let lostAt = 0;
  for (const [i, connection] of connections.entries()) {
    while (attempts.length <= i) await clock.advance(10);
    if (i > 0) waits.push(times()[i]! - lostAt);
    await clock.advance(10);
    lostAt = clock.now();
    connection.drop();
  }
  assert.deepEqual(waits, [100, 200, 400]);
});

test('waits begin at the minimum again after a stable connection', limit, async () => {
  const { clock, link, plan, times } = setup();
  const connection = new FakeConnection();
  plan.push('fail', 'fail', 'fail', connection);
  link.start();
  await clock.advance(700);
  assert.equal(link.up, true);
  await clock.advance(6000);
  connection.drop();
  await clock.advance(350);
  assert.deepEqual(times().slice(4), [6800]);
  await clock.advance(1000);
  assert.deepEqual(times().slice(4), [6800, 7500]);
});

test('a connection without data is closed and replaced', limit, async () => {
  const { clock, link, plan, states } = setup({ idleMs: 1000 });
  const first = new FakeConnection(), second = new FakeConnection();
  plan.push(first, second);
  link.start();
  for (let i = 0; i < 5; i++) {
    await clock.advance(800);
    first.receive(message(i));
  }
  assert.deepEqual([first.closed, states], [false, [true]]);
  await clock.advance(900);
  assert.equal(first.closed, false);
  link.send(message(9));
  await clock.advance(250);
  assert.deepEqual([first.closed, link.up, states], [true, true, [true, false, true]]);
  await clock.advance(1050);
  assert.deepEqual([second.closed, states], [true, [true, false, true, false]]);
});

test('recovers when the connection ended before the link could see it', limit, async () => {
  const { clock, link, plan } = setup({ idleMs: 1000 });
  const dead = new FakeConnection(), next = new FakeConnection();
  dead.drop();
  plan.push(dead, next);
  link.start();
  await clock.advance(1200);
  link.send(message(1));
  assert.equal(link.up, true);
  assert.deepEqual(sent(next), [[1]]);
});

test('queued messages are written in order when the link comes up', limit, async () => {
  const { clock, link, plan, states } = setup({
    maxQueued: 4,
    onState: up => { states.push(up); if (up) link.send(message(3)); },
  });
  const connection = new FakeConnection();
  plan.push('fail', connection);
  link.start();
  link.send(message(1));
  await clock.advance(50);
  link.send(message(2));
  await clock.advance(100);
  link.send(message(4));
  assert.deepEqual(sent(connection), [[1], [2], [3], [4]]);
});

test('a full queue drops the oldest message', limit, async () => {
  const { clock, link, plan } = setup();
  const connection = new FakeConnection();
  plan.push('fail', connection);
  link.start();
  for (let i = 1; i <= 5; i++) link.send(message(i));
  await clock.advance(200);
  assert.deepEqual(sent(connection), [[3], [4], [5]]);
});

test('a message whose write throws goes first on the next connection', limit, async () => {
  const { clock, link, plan, states } = setup();
  const first = new FailingConnection(1), second = new FailingConnection(1), third = new FakeConnection();
  plan.push(first, second, third);
  link.start();
  await clock.advance(10);
  link.send(message(1));
  assert.doesNotThrow(() => link.send(message(2)));
  assert.deepEqual([link.up, first.closed], [false, true]);
  link.send(message(3));
  link.send(message(4));
  await clock.advance(1000);
  assert.deepEqual([sent(first), sent(second), sent(third)], [[[1]], [[2]], [[3], [4]]]);
  assert.equal(second.closed, true);
  assert.deepEqual(states, [true, false, true, false, true]);
});

test('a queued message does not change with the array of the caller', limit, async () => {
  const { clock, link, plan } = setup();
  const connection = new FakeConnection(), data = message(1, 1);
  plan.push('fail', connection);
  link.start();
  link.send(data);
  data.fill(9);
  await clock.advance(200);
  assert.deepEqual(sent(connection), [[1, 1]]);
});

test('nothing happens after stop, in any phase', limit, async () => {
  for (const phase of ['connecting', 'waiting', 'up'] as const) {
    const { clock, link, plan, attempts, states } = setup();
    const connection = new FakeConnection();
    if (phase === 'waiting') plan.push('fail');
    if (phase === 'up') plan.push(connection);
    link.start();
    await clock.advance(10);
    link.send(message(1));
    link.stop();
    assert.deepEqual([link.up, clock.pending], [false, 0], phase);
    assert.deepEqual(states, phase === 'up' ? [true, false] : [], phase);
    link.send(message(2));
    if (phase === 'connecting') attempts[0]!.resolve(connection);
    await clock.advance(10_000);
    assert.equal(connection.closed, phase !== 'waiting', phase);
    assert.equal(attempts.length, 1, phase);
    assert.deepEqual(states, phase === 'up' ? [true, false] : [], phase);
    assert.equal(clock.pending, 0, phase);
  }
});

test('stop works from onState', limit, async () => {
  for (const when of [true, false]) {
    const { clock, link, plan, attempts } = setup({ onState: up => { if (up === when) link.stop(); } });
    const connection = new FakeConnection();
    plan.push(connection);
    link.start();
    await clock.advance(10);
    connection.drop();
    await clock.advance(10_000);
    assert.deepEqual([link.up, connection.closed, attempts.length, clock.pending], [false, true, 1, 0]);
  }
});

test('starting again uses only new connections and an empty queue', limit, async () => {
  const { clock, link, plan, attempts, times, states } = setup();
  plan.push('fail', 'fail');
  link.start();
  await clock.advance(310);
  assert.deepEqual(times(), [0, 100, 300]);
  link.send(message(1));
  link.stop();
  plan.push('fail');
  link.start();
  link.start();
  await clock.advance(150);
  assert.deepEqual(times(), [0, 100, 300, 310, 410]);
  const old = new FakeConnection(), current = new FakeConnection();
  attempts[2]!.resolve(old);
  await settle();
  assert.deepEqual([old.closed, link.up], [true, false]);
  attempts[4]!.resolve(current);
  await settle();
  link.send(message(2));
  assert.deepEqual([sent(current), states], [[[2]], [true]]);
});
