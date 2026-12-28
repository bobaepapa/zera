import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Connection } from '../src/io.ts';
import { createPublisher, type Publisher } from '../src/publisher.ts';
import { FakeClock, FakeConnection, settle } from './fakes.ts';

const limit = { timeout: 5000 };
const bytes = (text: string) => new TextEncoder().encode(text);
const ack = (...ids: number[]) => Uint8Array.from(ids.flatMap(id => [2, id >> 8, id & 255]));
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** All messages written to a connection, as `id:payload`. */
function sent(connection: FakeConnection) {
  const all = Buffer.concat(connection.written);
  const messages: string[] = [];
  for (let at = 0; at < all.length;) {
    assert.equal(all[at], 1);
    const end = at + 5 + all.readUInt16BE(at + 3);
    assert.ok(end <= all.length, 'incomplete message');
    messages.push(`${all.readUInt16BE(at + 1)}:${all.toString('utf8', at + 5, end)}`);
    at = end;
  }
  return messages;
}
const same = (from: number, to: number) => range(from, to).map(n => `${n}:m${n}`);

type Call = { at: number; connection: FakeConnection; open: () => void; fail: () => void };

function setup(answer: 'open' | 'fail' | 'hold' = 'open') {
  const clock = new FakeClock();
  const calls: Call[] = [];
  const network = { answer, make: () => new FakeConnection() };
  const publisher = createPublisher(clock, () => new Promise<Connection>((resolve, reject) => {
    const connection = network.make();
    const call = { at: clock.now(), connection, open: () => resolve(connection), fail: () => reject(new Error('refused')) };
    calls.push(call);
    if (network.answer === 'open') call.open();
    if (network.answer === 'fail') call.fail();
  }));
  return { clock, calls, network, publisher };
}

/** Publishes and records how the promise settles. */
function publish(publisher: Publisher, text: string | Uint8Array) {
  const result = { state: 'waiting' };
  publisher.publish(typeof text === 'string' ? bytes(text) : text)
    .then(() => { result.state = 'done'; }, () => { result.state = 'rejected'; });
  return result;
}
const states = (results: { state: string }[]) => results.map(r => r.state);

function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) <= 100, `expected about ${expected}, got ${actual}`);
}

test('sends messages in the given format and resolves on acknowledgement', limit, async () => {
  const { clock, calls, publisher } = setup();
  await settle();
  const results = [publish(publisher, 'm1'), publish(publisher, 'm2')];
  await clock.advance(10);
  const { connection } = calls[0]!;
  assert.deepEqual([...Buffer.concat(connection.written)], [1, 0, 1, 0, 2, 109, 49, 1, 0, 2, 0, 2, 109, 50]);
  assert.deepEqual(states(results), ['waiting', 'waiting']);
  connection.receive(ack(2));
  await settle();
  assert.deepEqual(states(results), ['waiting', 'done']);
  connection.receive(ack(1));
  await settle();
  assert.deepEqual(states(results), ['done', 'done']);
});

test('reads acknowledgements that arrive in pieces of any size', limit, async () => {
  const { clock, calls, publisher } = setup();
  await settle();
  const results = range(1, 5).map(n => publish(publisher, `m${n}`));
  await clock.advance(10);
  const data = ack(1, 2, 3, 4, 5);
  for (const [from, to] of [[0, 1], [1, 2], [2, 7], [7, 8], [8, 15]] as const) {
    calls[0]!.connection.receive(data.slice(from, to));
    await settle();
  }
  assert.deepEqual(states(results), Array(5).fill('done'));
  assert.equal(calls[0]!.connection.closed, false);
});

test('keeps messages while there is no connection', limit, async () => {
  const { clock, calls, network, publisher } = setup('fail');
  const results = range(1, 3).map(n => publish(publisher, `m${n}`));
  await clock.advance(5_000);
  assert.deepEqual(states(results), Array(3).fill('waiting'));
  network.answer = 'open';
  await clock.advance(5_000);
  const { connection } = calls.at(-1)!;
  assert.deepEqual(sent(connection), same(1, 3));
  connection.receive(ack(1, 2, 3));
  await settle();
  assert.deepEqual(states(results), Array(3).fill('done'));
});

