import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Poller, type PollerOptions, type Result } from '../src/poller.ts';
import { FakeClock, settle } from './fakes.ts';

const limit = { timeout: 5000 };
type Behaviour = 'silent' | 'fail' | 'throw' | number;

/** A device's behaviour is a read time in milliseconds, or a way to fail. */
function setup(devices: Record<string, number>, options: Partial<PollerOptions> = {}) {
  const clock = new FakeClock(), behaviour = new Map<string, Behaviour>();
  const reads: { id: string; at: number; signal: AbortSignal; resolve: (value: number) => void; reject: (error: Error) => void }[] = [];
  const results: Result[] = [];
  const poller = new Poller(clock, {
    devices: Object.entries(devices).map(([id, intervalMs]) => ({ id, intervalMs })),
    read: (id, signal) => {
      const how = behaviour.get(id) ?? 0;
      const { promise, resolve, reject } = Promise.withResolvers<number>();
      reads.push({ id, at: clock.now(), signal, resolve, reject });
      if (how === 'throw') throw new Error('read threw');
      if (how === 'fail') reject(new Error('read failed'));
      else if (how === 0) resolve(7);
      else if (how !== 'silent') clock.setTimeout(() => resolve(7), how);
      return promise;
    },
    onResult: result => { results.push(result); },
    timeoutMs: 50, maxActive: 10, offlineAfter: 1000, offlineIntervalMs: 1000, maxOfflineActive: 10, ...options,
  });
  const starts = (id: string) => reads.filter(read => read.id === id).map(read => read.at);
  return { clock, behaviour, reads, results, poller, starts };
}

test('polls each device at its own interval and reports the values', limit, async () => {
  const { clock, poller, results, starts } = setup({ a: 100, b: 250 });
  await clock.advance(40);
  poller.start();
  await clock.advance(520);
  assert.deepEqual(starts('a'), [40, 140, 240, 340, 440, 540]);
  assert.deepEqual(starts('b'), [40, 290, 540]);
  assert.deepEqual(results.find(result => result.id === 'b'), { id: 'b', at: 40, ok: true, value: 7 });
  assert.equal(results.length, 9);
});

test('the time a read takes does not move the schedule', limit, async () => {
  const { clock, behaviour, poller, results, starts } = setup({ a: 100 });
  behaviour.set('a', 30);
  poller.start();
  await clock.advance(1050);
  assert.deepEqual(starts('a'), [0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]);
  assert.deepEqual(results.slice(0, 2).map(result => result.at), [30, 130]);
});

test('due times that pass during a poll are skipped', limit, async () => {
  const { clock, behaviour, poller, starts } = setup({ a: 100 }, { timeoutMs: 1000 });
  behaviour.set('a', 250);
  poller.start();
  await clock.advance(1000);
  assert.deepEqual(starts('a'), [0, 300, 600, 900]);
});

test('a silent read is aborted and reported as failed after the time limit', limit, async () => {
  const { clock, behaviour, poller, reads, results, starts } = setup({ a: 100 });
  behaviour.set('a', 'silent');
  poller.start();
  await clock.advance(40);
  assert.equal(reads[0]!.signal.aborted, false);
  assert.equal(results.length, 0);
  await clock.advance(30);
  assert.equal(reads[0]!.signal.aborted, true);
  assert.deepEqual(results.map(({ id, ok }) => ({ id, ok })), [{ id: 'a', ok: false }]);
  await clock.advance(50);
  assert.deepEqual(starts('a'), [0, 100]);
});

test('a read that settles after its time limit has no effect', limit, async () => {
  const { clock, behaviour, poller, reads, results } = setup({ a: 1000, b: 1000, c: 1000, d: 1000 }, { maxActive: 1 });
  for (const id of 'abcd') behaviour.set(id, 'silent');
  poller.start();
  await clock.advance(70);
  assert.deepEqual(reads.map(read => read.id), ['a', 'b']);
  reads[0]!.resolve(1);
  await clock.advance(10);
  assert.deepEqual(reads.map(read => read.id), ['a', 'b']);
  assert.deepEqual(results.map(result => result.ok), [false]);
  await clock.advance(30);
  reads[1]!.reject(new Error('late'));
  await clock.advance(10);
  assert.deepEqual(reads.map(read => read.id), ['a', 'b', 'c']);
  assert.equal(results.length, 2);
});

test('an old read does not end the next poll of its device', limit, async () => {
  const { clock, behaviour, poller, reads, results } = setup({ a: 100 });
  behaviour.set('a', 'silent');
  poller.start();
  await clock.advance(110);
  assert.equal(reads.length, 2);
  reads[0]!.resolve(1);
  await clock.advance(10);
  assert.deepEqual(results.map(result => result.ok), [false]);
  reads[1]!.resolve(2);
  await settle();
  assert.deepEqual(results.at(-1), { id: 'a', at: 120, ok: true, value: 2 });
});

test('waiting polls start by due time and then by device order', limit, async () => {
  const { clock, behaviour, poller, reads } = setup({ a: 40, b: 40, c: 40 }, { maxActive: 1 });
  for (const id of 'abc') behaviour.set(id, 30);
  poller.start();
  await clock.advance(265);
  assert.deepEqual(reads.map(read => read.id).join(''), 'abcabcabc');
  assert.deepEqual(reads.map(read => read.at), [0, 30, 60, 90, 120, 150, 180, 210, 240]);
});

