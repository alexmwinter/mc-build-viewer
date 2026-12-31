import {
  decodeVarIntArray,
  nbtToPlain,
  parseNbt,
  TagType,
  type NbtCompoundTag,
  type NbtTag,
} from './nbt';
import { legacyBlockToModern } from './legacyBlocks';
import {
  parseBlockStateString,
  posKey,
  type BlockEntityRecord,
  type BlockState,
  type SchematicData,
} from './types';

function getNumber(compound: Record<string, NbtTag>, key: string, fallback = 0): number {
  const tag = compound[key];
  if (!tag) return fallback;
  if (
    tag.type === TagType.Byte ||
    tag.type === TagType.Short ||
    tag.type === TagType.Int ||
    tag.type === TagType.Float ||
    tag.type === TagType.Double
  ) {
    return tag.value;
  }
  return fallback;
}

function getIntArray3(compound: Record<string, NbtTag>, key: string): [number, number, number] {
  const tag = compound[key];
  if (tag && tag.type === TagType.IntArray && tag.value.length >= 3) {
    return [tag.value[0], tag.value[1], tag.value[2]];
  }
  return [0, 0, 0];
}

function parseBlockEntitiesList(
  listTag: NbtTag | undefined,
  isV3: boolean
): Map<string, BlockEntityRecord> {
  const map = new Map<string, BlockEntityRecord>();
  if (!listTag || listTag.type !== TagType.List) return map;

  for (const item of listTag.value) {
    if (item.type !== TagType.Compound) continue;
    const fields = item.value;

    let x = 0;
    let y = 0;
    let z = 0;
    const posTag = fields.Pos;
    if (posTag && posTag.type === TagType.IntArray && posTag.value.length >= 3) {
      x = posTag.value[0];
      y = posTag.value[1];
      z = posTag.value[2];
    } else if (fields.x && fields.y && fields.z) {
      x = getNumber(fields, 'x');
      y = getNumber(fields, 'y');
      z = getNumber(fields, 'z');
    }

    const idTag = fields.Id ?? fields.id;
    const id = idTag && idTag.type === TagType.String ? idTag.value : 'minecraft:block_entity';

    const dataSource: NbtCompoundTag =
      isV3 && fields.Data && fields.Data.type === TagType.Compound ? fields.Data : item;

    map.set(posKey(x, y, z), {
      x,
      y,
      z,
      id,
      plain: nbtToPlain(dataSource) as Record<string, unknown>,
      rawNbt: item,
    });
  }

  return map;
}

function parsePaletteCompound(paletteTag: NbtCompoundTag): BlockState[] {
  let maxIndex = 0;
  for (const tag of Object.values(paletteTag.value)) {
    if (tag.type === TagType.Int && tag.value > maxIndex) {
      maxIndex = tag.value;
    }
  }
  const palette: BlockState[] = new Array(maxIndex + 1);
  for (const [blockStr, tag] of Object.entries(paletteTag.value)) {
    if (tag.type === TagType.Int && tag.value >= 0) {
      palette[tag.value] = parseBlockStateString(blockStr);
    }
  }
  const air = parseBlockStateString('minecraft:air');
  for (let i = 0; i < palette.length; i++) {
    if (!palette[i]) palette[i] = air;
  }
  return palette;
}

