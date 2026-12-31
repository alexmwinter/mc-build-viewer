import { describe, expect, it } from 'vitest';
import {
  decodeVarIntArray,
  encodeVarIntArray,
  isGzipped,
  nbt,
  nbtToPlain,
  parseNbt,
  TagType,
  writeNbt,
} from '../nbt';

describe('NBT & VarInt Codec', () => {
  it('round-trips all NBT tag types with GZIP compression', () => {
    const compound = nbt.compound({
      b: nbt.byte(-42),
      s: nbt.short(1234),
      i: nbt.int(-987654),
      l: nbt.long(123456789012345n),
      f: nbt.float(3.5),
      d: nbt.double(2.718281828),
      str: nbt.string('minecraft:observer[facing=north]'),
      ba: nbt.byteArray(new Int8Array([1, -2, 127, -128])),
      ia: nbt.intArray(new Int32Array([10, -20, 30])),
      la: nbt.longArray(new BigInt64Array([1n, -9999999999n])),
      list: nbt.list(TagType.String, [nbt.string('alpha'), nbt.string('beta')]),
      nested: nbt.compound({
        flag: nbt.byte(1),
      }),
    });

    const encoded = writeNbt('TestRoot', compound, { gzip: true });
    expect(isGzipped(encoded)).toBe(true);

    const parsed = parseNbt(encoded);
    expect(parsed.name).toBe('TestRoot');
    const plain = nbtToPlain(parsed.root) as Record<string, unknown>;

    expect(plain.b).toBe(-42);
    expect(plain.s).toBe(1234);
    expect(plain.i).toBe(-987654);
    expect(plain.l).toBe('123456789012345');
    expect(plain.f).toBe(3.5);
    expect(plain.d).toBeCloseTo(2.718281828, 6);
    expect(plain.str).toBe('minecraft:observer[facing=north]');
    expect(plain.ba).toEqual([1, -2, 127, -128]);
    expect(plain.ia).toEqual([10, -20, 30]);
    expect(plain.la).toEqual(['1', '-9999999999']);
    expect(plain.list).toEqual(['alpha', 'beta']);
    expect(plain.nested).toEqual({ flag: 1 });
  });

  it('encodes and decodes multi-byte Sponge VarInts accurately', () => {
    const input = new Uint16Array([0, 1, 127, 128, 255, 1024, 16384, 30000]);
    const encoded = encodeVarIntArray(input);
    const decoded = decodeVarIntArray(encoded, input.length);
    expect(Array.from(decoded)).toEqual(Array.from(input));
  });
});