test('sends unacknowledged messages again first, in order and with the same ids', limit, async () => {
  const { clock, calls, publisher } = setup();
  await settle();
  const results = range(1, 4).map(n => publish(publisher, `m${n}`));
  await clock.advance(10);
  calls[0]!.connection.receive(ack(2));
  await settle();
  calls[0]!.connection.drop(new Error('reset'));
  results.push(publish(publisher, 'm5'));
  await clock.advance(1_500);
  assert.equal(calls.length, 2);
  assert.deepEqual(sent(calls[1]!.connection), ['1:m1', '3:m3', '4:m4', '5:m5']);
  calls[1]!.connection.receive(ack(1, 3, 4, 5));
  await settle();
  assert.deepEqual(states(results), Array(5).fill('done'));
});

test('has at most 16 messages sent and unacknowledged', limit, async () => {
  const { clock, calls, publisher } = setup();
  await settle();
  for (const n of range(1, 40)) publish(publisher, `m${n}`);
  await clock.advance(10);
  const first = calls[0]!.connection;
  assert.deepEqual(sent(first), same(1, 16));
  first.receive(ack(5, 6));
  await clock.advance(10);
  assert.deepEqual(sent(first), same(1, 18));
  first.drop();
  await clock.advance(1_500);
  assert.deepEqual(sent(calls[1]!.connection), [...same(1, 4), ...same(7, 18)]);
});

test('rejects a message when 1,000 are kept', limit, async () => {
  const { clock, calls, publisher } = setup();
  await settle();
  const results = range(1, 1000).map(n => publish(publisher, `m${n}`));
  const extra = publish(publisher, 'extra');
  await clock.advance(10);
  assert.equal(extra.state, 'rejected');
  assert.ok(results.every(r => r.state === 'waiting'));
  calls[0]!.connection.receive(ack(1));
  await clock.advance(10);
  const next = publish(publisher, 'next');
  await clock.advance(10);
  assert.equal(next.state, 'waiting');
});

test('rejects a payload that is too long and sends the longest one', limit, async () => {
  const { clock, calls, publisher } = setup();
  await settle();
  const long = publish(publisher, new Uint8Array(65_536));
  const longest = publish(publisher, new Uint8Array(65_535));
  await clock.advance(10);
  assert.deepEqual(states([long, longest]), ['rejected', 'waiting']);
  assert.equal(Buffer.concat(calls[0]!.connection.written).length, 65_540);
});

test('waits longer before each new attempt, up to 30 s', limit, async () => {
  const { clock, calls } = setup('fail');
  await clock.advance(130_000);
  const waits = calls.slice(1).map((c, i) => c.at - calls[i]!.at);
  [1, 2, 4, 8, 16, 30, 30].forEach((seconds, i) => near(waits[i]!, seconds * 1000));
});

test('only an acknowledged message sets the wait back to 1 s', limit, async () => {
  const { clock, calls, publisher } = setup();
  const message = publish(publisher, 'm1');
  await settle();
  for (const seconds of [1, 2, 4, 8]) {
    const count = calls.length;
    calls.at(-1)!.connection.drop();
    await clock.advance(seconds * 1000 - 200);
    assert.equal(calls.length, count);
    await clock.advance(400);
    assert.equal(calls.length, count + 1);
  }
  calls.at(-1)!.connection.receive(ack(1));
  await settle();
  assert.equal(message.state, 'done');
  const count = calls.length;
  calls.at(-1)!.connection.drop();
  await clock.advance(1_200);
  assert.equal(calls.length, count + 1);
});

test('gives up connecting after 10 s and closes a connection that opens later', limit, async () => {
  const { clock, calls, network, publisher } = setup('hold');
  const message = publish(publisher, 'm1');
  await clock.advance(9_500);
  assert.equal(calls.length, 1);
  network.answer = 'open';
  await clock.advance(2_000);
  assert.equal(calls.length, 2);
  calls[0]!.open();
  await clock.advance(10);
  assert.equal(calls[0]!.connection.closed, true);
  assert.deepEqual(calls[0]!.connection.written, []);
  assert.equal(calls[1]!.connection.closed, false);
  assert.deepEqual(sent(calls[1]!.connection), ['1:m1']);
  calls[1]!.connection.receive(ack(1));
  await settle();
  assert.equal(message.state, 'done');
});

