import * as THREE from 'three';
import {
  resolveBlockVisual,
  type BlockVisualSpec,
  type FaceDir,
  type FaceRotation,
} from '../blocks/blockCatalog';
import type { AtlasUVRect, BlockTextureAtlas } from '../blocks/textureAtlas';
import { blockIndex, type SchematicData } from '../schematic/types';
import type { SliceBounds } from './raycastDDA';

export interface MeshBuildOptions {
  bounds: SliceBounds;
  hiddenBlockIds: Set<string>;
  xrayMode: boolean;
  showDirectionArrows: boolean;
  highlightedBlockId: string | null;
}

export interface BuiltSchematicMeshes {
  opaqueGeometry: THREE.BufferGeometry;
  cutoutGeometry: THREE.BufferGeometry;
  transparentGeometry: THREE.BufferGeometry;
  xrayGhostGeometry: THREE.BufferGeometry;
  arrowGeometry: THREE.BufferGeometry;
  visibleBlockCount: number;
}

const AO_CURVE = [0.6, 0.74, 0.87, 1.0];

function rotatedUVCoords(
  uv: AtlasUVRect,
  rot: FaceRotation = 0
): [number, number, number, number, number, number, number, number] {
  const { u0, v0, u1, v1 } = uv;
  switch (rot) {
    case 90:
      return [u1, v0, u1, v1, u0, v1, u0, v0];
    case 180:
      return [u1, v1, u0, v1, u0, v0, u1, v0];
    case 270:
      return [u0, v1, u0, v0, u1, v0, u1, v1];
    default:
      return [u0, v0, u1, v0, u1, v1, u0, v1];
  }
}

class GeometryAccumulator {
  private positions: number[] = [];
  private normals: number[] = [];
  private uvs: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];
  private vertexCount = 0;

  addQuad(
    v0: [number, number, number],
    v1: [number, number, number],
    v2: [number, number, number],
    v3: [number, number, number],
    normal: [number, number, number],
    uv: AtlasUVRect,
    tint: [number, number, number],
    rotation: FaceRotation = 0,
    ao: [number, number, number, number] = [1, 1, 1, 1]
  ): void {
    const base = this.vertexCount;
    this.positions.push(...v0, ...v1, ...v2, ...v3);
    this.normals.push(...normal, ...normal, ...normal, ...normal);
    this.uvs.push(...rotatedUVCoords(uv, rotation));
    this.colors.push(
      tint[0] * ao[0],
      tint[1] * ao[0],
      tint[2] * ao[0],
      tint[0] * ao[1],
      tint[1] * ao[1],
      tint[2] * ao[1],
      tint[0] * ao[2],
      tint[1] * ao[2],
      tint[2] * ao[2],
      tint[0] * ao[3],
      tint[1] * ao[3],
      tint[2] * ao[3]
    );
    // Flip quad diagonal when needed to avoid Minecraft AO anisotropy artifacts
    if (ao[0] + ao[2] > ao[1] + ao[3]) {
      this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    } else {
      this.indices.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
    }
    this.vertexCount += 4;
  }

  addBox(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    uvs: Record<FaceDir, AtlasUVRect>,
    baseTint: [number, number, number],
    visibleFaces?: Partial<Record<FaceDir, boolean>>,
    rotations?: Partial<Record<FaceDir, FaceRotation>>,
    faceAO?: Partial<Record<FaceDir, [number, number, number, number]>>
  ): void {
    const show = (dir: FaceDir) => (visibleFaces ? visibleFaces[dir] !== false : true);
    const rot = (dir: FaceDir): FaceRotation => rotations?.[dir] ?? 0;
    const ao = (dir: FaceDir): [number, number, number, number] => faceAO?.[dir] ?? [1, 1, 1, 1];

    if (show('top')) {
      this.addQuad(
        [x0, y1, z1],
        [x1, y1, z1],
        [x1, y1, z0],
        [x0, y1, z0],
        [0, 1, 0],
        uvs.top,
        [baseTint[0], baseTint[1], baseTint[2]],
        rot('top'),
        ao('top')
      );
    }
    if (show('bottom')) {
      this.addQuad(
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y0, z1],
        [x0, y0, z1],
        [0, -1, 0],
        uvs.bottom,
        [baseTint[0] * 0.62, baseTint[1] * 0.62, baseTint[2] * 0.62],
        rot('bottom'),
        ao('bottom')
      );
    }
    if (show('north')) {
      this.addQuad(
        [x1, y0, z0],
        [x0, y0, z0],
        [x0, y1, z0],
        [x1, y1, z0],
        [0, 0, -1],
        uvs.north,
        [baseTint[0] * 0.87, baseTint[1] * 0.87, baseTint[2] * 0.87],
        rot('north'),
        ao('north')
      );
    }
    if (show('south')) {
      this.addQuad(
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y1, z1],
        [x0, y1, z1],
        [0, 0, 1],
        uvs.south,
        [baseTint[0] * 0.87, baseTint[1] * 0.87, baseTint[2] * 0.87],
        rot('south'),
        ao('south')
      );
    }
    if (show('east')) {
      this.addQuad(
        [x1, y0, z1],
        [x1, y0, z0],
        [x1, y1, z0],
        [x1, y1, z1],
        [1, 0, 0],
        uvs.east,
        [baseTint[0] * 0.78, baseTint[1] * 0.78, baseTint[2] * 0.78],
        rot('east'),
        ao('east')
      );
    }
    if (show('west')) {
      this.addQuad(
        [x0, y0, z0],
        [x0, y0, z1],
        [x0, y1, z1],
        [x0, y1, z0],
        [-1, 0, 0],
        uvs.west,
        [baseTint[0] * 0.78, baseTint[1] * 0.78, baseTint[2] * 0.78],
        rot('west'),
        ao('west')
      );
    }
  }

  toBufferGeometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geo.setIndex(this.indices);
    geo.computeBoundingSphere();
    return geo;
  }
}

