import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ModbusError, ModbusTcpClient } from '../src/frames.ts';
import { FakeClock, FakeConnection, settle } from './fakes.ts';

const limit = { timeout: 5000 };
const bytes = (...values: number[]) => Uint8Array.from(values);
const join = (...parts: Uint8Array[]) => Uint8Array.from(parts.flatMap(part => [...part]));
const frame = (id: number, unit: number, ...pdu: number[]) =>
  bytes(id >> 8, id & 255, 0, 0, 0, pdu.length + 1, unit, ...pdu);
const READ = bytes(3, 0, 0, 0, 1);

function setup(options: Partial<{ timeoutMs: number; maxOutstanding: number }> = {}) {
  const clock = new FakeClock(), connection = new FakeConnection();
  const client = new ModbusTcpClient(clock, connection, { timeoutMs: 1000, maxOutstanding: 8, ...options });
  return { clock, connection, client };
}

function track(promise: Promise<Uint8Array>) {
  const result: { state: 'pending' | 'resolved' | 'rejected'; value?: number[]; error?: unknown } = { state: 'pending' };
  promise.then(value => { result.state = 'resolved'; result.value = [...value]; },
    error => { result.state = 'rejected'; result.error = error; });
  return result;
}

test('writes the documented frame and resolves with the response PDU', limit, async () => {
  const { connection, client } = setup();
  const result = track(client.request(17, bytes(3, 0, 107, 0, 1)));
  assert.deepEqual([...join(...connection.written)], [0, 0, 0, 0, 0, 6, 17, 3, 0, 107, 0, 1]);
  connection.receive(frame(0, 17, 3, 2, 18, 52));
  await settle();
  assert.deepEqual(result, { state: 'resolved', value: [3, 2, 18, 52] });
});

test('sends later requests without waiting and matches answers in any order', limit, async () => {
  const { connection, client } = setup();
  const results = [1, 2, 3].map(unit => track(client.request(unit, READ)));
  assert.deepEqual([...join(...connection.written)],
    [...frame(0, 1, ...READ), ...frame(1, 2, ...READ), ...frame(2, 3, ...READ)]);
  for (const id of [2, 0, 1]) connection.receive(frame(id, id + 1, 3, 2, 0, id));
  await settle();
  assert.deepEqual(results.map(result => result.value), [[3, 2, 0, 0], [3, 2, 0, 1], [3, 2, 0, 2]]);
});

test('accepts responses in pieces of one byte', limit, async () => {
  const { connection, client } = setup();
  const results = [track(client.request(1, READ)), track(client.request(1, READ))];
  for (const byte of join(frame(0, 1, 3, 2, 0, 5), frame(1, 1, 3, 2, 0, 6))) connection.receive(bytes(byte));
  await settle();
  assert.deepEqual(results.map(result => result.value), [[3, 2, 0, 5], [3, 2, 0, 6]]);
});

test('accepts several responses and the start of another in one piece', limit, async () => {
  const { connection, client } = setup();
  const results = [0, 1, 2].map(() => track(client.request(1, READ)));
  const all = join(frame(0, 1, 3, 2, 0, 5), frame(1, 1, 3, 2, 0, 6), frame(2, 1, 3, 2, 0, 7));
  connection.receive(all.slice(0, 25));
  await settle();
  assert.deepEqual(results.map(result => result.state), ['resolved', 'resolved', 'pending']);
  connection.receive(all.slice(25));
  await settle();
  assert.deepEqual(results.map(result => result.value), [[3, 2, 0, 5], [3, 2, 0, 6], [3, 2, 0, 7]]);
});

test('accepts frames of the largest size', limit, async () => {
  const { connection, client } = setup();
  const pdu = new Uint8Array(253).fill(3);
  const result = track(client.request(1, pdu));
  assert.equal(join(...connection.written).length, 260);
  connection.receive(frame(0, 1, ...pdu));
  await settle();
  assert.deepEqual(result.value, [...pdu]);
});

test('rejects with the code of an exception response', limit, async () => {
  const { connection, client } = setup();
  const result = track(client.request(1, READ));
  connection.receive(frame(0, 1, 0x83, 2));
  await settle();
  assert.equal(result.state, 'rejected');
  assert.ok(result.error instanceof ModbusError);
  assert.equal(result.error.code, 2);
});

test('ignores frames that answer no outstanding request', limit, async () => {
  const { connection, client } = setup();
  const result = track(client.request(1, READ));
  connection.receive(join(frame(9, 1, 3, 2, 0, 1), frame(0, 2, 3, 2, 0, 2), frame(0, 1, 4, 2, 0, 3), frame(0, 1, 0x84, 2)));
  await settle();
  assert.equal(result.state, 'pending');
  connection.receive(frame(0, 1, 3, 2, 0, 4));
  await settle();
  assert.deepEqual(result.value, [3, 2, 0, 4]);
  assert.equal(connection.closed, false);
});