export function loadSchematicFromBytes(bytes: Uint8Array, fileName: string): SchematicData {
  const { root } = parseNbt(bytes);
  const rootFields = root.value;

  // Sponge v3 may wrap everything under a "Schematic" compound tag
  const maybeWrapped =
    rootFields.Schematic && rootFields.Schematic.type === TagType.Compound
      ? rootFields.Schematic.value
      : rootFields;

  const version = getNumber(maybeWrapped, 'Version', 0);

  // 1. Sponge Schematic v3
  if (
    version === 3 ||
    (maybeWrapped.Blocks && maybeWrapped.Blocks.type === TagType.Compound)
  ) {
    const width = getNumber(maybeWrapped, 'Width');
    const height = getNumber(maybeWrapped, 'Height');
    const length = getNumber(maybeWrapped, 'Length');
    if (width <= 0 || height <= 0 || length <= 0) {
      throw new Error('Invalid schematic dimensions in Sponge v3 file.');
    }

    const blocksCompound = maybeWrapped.Blocks;
    if (!blocksCompound || blocksCompound.type !== TagType.Compound) {
      throw new Error('Missing Blocks compound in Sponge v3 schematic.');
    }

    const paletteTag = blocksCompound.value.Palette ?? blocksCompound.value.BlockPalette;
    const dataTag = blocksCompound.value.Data ?? blocksCompound.value.BlockData;

    if (!paletteTag || paletteTag.type !== TagType.Compound) {
      throw new Error('Missing Palette in Sponge v3 schematic.');
    }
    if (!dataTag || dataTag.type !== TagType.ByteArray) {
      throw new Error('Missing Block Data array in Sponge v3 schematic.');
    }

    const palette = parsePaletteCompound(paletteTag);
    const total = width * height * length;
    const blocks = decodeVarIntArray(dataTag.value, total);
    const offset = getIntArray3(maybeWrapped, 'Offset');
    const dataVersion = getNumber(maybeWrapped, 'DataVersion', 3465);
    const blockEntities = parseBlockEntitiesList(blocksCompound.value.BlockEntities, true);
    const metadata =
      maybeWrapped.Metadata && maybeWrapped.Metadata.type === TagType.Compound
        ? (nbtToPlain(maybeWrapped.Metadata) as Record<string, unknown>)
        : {};

    return {
      name: (typeof metadata.Name === 'string' && metadata.Name) || fileName.replace(/\.(schem|schematic)$/i, ''),
      format: 'sponge-v3',
      dataVersion,
      width,
      height,
      length,
      offset,
      palette,
      blocks,
      blockEntities,
      metadata,
    };
  }

  // 2. Sponge Schematic v2 (or v1)
  if (
    (maybeWrapped.Palette && maybeWrapped.Palette.type === TagType.Compound) &&
    (maybeWrapped.BlockData && maybeWrapped.BlockData.type === TagType.ByteArray)
  ) {
    const width = getNumber(maybeWrapped, 'Width');
    const height = getNumber(maybeWrapped, 'Height');
    const length = getNumber(maybeWrapped, 'Length');
    if (width <= 0 || height <= 0 || length <= 0) {
      throw new Error('Invalid schematic dimensions in Sponge v2 file.');
    }

    const palette = parsePaletteCompound(maybeWrapped.Palette);
    const total = width * height * length;
    const blocks = decodeVarIntArray(maybeWrapped.BlockData.value, total);
    const offset = getIntArray3(maybeWrapped, 'Offset');
    const dataVersion = getNumber(maybeWrapped, 'DataVersion', 3465);
    const blockEntities = parseBlockEntitiesList(
      maybeWrapped.BlockEntities ?? maybeWrapped.TileEntities,
      false
    );
    const metadata =
      maybeWrapped.Metadata && maybeWrapped.Metadata.type === TagType.Compound
        ? (nbtToPlain(maybeWrapped.Metadata) as Record<string, unknown>)
        : {};

    return {
      name: (typeof metadata.Name === 'string' && metadata.Name) || fileName.replace(/\.(schem|schematic)$/i, ''),
      format: 'sponge-v2',
      dataVersion,
      width,
      height,
      length,
      offset,
      palette,
      blocks,
      blockEntities,
      metadata,
    };
  }

  // 3. Legacy MCEdit .schematic
  if (
    rootFields.Blocks &&
    rootFields.Blocks.type === TagType.ByteArray &&
    rootFields.Data &&
    rootFields.Data.type === TagType.ByteArray
  ) {
    const width = getNumber(rootFields, 'Width');
    const height = getNumber(rootFields, 'Height');
    const length = getNumber(rootFields, 'Length');
    if (width <= 0 || height <= 0 || length <= 0) {
      throw new Error('Invalid schematic dimensions in legacy .schematic file.');
    }

    const legacyBlocks = rootFields.Blocks.value;
    const legacyData = rootFields.Data.value;
    const addBlocks =
      rootFields.AddBlocks && rootFields.AddBlocks.type === TagType.ByteArray
        ? rootFields.AddBlocks.value
        : null;

    const total = width * height * length;
    const blocks = new Uint16Array(total);
    const paletteMap = new Map<string, number>();
    const palette: BlockState[] = [];

    const getPaletteIndex = (blockStr: string): number => {
      let idx = paletteMap.get(blockStr);
      if (idx === undefined) {
        idx = palette.length;
        paletteMap.set(blockStr, idx);
        palette.push(parseBlockStateString(blockStr));
      }
      return idx;
    };

    for (let i = 0; i < total; i++) {
      let id = legacyBlocks[i] & 0xff;
      if (addBlocks) {
        const nibbleByte = addBlocks[i >> 1] & 0xff;
        const high = (i & 1) === 0 ? nibbleByte & 0x0f : (nibbleByte >> 4) & 0x0f;
        id |= high << 8;
      }
      const data = legacyData[i] & 0x0f;
      const modernStr = legacyBlockToModern(id, data);
      blocks[i] = getPaletteIndex(modernStr);
    }

    const offset: [number, number, number] = [
      getNumber(rootFields, 'WEOffsetX', 0),
      getNumber(rootFields, 'WEOffsetY', 0),
      getNumber(rootFields, 'WEOffsetZ', 0),
    ];

    const blockEntities = parseBlockEntitiesList(rootFields.TileEntities, false);

    return {
      name: fileName.replace(/\.(schem|schematic)$/i, ''),
      format: 'legacy',
      dataVersion: 1343,
      width,
      height,
      length,
      offset,
      palette,
      blocks,
      blockEntities,
      metadata: {
        Materials:
          rootFields.Materials && rootFields.Materials.type === TagType.String
            ? rootFields.Materials.value
            : 'Alpha',
      },
    };
  }

  throw new Error(
    'Unrecognized NBT schematic layout. Expected Sponge .schem (v2/v3) or legacy MCEdit .schematic.'
  );
}

export async function loadSchematicFromFile(file: File): Promise<SchematicData> {
  const buffer = await file.arrayBuffer();
  return loadSchematicFromBytes(new Uint8Array(buffer), file.name);
}
