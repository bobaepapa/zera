import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FakeClock, FakeConnection } from './fakes.ts';

test('the fake clock fires timers in order', async () => {
  const clock = new FakeClock(), seen: number[] = [];
  clock.setTimeout(() => seen.push(clock.now()), 20);
  clock.setTimeout(() => seen.push(clock.now()), 10);
  clock.clearTimeout(clock.setTimeout(() => seen.push(-1), 15));
  await clock.advance(30);
  assert.deepEqual([seen, clock.now(), clock.pending], [[10, 20], 30, 0]);
});

test('the fake connection reports a drop once', () => {
  const connection = new FakeConnection();
  let drops = 0;
  connection.onClose(() => drops++);
  connection.drop();
  connection.drop();
  assert.equal(drops, 1);
  assert.throws(() => connection.write(new Uint8Array(1)));
});