test('a request times out and the connection stays in use', limit, async () => {
  const { clock, connection, client } = setup({ maxOutstanding: 1 });
  const first = track(client.request(1, READ));
  await clock.advance(900);
  assert.equal(first.state, 'pending');
  await clock.advance(200);
  assert.equal(first.state, 'rejected');
  const second = track(client.request(1, READ));
  connection.receive(join(frame(0, 1, 3, 2, 0, 1), frame(1, 1, 3, 2, 0, 2)));
  await settle();
  assert.deepEqual(second.value, [3, 2, 0, 2]);
});

test('a timeout in the middle of a response does not disturb the next one', limit, async () => {
  const { clock, connection, client } = setup();
  const first = track(client.request(1, READ));
  const late = frame(0, 1, 3, 2, 0, 1);
  connection.receive(late.slice(0, 8));
  await clock.advance(1100);
  assert.equal(first.state, 'rejected');
  const second = track(client.request(1, READ));
  connection.receive(late.slice(8));
  connection.receive(frame(1, 1, 3, 2, 0, 2));
  await settle();
  assert.deepEqual(second.value, [3, 2, 0, 2]);
});

test('IDs stay unique among outstanding requests after 65535', limit, async () => {
  const { connection, client } = setup({ maxOutstanding: 2000 });
  const old = track(client.request(1, READ));
  for (let id = 1; id <= 65535; id++) {
    client.request(1, READ).catch(() => {});
    connection.receive(frame(id, 1, 3, 2, 0, 9));
    if (id % 1000 === 0) await settle();
  }
  await settle();
  connection.written.length = 0;
  const next = track(client.request(1, READ));
  const sent = join(...connection.written);
  const id = sent[0]! * 256 + sent[1]!;
  assert.notEqual(id, 0);
  connection.receive(join(frame(id, 1, 3, 2, 0, 2), frame(0, 1, 3, 2, 0, 1)));
  await settle();
  assert.deepEqual([old.value, next.value], [[3, 2, 0, 1], [3, 2, 0, 2]]);
});

test('rejects calls over the limit until a request finishes', limit, async () => {
  const { connection, client } = setup({ maxOutstanding: 2 });
  client.request(1, READ).catch(() => {});
  client.request(1, READ).catch(() => {});
  const sent = join(...connection.written).length;
  const refused = track(client.request(1, READ));
  await settle();
  assert.equal(refused.state, 'rejected');
  assert.equal(join(...connection.written).length, sent);
  connection.receive(frame(0, 1, 3, 2, 0, 1));
  await settle();
  const accepted = track(client.request(1, READ));
  connection.receive(frame(2, 1, 3, 2, 0, 3));
  await settle();
  assert.deepEqual(accepted.value, [3, 2, 0, 3]);
});

test('rejects invalid arguments without writing', limit, async () => {
  const { connection, client } = setup();
  const results = [
    client.request(256, READ), client.request(-1, READ), client.request(1.5, READ), client.request(1, bytes()),
    client.request(1, new Uint8Array(254).fill(3)), client.request(1, bytes(0)), client.request(1, bytes(0x83, 1)),
  ].map(track);
  await settle();
  assert.deepEqual(results.map(result => result.state), results.map(() => 'rejected'));
  assert.equal(connection.written.length, 0);
});

test('closes on a header that cannot be valid, after the frames before it', limit, async () => {
  for (const header of [[0, 1, 0, 1], [0, 1, 0, 0, 0, 0], [0, 1, 0, 0, 0, 1], [0, 1, 0, 0, 0, 255], [0, 1, 0, 0, 1, 4]]) {
    const { clock, connection, client } = setup();
    const results = [track(client.request(1, READ)), track(client.request(1, READ))];
    connection.receive(join(frame(0, 1, 3, 2, 0, 1), bytes(...header)));
    await settle();
    assert.deepEqual(results.map(result => result.state), ['resolved', 'rejected'], `header ${header}`);
    assert.equal(connection.closed, true);
    assert.equal(clock.pending, 0);
  }
});

test('every request settles when the connection ends or the client closes', limit, async () => {
  for (const end of ['drop', 'close'] as const) {
    const { clock, connection, client } = setup();
    const results = [track(client.request(1, READ)), track(client.request(2, READ))];
    if (end === 'drop') connection.drop(); else client.close();
    results.push(track(client.request(3, READ)));
    await settle();
    assert.deepEqual(results.map(result => result.state), ['rejected', 'rejected', 'rejected'], end);
    assert.equal(connection.closed, true);
    assert.equal(clock.pending, 0);
  }
});

test('a write that throws rejects the call', limit, async () => {
  const { clock, connection, client } = setup();
  connection.write = () => { throw new Error('connection is closed'); };
  let result: ReturnType<typeof track> | undefined;
  assert.doesNotThrow(() => { result = track(client.request(1, READ)); });
  await clock.advance(1100);
  assert.equal(result?.state, 'rejected');
  assert.equal(clock.pending, 0);
});

test('no timer is left when no request is outstanding', limit, async () => {
  const { clock, connection, client } = setup();
  client.request(1, READ).catch(() => {});
  client.request(1, READ).catch(() => {});
  connection.receive(join(frame(0, 1, 3, 2, 0, 1), frame(1, 1, 0x83, 1)));
  await settle();
  assert.equal(clock.pending, 0);
});
