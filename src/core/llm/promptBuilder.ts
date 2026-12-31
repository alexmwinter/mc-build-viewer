import { getBlockCategory } from '../blocks/blockCatalog';
import {
  blockIndex,
  getBlockAt,
  posKey,
  type BoxRegion,
  type SchematicData,
  type Vec3,
} from '../schematic/types';
import type { SliceBounds } from '../viewer/raycastDDA';

export type PromptDetailLevel = 'compact' | 'standard' | 'detailed';

export interface PinnedAnnotation {
  id: string;
  pos: Vec3;
  note: string;
  blockRaw: string;
}

export interface PromptBuildOptions {
  schematic: SchematicData;
  goal: string;
  region: BoxRegion | null;
  sliceBounds: SliceBounds;
  pins: PinnedAnnotation[];
  detailLevel: PromptDetailLevel;
  includePatchSchema: boolean;
}

export interface GeneratedPromptResult {
  markdown: string;
  approxTokens: number;
  regionBlockCount: number;
  effectiveBox: BoxRegion;
}

const SYMBOL_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdefghijklmnopqrstuvwxyz@#$%&*+=?!';

function buildSymbolLegend(uniqueStates: string[]): Map<string, string> {
  const map = new Map<string, string>();
  uniqueStates.forEach((raw, idx) => {
    if (idx < SYMBOL_CHARS.length) {
      map.set(raw, SYMBOL_CHARS[idx]);
    } else {
      map.set(raw, `~${idx}`);
    }
  });
  return map;
}