class ArrowAccumulator {
  private positions: number[] = [];
  private colors: number[] = [];

  addArrow(cx: number, cy: number, cz: number, facing: string): void {
    let dx = 0;
    let dy = 0;
    let dz = 0;
    switch (facing) {
      case 'north':
        dz = -1;
        break;
      case 'south':
        dz = 1;
        break;
      case 'east':
        dx = 1;
        break;
      case 'west':
        dx = -1;
        break;
      case 'up':
        dy = 1;
        break;
      case 'down':
        dy = -1;
        break;
      default:
        return;
    }

    const offsetY = dy === 0 ? 0.56 : 0;
    const ox = cx + 0.5 + dx * 0.08;
    const oy = cy + 0.5 + offsetY + dy * 0.14;
    const oz = cz + 0.5 + dz * 0.08;

    let px = 0;
    let py = 0;
    let pz = 0;
    if (dy === 0) {
      px = -dz;
      pz = dx;
    } else {
      px = 1;
    }

    const tipX = ox + dx * 0.34;
    const tipY = oy + dy * 0.34;
    const tipZ = oz + dz * 0.34;
    const tailX = ox - dx * 0.22;
    const tailY = oy - dy * 0.22;
    const tailZ = oz - dz * 0.22;
    const wingBaseX = ox + dx * 0.12;
    const wingBaseY = oy + dy * 0.12;
    const wingBaseZ = oz + dz * 0.12;
    const wingSpan = 0.15;

    const c: [number, number, number] = [0.96, 0.55, 0.35];

    this.positions.push(tailX, tailY, tailZ, tipX, tipY, tipZ);
    this.colors.push(...c, ...c);
    this.positions.push(
      tipX,
      tipY,
      tipZ,
      wingBaseX + px * wingSpan,
      wingBaseY + py * wingSpan,
      wingBaseZ + pz * wingSpan
    );
    this.colors.push(...c, ...c);
    this.positions.push(
      tipX,
      tipY,
      tipZ,
      wingBaseX - px * wingSpan,
      wingBaseY - py * wingSpan,
      wingBaseZ - pz * wingSpan
    );
    this.colors.push(...c, ...c);
  }

  toLineSegmentsGeometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    return geo;
  }
}

