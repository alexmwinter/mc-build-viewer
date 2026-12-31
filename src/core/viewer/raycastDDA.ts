import { blockIndex, inBounds, type SchematicData } from '../schematic/types';

export interface SliceBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface VoxelHit {
  x: number;
  y: number;
  z: number;
  normal: [number, number, number];
  paletteIndex: number;
  distance: number;
}

export interface Ray3 {
  origin: [number, number, number];
  direction: [number, number, number];
}

export function fullSliceBounds(schematic: SchematicData): SliceBounds {
  return {
    minX: 0,
    maxX: Math.max(0, schematic.width - 1),
    minY: 0,
    maxY: Math.max(0, schematic.height - 1),
    minZ: 0,
    maxZ: Math.max(0, schematic.length - 1),
  };
}

/**
 * Fast Amanatides & Woo 3D DDA voxel raymarcher directly over SchematicData.
 * Respects active slice bounds and hidden block filters.
 */
export function raycastSchematicDDA(
  schematic: SchematicData,
  ray: Ray3,
  bounds: SliceBounds,
  hiddenBlockIds: Set<string>,
  maxDistance = 512
): VoxelHit | null {
  const [ox, oy, oz] = ray.origin;
  const [dx, dy, dz] = ray.direction;

  const boxMinX = bounds.minX;
  const boxMinY = bounds.minY;
  const boxMinZ = bounds.minZ;
  const boxMaxX = bounds.maxX + 1;
  const boxMaxY = bounds.maxY + 1;
  const boxMaxZ = bounds.maxZ + 1;

  // Slab intersection against active bounding box
  let tMin = 0;
  let tMax = maxDistance;
  let enterNormal: [number, number, number] = [0, 0, 0];

  const axes: Array<[number, number, number, number, [number, number, number]]> = [
    [ox, dx, boxMinX, boxMaxX, [1, 0, 0]],
    [oy, dy, boxMinY, boxMaxY, [0, 1, 0]],
    [oz, dz, boxMinZ, boxMaxZ, [0, 0, 1]],
  ];

  for (const [o, d, bMin, bMax, axisNormal] of axes) {
    if (Math.abs(d) < 1e-8) {
      if (o < bMin || o > bMax) return null;
    } else {
      const inv = 1 / d;
      let t1 = (bMin - o) * inv;
      let t2 = (bMax - o) * inv;
      let nSign = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        nSign = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        enterNormal = [axisNormal[0] * nSign, axisNormal[1] * nSign, axisNormal[2] * nSign];
      }
      if (t2 < tMax) {
        tMax = t2;
      }
      if (tMin > tMax) return null;
    }
  }

  // Advance slightly inside the AABB to start stepping cleanly
  const startT = Math.max(0, tMin) + 1e-4;
  if (startT > tMax) return null;

  let vx = Math.floor(ox + dx * startT);
  let vy = Math.floor(oy + dy * startT);
  let vz = Math.floor(oz + dz * startT);

  // Clamp starting cell inside bounds against floating-point boundary jitter
  vx = Math.max(bounds.minX, Math.min(bounds.maxX, vx));
  vy = Math.max(bounds.minY, Math.min(bounds.maxY, vy));
  vz = Math.max(bounds.minZ, Math.min(bounds.maxZ, vz));

  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;

  const tDeltaX = stepX !== 0 ? Math.abs(1 / dx) : Number.POSITIVE_INFINITY;
  const tDeltaY = stepY !== 0 ? Math.abs(1 / dy) : Number.POSITIVE_INFINITY;
  const tDeltaZ = stepZ !== 0 ? Math.abs(1 / dz) : Number.POSITIVE_INFINITY;

  const nextVoxelBoundary = (o: number, d: number, v: number, step: number): number => {
    if (step === 0) return Number.POSITIVE_INFINITY;
    const boundary = step > 0 ? v + 1 : v;
    return (boundary - o) / d;
  };

  let tMaxX = nextVoxelBoundary(ox, dx, vx, stepX);
  let tMaxY = nextVoxelBoundary(oy, dy, vy, stepY);
  let tMaxZ = nextVoxelBoundary(oz, dz, vz, stepZ);

  let currentT = startT;
  let normal: [number, number, number] = enterNormal;

  const maxSteps =
    (bounds.maxX - bounds.minX + 1) +
    (bounds.maxY - bounds.minY + 1) +
    (bounds.maxZ - bounds.minZ + 1) +
    8;

  for (let step = 0; step < maxSteps; step++) {
    if (
      vx < bounds.minX ||
      vx > bounds.maxX ||
      vy < bounds.minY ||
      vy > bounds.maxY ||
      vz < bounds.minZ ||
      vz > bounds.maxZ
    ) {
      break;
    }

    if (inBounds(vx, vy, vz, schematic.width, schematic.height, schematic.length)) {
      const pIdx = schematic.blocks[blockIndex(vx, vy, vz, schematic.width, schematic.length)];
      const state = schematic.palette[pIdx];
      if (state && !state.isAir && !hiddenBlockIds.has(state.id)) {
        return {
          x: vx,
          y: vy,
          z: vz,
          normal,
          paletteIndex: pIdx,
          distance: currentT,
        };
      }
    }

    if (tMaxX <= tMaxY && tMaxX <= tMaxZ) {
      currentT = tMaxX;
      vx += stepX;
      tMaxX += tDeltaX;
      normal = [-stepX, 0, 0];
    } else if (tMaxY <= tMaxX && tMaxY <= tMaxZ) {
      currentT = tMaxY;
      vy += stepY;
      tMaxY += tDeltaY;
      normal = [0, -stepY, 0];
    } else {
      currentT = tMaxZ;
      vz += stepZ;
      tMaxZ += tDeltaZ;
      normal = [0, 0, -stepZ];
    }

    if (currentT > tMax) break;
  }

  return null;
}
