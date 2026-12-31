import {
  blockIndex,
  inBounds,
  parseBlockStateString,
  posKey,
  type BlockState,
  type SchematicData,
} from '../schematic/types';

export type PatchOp =
  | { op: 'set'; pos: [number, number, number]; block: string }
  | { op: 'fill'; from: [number, number, number]; to: [number, number, number]; block: string }
  | {
      op: 'replace';
      from: [number, number, number];
      to: [number, number, number];
      match: string;
      block: string;
    }
  | { op: 'clear'; from: [number, number, number]; to: [number, number, number] };

export interface PatchParseResult {
  summary: string;
  operations: PatchOp[];
  sourceFormat: 'json' | 'commands' | 'none';
  errors: string[];
  warnings: string[];
}

export interface DiffVoxel {
  x: number;
  y: number;
  z: number;
  kind: 'added' | 'modified' | 'removed';
  before: string;
  after: string;
}

export interface PatchApplyResult {
  patched: SchematicData;
  diffs: DiffVoxel[];
  addedCount: number;
  modifiedCount: number;
  removedCount: number;
  outOfBoundsOps: number;
  expanded: boolean;
}

function asCoord3(val: unknown): [number, number, number] | null {
  if (
    Array.isArray(val) &&
    val.length === 3 &&
    val.every((n) => typeof n === 'number' && Number.isFinite(n))
  ) {
    return [Math.round(val[0]), Math.round(val[1]), Math.round(val[2])];
  }
  if (val && typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (
      typeof obj.x === 'number' &&
      typeof obj.y === 'number' &&
      typeof obj.z === 'number'
    ) {
      return [Math.round(obj.x), Math.round(obj.y), Math.round(obj.z)];
    }
  }
  return null;
}

function extractJsonCandidates(text: string): string[] {
  const candidates: string[] = [];
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(text)) !== null) {
    candidates.push(match[1].trim());
  }

  const trimmed = text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    candidates.push(trimmed);
  } else {
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
    }
  }
  return candidates;
}

export function parsePatchInput(rawText: string): PatchParseResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { summary: '', operations: [], sourceFormat: 'none', errors: [], warnings: [] };
  }

  const errors: string[] = [];
  const warnings: string[] = [];

  // 1. Try JSON patch parsing first
  for (const candidate of extractJsonCandidates(trimmed)) {
    try {
      const parsed = JSON.parse(candidate);
      const rawOps = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray(parsed.operations)
          ? parsed.operations
          : null;

      if (!rawOps) continue;

      const summary =
        !Array.isArray(parsed) && typeof parsed.summary === 'string' ? parsed.summary : '';
      const operations: PatchOp[] = [];

      rawOps.forEach((entry: unknown, idx: number) => {
        if (!entry || typeof entry !== 'object') {
          warnings.push(`Operation #${idx + 1} is not an object and was skipped.`);
          return;
        }
        const rec = entry as Record<string, unknown>;
        const opType = String(rec.op ?? '').toLowerCase();

        if (opType === 'set') {
          const pos = asCoord3(rec.pos);
          if (!pos || typeof rec.block !== 'string') {
            warnings.push(`Operation #${idx + 1} (set) missing valid pos or block.`);
            return;
          }
          operations.push({ op: 'set', pos, block: rec.block });
        } else if (opType === 'fill') {
          const from = asCoord3(rec.from);
          const to = asCoord3(rec.to);
          if (!from || !to || typeof rec.block !== 'string') {
            warnings.push(`Operation #${idx + 1} (fill) missing valid from, to, or block.`);
            return;
          }
          operations.push({ op: 'fill', from, to, block: rec.block });
        } else if (opType === 'replace') {
          const from = asCoord3(rec.from);
          const to = asCoord3(rec.to);
          if (!from || !to || typeof rec.match !== 'string' || typeof rec.block !== 'string') {
            warnings.push(`Operation #${idx + 1} (replace) missing valid from, to, match, or block.`);
            return;
          }
          operations.push({ op: 'replace', from, to, match: rec.match, block: rec.block });
        } else if (opType === 'clear') {
          const from = asCoord3(rec.from ?? rec.pos);
          const to = asCoord3(rec.to ?? rec.pos);
          if (!from || !to) {
            warnings.push(`Operation #${idx + 1} (clear) missing valid from/to coordinates.`);
            return;
          }
          operations.push({ op: 'clear', from, to });
        } else {
          warnings.push(`Unknown operation type "${opType}" at #${idx + 1}.`);
        }
      });

      return { summary, operations, sourceFormat: 'json', errors, warnings };
    } catch {
      // Try next candidate or command fallback
    }
  }

  // 2. Fallback: parse Minecraft setblock / fill commands
  const cmdOps: PatchOp[] = [];
  const lines = trimmed.split(/\r?\n/);
  for (const line of lines) {
    const clean = line.trim().replace(/^`+|`+$/g, '').trim();
    if (!clean || clean.startsWith('#') || clean.startsWith('//')) continue;

    const setMatch = clean.match(
      /^\/?setblock\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(\S+)/i
    );
    if (setMatch) {
      cmdOps.push({
        op: 'set',
        pos: [Number(setMatch[1]), Number(setMatch[2]), Number(setMatch[3])],
        block: setMatch[4],
      });
      continue;
    }

    const fillMatch = clean.match(
      /^\/?fill\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(\S+)(?:\s+replace\s+(\S+))?/i
    );
    if (fillMatch) {
      const from: [number, number, number] = [
        Number(fillMatch[1]),
        Number(fillMatch[2]),
        Number(fillMatch[3]),
      ];
      const to: [number, number, number] = [
        Number(fillMatch[4]),
        Number(fillMatch[5]),
        Number(fillMatch[6]),
      ];
      const block = fillMatch[7];
      const matchFilter = fillMatch[8];
      if (matchFilter) {
        cmdOps.push({ op: 'replace', from, to, match: matchFilter, block });
      } else {
        cmdOps.push({ op: 'fill', from, to, block });
      }
    }
  }

  if (cmdOps.length > 0) {
    return {
      summary: `Parsed ${cmdOps.length} Minecraft command${cmdOps.length === 1 ? '' : 's'}`,
      operations: cmdOps,
      sourceFormat: 'commands',
      errors: [],
      warnings,
    };
  }

  errors.push(
    'Could not parse a valid JSON patch or Minecraft setblock/fill commands from the input.'
  );
  return { summary: '', operations: [], sourceFormat: 'none', errors, warnings };
}