/** Helper to rotate a local point (lx, lz) around (0.5, 0.5) by facing direction */
function rotateLocalXZ(lx: number, lz: number, facing: string): [number, number] {
  const dx = lx - 0.5;
  const dz = lz - 0.5;
  switch (facing) {
    case 'east':
      return [0.5 - dz, 0.5 + dx];
    case 'south':
      return [0.5 - dx, 0.5 - dz];
    case 'west':
      return [0.5 + dz, 0.5 - dx];
    default:
      return [lx, lz];
  }
}

function addTorchPeg(
  acc: GeometryAccumulator,
  x: number,
  y: number,
  z: number,
  lx: number,
  lz: number,
  facing: string,
  lit: boolean,
  atlas: BlockTextureAtlas,
  baseTint: [number, number, number]
): void {
  const [rx, rz] = rotateLocalXZ(lx, lz, facing);
  const pegKey = lit ? 'redstone_torch' : 'redstone_torch_off';
  const uv = atlas.getUV(pegKey);
  const pegUvs: Record<FaceDir, AtlasUVRect> = {
    top: uv,
    bottom: uv,
    north: uv,
    south: uv,
    east: uv,
    west: uv,
  };
  const r = 0.065;
  acc.addBox(
    x + rx - r,
    y + 0.12,
    z + rz - r,
    x + rx + r,
    y + 0.44,
    z + rz + r,
    pegUvs,
    baseTint
  );
}

