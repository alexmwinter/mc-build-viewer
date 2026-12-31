import { gunzipSync, gzipSync } from 'fflate';

export const enum TagType {
  End = 0,
  Byte = 1,
  Short = 2,
  Int = 3,
  Long = 4,
  Float = 5,
  Double = 6,
  ByteArray = 7,
  String = 8,
  List = 9,
  Compound = 10,
  IntArray = 11,
  LongArray = 12,
}

export interface NbtByteTag {
  type: TagType.Byte;
  value: number;
}
export interface NbtShortTag {
  type: TagType.Short;
  value: number;
}
export interface NbtIntTag {
  type: TagType.Int;
  value: number;
}
export interface NbtLongTag {
  type: TagType.Long;
  value: bigint;
}
export interface NbtFloatTag {
  type: TagType.Float;
  value: number;
}
export interface NbtDoubleTag {
  type: TagType.Double;
  value: number;
}
export interface NbtByteArrayTag {
  type: TagType.ByteArray;
  value: Int8Array;
}
export interface NbtStringTag {
  type: TagType.String;
  value: string;
}
export interface NbtListTag {
  type: TagType.List;
  itemType: TagType;
  value: NbtTag[];
}
export interface NbtCompoundTag {
  type: TagType.Compound;
  value: Record<string, NbtTag>;
}
export interface NbtIntArrayTag {
  type: TagType.IntArray;
  value: Int32Array;
}
export interface NbtLongArrayTag {
  type: TagType.LongArray;
  value: BigInt64Array;
}

export type NbtTag =
  | NbtByteTag
  | NbtShortTag
  | NbtIntTag
  | NbtLongTag
  | NbtFloatTag
  | NbtDoubleTag
  | NbtByteArrayTag
  | NbtStringTag
  | NbtListTag
  | NbtCompoundTag
  | NbtIntArrayTag
  | NbtLongArrayTag;

export interface ParsedNbt {
  name: string;
  root: NbtCompoundTag;
}

const textDecoder = new TextDecoder('utf-8');
const textEncoder = new TextEncoder();