test('never more polls at once than allowed', limit, async () => {
  const { clock, behaviour, poller, reads } = setup({ a: 100, b: 100, c: 100, d: 100, e: 100 }, { maxActive: 2 });
  for (const id of 'abcde') behaviour.set(id, 20);
  poller.start();
  await clock.advance(1);
  assert.equal(reads.length, 2);
  await clock.advance(20);
  assert.equal(reads.length, 4);
  await clock.advance(20);
  assert.equal(reads.length, 5);
});

test('an offline device is polled at the offline interval until it answers', limit, async () => {
  const { clock, behaviour, poller, starts } = setup({ a: 100 }, { offlineAfter: 3 });
  behaviour.set('a', 'silent');
  poller.start();
  await clock.advance(220);
  assert.equal(poller.isOffline('a'), false);
  await clock.advance(50);
  assert.equal(poller.isOffline('a'), true);
  await clock.advance(1000);
  assert.deepEqual(starts('a'), [0, 100, 200, 1200]);
  behaviour.set('a', 0);
  await clock.advance(1050);
  assert.equal(poller.isOffline('a'), false);
  assert.deepEqual(starts('a'), [0, 100, 200, 1200, 2200, 2300]);
});

test('only failures in a row make a device offline', limit, async () => {
  const { clock, behaviour, poller } = setup({ a: 100 }, { offlineAfter: 2 });
  poller.start();
  await clock.advance(10);
  for (const how of ['fail', 0, 'fail', 0, 'fail'] as const) {
    behaviour.set('a', how);
    await clock.advance(100);
    assert.equal(poller.isOffline('a'), false);
  }
  await clock.advance(100);
  assert.equal(poller.isOffline('a'), true);
});

test('offline devices do not hold up the others', limit, async () => {
  const { clock, behaviour, poller, reads, starts } = setup({ s1: 100, s2: 100, s3: 100, s4: 100, good: 100 },
    { offlineAfter: 1, offlineIntervalMs: 100, maxActive: 2, maxOfflineActive: 1 });
  for (const id of ['s1', 's2', 's3', 's4']) behaviour.set(id, 'silent');
  poller.start();
  await clock.advance(1000);
  for (const id of ['s1', 's2', 's3', 's4']) assert.equal(poller.isOffline(id), true);
  const from = reads.length;
  await clock.advance(1000);
  const later = reads.slice(from);
  assert.deepEqual(starts('good').filter(at => at > 1000), [1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900, 2000]);
  for (const id of ['s1', 's2', 's3', 's4']) assert.ok(later.some(read => read.id === id), id);
  const silent = later.filter(read => read.id !== 'good').map(read => read.at);
  for (let i = 1; i < silent.length; i++) assert.ok(silent[i]! - silent[i - 1]! >= 50);
});

test('polling goes on when read or onResult throws', limit, async () => {
  let calls = 0;
  const { clock, behaviour, poller, starts } = setup({ a: 100, b: 100, c: 100 },
    { maxActive: 1, onResult: () => { calls++; throw new Error('onResult threw'); } });
  behaviour.set('a', 'throw');
  assert.doesNotThrow(() => poller.start());
  await clock.advance(250);
  for (const id of 'abc') assert.deepEqual(starts(id), [0, 100, 200], id);
  assert.equal(calls, 9);
});

test('nothing happens after stop', limit, async () => {
  const { clock, behaviour, poller, reads, results } = setup({ a: 100, b: 100, c: 100 }, { maxActive: 2 });
  behaviour.set('a', 'silent');
  behaviour.set('b', 'silent');
  poller.start();
  await clock.advance(10);
  poller.stop();
  poller.stop();
  assert.equal(clock.pending, 0);
  assert.deepEqual(reads.map(read => read.signal.aborted), [true, true]);
  reads[0]!.resolve(1);
  reads[1]!.reject(new Error('aborted'));
  await clock.advance(1000);
  assert.equal(reads.length, 2);
  assert.equal(results.length, 0);
});

test('stop works from onResult', limit, async () => {
  let calls = 0;
  const { clock, poller, reads } = setup({ a: 100, b: 100, c: 100 },
    { maxActive: 1, onResult: () => { calls++; poller.stop(); } });
  poller.start();
  await clock.advance(1000);
  assert.deepEqual([calls, reads.length, clock.pending], [1, 1, 0]);
});

test('starting again begins from a clean state', limit, async () => {
  const { clock, behaviour, poller, reads, results, starts } = setup({ a: 100, b: 100 }, { maxActive: 1, offlineAfter: 1 });
  behaviour.set('a', 'silent');
  behaviour.set('b', 'silent');
  poller.start();
  await clock.advance(70);
  assert.equal(poller.isOffline('a'), true);
  poller.stop();
  results.length = 0;
  poller.start();
  assert.equal(poller.isOffline('a'), false);
  await clock.advance(10);
  assert.deepEqual(reads.map(read => read.id), ['a', 'b', 'a']);
  reads[1]!.resolve(1);
  await clock.advance(10);
  assert.deepEqual(reads.map(read => read.id), ['a', 'b', 'a']);
  assert.equal(results.length, 0);
  reads[2]!.resolve(5);
  await settle();
  assert.deepEqual(results, [{ id: 'a', at: 90, ok: true, value: 5 }]);
  await clock.advance(85);
  assert.deepEqual(starts('a'), [0, 70, 170]);
});

test('a second start while running does nothing', limit, async () => {
  const { clock, poller, starts } = setup({ a: 100 });
  poller.start();
  await clock.advance(30);
  poller.start();
  await clock.advance(200);
  assert.deepEqual(starts('a'), [0, 100, 200]);
});