test('replaces a connection on which a message is not acknowledged for 20 s', limit, async () => {
  const { clock, calls, publisher } = setup();
  await settle();
  const stuck = publish(publisher, 'm1');
  for (const n of range(2, 10)) {
    publish(publisher, `m${n}`);
    await clock.advance(2_000);
    calls[0]!.connection.receive(ack(n));
  }
  await clock.advance(1_000);
  assert.equal(calls[0]!.connection.closed, false);
  publish(publisher, 'm11');
  await clock.advance(1_500);
  assert.equal(calls[0]!.connection.closed, true);
  await clock.advance(1_500);
  assert.equal(calls.length, 2);
  assert.equal(sent(calls[1]!.connection)[0], '1:m1');
  calls[1]!.connection.receive(ack(1));
  await settle();
  assert.equal(stuck.state, 'done');
});

test('ignores unknown ids and replaces a connection that sends anything else', limit, async () => {
  const { clock, calls, publisher } = setup();
  await settle();
  const message = publish(publisher, 'm1');
  await settle();
  calls[0]!.connection.receive(ack(7, 0, 65_535));
  await clock.advance(10);
  assert.equal(calls[0]!.connection.closed, false);
  calls[0]!.connection.receive(Uint8Array.of(9, 0, 1));
  await clock.advance(10);
  assert.equal(calls[0]!.connection.closed, true);
  assert.equal(message.state, 'waiting');
  await clock.advance(1_500);
  assert.deepEqual(sent(calls[1]!.connection), ['1:m1']);
});

test('starts again at id 1 and skips the id of an unacknowledged message', limit, async () => {
  const { calls, publisher } = setup();
  await settle();
  const { connection } = calls[0]!;
  const stuck = publish(publisher, 'stuck');
  const small = new Uint8Array(1);
  let done = 0;
  for (let id = 2; id <= 65_535; id += 15) {
    const ids = range(id, Math.min(id + 14, 65_535));
    for (const _ of ids) void publisher.publish(small).then(() => done++);
    await settle();
    connection.receive(ack(...ids));
    await settle();
    if (id < 65_500) connection.written.length = 0;
  }
  assert.equal(done, 65_534);
  connection.written.length = 0;
  const after = [publish(publisher, 'a'), publish(publisher, 'b')];
  await settle();
  assert.deepEqual(sent(connection), ['2:a', '3:b']);
  connection.receive(ack(2, 3));
  await settle();
  assert.deepEqual(states([stuck, ...after]), ['waiting', 'done', 'done']);
});

test('keeps a message when writing it fails', limit, async () => {
  const { clock, calls, publisher } = setup();
  await settle();
  const { connection } = calls[0]!;
  connection.write = () => { throw new Error('connection is closed'); };
  const message = publish(publisher, 'm1');
  connection.drop();
  await clock.advance(1_500);
  assert.equal(message.state, 'waiting');
  assert.equal(calls.length, 2);
  assert.deepEqual(sent(calls[1]!.connection), ['1:m1']);
  calls[1]!.connection.receive(ack(1));
  await settle();
  assert.equal(message.state, 'done');
});

test('the caller can reuse the array', limit, async () => {
  const { clock, calls, network, publisher } = setup('fail');
  const shared = bytes('m1');
  publish(publisher, shared);
  shared.set(bytes('m2'));
  publish(publisher, shared);
  shared.fill(0);
  network.answer = 'open';
  await clock.advance(1_500);
  assert.deepEqual(sent(calls.at(-1)!.connection), same(1, 2));
});

test('close rejects what is left and stops everything', limit, async () => {
  const open = setup();
  await settle();
  const results = range(1, 20).map(n => publish(open.publisher, `m${n}`));
  await open.clock.advance(10);
  open.publisher.close();
  results.push(publish(open.publisher, 'late'));
  await settle();
  assert.deepEqual(states(results), Array(21).fill('rejected'));
  assert.equal(open.calls[0]!.connection.closed, true);
  assert.equal(open.clock.pending, 0);

  const connecting = setup('hold');
  await settle();
  connecting.publisher.close();
  await settle();
  assert.equal(connecting.clock.pending, 0);
  connecting.calls[0]!.open();
  await connecting.clock.advance(100_000);
  assert.equal(connecting.calls[0]!.connection.closed, true);
  assert.equal(connecting.calls.length, 1);
});
