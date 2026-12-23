import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBuffer } from '../src/buffer.ts';
import { FakeClock, settle } from './fakes.ts';

const limit = { timeout: 5000 };
const LIMIT = 65_536;

type Attempt = { at: number; values: string[]; resolve: () => void; reject: () => void };

/** A value that starts with a name and takes `size` bytes of the memory limit. */
function value(name: string, size = 64) {
  const bytes = new Uint8Array(size - 16);
  bytes.set(new TextEncoder().encode(name));
  return bytes;
}
const nameOf = (bytes: Uint8Array) => new TextDecoder().decode(bytes).replace(/\0+$/, '');
const names = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `v${from + i}`);

function setup(answer: 'hold' | 'accept' | 'reject' = 'hold') {
  const clock = new FakeClock();
  const attempts: Attempt[] = [];
  const server = { answer };
  const buffer = createBuffer(clock, values => new Promise<void>((resolve, reject) => {
    const attempt = { at: clock.now(), values: values.map(nameOf), resolve, reject: () => reject(new Error('unreachable')) };
    attempts.push(attempt);
    if (server.answer === 'accept') attempt.resolve();
    if (server.answer === 'reject') attempt.reject();
  }));
  const last = () => attempts.at(-1)!;
  return { clock, attempts, server, buffer, last };
}

function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) <= 100, `expected about ${expected}, got ${actual}`);
}

test('sends values in order and is then empty without timers', limit, async () => {
  const { clock, attempts, buffer } = setup('accept');
  for (const name of names(1, 5)) assert.equal(buffer.add(value(name)), true);
  await clock.advance(10);
  assert.deepEqual(attempts.flatMap(a => a.values), names(1, 5));
  assert.deepEqual(buffer.stats(), { count: 0, bytes: 0, dropped: 0 });
  assert.equal(clock.pending, 0);
});

test('sends the oldest values, at most 100 in one attempt and one attempt at a time', limit, async () => {
  const { clock, attempts, buffer, last } = setup();
  buffer.add(value('v0'));
  await settle();
  for (const name of names(1, 250)) buffer.add(value(name));
  await clock.advance(10);
  assert.equal(attempts.length, 1);
  assert.equal(buffer.stats().count, 251);
  for (const expected of [names(1, 100), names(101, 200), names(201, 250)]) {
    last().resolve();
    await clock.advance(10);
    assert.deepEqual(last().values, expected);
  }
  assert.equal(attempts.length, 4);
});

test('waits longer after each failure in a row, up to 60 s', limit, async () => {
  const { clock, attempts, buffer } = setup('reject');
  buffer.add(value('v1'));
  await clock.advance(200_000);
  const waits = attempts.slice(1).map((a, i) => a.at - attempts[i]!.at);
  [1, 2, 4, 8, 16, 32, 60, 60].forEach((seconds, i) => near(waits[i]!, seconds * 1000));
  assert.ok(attempts.every(a => a.values[0] === 'v1'));
});

test('a success sets the wait back to 1 s', limit, async () => {
  const { clock, attempts, server, buffer } = setup('reject');
  buffer.add(value('v1'));
  await clock.advance(5_000);
  server.answer = 'accept';
  await clock.advance(10_000);
  assert.equal(buffer.stats().count, 0);
  server.answer = 'reject';
  const before = attempts.length;
  buffer.add(value('v2'));
  await clock.advance(1_500);
  assert.equal(attempts.length, before + 2);
  near(attempts[before + 1]!.at - attempts[before]!.at, 1_000);
});

test('adding a value does not shorten a wait', limit, async () => {
  const { clock, attempts, buffer } = setup('reject');
  buffer.add(value('v1'));
  await clock.advance(1_500);
  assert.equal(attempts.length, 2);
  buffer.add(value('v2'));
  await clock.advance(1_000);
  assert.equal(attempts.length, 2);
  await clock.advance(1_000);
  assert.deepEqual(attempts[2]!.values, ['v1', 'v2']);
});

test('an attempt without a result fails after 10 s', limit, async () => {
  const { clock, attempts, buffer } = setup();
  buffer.add(value('v1'));
  await clock.advance(9_500);
  assert.equal(attempts.length, 1);
  await clock.advance(2_000);
  assert.equal(attempts.length, 2);
  assert.deepEqual(attempts[1]!.values, ['v1']);
});

test('a result after 10 s does not count as a success', limit, async () => {
  const { clock, attempts, buffer } = setup();
  buffer.add(value('v1'));
  await settle();
  buffer.add(value('v2'));
  await clock.advance(11_500);
  assert.equal(attempts.length, 2);
  attempts[0]!.resolve();
  await clock.advance(10);
  assert.equal(attempts.length, 2);
  assert.equal(buffer.stats().count, 2);
  attempts[1]!.resolve();
  await clock.advance(10);
  assert.deepEqual(buffer.stats(), { count: 0, bytes: 0, dropped: 0 });
  assert.equal(clock.pending, 0);
});