export function buildLlmPrompt(options: PromptBuildOptions): GeneratedPromptResult {
  const { schematic, goal, region, sliceBounds, pins, detailLevel, includePatchSchema } = options;

  const box: BoxRegion = region ?? {
    min: { x: sliceBounds.minX, y: sliceBounds.minY, z: sliceBounds.minZ },
    max: { x: sliceBounds.maxX, y: sliceBounds.maxY, z: sliceBounds.maxZ },
  };

  const minX = Math.max(0, Math.min(schematic.width - 1, box.min.x));
  const maxX = Math.max(0, Math.min(schematic.width - 1, box.max.x));
  const minY = Math.max(0, Math.min(schematic.height - 1, box.min.y));
  const maxY = Math.max(0, Math.min(schematic.height - 1, box.max.y));
  const minZ = Math.max(0, Math.min(schematic.length - 1, box.min.z));
  const maxZ = Math.max(0, Math.min(schematic.length - 1, box.max.z));

  const effectiveBox: BoxRegion = {
    min: { x: minX, y: minY, z: minZ },
    max: { x: maxX, y: maxY, z: maxZ },
  };

  // Tally blocks inside effective region
  const stateCounts = new Map<string, number>();
  const technicalCoords: Array<{ x: number; y: number; z: number; raw: string }> = [];
  const allCoords: Array<{ x: number; y: number; z: number; raw: string }> = [];
  const regionBlockEntities: Array<{ x: number; y: number; z: number; id: string; plain: Record<string, unknown> }> = [];
  let regionBlockCount = 0;

  for (let y = minY; y <= maxY; y++) {
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        const idx = schematic.blocks[blockIndex(x, y, z, schematic.width, schematic.length)];
        const st = schematic.palette[idx];
        if (!st || st.isAir) continue;

        regionBlockCount++;
        stateCounts.set(st.raw, (stateCounts.get(st.raw) ?? 0) + 1);

        const cat = getBlockCategory(st.shortId);
        if (cat === 'redstone' || cat === 'storage') {
          technicalCoords.push({ x, y, z, raw: st.raw });
        }
        if (detailLevel === 'detailed') {
          allCoords.push({ x, y, z, raw: st.raw });
        }

        const be = schematic.blockEntities.get(posKey(x, y, z));
        if (be) {
          regionBlockEntities.push({ x, y, z, id: be.id, plain: be.plain });
        }
      }
    }
  }

  // Sort palette by frequency descending for clean legend
  const sortedStates = [...stateCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([raw]) => raw);

  const legend = buildSymbolLegend(sortedStates);
  const lines: string[] = [];

  lines.push(`# Minecraft Schematic Modification Request`);
  lines.push('');
  lines.push(`## 1. Schematic Overview`);
  lines.push(`- **Name**: \`${schematic.name}\` (${schematic.format}, DataVersion ${schematic.dataVersion})`);
  lines.push(`- **Full Dimensions**: \`${schematic.width}W × ${schematic.height}H × ${schematic.length}L\` (Local coords: \`X: 0..${schematic.width - 1}\`, \`Y: 0..${schematic.height - 1}\`, \`Z: 0..${schematic.length - 1}\`)`);
  lines.push(`- **Coordinate Convention**: \`+X = East\`, \`-X = West\`, \`+Y = Up\`, \`+Z = South\`, \`-Z = North\``);
  lines.push(
    `- **Inspected Scope**: ${region ? 'Selected 3D Region' : 'Active Viewport Slice'} \`(${minX}, ${minY}, ${minZ}) -> (${maxX}, ${maxY}, ${maxZ})\` (${regionBlockCount} non-air blocks)`
  );

  lines.push('');
  lines.push(`## 2. Requested Goal / Design Update`);
  lines.push(goal.trim() || '_[Describe what you want changed, fixed, or expanded in this build.]_');

  if (pins.length > 0) {
    lines.push('');
    lines.push(`## 3. Pinned Inspection Points`);
    pins.forEach((pin, idx) => {
      const liveBlock = getBlockAt(schematic, pin.pos.x, pin.pos.y, pin.pos.z);
      const raw = liveBlock ? liveBlock.raw : pin.blockRaw;
      lines.push(
        `${idx + 1}. **@(${pin.pos.x}, ${pin.pos.y}, ${pin.pos.z})** \`${raw}\`${pin.note ? ` — ${pin.note}` : ''}`
      );
      const be = schematic.blockEntities.get(posKey(pin.pos.x, pin.pos.y, pin.pos.z));
      if (be) {
        lines.push(`   - BlockEntity \`${be.id}\`: \`${JSON.stringify(be.plain)}\``);
      }
    });
  }

  lines.push('');
  lines.push(`## 4. Block Palette Legend (Inspected Region)`);
  lines.push(`- \`.\` = \`minecraft:air\``);
  for (const raw of sortedStates) {
    const sym = legend.get(raw) ?? '?';
    const cnt = stateCounts.get(raw) ?? 0;
    lines.push(`- \`${sym}\` = \`${raw}\` (×${cnt})`);
  }

  // 2D ASCII Y-Layer cross-sections (cap huge regions to keep prompt practical)
  const regionW = maxX - minX + 1;
  const regionL = maxZ - minZ + 1;
  const maxAsciiCells = detailLevel === 'compact' ? 2400 : 6000;
  const totalSliceCells = regionW * regionL * (maxY - minY + 1);

  lines.push('');
  lines.push(`## 5. Layer-by-Layer 2D Cross-Sections (Y-Slices)`);
  if (totalSliceCells <= maxAsciiCells) {
    lines.push(`Each grid shows \`X\` left-to-right (${minX}..${maxX}) and \`Z\` top-to-bottom (${minZ}..${maxZ}).`);
    for (let y = minY; y <= maxY; y++) {
      const rows: string[] = [];
      let hasNonAir = false;
      for (let z = minZ; z <= maxZ; z++) {
        let rowStr = '';
        for (let x = minX; x <= maxX; x++) {
          const idx = schematic.blocks[blockIndex(x, y, z, schematic.width, schematic.length)];
          const st = schematic.palette[idx];
          if (!st || st.isAir) {
            rowStr += '.';
          } else {
            hasNonAir = true;
            rowStr += legend.get(st.raw) ?? '?';
          }
        }
        rows.push(`z=${String(z).padStart(2, ' ')} | ${rowStr}`);
      }
      if (!hasNonAir) continue;
      lines.push('');
      lines.push(`### Y = ${y}`);
      lines.push('```text');
      lines.push(...rows);
      lines.push('```');
    }
  } else {
    lines.push(
      `_Selected volume (${regionW}×${maxY - minY + 1}×${regionL}) is large for full ASCII grids. Narrow the Region Box or Y-slice to emit per-layer ASCII maps._`
    );
  }

  if (detailLevel === 'standard' && technicalCoords.length > 0) {
    lines.push('');
    lines.push(`## 6. Key Technical / Redstone & Storage Coordinates`);
    const capped = technicalCoords.slice(0, 120);
    for (const c of capped) {
      lines.push(`- \`(${c.x}, ${c.y}, ${c.z})\`: \`${c.raw}\``);
    }
    if (technicalCoords.length > capped.length) {
      lines.push(`- _...and ${technicalCoords.length - capped.length} more technical blocks._`);
    }
  } else if (detailLevel === 'detailed' && allCoords.length > 0) {
    lines.push('');
    lines.push(`## 6. Full Non-Air Block Coordinate Table`);
    const capped = allCoords.slice(0, 350);
    for (const c of capped) {
      lines.push(`- \`(${c.x}, ${c.y}, ${c.z})\`: \`${c.raw}\``);
    }
    if (allCoords.length > capped.length) {
      lines.push(`- _...truncated (${allCoords.length - capped.length} additional blocks). Select a smaller region for complete coordinates._`);
    }
  }

  if (regionBlockEntities.length > 0) {
    lines.push('');
    lines.push(`## 7. Block Entities / Container Contents (NBT)`);
    for (const be of regionBlockEntities.slice(0, 25)) {
      lines.push(`- \`(${be.x}, ${be.y}, ${be.z})\` \`${be.id}\`: \`${JSON.stringify(be.plain)}\``);
    }
  }

  if (includePatchSchema) {
    lines.push('');
    lines.push(`## Output Format (SchemGrid Patch JSON)`);
    lines.push(`Respond with a single JSON code block using exact local schematic coordinates \`[x, y, z]\` so I can preview the 3D diff and export the updated \`.schem\` file:`);
    lines.push('```json');
    lines.push(
      JSON.stringify(
        {
          summary: 'Concise summary of the changes made',
          operations: [
            { op: 'set', pos: [minX, minY, minZ], block: 'minecraft:repeater[facing=east,delay=2]' },
            { op: 'fill', from: [minX, minY, minZ], to: [maxX, minY, minZ], block: 'minecraft:redstone_wire' },
            {
              op: 'replace',
              from: [minX, minY, minZ],
              to: [maxX, maxY, maxZ],
              match: 'minecraft:cobblestone',
              block: 'minecraft:stone_bricks',
            },
            { op: 'clear', from: [minX, maxY, minZ], to: [minX, maxY, minZ] },
          ],
        },
        null,
        2
      )
    );
    lines.push('```');
  }

  const markdown = lines.join('\n');
  const approxTokens = Math.ceil(markdown.length / 4);

  return {
    markdown,
    approxTokens,
    regionBlockCount,
    effectiveBox,
  };
}
