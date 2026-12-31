import {
  getBlockCategory,
  getBlockSwatch,
  resolveBlockVisual,
  type BlockCategory,
} from '../blocks/blockCatalog';
import { blockIndex, type SchematicData } from './types';

export interface MaterialEntry {
  id: string;
  shortId: string;
  displayName: string;
  count: number;
  category: BlockCategory;
  swatch: string;
  iconKey: string;
}

/**
 * Formats a Minecraft block count into stacks (64) and shulker boxes (1728)
 * for survival building checklists.
 */
export function formatMinecraftStacks(count: number): string {
  if (count <= 0) return '0';
  const SHULKER = 27 * 64; // 1,728
  const STACK = 64;

  if (count >= SHULKER) {
    const shulkers = Math.floor(count / SHULKER);
    const remAfterShulker = count % SHULKER;
    const stacks = Math.floor(remAfterShulker / STACK);
    const rem = remAfterShulker % STACK;
    const parts = [`${shulkers} SB`];
    if (stacks > 0) parts.push(`${stacks} st`);
    if (rem > 0) parts.push(`${rem}`);
    return parts.join(' + ');
  }

  if (count >= STACK) {
    const stacks = Math.floor(count / STACK);
    const rem = count % STACK;
    return rem > 0 ? `${stacks} st + ${rem}` : `${stacks} st`;
  }

  return `${count}`;
}

/**
 * Computes a sorted Bill of Materials for either the entire schematic or a single Y-layer.
 */
export function computeMaterialsList(
  schematic: SchematicData,
  onlyLayerY: number | null = null
): { entries: MaterialEntry[]; totalBlocks: number } {
  const counts = new Map<string, { shortId: string; count: number; iconKey: string }>();
  let totalBlocks = 0;

  const minY = onlyLayerY === null ? 0 : Math.max(0, Math.min(schematic.height - 1, onlyLayerY));
  const maxY = onlyLayerY === null ? schematic.height - 1 : minY;

  for (let y = minY; y <= maxY; y++) {
    for (let z = 0; z < schematic.length; z++) {
      const rowOffset = (y * schematic.length + z) * schematic.width;
      for (let x = 0; x < schematic.width; x++) {
        const st = schematic.palette[schematic.blocks[rowOffset + x]];
        if (!st || st.isAir) continue;
        totalBlocks++;

        const existing = counts.get(st.id);
        if (existing) {
          existing.count++;
        } else {
          const vis = resolveBlockVisual(st);
          const iconKey =
            st.shortId === 'chest' || st.shortId === 'observer' || st.shortId === 'furnace'
              ? vis.faceKeys.north !== vis.faceKeys.south
                ? st.shortId === 'chest'
                  ? 'chest_front'
                  : st.shortId === 'observer'
                    ? 'observer_front'
                    : 'furnace_front'
                : vis.faceKeys.top
              : vis.faceKeys.top;

          counts.set(st.id, {
            shortId: st.shortId,
            count: 1,
            iconKey,
          });
        }
      }
    }
  }

  const entries: MaterialEntry[] = [...counts.entries()]
    .map(([id, info]) => ({
      id,
      shortId: info.shortId,
      displayName: info.shortId
        .split('_')
        .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
        .join(' '),
      count: info.count,
      category: getBlockCategory(info.shortId),
      swatch: getBlockSwatch(info.shortId),
      iconKey: info.iconKey,
    }))
    .sort((a, b) => b.count - a.count || a.displayName.localeCompare(b.displayName));

  return { entries, totalBlocks };
}

export function countLayerBlocks(schematic: SchematicData, y: number): number {
  if (y < 0 || y >= schematic.height) return 0;
  let count = 0;
  for (let z = 0; z < schematic.length; z++) {
    for (let x = 0; x < schematic.width; x++) {
      const st = schematic.palette[schematic.blocks[blockIndex(x, y, z, schematic.width, schematic.length)]];
      if (st && !st.isAir) count++;
    }
  }
  return count;
}
