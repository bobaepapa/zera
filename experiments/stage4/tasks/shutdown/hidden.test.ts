import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createService } from '../src/shutdown.ts';
import { FakeClock, FakeConnection } from './fakes.ts';

const limit = { timeout: 5000 };
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const requests = (from: number, to: number) => range(from, to).map(n => `${n} r${n}\n`).join('');
const names = (from: number, to: number) => range(from, to).map(n => `r${n}`);

type Call = { text: string; signal: AbortSignal; resolve: (result: string) => void; reject: () => void };

/** A service whose handler calls stay open until the test settles them. They do not react to the signal. */
function setup() {
  const clock = new FakeClock();
  const calls: Call[] = [];
  const service = createService(clock, (text, signal) => {
    if (text === 'throw') throw new Error('failed');
    return new Promise<string>((resolve, reject) => {
      calls.push({ text, signal, resolve, reject: () => reject(new Error('failed')) });
    });
  });
  const open = () => {
    const connection = new FakeConnection();
    service.accept(connection);
    return connection;
  };
  const call = (text: string) => {
    const found = calls.find(c => c.text === text);
    assert.ok(found, `no call for ${text}`);
    return found;
  };
  const stop = () => {
    const result: { count?: number } = {};
    void service.stop().then(count => { result.count = count; });
    return result;
  };
  const started = () => calls.map(c => c.text);
  const work = () => clock.advance(10);
  return { clock, calls, service, open, call, stop, started, work };
}

const say = (connection: FakeConnection, text: string) => connection.receive(new TextEncoder().encode(text));
const answers = (connection: FakeConnection) => Buffer.concat(connection.written).toString().split('\n').slice(0, -1);

test('answers requests as soon as their handler settles', limit, async () => {
  const { open, call, work } = setup();
  const a = open(), b = open();
  say(a, '1 slow one\n2 fast\n3 throw\n');
  say(b, '1 \n');
  await work();
  assert.deepEqual(answers(a), ['3 error']);
  call('fast').resolve('done now');
  await work();
  call('slow one').reject();
  call('').resolve('');
  await work();
  assert.deepEqual(answers(a), ['3 error', '2 ok done now', '1 error']);
  assert.deepEqual(answers(b), ['1 ok ']);
});

test('reads requests that arrive in pieces of any size', limit, async () => {
  const { open, calls, work } = setup();
  const a = open();
  for (const byte of new TextEncoder().encode('1 21 °C\n2 온도\n')) a.receive(Uint8Array.of(byte));
  await work();
  assert.deepEqual(calls.map(c => c.text), ['21 °C', '온도']);
  calls[0]!.resolve('é');
  await work();
  assert.deepEqual(answers(a), ['1 ok é']);
});

test('runs 8 calls at a time and starts the others in order', limit, async () => {
  const { open, call, started, work } = setup();
  const a = open(), b = open();
  say(a, requests(1, 6));
  say(b, requests(7, 12));
  await work();
  assert.deepEqual(started(), names(1, 8));
  call('r5').resolve('x');
  await work();
  assert.deepEqual(started(), names(1, 9));
  call('r1').reject();
  call('r9').resolve('x');
  await work();
  assert.deepEqual(started(), names(1, 11));
});

test('answers busy when 100 requests are waiting', limit, async () => {
  const { open, call, started, work } = setup();
  const a = open();
  say(a, requests(1, 8));
  await work();
  say(a, requests(9, 110));
  await work();
  assert.deepEqual(answers(a), ['109 busy', '110 busy']);
  call('r1').resolve('x');
  await work();
  say(a, requests(111, 112));
  await work();
  assert.deepEqual(answers(a).slice(2), ['1 ok x', '112 busy']);
  assert.equal(started().length, 9);
});

test('stops immediately when nothing is in progress', limit, async () => {
  const { clock, open, call, stop, work } = setup();
  const a = open(), b = open();
  say(a, '1 r1\n');
  say(b, '2 not comp');
  await work();
  call('r1').resolve('x');
  await work();
  assert.equal(a.closed, false);
  const result = stop();
  await work();
  assert.equal(result.count, 0);
  assert.deepEqual([a.closed, b.closed], [true, true]);
  assert.equal(clock.pending, 0);
  const late = open();
  await work();
  assert.equal(late.closed, true);
});

test('completes running and waiting requests after stop', limit, async () => {
  const { clock, open, calls, stop, started, work } = setup();
  const a = open();
  say(a, requests(1, 20));
  await work();
  const result = stop();
  for (let i = 0; i < 20; i++) {
    await work();
    assert.equal(result.count, undefined);
    assert.equal(a.closed, false);
    calls[i]!.resolve('x');
  }
  await work();
  assert.deepEqual(started(), names(1, 20));
  assert.deepEqual(answers(a), range(1, 20).map(n => `${n} ok x`));
  assert.equal(a.closed, true);
  assert.equal(result.count, 0);
  assert.equal(clock.pending, 0);
});

