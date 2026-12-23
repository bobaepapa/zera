import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ModbusError, RtuMaster, type MasterOptions } from '../src/master.ts';
import { FakeClock, FakeConnection, settle } from './fakes.ts';

const limit = { timeout: 5000 };

function framed(...body: number[]) {
  let crc = 0xffff;
  for (const byte of body) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >> 1) ^ 0xa001 : crc >> 1;
  }
  return Uint8Array.of(...body, crc & 255, crc >> 8);
}
const registers = (unit: number, ...values: number[]) =>
  framed(unit, 3, values.length * 2, ...values.flatMap(value => [value >> 8, value & 255]));

function setup(options: Partial<MasterOptions> = {}) {
  const clock = new FakeClock(), connection = new FakeConnection();
  const master = new RtuMaster(clock, connection,
    { gapMs: 5, timeoutMs: 100, quietMs: 50, retries: 0, callTimeoutMs: 10_000, maxCalls: 8, ...options });
  const sent = () => connection.written.flatMap(data => [...data]);
  /** Units of the requests written so far; every request is 8 bytes. */
  const units = () => sent().filter((_, i) => i % 8 === 0);
  return { clock, connection, master, sent, units };
}

function track<T>(promise: Promise<T>) {
  const result: { state: 'pending' | 'resolved' | 'rejected'; value?: T; error?: unknown } = { state: 'pending' };
  promise.then(value => { result.state = 'resolved'; result.value = value; },
    error => { result.state = 'rejected'; result.error = error; });
  return result;
}

test('reads registers with the documented frames', limit, async () => {
  const { clock, connection, master, sent } = setup();
  const result = track(master.readHolding(1, 0, 10));
  await clock.advance(1);
  assert.deepEqual(sent(), [1, 3, 0, 0, 0, 10, 0xc5, 0xcd]);
  const values = [0, 1, 255, 256, 65535, 5, 6, 7, 8, 9];
  connection.receive(registers(1, ...values));
  await clock.advance(20);
  assert.deepEqual(result.value, values);
});

test('writes a register and accepts only the same data back', limit, async () => {
  const { clock, connection, master, sent } = setup();
  const result = track(master.writeSingle(2, 0x1234, 0xabcd));
  await clock.advance(1);
  assert.deepEqual(sent(), [...framed(2, 6, 0x12, 0x34, 0xab, 0xcd)]);
  connection.receive(framed(2, 6, 0x12, 0x34, 0xab, 0xce));
  await clock.advance(20);
  assert.equal(result.state, 'pending');
  connection.receive(framed(2, 6, 0x12, 0x34, 0xab, 0xcd));
  await clock.advance(20);
  assert.equal(result.state, 'resolved');
});

test('accepts a response that arrives in pieces', limit, async () => {
  const { clock, connection, master } = setup();
  const result = track(master.readHolding(1, 0, 2));
  await clock.advance(10);
  for (const byte of registers(1, 7, 8)) {
    connection.receive(Uint8Array.of(byte));
    await clock.advance(2);
  }
  await clock.advance(20);
  assert.deepEqual(result.value, [7, 8]);
});

test('ignores frames that are not a valid response and keeps waiting', limit, async () => {
  const { clock, connection, master, units } = setup();
  const result = track(master.readHolding(1, 0, 2));
  await clock.advance(1);
  const damaged = registers(1, 1, 1);
  damaged[4]! ^= 1;
  for (const frame of [damaged, registers(2, 2, 2), registers(1, 3), registers(1, 4, 4, 4), framed(1, 4, 4, 0, 5, 0, 5),
    framed(1, 3, 2, 0, 6, 0, 6), Uint8Array.of(0)]) {
    connection.receive(frame);
    await clock.advance(10);
  }
  assert.equal(result.state, 'pending');
  connection.receive(registers(1, 9, 9));
  await clock.advance(10);
  assert.deepEqual(result.value, [9, 9]);
  assert.deepEqual(units(), [1]);
});

test('an exception response rejects at once and is not retried', limit, async () => {
  const { clock, connection, master, units } = setup({ retries: 3 });
  const result = track(master.readHolding(1, 0, 1));
  await clock.advance(1);
  connection.receive(framed(1, 0x83, 2));
  await clock.advance(20);
  assert.equal(result.state, 'rejected');
  assert.ok(result.error instanceof ModbusError);
  assert.equal(result.error.code, 2);
  await clock.advance(1000);
  assert.deepEqual(units(), [1]);
});

test('retries the given number of times and then rejects', limit, async () => {
  const { clock, master, sent, units } = setup({ retries: 2 });
  const result = track(master.readHolding(1, 0, 1));
  await clock.advance(380);
  assert.deepEqual(units(), [1, 1, 1]);
  assert.deepEqual(sent().slice(16), sent().slice(0, 8));
  assert.equal(result.state, 'pending');
  await clock.advance(40);
  assert.equal(result.state, 'rejected');
  await clock.advance(1000);
  assert.deepEqual(units(), [1, 1, 1]);
});

test('a retry can succeed', limit, async () => {
  const { clock, connection, master } = setup({ retries: 1 });
  const result = track(master.readHolding(1, 0, 1));
  await clock.advance(170);
  connection.receive(registers(1, 42));
  await clock.advance(20);
  assert.deepEqual(result.value, [42]);
});