export function isGzipped(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

class BinaryReader {
  private view: DataView;
  private bytes: Uint8Array;
  private offset = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  readUint8(): number {
    const v = this.view.getUint8(this.offset);
    this.offset += 1;
    return v;
  }

  readInt8(): number {
    const v = this.view.getInt8(this.offset);
    this.offset += 1;
    return v;
  }

  readInt16(): number {
    const v = this.view.getInt16(this.offset, false);
    this.offset += 2;
    return v;
  }

  readUint16(): number {
    const v = this.view.getUint16(this.offset, false);
    this.offset += 2;
    return v;
  }

  readInt32(): number {
    const v = this.view.getInt32(this.offset, false);
    this.offset += 4;
    return v;
  }

  readInt64(): bigint {
    const v = this.view.getBigInt64(this.offset, false);
    this.offset += 8;
    return v;
  }

  readFloat32(): number {
    const v = this.view.getFloat32(this.offset, false);
    this.offset += 4;
    return v;
  }

  readFloat64(): number {
    const v = this.view.getFloat64(this.offset, false);
    this.offset += 8;
    return v;
  }

  readString(): string {
    const len = this.readUint16();
    const slice = this.bytes.subarray(this.offset, this.offset + len);
    this.offset += len;
    return textDecoder.decode(slice);
  }

  readByteArray(): Int8Array {
    const len = this.readInt32();
    const arr = new Int8Array(len);
    for (let i = 0; i < len; i++) {
      arr[i] = this.view.getInt8(this.offset + i);
    }
    this.offset += len;
    return arr;
  }

  readIntArray(): Int32Array {
    const len = this.readInt32();
    const arr = new Int32Array(len);
    for (let i = 0; i < len; i++) {
      arr[i] = this.view.getInt32(this.offset + i * 4, false);
    }
    this.offset += len * 4;
    return arr;
  }

  readLongArray(): BigInt64Array {
    const len = this.readInt32();
    const arr = new BigInt64Array(len);
    for (let i = 0; i < len; i++) {
      arr[i] = this.view.getBigInt64(this.offset + i * 8, false);
    }
    this.offset += len * 8;
    return arr;
  }

  readPayload(tagType: TagType): NbtTag {
    switch (tagType) {
      case TagType.Byte:
        return { type: TagType.Byte, value: this.readInt8() };
      case TagType.Short:
        return { type: TagType.Short, value: this.readInt16() };
      case TagType.Int:
        return { type: TagType.Int, value: this.readInt32() };
      case TagType.Long:
        return { type: TagType.Long, value: this.readInt64() };
      case TagType.Float:
        return { type: TagType.Float, value: this.readFloat32() };
      case TagType.Double:
        return { type: TagType.Double, value: this.readFloat64() };
      case TagType.ByteArray:
        return { type: TagType.ByteArray, value: this.readByteArray() };
      case TagType.String:
        return { type: TagType.String, value: this.readString() };
      case TagType.List: {
        const itemType = this.readUint8() as TagType;
        const length = this.readInt32();
        const value: NbtTag[] = [];
        for (let i = 0; i < length; i++) {
          value.push(this.readPayload(itemType));
        }
        return { type: TagType.List, itemType, value };
      }
      case TagType.Compound: {
        const value: Record<string, NbtTag> = {};
        while (true) {
          const childType = this.readUint8() as TagType;
          if (childType === TagType.End) break;
          const childName = this.readString();
          value[childName] = this.readPayload(childType);
        }
        return { type: TagType.Compound, value };
      }
      case TagType.IntArray:
        return { type: TagType.IntArray, value: this.readIntArray() };
      case TagType.LongArray:
        return { type: TagType.LongArray, value: this.readLongArray() };
      default:
        throw new Error(`Unsupported NBT tag type: ${tagType}`);
    }
  }
}

class BinaryWriter {
  private buf: Uint8Array;
  private view: DataView;
  private offset = 0;

  constructor(initialCapacity = 4096) {
    this.buf = new Uint8Array(initialCapacity);
    this.view = new DataView(this.buf.buffer);
  }

  private ensure(extra: number): void {
    const needed = this.offset + extra;
    if (needed <= this.buf.length) return;
    let newSize = this.buf.length * 2;
    while (newSize < needed) newSize *= 2;
    const next = new Uint8Array(newSize);
    next.set(this.buf);
    this.buf = next;
    this.view = new DataView(this.buf.buffer);
  }

  writeUint8(v: number): void {
    this.ensure(1);
    this.view.setUint8(this.offset, v);
    this.offset += 1;
  }

  writeInt8(v: number): void {
    this.ensure(1);
    this.view.setInt8(this.offset, v);
    this.offset += 1;
  }

  writeInt16(v: number): void {
    this.ensure(2);
    this.view.setInt16(this.offset, v, false);
    this.offset += 2;
  }

  writeUint16(v: number): void {
    this.ensure(2);
    this.view.setUint16(this.offset, v, false);
    this.offset += 2;
  }

  writeInt32(v: number): void {
    this.ensure(4);
    this.view.setInt32(this.offset, v, false);
    this.offset += 4;
  }

  writeInt64(v: bigint): void {
    this.ensure(8);
    this.view.setBigInt64(this.offset, v, false);
    this.offset += 8;
  }

  writeFloat32(v: number): void {
    this.ensure(4);
    this.view.setFloat32(this.offset, v, false);
    this.offset += 4;
  }

  writeFloat64(v: number): void {
    this.ensure(8);
    this.view.setFloat64(this.offset, v, false);
    this.offset += 8;
  }

  writeString(str: string): void {
    const encoded = textEncoder.encode(str);
    this.writeUint16(encoded.length);
    this.ensure(encoded.length);
    this.buf.set(encoded, this.offset);
    this.offset += encoded.length;
  }

  writePayload(tag: NbtTag): void {
    switch (tag.type) {
      case TagType.Byte:
        this.writeInt8(tag.value);
        break;
      case TagType.Short:
        this.writeInt16(tag.value);
        break;
      case TagType.Int:
        this.writeInt32(tag.value);
        break;
      case TagType.Long:
        this.writeInt64(tag.value);
        break;
      case TagType.Float:
        this.writeFloat32(tag.value);
        break;
      case TagType.Double:
        this.writeFloat64(tag.value);
        break;
      case TagType.ByteArray:
        this.writeInt32(tag.value.length);
        this.ensure(tag.value.length);
        for (let i = 0; i < tag.value.length; i++) {
          this.view.setInt8(this.offset + i, tag.value[i]);
        }
        this.offset += tag.value.length;
        break;
      case TagType.String:
        this.writeString(tag.value);
        break;
      case TagType.List:
        this.writeUint8(tag.itemType);
        this.writeInt32(tag.value.length);
        for (const item of tag.value) {
          this.writePayload(item);
        }
        break;
      case TagType.Compound:
        for (const [k, v] of Object.entries(tag.value)) {
          this.writeUint8(v.type);
          this.writeString(k);
          this.writePayload(v);
        }
        this.writeUint8(TagType.End);
        break;
      case TagType.IntArray:
        this.writeInt32(tag.value.length);
        this.ensure(tag.value.length * 4);
        for (let i = 0; i < tag.value.length; i++) {
          this.view.setInt32(this.offset + i * 4, tag.value[i], false);
        }
        this.offset += tag.value.length * 4;
        break;
      case TagType.LongArray:
        this.writeInt32(tag.value.length);
        this.ensure(tag.value.length * 8);
        for (let i = 0; i < tag.value.length; i++) {
          this.view.setBigInt64(this.offset + i * 8, tag.value[i], false);
        }
        this.offset += tag.value.length * 8;
        break;
    }
  }

  toUint8Array(): Uint8Array {
    return this.buf.slice(0, this.offset);
  }
}

export function parseNbt(input: Uint8Array): ParsedNbt {
  const rawBytes = isGzipped(input) ? gunzipSync(input) : input;
  const reader = new BinaryReader(rawBytes);
  const rootType = reader.readUint8() as TagType;
  if (rootType !== TagType.Compound) {
    throw new Error(`Expected root NBT compound tag (10), got ${rootType}`);
  }
  const name = reader.readString();
  const root = reader.readPayload(TagType.Compound) as NbtCompoundTag;
  return { name, root };
}

export function writeNbt(
  name: string,
  root: NbtCompoundTag,
  options: { gzip?: boolean } = { gzip: true }
): Uint8Array {
  const writer = new BinaryWriter();
  writer.writeUint8(TagType.Compound);
  writer.writeString(name);
  writer.writePayload(root);
  const raw = writer.toUint8Array();
  return options.gzip === false ? raw : gzipSync(raw);
}

/** Decode Sponge VarInt byte array into palette index array */
export function decodeVarIntArray(bytes: Int8Array | Uint8Array, expectedCount: number): Uint16Array {
  const out = new Uint16Array(expectedCount);
  let outIdx = 0;
  let i = 0;
  const len = bytes.length;

  while (i < len && outIdx < expectedCount) {
    let value = 0;
    let shift = 0;
    while (i < len) {
      const b = bytes[i++] & 0xff;
      value |= (b & 0x7f) << shift;
      if ((b & 0x80) === 0) break;
      shift += 7;
      if (shift > 35) {
        throw new Error('Malformed VarInt in schematic BlockData');
      }
    }
    out[outIdx++] = value;
  }

  return out;
}

/** Encode palette index array into Sponge VarInt Int8Array */
export function encodeVarIntArray(values: Uint16Array): Int8Array {
  const out: number[] = [];
  for (let i = 0; i < values.length; i++) {
    let v = values[i] >>> 0;
    while (true) {
      if ((v & ~0x7f) === 0) {
        out.push(v & 0x7f);
        break;
      }
      out.push((v & 0x7f) | 0x80);
      v >>>= 7;
    }
  }
  const arr = new Int8Array(out.length);
  for (let i = 0; i < out.length; i++) {
    arr[i] = out[i] > 127 ? out[i] - 256 : out[i];
  }
  return arr;
}

/** Convert an NBT tag tree into plain JSON-friendly JS values for UI inspection */
export function nbtToPlain(tag: NbtTag): unknown {
  switch (tag.type) {
    case TagType.Byte:
    case TagType.Short:
    case TagType.Int:
    case TagType.Float:
    case TagType.Double:
    case TagType.String:
      return tag.value;
    case TagType.Long:
      return tag.value.toString();
    case TagType.ByteArray:
      return Array.from(tag.value);
    case TagType.IntArray:
      return Array.from(tag.value);
    case TagType.LongArray:
      return Array.from(tag.value, (v) => v.toString());
    case TagType.List:
      return tag.value.map(nbtToPlain);
    case TagType.Compound: {
      const obj: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(tag.value)) {
        obj[k] = nbtToPlain(v);
      }
      return obj;
    }
  }
}

export const nbt = {
  byte: (value: number): NbtByteTag => ({ type: TagType.Byte, value }),
  short: (value: number): NbtShortTag => ({ type: TagType.Short, value }),
  int: (value: number): NbtIntTag => ({ type: TagType.Int, value }),
  long: (value: bigint): NbtLongTag => ({ type: TagType.Long, value }),
  float: (value: number): NbtFloatTag => ({ type: TagType.Float, value }),
  double: (value: number): NbtDoubleTag => ({ type: TagType.Double, value }),
  byteArray: (value: Int8Array): NbtByteArrayTag => ({ type: TagType.ByteArray, value }),
  string: (value: string): NbtStringTag => ({ type: TagType.String, value }),
  list: (itemType: TagType, value: NbtTag[]): NbtListTag => ({ type: TagType.List, itemType, value }),
  compound: (value: Record<string, NbtTag>): NbtCompoundTag => ({ type: TagType.Compound, value }),
  intArray: (value: Int32Array): NbtIntArrayTag => ({ type: TagType.IntArray, value }),
  longArray: (value: BigInt64Array): NbtLongArrayTag => ({ type: TagType.LongArray, value }),
};
