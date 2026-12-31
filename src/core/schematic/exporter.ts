import { encodeVarIntArray, nbt, TagType, writeNbt, type NbtCompoundTag, type NbtTag } from './nbt';
import type { SchematicData } from './types';

function plainValueToNbt(value: unknown): NbtTag {
  if (typeof value === 'string') return nbt.string(value);
  if (typeof value === 'boolean') return nbt.byte(value ? 1 : 0);
  if (typeof value === 'number') {
    return Number.isInteger(value) ? nbt.int(value) : nbt.double(value);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return nbt.list(TagType.End, []);
    const items = value.map(plainValueToNbt);
    return nbt.list(items[0].type, items);
  }
  if (value && typeof value === 'object') {
    const fields: Record<string, NbtTag> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined && v !== null) {
        fields[k] = plainValueToNbt(v);
      }
    }
    return nbt.compound(fields);
  }
  return nbt.string(String(value ?? ''));
}

/**
 * Exports a SchematicData object into a GZIP-compressed Sponge v2 `.schem` binary
 * compatible with WorldEdit, FAWE, Axiom, and Litematica.
 */
export function exportSpongeV2(schematic: SchematicData): Uint8Array {
  // Compact palette to only used block states
  const remapped = new Uint16Array(schematic.blocks.length);
  const oldToNew = new Map<number, number>();
  const paletteEntries: Record<string, NbtTag> = {};
  let nextId = 0;

  for (let i = 0; i < schematic.blocks.length; i++) {
    const oldIdx = schematic.blocks[i];
    let newIdx = oldToNew.get(oldIdx);
    if (newIdx === undefined) {
      newIdx = nextId++;
      oldToNew.set(oldIdx, newIdx);
      const state = schematic.palette[oldIdx];
      paletteEntries[state ? state.raw : 'minecraft:air'] = nbt.int(newIdx);
    }
    remapped[i] = newIdx;
  }

  const blockData = encodeVarIntArray(remapped);

  const blockEntityTags: NbtCompoundTag[] = [];
  for (const be of schematic.blockEntities.values()) {
    if (be.rawNbt) {
      // Ensure Pos and Id match current coordinates
      const clone: Record<string, NbtTag> = { ...be.rawNbt.value };
      clone.Pos = nbt.intArray(new Int32Array([be.x, be.y, be.z]));
      clone.Id = nbt.string(be.id);
      blockEntityTags.push(nbt.compound(clone));
    } else {
      const fields: Record<string, NbtTag> = {};
      for (const [k, v] of Object.entries(be.plain)) {
        if (k === 'Pos' || k === 'Id') continue;
        fields[k] = plainValueToNbt(v);
      }
      fields.Pos = nbt.intArray(new Int32Array([be.x, be.y, be.z]));
      fields.Id = nbt.string(be.id);
      blockEntityTags.push(nbt.compound(fields));
    }
  }

  const metadataFields: Record<string, NbtTag> = {
    Name: nbt.string(schematic.name),
    WEOffsetX: nbt.int(schematic.offset[0]),
    WEOffsetY: nbt.int(schematic.offset[1]),
    WEOffsetZ: nbt.int(schematic.offset[2]),
  };
  for (const [k, v] of Object.entries(schematic.metadata)) {
    if (!(k in metadataFields) && (typeof v === 'string' || typeof v === 'number')) {
      metadataFields[k] = plainValueToNbt(v);
    }
  }

  const root = nbt.compound({
    Version: nbt.int(2),
    DataVersion: nbt.int(schematic.dataVersion || 3465),
    Width: nbt.short(schematic.width),
    Height: nbt.short(schematic.height),
    Length: nbt.short(schematic.length),
    Offset: nbt.intArray(new Int32Array(schematic.offset)),
    PaletteMax: nbt.int(nextId),
    Palette: nbt.compound(paletteEntries),
    BlockData: nbt.byteArray(blockData),
    BlockEntities: nbt.list(TagType.Compound, blockEntityTags),
    Metadata: nbt.compound(metadataFields),
  });

  return writeNbt('Schematic', root, { gzip: true });
}
