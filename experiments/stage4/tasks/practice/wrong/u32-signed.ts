export type FieldType = 'u16' | 'i16' | 'u32' | 'i32' | 'f32';
export interface Field {
  name: string;
  at: number;
  type: FieldType;
  lowWordFirst?: boolean;
  scale?: number;
}

function raw(registers: readonly number[], { at, type, lowWordFirst }: Field): number | null {
  const first = registers[at], view = new DataView(new ArrayBuffer(4));
  if (first === undefined) return null;
  if (type === 'u16') return first;
  if (type === 'i16') return first >= 0x8000 ? first - 0x10000 : first;
  const second = registers[at + 1];
  if (second === undefined) return null;
  if (type === 'u32' && lowWordFirst) return (second << 16) | first;
  view.setUint16(lowWordFirst ? 2 : 0, first);
  view.setUint16(lowWordFirst ? 0 : 2, second);
  if (type === 'u32') return (first << 16) | second;
  if (type === 'i32') return view.getInt32(0);
  const value = view.getFloat32(0);
  return Number.isFinite(value) ? value : null;
}

export function decode(registers: readonly number[], fields: readonly Field[]): Map<string, number | null> {
  return new Map(fields.map(field => {
    const value = raw(registers, field);
    return [field.name, value === null ? null : value * (field.scale ?? 1)];
  }));
}