export function buildSchematicMeshes(
  schematic: SchematicData,
  atlas: BlockTextureAtlas,
  options: MeshBuildOptions
): BuiltSchematicMeshes {
  const { width, height, length, palette, blocks } = schematic;
  const { bounds, hiddenBlockIds, xrayMode, showDirectionArrows, highlightedBlockId } = options;

  const visuals: (BlockVisualSpec | null)[] = new Array(palette.length);
  const uvMap: (Record<FaceDir, AtlasUVRect> | null)[] = new Array(palette.length);
  const isOpaqueSolid = new Uint8Array(palette.length);
  const isHidden = new Uint8Array(palette.length);

  for (let i = 0; i < palette.length; i++) {
    const st = palette[i];
    if (!st || st.isAir || hiddenBlockIds.has(st.id)) {
      visuals[i] = null;
      uvMap[i] = null;
      isHidden[i] = 1;
      continue;
    }
    const vis = resolveBlockVisual(st);
    visuals[i] = vis;
    uvMap[i] = {
      top: atlas.getUV(vis.faceKeys.top),
      bottom: atlas.getUV(vis.faceKeys.bottom),
      north: atlas.getUV(vis.faceKeys.north),
      south: atlas.getUV(vis.faceKeys.south),
      east: atlas.getUV(vis.faceKeys.east),
      west: atlas.getUV(vis.faceKeys.west),
    };
    const ghostedByXray = xrayMode && !vis.isTechnical;
    isOpaqueSolid[i] = vis.opaque && !ghostedByXray ? 1 : 0;
  }

  const opaqueAcc = new GeometryAccumulator();
  const cutoutAcc = new GeometryAccumulator();
  const transAcc = new GeometryAccumulator();
  const xrayAcc = new GeometryAccumulator();
  const arrowAcc = new ArrowAccumulator();

  const minX = Math.max(0, bounds.minX);
  const maxX = Math.min(width - 1, bounds.maxX);
  const minY = Math.max(0, bounds.minY);
  const maxY = Math.min(height - 1, bounds.maxY);
  const minZ = Math.max(0, bounds.minZ);
  const maxZ = Math.min(length - 1, bounds.maxZ);

  const isOccluder = (nx: number, ny: number, nz: number): number => {
    if (nx < minX || nx > maxX || ny < minY || ny > maxY || nz < minZ || nz > maxZ) {
      return 0;
    }
    const nIdx = blocks[blockIndex(nx, ny, nz, width, length)];
    return isOpaqueSolid[nIdx] ? 1 : 0;
  };

  const vertexAO = (s1: number, s2: number, corner: number): number => {
    const level = s1 && s2 ? 0 : 3 - (s1 + s2 + corner);
    return AO_CURVE[level];
  };

  const computeFaceAO = (x: number, y: number, z: number, dir: FaceDir): [number, number, number, number] => {
    switch (dir) {
      case 'top': {
        const ny = y + 1;
        const w = isOccluder(x - 1, ny, z);
        const e = isOccluder(x + 1, ny, z);
        const n = isOccluder(x, ny, z - 1);
        const s = isOccluder(x, ny, z + 1);
        return [
          vertexAO(w, s, isOccluder(x - 1, ny, z + 1)),
          vertexAO(e, s, isOccluder(x + 1, ny, z + 1)),
          vertexAO(e, n, isOccluder(x + 1, ny, z - 1)),
          vertexAO(w, n, isOccluder(x - 1, ny, z - 1)),
        ];
      }
      case 'bottom': {
        const ny = y - 1;
        const w = isOccluder(x - 1, ny, z);
        const e = isOccluder(x + 1, ny, z);
        const n = isOccluder(x, ny, z - 1);
        const s = isOccluder(x, ny, z + 1);
        return [
          vertexAO(w, n, isOccluder(x - 1, ny, z - 1)),
          vertexAO(e, n, isOccluder(x + 1, ny, z - 1)),
          vertexAO(e, s, isOccluder(x + 1, ny, z + 1)),
          vertexAO(w, s, isOccluder(x - 1, ny, z + 1)),
        ];
      }
      case 'north': {
        const nz = z - 1;
        const e = isOccluder(x + 1, y, nz);
        const w = isOccluder(x - 1, y, nz);
        const d = isOccluder(x, y - 1, nz);
        const u = isOccluder(x, y + 1, nz);
        return [
          vertexAO(e, d, isOccluder(x + 1, y - 1, nz)),
          vertexAO(w, d, isOccluder(x - 1, y - 1, nz)),
          vertexAO(w, u, isOccluder(x - 1, y + 1, nz)),
          vertexAO(e, u, isOccluder(x + 1, y + 1, nz)),
        ];
      }
      case 'south': {
        const nz = z + 1;
        const w = isOccluder(x - 1, y, nz);
        const e = isOccluder(x + 1, y, nz);
        const d = isOccluder(x, y - 1, nz);
        const u = isOccluder(x, y + 1, nz);
        return [
          vertexAO(w, d, isOccluder(x - 1, y - 1, nz)),
          vertexAO(e, d, isOccluder(x + 1, y - 1, nz)),
          vertexAO(e, u, isOccluder(x + 1, y + 1, nz)),
          vertexAO(w, u, isOccluder(x - 1, y + 1, nz)),
        ];
      }
      case 'east': {
        const nx = x + 1;
        const s = isOccluder(nx, y, z + 1);
        const n = isOccluder(nx, y, z - 1);
        const d = isOccluder(nx, y - 1, z);
        const u = isOccluder(nx, y + 1, z);
        return [
          vertexAO(s, d, isOccluder(nx, y - 1, z + 1)),
          vertexAO(n, d, isOccluder(nx, y - 1, z - 1)),
          vertexAO(n, u, isOccluder(nx, y + 1, z - 1)),
          vertexAO(s, u, isOccluder(nx, y + 1, z + 1)),
        ];
      }
      case 'west': {
        const nx = x - 1;
        const n = isOccluder(nx, y, z - 1);
        const s = isOccluder(nx, y, z + 1);
        const d = isOccluder(nx, y - 1, z);
        const u = isOccluder(nx, y + 1, z);
        return [
          vertexAO(n, d, isOccluder(nx, y - 1, z - 1)),
          vertexAO(s, d, isOccluder(nx, y - 1, z + 1)),
          vertexAO(s, u, isOccluder(nx, y + 1, z + 1)),
          vertexAO(n, u, isOccluder(nx, y + 1, z - 1)),
        ];
      }
    }
  };

  const neighborBlocksFace = (
    nx: number,
    ny: number,
    nz: number,
    selfPaletteIdx: number,
    selfTransparent: boolean,
    selfGhosted: boolean
  ): boolean => {
    if (nx < minX || nx > maxX || ny < minY || ny > maxY || nz < minZ || nz > maxZ) {
      return false;
    }
    const nIdx = blocks[blockIndex(nx, ny, nz, width, length)];
    if (isHidden[nIdx]) return false;
    if (isOpaqueSolid[nIdx]) return true;
    if (selfTransparent || selfGhosted) {
      const nState = palette[nIdx];
      const selfState = palette[selfPaletteIdx];
      if (nState && selfState && nState.id === selfState.id) return true;
    }
    return false;
  };

  let visibleBlockCount = 0;

  for (let y = minY; y <= maxY; y++) {
    for (let z = minZ; z <= maxZ; z++) {
      const rowOffset = (y * length + z) * width;
      for (let x = minX; x <= maxX; x++) {
        const pIdx = blocks[rowOffset + x];
        if (isHidden[pIdx]) continue;
        const vis = visuals[pIdx];
        const uvs = uvMap[pIdx];
        if (!vis || !uvs) continue;

        visibleBlockCount++;
        const state = palette[pIdx];
        const ghostedByXray = xrayMode && !vis.isTechnical;

        const targetAcc = ghostedByXray
          ? xrayAcc
          : vis.renderPass === 'translucent'
            ? transAcc
            : vis.renderPass === 'cutout'
              ? cutoutAcc
              : opaqueAcc;

        const isHighlighted = highlightedBlockId !== null && state.id === highlightedBlockId;
        const hiTint: [number, number, number] = isHighlighted
          ? [1.3, 1.12, 0.96]
          : highlightedBlockId !== null
            ? [0.55, 0.57, 0.62]
            : [1, 1, 1];

        const baseTint: [number, number, number] = vis.tintColor
          ? [
              hiTint[0] * vis.tintColor[0],
              hiTint[1] * vis.tintColor[1],
              hiTint[2] * vis.tintColor[2],
            ]
          : hiTint;

        if (showDirectionArrows && vis.directionalFacing) {
          arrowAcc.addArrow(x, y, z, vis.directionalFacing);
        }

        switch (vis.shape) {
          case 'cube': {
            const visibleFaces: Record<FaceDir, boolean> = {
              top: !neighborBlocksFace(x, y + 1, z, pIdx, vis.transparent, ghostedByXray),
              bottom: !neighborBlocksFace(x, y - 1, z, pIdx, vis.transparent, ghostedByXray),
              north: !neighborBlocksFace(x, y, z - 1, pIdx, vis.transparent, ghostedByXray),
              south: !neighborBlocksFace(x, y, z + 1, pIdx, vis.transparent, ghostedByXray),
              east: !neighborBlocksFace(x + 1, y, z, pIdx, vis.transparent, ghostedByXray),
              west: !neighborBlocksFace(x - 1, y, z, pIdx, vis.transparent, ghostedByXray),
            };
            if (
              visibleFaces.top ||
              visibleFaces.bottom ||
              visibleFaces.north ||
              visibleFaces.south ||
              visibleFaces.east ||
              visibleFaces.west
            ) {
              const useAO = vis.renderPass === 'opaque' && !ghostedByXray;
              const faceAO = useAO
                ? {
                    top: visibleFaces.top ? computeFaceAO(x, y, z, 'top') : undefined,
                    bottom: visibleFaces.bottom ? computeFaceAO(x, y, z, 'bottom') : undefined,
                    north: visibleFaces.north ? computeFaceAO(x, y, z, 'north') : undefined,
                    south: visibleFaces.south ? computeFaceAO(x, y, z, 'south') : undefined,
                    east: visibleFaces.east ? computeFaceAO(x, y, z, 'east') : undefined,
                    west: visibleFaces.west ? computeFaceAO(x, y, z, 'west') : undefined,
                  }
                : undefined;

              targetAcc.addBox(
                x,
                y,
                z,
                x + 1,
                y + 1,
                z + 1,
                uvs,
                baseTint,
                visibleFaces,
                vis.faceRotations,
                faceAO
              );
            }
            break;
          }

          case 'slab': {
            const isTop = state.properties.type === 'top';
            targetAcc.addBox(
              x,
              isTop ? y + 0.5 : y,
              z,
              x + 1,
              isTop ? y + 1 : y + 0.5,
              z + 1,
              uvs,
              baseTint,
              undefined,
              vis.faceRotations
            );
            break;
          }

          case 'stairs': {
            const isTop = state.properties.half === 'top';
            const facing = state.properties.facing ?? 'north';
            targetAcc.addBox(
              x,
              isTop ? y + 0.5 : y,
              z,
              x + 1,
              isTop ? y + 1 : y + 0.5,
              z + 1,
              uvs,
              baseTint
            );
            const stepY0 = isTop ? y : y + 0.5;
            const stepY1 = isTop ? y + 0.5 : y + 1;
            let sx0 = x;
            let sx1 = x + 1;
            let sz0 = z;
            let sz1 = z + 1;
            if (facing === 'north') sz1 = z + 0.5;
            else if (facing === 'south') sz0 = z + 0.5;
            else if (facing === 'west') sx1 = x + 0.5;
            else if (facing === 'east') sx0 = x + 0.5;
            targetAcc.addBox(sx0, stepY0, sz0, sx1, stepY1, sz1, uvs, baseTint);
            break;
          }

          case 'plate': {
            if (state.shortId === 'redstone_wire') {
              // Crisp flat redstone dust layer just above the supporting block
              targetAcc.addQuad(
                [x, y + 0.025, z + 1],
                [x + 1, y + 0.025, z + 1],
                [x + 1, y + 0.025, z],
                [x, y + 0.025, z],
                [0, 1, 0],
                uvs.top,
                baseTint
              );
            } else {
              targetAcc.addBox(x, y, z, x + 1, y + 0.08, z + 1, uvs, baseTint);
            }
            break;
          }

          case 'repeater': {
            const facing = state.properties.facing ?? 'north';
            const delay = Math.max(1, Math.min(4, Number(state.properties.delay ?? 1) || 1));
            const powered = state.properties.powered === 'true';
            // Classic 2-pixel high stone base slab
            targetAcc.addBox(x, y, z, x + 1, y + 0.125, z + 1, uvs, baseTint, undefined, vis.faceRotations);
            // Front fixed torch + adjustable delay back torch
            addTorchPeg(targetAcc, x, y, z, 0.5, 0.19, facing, powered, atlas, hiTint);
            addTorchPeg(
              targetAcc,
              x,
              y,
              z,
              0.5,
              0.31 + (delay - 1) * 0.14,
              facing,
              powered,
              atlas,
              hiTint
            );
            break;
          }

          case 'comparator': {
            const facing = state.properties.facing ?? 'north';
            const powered = state.properties.powered === 'true';
            const subtract = state.properties.mode === 'subtract';
            targetAcc.addBox(x, y, z, x + 1, y + 0.125, z + 1, uvs, baseTint, undefined, vis.faceRotations);
            // 3 comparator torches: 1 front + 2 rear
            addTorchPeg(targetAcc, x, y, z, 0.5, 0.2, facing, subtract || powered, atlas, hiTint);
            addTorchPeg(targetAcc, x, y, z, 0.25, 0.78, facing, powered, atlas, hiTint);
            addTorchPeg(targetAcc, x, y, z, 0.75, 0.78, facing, powered, atlas, hiTint);
            break;
          }

          case 'hopper': {
            const wall = 0.125;
            // Hollow open top rim (4 walls) + recessed funnel floor
            targetAcc.addBox(x, y + 0.625, z, x + 1, y + 1, z + wall, uvs, baseTint); // north rim
            targetAcc.addBox(x, y + 0.625, z + 1 - wall, x + 1, y + 1, z + 1, uvs, baseTint); // south rim
            targetAcc.addBox(x, y + 0.625, z + wall, x + wall, y + 1, z + 1 - wall, uvs, baseTint); // west rim
            targetAcc.addBox(x + 1 - wall, y + 0.625, z + wall, x + 1, y + 1, z + 1 - wall, uvs, baseTint); // east rim
            targetAcc.addBox(x + wall, y + 0.625, z + wall, x + 1 - wall, y + 0.69, z + 1 - wall, uvs, [
              baseTint[0] * 0.72,
              baseTint[1] * 0.72,
              baseTint[2] * 0.72,
            ]);
            // Middle tapered body
            targetAcc.addBox(x + 0.25, y + 0.25, z + 0.25, x + 0.75, y + 0.625, z + 0.75, uvs, baseTint);
            // Directional output spout
            const hf = state.properties.facing ?? 'down';
            let spX0 = x + 0.375;
            let spX1 = x + 0.625;
            let spY0 = y;
            let spY1 = y + 0.25;
            let spZ0 = z + 0.375;
            let spZ1 = z + 0.625;
            if (hf === 'north') {
              spY0 = y + 0.25;
              spY1 = y + 0.5;
              spZ0 = z;
              spZ1 = z + 0.25;
            } else if (hf === 'south') {
              spY0 = y + 0.25;
              spY1 = y + 0.5;
              spZ0 = z + 0.75;
              spZ1 = z + 1;
            } else if (hf === 'west') {
              spY0 = y + 0.25;
              spY1 = y + 0.5;
              spX0 = x;
              spX1 = x + 0.25;
            } else if (hf === 'east') {
              spY0 = y + 0.25;
              spY1 = y + 0.5;
              spX0 = x + 0.75;
              spX1 = x + 1;
            }
            targetAcc.addBox(spX0, spY0, spZ0, spX1, spY1, spZ1, uvs, baseTint);
            break;
          }

          case 'chest': {
            targetAcc.addBox(x + 0.0625, y, z + 0.0625, x + 0.9375, y + 0.875, z + 0.9375, uvs, baseTint);
            break;
          }

          case 'torch': {
            targetAcc.addBox(x + 0.4375, y, z + 0.4375, x + 0.5625, y + 0.625, z + 0.5625, uvs, baseTint);
            break;
          }

          case 'wall_torch': {
            // Position closer to the wall it is attached to (opposite of facing)
            const wf = state.properties.facing ?? 'north';
            let cx = x + 0.5;
            let cz = z + 0.5;
            if (wf === 'north') cz = z + 0.78;
            else if (wf === 'south') cz = z + 0.22;
            else if (wf === 'east') cx = x + 0.22;
            else if (wf === 'west') cx = x + 0.78;
            targetAcc.addBox(cx - 0.0625, y + 0.22, cz - 0.0625, cx + 0.0625, y + 0.82, cz + 0.0625, uvs, baseTint);
            break;
          }

          case 'fluid': {
            const visibleFaces: Record<FaceDir, boolean> = {
              top: !neighborBlocksFace(x, y + 1, z, pIdx, true, ghostedByXray),
              bottom: !neighborBlocksFace(x, y - 1, z, pIdx, true, ghostedByXray),
              north: !neighborBlocksFace(x, y, z - 1, pIdx, true, ghostedByXray),
              south: !neighborBlocksFace(x, y, z + 1, pIdx, true, ghostedByXray),
              east: !neighborBlocksFace(x + 1, y, z, pIdx, true, ghostedByXray),
              west: !neighborBlocksFace(x - 1, y, z, pIdx, true, ghostedByXray),
            };
            const topY = visibleFaces.top ? y + 0.875 : y + 1;
            targetAcc.addBox(x, y, z, x + 1, topY, z + 1, uvs, baseTint, visibleFaces);
            break;
          }

          case 'cross': {
            // Classic Minecraft diagonal intersecting X-planes (double-sided cutout)
            const pad = 0.14;
            targetAcc.addQuad(
              [x + pad, y, z + pad],
              [x + 1 - pad, y, z + 1 - pad],
              [x + 1 - pad, y + 1, z + 1 - pad],
              [x + pad, y + 1, z + pad],
              [0.707, 0, -0.707],
              uvs.north,
              baseTint
            );
            targetAcc.addQuad(
              [x + pad, y, z + 1 - pad],
              [x + 1 - pad, y, z + pad],
              [x + 1 - pad, y + 1, z + pad],
              [x + pad, y + 1, z + 1 - pad],
              [0.707, 0, 0.707],
              uvs.north,
              baseTint
            );
            break;
          }

          case 'pane': {
            targetAcc.addBox(x + 0.4375, y, z, x + 0.5625, y + 1, z + 1, uvs, baseTint);
            break;
          }
        }
      }
    }
  }

  return {
    opaqueGeometry: opaqueAcc.toBufferGeometry(),
    cutoutGeometry: cutoutAcc.toBufferGeometry(),
    transparentGeometry: transAcc.toBufferGeometry(),
    xrayGhostGeometry: xrayAcc.toBufferGeometry(),
    arrowGeometry: arrowAcc.toLineSegmentsGeometry(),
    visibleBlockCount,
  };
}
