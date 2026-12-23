# Register decoder

Create `src/practice.ts`: it turns the 16-bit registers read from a device into named values.

```ts
export type FieldType = 'u16' | 'i16' | 'u32' | 'i32' | 'f32';
export interface Field {
  name: string;
  at: number;
  type: FieldType;
  lowWordFirst?: boolean;
  scale?: number;
}
export function decode(registers: readonly number[], fields: readonly Field[]): Map<string, number | null>;
```

- `registers` holds integers from 0 to 65535. `at` is the index of the field's first register, an integer of 0 or more.
- `u16` and `i16` use one register. The other types use two, `at` and `at + 1`.
- For the types with two registers, the first one holds the high 16 bits. If `lowWordFirst` is true, the first one holds the low 16 bits.
- `u16` and `u32` are unsigned. `i16` and `i32` are signed, in two's complement. `f32` is an IEEE 754 single-precision number.
- The value is the decoded number multiplied by `scale`. Without `scale` it is the decoded number.
- The value is `null` if any register of the field is outside `registers`, or if an `f32` is infinite or not a number.
- The map has one entry for each field, in the order of `fields`. Field names are unique.
- The function does not change its arguments and does not throw for the inputs described here.