export function applyPatchWithDiff(
  schematic: SchematicData,
  operations: PatchOp[],
  autoExpand = false
): PatchApplyResult {
  // Determine bounds if autoExpand is enabled
  let shiftX = 0;
  let shiftY = 0;
  let shiftZ = 0;
  let newW = schematic.width;
  let newH = schematic.height;
  let newL = schematic.length;
  let expanded = false;

  if (autoExpand && operations.length > 0) {
    let minX = 0;
    let minY = 0;
    let minZ = 0;
    let maxX = schematic.width - 1;
    let maxY = schematic.height - 1;
    let maxZ = schematic.length - 1;

    const visit = (c: [number, number, number]) => {
      minX = Math.min(minX, c[0]);
      minY = Math.min(minY, c[1]);
      minZ = Math.min(minZ, c[2]);
      maxX = Math.max(maxX, c[0]);
      maxY = Math.max(maxY, c[1]);
      maxZ = Math.max(maxZ, c[2]);
    };

    for (const op of operations) {
      if (op.op === 'set') {
        visit(op.pos);
      } else {
        visit(op.from);
        visit(op.to);
      }
    }

    if (
      minX < 0 ||
      minY < 0 ||
      minZ < 0 ||
      maxX >= schematic.width ||
      maxY >= schematic.height ||
      maxZ >= schematic.length
    ) {
      shiftX = minX < 0 ? -minX : 0;
      shiftY = minY < 0 ? -minY : 0;
      shiftZ = minZ < 0 ? -minZ : 0;
      newW = maxX - minX + 1;
      newH = maxY - minY + 1;
      newL = maxZ - minZ + 1;
      expanded = true;
    }
  }

  // Clone palette & grid
  const palette: BlockState[] = [...schematic.palette];
  const paletteMap = new Map<string, number>();
  palette.forEach((st, idx) => paletteMap.set(st.raw, idx));

  const intern = (rawBlock: string): number => {
    const parsed = parseBlockStateString(rawBlock);
    const existing = paletteMap.get(parsed.raw);
    if (existing !== undefined) return existing;
    const idx = palette.length;
    paletteMap.set(parsed.raw, idx);
    palette.push(parsed);
    return idx;
  };

  const airIdx = intern('minecraft:air');
  const nextBlocks = new Uint16Array(newW * newH * newL);
  nextBlocks.fill(airIdx);

  // Copy original blocks into nextBlocks (with optional shift)
  for (let y = 0; y < schematic.height; y++) {
    for (let z = 0; z < schematic.length; z++) {
      for (let x = 0; x < schematic.width; x++) {
        const srcIdx = blockIndex(x, y, z, schematic.width, schematic.length);
        const dstIdx = blockIndex(x + shiftX, y + shiftY, z + shiftZ, newW, newL);
        nextBlocks[dstIdx] = schematic.blocks[srcIdx];
      }
    }
  }

  // Snapshot original state in the new coordinate space for exact diffing
  const beforeBlocks = new Uint16Array(nextBlocks);
  let outOfBoundsOps = 0;

  const setCell = (x: number, y: number, z: number, pIdx: number) => {
    const tx = x + shiftX;
    const ty = y + shiftY;
    const tz = z + shiftZ;
    if (!inBounds(tx, ty, tz, newW, newH, newL)) {
      outOfBoundsOps++;
      return;
    }
    nextBlocks[blockIndex(tx, ty, tz, newW, newL)] = pIdx;
  };

  for (const op of operations) {
    if (op.op === 'set') {
      const pIdx = intern(op.block);
      setCell(op.pos[0], op.pos[1], op.pos[2], pIdx);
    } else if (op.op === 'fill' || op.op === 'clear') {
      const pIdx = op.op === 'clear' ? airIdx : intern(op.block);
      const x0 = Math.min(op.from[0], op.to[0]);
      const x1 = Math.max(op.from[0], op.to[0]);
      const y0 = Math.min(op.from[1], op.to[1]);
      const y1 = Math.max(op.from[1], op.to[1]);
      const z0 = Math.min(op.from[2], op.to[2]);
      const z1 = Math.max(op.from[2], op.to[2]);

      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          for (let x = x0; x <= x1; x++) {
            setCell(x, y, z, pIdx);
          }
        }
      }
    } else if (op.op === 'replace') {
      const matchParsed = parseBlockStateString(op.match);
      const matchHasProps = Object.keys(matchParsed.properties).length > 0;
      const newIdx = intern(op.block);

      const x0 = Math.min(op.from[0], op.to[0]);
      const x1 = Math.max(op.from[0], op.to[0]);
      const y0 = Math.min(op.from[1], op.to[1]);
      const y1 = Math.max(op.from[1], op.to[1]);
      const z0 = Math.min(op.from[2], op.to[2]);
      const z1 = Math.max(op.from[2], op.to[2]);

      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          for (let x = x0; x <= x1; x++) {
            const tx = x + shiftX;
            const ty = y + shiftY;
            const tz = z + shiftZ;
            if (!inBounds(tx, ty, tz, newW, newH, newL)) {
              outOfBoundsOps++;
              continue;
            }
            const curState = palette[nextBlocks[blockIndex(tx, ty, tz, newW, newL)]];
            if (!curState) continue;
            const matches = matchHasProps
              ? curState.raw === matchParsed.raw
              : curState.id === matchParsed.id;
            if (matches) {
              nextBlocks[blockIndex(tx, ty, tz, newW, newL)] = newIdx;
            }
          }
        }
      }
    }
  }

  // Compute voxel diffs
  const diffs: DiffVoxel[] = [];
  let addedCount = 0;
  let modifiedCount = 0;
  let removedCount = 0;

  for (let y = 0; y < newH; y++) {
    for (let z = 0; z < newL; z++) {
      for (let x = 0; x < newW; x++) {
        const i = blockIndex(x, y, z, newW, newL);
        const bIdx = beforeBlocks[i];
        const aIdx = nextBlocks[i];
        if (bIdx === aIdx) continue;

        const bState = palette[bIdx];
        const aState = palette[aIdx];
        if (!bState || !aState || bState.raw === aState.raw) continue;

        let kind: DiffVoxel['kind'];
        if (bState.isAir && !aState.isAir) {
          kind = 'added';
          addedCount++;
        } else if (!bState.isAir && aState.isAir) {
          kind = 'removed';
          removedCount++;
        } else {
          kind = 'modified';
          modifiedCount++;
        }

        diffs.push({
          x,
          y,
          z,
          kind,
          before: bState.raw,
          after: aState.raw,
        });
      }
    }
  }

  // Shift surviving block entities
  const nextBlockEntities = new Map(schematic.blockEntities);
  if (expanded) {
    nextBlockEntities.clear();
    for (const be of schematic.blockEntities.values()) {
      const nx = be.x + shiftX;
      const ny = be.y + shiftY;
      const nz = be.z + shiftZ;
      nextBlockEntities.set(posKey(nx, ny, nz), {
        ...be,
        x: nx,
        y: ny,
        z: nz,
      });
    }
  }

  const patched: SchematicData = {
    ...schematic,
    width: newW,
    height: newH,
    length: newL,
    offset: [
      schematic.offset[0] - shiftX,
      schematic.offset[1] - shiftY,
      schematic.offset[2] - shiftZ,
    ],
    palette,
    blocks: nextBlocks,
    blockEntities: nextBlockEntities,
  };

  return {
    patched,
    diffs,
    addedCount,
    modifiedCount,
    removedCount,
    outOfBoundsOps,
    expanded,
  };
}
