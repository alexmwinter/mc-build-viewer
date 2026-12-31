import type { NbtCompoundTag } from './nbt';

export type SchematicFormat = 'sponge-v2' | 'sponge-v3' | 'legacy';

export interface BlockState {
  raw: string;
  id: string;
  shortId: string;
  properties: Record<string, string>;
  isAir: boolean;
}

export interface BlockEntityRecord {
  x: number;
  y: number;
  z: number;
  id: string;
  plain: Record<string, unknown>;
  rawNbt?: NbtCompoundTag;
}

export interface SchematicData {
  name: string;
  format: SchematicFormat;
  dataVersion: number;
  width: number;
  height: number;
  length: number;
  offset: [number, number, number];
  palette: BlockState[];
  /** Flattened index = (y * length + z) * width + x -> palette index */
  blocks: Uint16Array;
  /** Keyed by `${x},${y},${z}` */
  blockEntities: Map<string, BlockEntityRecord>;
  metadata: Record<string, unknown>;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface BoxRegion {
  min: Vec3;
  max: Vec3;
}

const AIR_IDS = new Set([
  'minecraft:air',
  'minecraft:cave_air',
  'minecraft:void_air',
  'air',
]);

export function parseBlockStateString(rawInput: string): BlockState {
  const trimmed = rawInput.trim();
  const bracketIdx = trimmed.indexOf('[');
  let idPart = bracketIdx === -1 ? trimmed : trimmed.slice(0, bracketIdx);
  if (!idPart.includes(':')) {
    idPart = `minecraft:${idPart}`;
  }
  const properties: Record<string, string> = {};
  if (bracketIdx !== -1) {
    const closeIdx = trimmed.lastIndexOf(']');
    const propStr = closeIdx > bracketIdx ? trimmed.slice(bracketIdx + 1, closeIdx) : '';
    if (propStr) {
      for (const pair of propStr.split(',')) {
        const eq = pair.indexOf('=');
        if (eq !== -1) {
          const k = pair.slice(0, eq).trim();
          const v = pair.slice(eq + 1).trim();
          if (k) properties[k] = v;
        }
      }
    }
  }
  const shortId = idPart.includes(':') ? idPart.slice(idPart.indexOf(':') + 1) : idPart;
  const sortedKeys = Object.keys(properties).sort();
  const canonicalRaw =
    sortedKeys.length > 0
      ? `${idPart}[${sortedKeys.map((k) => `${k}=${properties[k]}`).join(',')}]`
      : idPart;

  return {
    raw: canonicalRaw,
    id: idPart,
    shortId,
    properties,
    isAir: AIR_IDS.has(idPart),
  };
}

export function blockIndex(x: number, y: number, z: number, width: number, length: number): number {
  return (y * length + z) * width + x;
}

export function inBounds(
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  length: number
): boolean {
  return x >= 0 && x < width && y >= 0 && y < height && z >= 0 && z < length;
}

export function posKey(x: number, y: number, z: number): string {
  return `${x},${y},${z}`;
}

export function getBlockAt(schematic: SchematicData, x: number, y: number, z: number): BlockState | null {
  if (!inBounds(x, y, z, schematic.width, schematic.height, schematic.length)) return null;
  const paletteIdx = schematic.blocks[blockIndex(x, y, z, schematic.width, schematic.length)];
  return schematic.palette[paletteIdx] ?? null;
}

export function countNonAirBlocks(schematic: SchematicData): number {
  let count = 0;
  const { blocks, palette } = schematic;
  for (let i = 0; i < blocks.length; i++) {
    const state = palette[blocks[i]];
    if (state && !state.isAir) count++;
  }
  return count;
}

export function normalizeBox(a: Vec3, b: Vec3): BoxRegion {
  return {
    min: {
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      z: Math.min(a.z, b.z),
    },
    max: {
      x: Math.max(a.x, b.x),
      y: Math.max(a.y, b.y),
      z: Math.max(a.z, b.z),
    },
  };
}