test('closes each connection when its own requests are answered', limit, async () => {
  const { open, call, stop, work } = setup();
  const a = open(), b = open(), idle = open();
  say(a, requests(1, 2));
  say(b, requests(3, 3));
  await work();
  const result = stop();
  await work();
  assert.deepEqual([a.closed, b.closed, idle.closed], [false, false, true]);
  call('r3').reject();
  call('r1').resolve('x');
  await work();
  assert.deepEqual([a.closed, b.closed], [false, true]);
  assert.deepEqual(answers(b), ['3 error']);
  assert.equal(result.count, undefined);
  call('r2').resolve('x');
  await work();
  assert.equal(a.closed, true);
  assert.equal(result.count, 0);
});

test('does not handle requests received after stop', limit, async () => {
  const { open, call, stop, started, work } = setup();
  const a = open();
  say(a, '1 r1\n2 r');
  await work();
  const result = stop();
  await work();
  say(a, '2\n3 r3\n');
  await work();
  assert.deepEqual(answers(a), ['2 stopping', '3 stopping']);
  assert.deepEqual(started(), ['r1']);
  call('r1').resolve('x');
  await work();
  assert.deepEqual(answers(a), ['2 stopping', '3 stopping', '1 ok x']);
  assert.equal(a.closed, true);
  assert.equal(result.count, 0);
});

test('gives up after 10 s even when handlers do not finish', limit, async () => {
  const { clock, open, calls, call, stop, started, work } = setup();
  const a = open(), b = open();
  say(a, requests(1, 6));
  say(b, requests(7, 12));
  await work();
  const result = stop();
  await clock.advance(5_000);
  call('r1').resolve('x');
  await clock.advance(4_500);
  assert.equal(result.count, undefined);
  assert.ok(calls.every(c => !c.signal.aborted));
  await clock.advance(1_000);
  assert.equal(result.count, 11);
  assert.deepEqual([a.closed, b.closed], [true, true]);
  assert.equal(answers(a)[0], '1 ok x');
  assert.deepEqual(answers(a).slice(1).sort(), range(2, 6).map(n => `${n} stopping`));
  assert.deepEqual(answers(b).sort(), range(7, 12).map(n => `${n} stopping`).sort());
  assert.ok(calls.filter(c => c.text !== 'r1').every(c => c.signal.aborted));
  assert.equal(clock.pending, 0);
  for (const c of calls) c.resolve('late');
  await work();
  assert.deepEqual(started(), names(1, 9));
  assert.equal(answers(a).length + answers(b).length, 12);
});

test('further calls to stop resolve together with the first', limit, async () => {
  const { clock, open, stop, work } = setup();
  const a = open();
  say(a, requests(1, 2));
  await work();
  const first = stop();
  await clock.advance(6_000);
  const second = stop();
  await work();
  assert.deepEqual([first.count, second.count], [undefined, undefined]);
  await clock.advance(4_500);
  assert.deepEqual([first.count, second.count], [2, 2]);
  const third = stop();
  await work();
  assert.equal(third.count, 2);
  assert.equal(clock.pending, 0);
});

test('discards the requests of a connection that has ended', limit, async () => {
  const { open, calls, call, started, work } = setup();
  const a = open(), b = open();
  say(a, requests(1, 10));
  say(b, requests(11, 13));
  await work();
  a.drop(new Error('reset'));
  await work();
  assert.ok(calls.slice(0, 8).every(c => c.signal.aborted));
  assert.deepEqual(started(), names(1, 8));
  call('r1').reject();
  call('r2').resolve('x');
  await work();
  assert.deepEqual(started(), [...names(1, 8), 'r11', 'r12']);
  assert.equal(call('r11').signal.aborted, false);
  call('r11').resolve('x');
  await work();
  assert.deepEqual(answers(b), ['11 ok x']);
});

test('closes a connection after a wrong line and aborts its calls', limit, async () => {
  for (const line of ['x r2\n', '1234567890 r2\n', '\n', `2 ${'x'.repeat(4_095)}\n`]) {
    const { open, call, started, work } = setup();
    const a = open(), b = open();
    say(a, '1 r1\n');
    say(b, '1 other\n');
    await work();
    say(a, `${line}3 r3\n`);
    await work();
    assert.equal(a.closed, true, line);
    assert.equal(call('r1').signal.aborted, true, line);
    assert.equal(call('other').signal.aborted, false, line);
    assert.deepEqual(started(), ['r1', 'other'], line);
    call('r1').resolve('x');
    call('other').resolve('x');
    await work();
    assert.deepEqual(answers(b), ['1 ok x'], line);
  }
});

test('stop resolves when connections end while it is waiting', limit, async () => {
  const { clock, open, calls, stop, work } = setup();
  const a = open(), b = open();
  say(a, requests(1, 10));
  say(b, requests(11, 12));
  await work();
  const result = stop();
  await work();
  a.drop();
  b.drop();
  await work();
  for (const c of calls) c.reject();
  await work();
  assert.equal(result.count, 0);
  assert.equal(calls.length, 8);
  assert.equal(clock.pending, 0);
});
