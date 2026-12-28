import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decode, type Field } from '../src/practice.ts';

const limit = { timeout: 5000 };
const one = (registers: number[], field: Omit<Field, 'name'>) => decode(registers, [{ name: 'x', ...field }]).get('x');

test('decodes one register without a sign', limit, () => {
  assert.equal(one([1, 65535], { at: 1, type: 'u16' }), 65535);
});

test('decodes one register with a sign', limit, () => {
  assert.deepEqual([0x7fff, 0x8000, 0xffff].map(value => one([value], { at: 0, type: 'i16' })), [32767, -32768, -1]);
});

test('decodes two registers without a sign', limit, () => {
  assert.equal(one([0x8000, 1], { at: 0, type: 'u32' }), 2147483649);
});

test('decodes two registers with a sign', limit, () => {
  assert.equal(one([0xffff, 0xfffe], { at: 0, type: 'i32' }), -2);
});

test('decodes a floating-point number', limit, () => {
  assert.equal(one([0x4148, 0], { at: 0, type: 'f32' }), 12.5);
});

test('supports the low word first for every type with two registers', limit, () => {
  assert.equal(one([1, 0x8000], { at: 0, type: 'u32', lowWordFirst: true }), 2147483649);
  assert.equal(one([0xfffe, 0xffff], { at: 0, type: 'i32', lowWordFirst: true }), -2);
  assert.equal(one([0, 0x4148], { at: 0, type: 'f32', lowWordFirst: true }), 12.5);
});

test('applies the scale', limit, () => {
  assert.equal(one([0xfff6], { at: 0, type: 'i16', scale: 0.5 }), -5);
  assert.equal(one([7], { at: 0, type: 'u16', scale: 0 }), 0);
});

test('gives null when a register is missing', limit, () => {
  assert.equal(one([1, 2], { at: 2, type: 'u16' }), null);
  assert.equal(one([1, 2], { at: 1, type: 'u32' }), null);
  assert.equal(one([1, 2], { at: 1, type: 'f32', lowWordFirst: true }), null);
});

test('gives null for a floating-point value that is not finite', limit, () => {
  assert.equal(one([0x7fc0, 0], { at: 0, type: 'f32' }), null);
  assert.equal(one([0xff80, 0], { at: 0, type: 'f32' }), null);
});

test('keeps the order of the fields', limit, () => {
  const fields: Field[] = [{ name: 'b', at: 1, type: 'u16' }, { name: 'a', at: 0, type: 'u16' }, { name: 'c', at: 9, type: 'u16' }];
  assert.deepEqual([...decode([10, 20], fields)], [['b', 20], ['a', 10], ['c', null]]);
});