test('drops the oldest values that are not in the current attempt when full', limit, async () => {
  const { clock, attempts, buffer, last } = setup();
  buffer.add(value('v0', 1024));
  await settle();
  for (const name of names(1, 63)) buffer.add(value(name, 1024));
  assert.deepEqual(buffer.stats(), { count: 64, bytes: LIMIT, dropped: 0 });
  assert.equal(buffer.add(value('v64', 1024)), true);
  assert.equal(buffer.add(value('v65', 2048)), true);
  assert.deepEqual(buffer.stats(), { count: 63, bytes: LIMIT, dropped: 3 });
  last().resolve();
  await clock.advance(10);
  assert.equal(attempts.length, 2);
  assert.deepEqual(last().values, names(4, 65));
  last().resolve();
  await clock.advance(10);
  assert.deepEqual(buffer.stats(), { count: 0, bytes: 0, dropped: 3 });
});

test('keeps the values of the current attempt when full', limit, async () => {
  const { clock, buffer, last } = setup();
  buffer.add(value('v0', 1024));
  await settle();
  for (const name of names(1, 65)) buffer.add(value(name, 1024));
  assert.deepEqual(buffer.stats(), { count: 64, bytes: LIMIT, dropped: 2 });
  last().reject();
  await clock.advance(1_500);
  assert.deepEqual(last().values, ['v0', ...names(3, 65)]);
});

test('drops values of a failed attempt when they are the oldest', limit, async () => {
  const { clock, attempts, buffer, last } = setup();
  buffer.add(value('v0', 1024));
  await settle();
  last().reject();
  await settle();
  for (const name of names(1, 65)) buffer.add(value(name, 1024));
  assert.deepEqual(buffer.stats(), { count: 64, bytes: LIMIT, dropped: 2 });
  await clock.advance(1_500);
  assert.equal(attempts.length, 2);
  assert.deepEqual(last().values, names(2, 65));
});

test('drops only the new value when it cannot fit', limit, async () => {
  const { clock, buffer, last } = setup();
  buffer.add(value('v0', 1024));
  await settle();
  buffer.add(value('v1', 1024));
  assert.equal(buffer.add(value('big', LIMIT + 1)), false);
  assert.equal(buffer.add(value('with the current attempt', LIMIT - 1023)), false);
  assert.deepEqual(buffer.stats(), { count: 2, bytes: 2048, dropped: 2 });
  last().resolve();
  await clock.advance(10);
  assert.deepEqual(last().values, ['v1']);
  last().resolve();
  await clock.advance(10);
  assert.equal(buffer.add(value('largest', LIMIT)), true);
});

test('the caller can reuse the array', limit, async () => {
  const { clock, attempts, buffer, last } = setup();
  buffer.add(value('v0'));
  await settle();
  const shared = value('v1');
  buffer.add(shared);
  shared.set(new TextEncoder().encode('v2'));
  buffer.add(shared);
  shared.fill(0);
  last().resolve();
  await clock.advance(10);
  assert.deepEqual(attempts[1]!.values, ['v1', 'v2']);
});

test('close ends a wait and sends what is held', limit, async () => {
  const { clock, attempts, server, buffer } = setup('reject');
  for (const name of names(1, 150)) buffer.add(value(name));
  await clock.advance(20_000);
  const before = attempts.length;
  server.answer = 'accept';
  let closed = 0;
  void buffer.close().then(() => closed++);
  void buffer.close().then(() => closed++);
  assert.equal(buffer.add(value('late')), false);
  await clock.advance(100);
  assert.equal(closed, 2);
  assert.deepEqual(attempts.slice(before).flatMap(a => a.values), names(1, 150));
  assert.deepEqual(buffer.stats(), { count: 0, bytes: 0, dropped: 0 });
  assert.equal(clock.pending, 0);
});

test('close resolves when an attempt fails and nothing is sent afterwards', limit, async () => {
  const { clock, attempts, buffer, last } = setup();
  buffer.add(value('v1'));
  await settle();
  buffer.add(value('v2'));
  let closed = false;
  void buffer.close().then(() => { closed = true; });
  await clock.advance(1_000);
  assert.equal(closed, false);
  last().reject();
  await clock.advance(100);
  assert.equal(closed, true);
  assert.equal(clock.pending, 0);
  await clock.advance(200_000);
  assert.equal(attempts.length, 1);
  assert.equal(buffer.stats().count, 2);
});

test('close resolves after 15 s when sending is slow', limit, async () => {
  const { clock, attempts, buffer, last } = setup();
  buffer.add(value('v0'));
  await settle();
  for (const name of names(1, 250)) buffer.add(value(name));
  let closed = false;
  void buffer.close().then(() => { closed = true; });
  await clock.advance(8_000);
  last().resolve();
  await clock.advance(6_500);
  assert.equal(closed, false);
  await clock.advance(1_000);
  assert.equal(closed, true);
  assert.equal(clock.pending, 0);
  last().resolve();
  await clock.advance(100_000);
  assert.equal(attempts.length, 2);
});