test('calls run one at a time in order, retries included', limit, async () => {
  const { clock, connection, master, units } = setup({ retries: 1 });
  const results = [track(master.readHolding(1, 0, 1)), track(master.readHolding(2, 0, 1)), track(master.writeSingle(3, 0, 0))];
  await clock.advance(90);
  assert.deepEqual(units(), [1]);
  await clock.advance(70);
  assert.deepEqual(units(), [1, 1]);
  connection.receive(registers(1, 11));
  await clock.advance(20);
  assert.deepEqual(units(), [1, 1, 2]);
  connection.receive(registers(2, 22));
  await clock.advance(20);
  assert.deepEqual(units(), [1, 1, 2, 3]);
  connection.receive(framed(3, 6, 0, 0, 0, 0));
  await clock.advance(20);
  assert.deepEqual(results.map(result => result.value), [[11], [22], undefined]);
  assert.equal(results[2]!.state, 'resolved');
});

test('a late response is not taken for the answer to the next call', limit, async () => {
  const { clock, connection, master, units } = setup();
  const first = track(master.readHolding(1, 0, 1)), second = track(master.readHolding(1, 100, 1));
  await clock.advance(130);
  assert.equal(first.state, 'rejected');
  const late = registers(1, 111);
  connection.receive(late.slice(0, 3));
  await clock.advance(30);
  connection.receive(late.slice(3));
  await clock.advance(40);
  assert.deepEqual(units(), [1]);
  await clock.advance(20);
  assert.deepEqual(units(), [1, 1]);
  connection.receive(registers(1, 222));
  await clock.advance(20);
  assert.deepEqual(second.value, [222]);
});

test('the line must be quiet after a call runs out of time during an attempt', limit, async () => {
  const { clock, connection, master, units } = setup({ timeoutMs: 500, callTimeoutMs: 200 });
  const first = track(master.readHolding(1, 0, 1));
  await clock.advance(100);
  const second = track(master.readHolding(1, 100, 1));
  await clock.advance(120);
  assert.equal(first.state, 'rejected');
  connection.receive(registers(1, 111));
  await clock.advance(40);
  assert.deepEqual(units(), [1]);
  await clock.advance(20);
  assert.deepEqual(units(), [1, 1]);
  connection.receive(registers(1, 222));
  await clock.advance(10);
  assert.deepEqual(second.value, [222]);
});

test('every call settles while the line never becomes quiet', limit, async () => {
  const { clock, connection, master, units } = setup({ callTimeoutMs: 300, retries: 5 });
  const results = [track(master.readHolding(1, 0, 1)), track(master.readHolding(2, 0, 1))];
  for (let i = 0; i < 110; i++) {
    connection.receive(Uint8Array.of(0x55));
    await clock.advance(3);
  }
  assert.deepEqual(results.map(result => result.state), ['rejected', 'rejected']);
  await clock.advance(1000);
  assert.deepEqual(units(), [1]);
  const next = track(master.readHolding(3, 0, 1));
  await clock.advance(1);
  connection.receive(registers(3, 33));
  await clock.advance(20);
  assert.deepEqual(next.value, [33]);
});

test('a waiting call that ran out of time is never written', limit, async () => {
  const { clock, connection, master, units } = setup({ timeoutMs: 400, callTimeoutMs: 300 });
  const first = track(master.readHolding(1, 0, 1));
  await clock.advance(200);
  connection.receive(registers(1, 1));
  await clock.advance(20);
  assert.equal(first.state, 'resolved');
  const blocker = track(master.readHolding(2, 0, 1)), waiting = track(master.readHolding(3, 0, 1));
  await clock.advance(1000);
  assert.deepEqual([blocker.state, waiting.state], ['rejected', 'rejected']);
  assert.deepEqual(units(), [1, 2]);
});

test('rejects calls over the limit', limit, async () => {
  const { clock, connection, master, units } = setup({ maxCalls: 2 });
  const first = track(master.readHolding(1, 0, 1));
  track(master.readHolding(2, 0, 1));
  const refused = track(master.readHolding(3, 0, 1));
  await settle();
  assert.equal(refused.state, 'rejected');
  assert.equal(first.state, 'pending');
  connection.receive(registers(1, 1));
  await clock.advance(20);
  const accepted = track(master.readHolding(4, 0, 1));
  connection.receive(registers(2, 2));
  await clock.advance(20);
  connection.receive(registers(4, 4));
  await clock.advance(20);
  assert.deepEqual(accepted.value, [4]);
  assert.deepEqual(units(), [1, 2, 4]);
});

test('rejects invalid arguments without writing', limit, async () => {
  const { clock, connection, master } = setup();
  const results = [
    master.readHolding(0, 0, 1), master.readHolding(248, 0, 1), master.readHolding(1, -1, 1), master.readHolding(1, 0, 0),
    master.readHolding(1, 0, 126), master.readHolding(1, 65535, 2), master.writeSingle(1, 65536, 0),
    master.writeSingle(1, 0, 65536), master.writeSingle(1, 0, -1),
  ].map(promise => track<unknown>(promise));
  await clock.advance(1);
  assert.deepEqual(results.map(result => result.state), results.map(() => 'rejected'));
  assert.equal(connection.written.length, 0);
});

test('all calls reject when the master closes, for each reason', limit, async () => {
  for (const reason of ['close', 'drop', 'write'] as const) {
    const { clock, connection, master } = setup();
    if (reason === 'write') connection.write = () => { throw new Error('connection is closed'); };
    const results = [track(master.readHolding(1, 0, 1)), track(master.readHolding(2, 0, 1))];
    await clock.advance(1);
    if (reason === 'close') master.close();
    if (reason === 'drop') connection.drop();
    results.push(track(master.readHolding(3, 0, 1)));
    await settle();
    assert.deepEqual(results.map(result => result.state), ['rejected', 'rejected', 'rejected'], reason);
    assert.equal(connection.closed, true, reason);
    assert.equal(clock.pending, 0, reason);
  }
});
