import * as THREE from 'three';
import { unzipSync } from 'fflate';
import { COLOR_PALETTE, getBlockSwatch, resolveVanillaTextureName } from './blockCatalog';

const TILE_SIZE = 16;
const GRID_COLS = 32;
const GRID_ROWS = 32;
const ATLAS_WIDTH = TILE_SIZE * GRID_COLS;
const ATLAS_HEIGHT = TILE_SIZE * GRID_ROWS;

const VANILLA_CDN_BASES = [
  'https://cdn.jsdelivr.net/gh/misode/mcmeta@1.21-assets/assets/minecraft/textures/block',
  'https://raw.githubusercontent.com/misode/mcmeta/1.21-assets/assets/minecraft/textures/block',
];

export interface AtlasUVRect {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

/** Authentic Vanilla Minecraft biome/block tint colors for grayscale source textures */
function getVanillaTintHex(key: string): string | null {
  if (key === 'grass_block_top') return '#7cbd6b';
  if (key === 'water' || key === 'water_still') return '#3f76e4';
  if (key === 'sugar_cane') return '#91d669';
  if (key.includes('leaves')) {
    if (key.includes('spruce')) return '#619961';
    if (key.includes('birch')) return '#80a755';
    return '#6ab04c';
  }
  return null;
}

function seededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function shade(rgb: [number, number, number], delta: number): string {
  return `rgb(${clampByte(rgb[0] + delta)},${clampByte(rgb[1] + delta)},${clampByte(rgb[2] + delta)})`;
}

/**
 * Shared 16x16 pixel-art texture atlas that:
 * 1. Paints crisp procedural fallback tiles immediately (0ms startup).
 * 2. Lazily fetches real Vanilla 1.21 PNGs from misode/mcmeta CDN for active schematic blocks.
 * 3. Supports full local Vanilla Resource Pack (.zip) overrides.
 * 4. Powers the 3D Three.js scene, 2D Blueprint Canvas, and Materials Icons simultaneously.
 */
export class BlockTextureAtlas {
  public readonly canvas: HTMLCanvasElement;
  public readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private tileIndex = new Map<string, number>();
  private nextSlot = 0;

  private packTextures = new Map<string, ImageBitmap>();
  private vanillaCache = new Map<string, ImageBitmap | null>();
  private vanillaInFlight = new Set<string>();
  private dataUrlCache = new Map<string, string>();
  private listeners = new Set<() => void>();
  private notifyTimer: number | null = null;
  private disposed = false;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = ATLAS_WIDTH;
    this.canvas.height = ATLAS_HEIGHT;
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Could not acquire 2D canvas context for texture atlas.');
    this.ctx = ctx;
    this.ctx.imageSmoothingEnabled = false;

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.minFilter = THREE.NearestFilter;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.generateMipmaps = false;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private scheduleNotify(): void {
    if (this.disposed || this.notifyTimer !== null) return;
    this.notifyTimer = window.setTimeout(() => {
      this.notifyTimer = null;
      if (this.disposed) return;
      this.texture.needsUpdate = true;
      for (const fn of this.listeners) fn();
    }, 60);
  }

  public getUV(key: string): AtlasUVRect {
    const slot = this.ensureSlot(key);
    const col = slot % GRID_COLS;
    const row = Math.floor(slot / GRID_COLS);

    const padU = 0.03 / ATLAS_WIDTH;
    const padV = 0.03 / ATLAS_HEIGHT;
    const u0 = (col * TILE_SIZE) / ATLAS_WIDTH + padU;
    const u1 = ((col + 1) * TILE_SIZE) / ATLAS_WIDTH - padU;
    const v1 = 1 - (row * TILE_SIZE) / ATLAS_HEIGHT - padV;
    const v0 = 1 - ((row + 1) * TILE_SIZE) / ATLAS_HEIGHT + padV;
    return { u0, v0, u1, v1 };
  }

  /** Draw a tile directly onto any 2D canvas (used by Blueprint Draw-Up View) */
  public drawTileToContext(
    key: string,
    targetCtx: CanvasRenderingContext2D,
    dx: number,
    dy: number,
    size: number
  ): void {
    const slot = this.ensureSlot(key);
    const col = slot % GRID_COLS;
    const row = Math.floor(slot / GRID_COLS);
    targetCtx.drawImage(
      this.canvas,
      col * TILE_SIZE,
      row * TILE_SIZE,
      TILE_SIZE,
      TILE_SIZE,
      dx,
      dy,
      size,
      size
    );
  }

  /** Extract a crisp 16x16 data URL for UI icons (Materials / Blocks Needed) */
  public getTileDataUrl(key: string): string {
    const cached = this.dataUrlCache.get(key);
    if (cached) return cached;

    const slot = this.ensureSlot(key);
    const col = slot % GRID_COLS;
    const row = Math.floor(slot / GRID_COLS);

    const tmp = document.createElement('canvas');
    tmp.width = TILE_SIZE;
    tmp.height = TILE_SIZE;
    const tctx = tmp.getContext('2d');
    if (tctx) {
      tctx.imageSmoothingEnabled = false;
      tctx.drawImage(
        this.canvas,
        col * TILE_SIZE,
        row * TILE_SIZE,
        TILE_SIZE,
        TILE_SIZE,
        0,
        0,
        TILE_SIZE,
        TILE_SIZE
      );
    }
    const url = tmp.toDataURL('image/png');
    this.dataUrlCache.set(key, url);
    return url;
  }

  private ensureSlot(key: string): number {
    let slot = this.tileIndex.get(key);
    if (slot === undefined) {
      slot = this.allocateTile(key);
    }
    return slot;
  }

  private allocateTile(key: string): number {
    if (this.nextSlot >= GRID_COLS * GRID_ROWS) {
      return 0;
    }
    const slot = this.nextSlot++;
    this.tileIndex.set(key, slot);
    this.paintSlot(key, slot);
    this.texture.needsUpdate = true;

    // Trigger lazy Vanilla 1.21 hydration when no custom resource pack overrides it
    if (!this.findResourcePackBitmap(key)) {
      void this.hydrateVanillaKey(key, slot);
    }
    return slot;
  }

  private async fetchVanillaBitmap(vanillaName: string): Promise<ImageBitmap | null> {
    if (this.vanillaCache.has(vanillaName)) {
      return this.vanillaCache.get(vanillaName) ?? null;
    }

    for (const base of VANILLA_CDN_BASES) {
      try {
        const res = await fetch(`${base}/${encodeURIComponent(vanillaName)}.png`, {
          mode: 'cors',
          cache: 'force-cache',
        });
        if (!res.ok) continue;
        const blob = await res.blob();
        const bmp = await createImageBitmap(blob);
        this.vanillaCache.set(vanillaName, bmp);
        return bmp;
      } catch {
        // Try next mirror
      }
    }

    this.vanillaCache.set(vanillaName, null);
    return null;
  }

  private async hydrateVanillaKey(key: string, slot: number): Promise<void> {
    if (this.disposed || this.vanillaInFlight.has(key)) return;
    const vanillaName = resolveVanillaTextureName(key);
    if (!vanillaName) return;

    this.vanillaInFlight.add(key);
    try {
      const bmp = await this.fetchVanillaBitmap(vanillaName);
      if (this.disposed || !bmp || this.findResourcePackBitmap(key)) return;

      // Special composite for grass_block_side (base dirt + tinted grass overlay)
      let overlayBmp: ImageBitmap | null = null;
      if (key === 'grass_block_side') {
        overlayBmp = await this.fetchVanillaBitmap('grass_block_side_overlay');
      }
      // Special composite for redstone_wire (dot + cross lines so dust looks authentic)
      let line0Bmp: ImageBitmap | null = null;
      let line1Bmp: ImageBitmap | null = null;
      if (key === 'redstone_wire') {
        [line0Bmp, line1Bmp] = await Promise.all([
          this.fetchVanillaBitmap('redstone_dust_line0'),
          this.fetchVanillaBitmap('redstone_dust_line1'),
        ]);
      }

      if (this.disposed || this.findResourcePackBitmap(key)) return;
      this.stampBitmapToSlot(key, slot, bmp, { overlayBmp, line0Bmp, line1Bmp });
      this.dataUrlCache.delete(key);
      this.scheduleNotify();
    } finally {
      this.vanillaInFlight.delete(key);
    }
  }

  private stampBitmapToSlot(
    key: string,
    slot: number,
    bmp: ImageBitmap,
    extras?: {
      overlayBmp?: ImageBitmap | null;
      line0Bmp?: ImageBitmap | null;
      line1Bmp?: ImageBitmap | null;
    }
  ): void {
    const col = slot % GRID_COLS;
    const row = Math.floor(slot / GRID_COLS);
    const ox = col * TILE_SIZE;
    const oy = row * TILE_SIZE;

    const tmp = document.createElement('canvas');
    tmp.width = TILE_SIZE;
    tmp.height = TILE_SIZE;
    const tctx = tmp.getContext('2d', { willReadFrequently: true });
    if (!tctx) return;
    tctx.imageSmoothingEnabled = false;

    // Crop top square frame for vertical animated strips (water_still, lava_still, sea_lantern)
    const srcSize = Math.min(bmp.width, bmp.height);
    tctx.drawImage(bmp, 0, 0, srcSize, srcSize, 0, 0, TILE_SIZE, TILE_SIZE);

    if (extras?.line0Bmp) {
      tctx.drawImage(extras.line0Bmp, 0, 0, TILE_SIZE, TILE_SIZE);
    }
    if (extras?.line1Bmp) {
      tctx.drawImage(extras.line1Bmp, 0, 0, TILE_SIZE, TILE_SIZE);
    }

    // Apply Minecraft biome tint to grayscale base texture
    const tintHex = getVanillaTintHex(key);
    if (tintHex) {
      this.multiplyTint(tctx, tintHex);
    }

    // Composite tinted grass_block_side_overlay on top of grass_block_side
    if (extras?.overlayBmp) {
      const ov = document.createElement('canvas');
      ov.width = TILE_SIZE;
      ov.height = TILE_SIZE;
      const octx = ov.getContext('2d', { willReadFrequently: true });
      if (octx) {
        octx.imageSmoothingEnabled = false;
        octx.drawImage(extras.overlayBmp, 0, 0, TILE_SIZE, TILE_SIZE);
        this.multiplyTint(octx, '#7cbd6b');
        tctx.drawImage(ov, 0, 0);
      }
    }

    this.ctx.clearRect(ox, oy, TILE_SIZE, TILE_SIZE);
    this.ctx.drawImage(tmp, ox, oy);
  }

  private multiplyTint(ctx: CanvasRenderingContext2D, tintHex: string): void {
    const [tr, tg, tb] = hexToRgb(tintHex);
    const img = ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE);
    const data = img.data;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue;
      data[i] = Math.round((data[i] * tr) / 255);
      data[i + 1] = Math.round((data[i + 1] * tg) / 255);
      data[i + 2] = Math.round((data[i + 2] * tb) / 255);
    }
    ctx.putImageData(img, 0, 0);
  }

  private paintSlot(key: string, slot: number): void {
    const col = slot % GRID_COLS;
    const row = Math.floor(slot / GRID_COLS);
    const ox = col * TILE_SIZE;
    const oy = row * TILE_SIZE;

    const override = this.findResourcePackBitmap(key);
    if (override) {
      this.stampBitmapToSlot(key, slot, override);
      return;
    }

    const vanillaName = resolveVanillaTextureName(key);
    if (vanillaName && this.vanillaCache.get(vanillaName)) {
      this.stampBitmapToSlot(key, slot, this.vanillaCache.get(vanillaName)!);
      return;
    }

    this.drawProceduralTile(key, ox, oy);
  }

  private findResourcePackBitmap(key: string): ImageBitmap | undefined {
    const vanilla = resolveVanillaTextureName(key);
    const candidates = [
      vanilla ?? key,
      key,
      key.replace(/_off$/, ''),
      key.replace(/_top$/, ''),
      key.replace(/_side$/, ''),
    ];
    for (const c of candidates) {
      const hit = this.packTextures.get(c);
      if (hit) return hit;
    }
    return undefined;
  }

  public async loadResourcePackZip(
    zipBytes: Uint8Array
  ): Promise<{ totalBlockTextures: number; matchedActiveTiles: number }> {
    const files = unzipSync(zipBytes);
    const prefix = 'assets/minecraft/textures/block/';

    for (const bmp of this.packTextures.values()) {
      bmp.close();
    }
    this.packTextures.clear();

    const decodeJobs: Promise<void>[] = [];
    for (const [path, data] of Object.entries(files)) {
      const normalized = path.replace(/\\/g, '/');
      const idx = normalized.indexOf(prefix);
      if (idx === -1 || !normalized.endsWith('.png')) continue;
      const name = normalized.slice(idx + prefix.length, -4);
      if (!name || name.includes('/')) continue;

      const copy = new Uint8Array(data.byteLength);
      copy.set(data);
      const blob = new Blob([copy.buffer], { type: 'image/png' });
      decodeJobs.push(
        createImageBitmap(blob)
          .then((bmp) => {
            this.packTextures.set(name, bmp);
          })
          .catch(() => {
            // Skip malformed PNGs gracefully
          })
      );
    }

    await Promise.all(decodeJobs);

    let matched = 0;
    this.dataUrlCache.clear();
    for (const [key, slot] of this.tileIndex.entries()) {
      if (this.findResourcePackBitmap(key)) matched++;
      this.paintSlot(key, slot);
    }
    this.texture.needsUpdate = true;
    for (const fn of this.listeners) fn();

    return {
      totalBlockTextures: this.packTextures.size,
      matchedActiveTiles: matched,
    };
  }

  public clearResourcePack(): void {
    for (const bmp of this.packTextures.values()) {
      bmp.close();
    }
    this.packTextures.clear();
    this.dataUrlCache.clear();
    for (const [key, slot] of this.tileIndex.entries()) {
      this.paintSlot(key, slot);
      void this.hydrateVanillaKey(key, slot);
    }
    this.texture.needsUpdate = true;
    for (const fn of this.listeners) fn();
  }

  public dispose(): void {
    this.disposed = true;
    if (this.notifyTimer !== null) {
      clearTimeout(this.notifyTimer);
      this.notifyTimer = null;
    }
    for (const bmp of this.packTextures.values()) bmp.close();
    for (const bmp of this.vanillaCache.values()) bmp?.close();
    this.packTextures.clear();
    this.vanillaCache.clear();
    this.listeners.clear();
    this.texture.dispose();
  }

  private px(ox: number, oy: number, x: number, y: number, w: number, h: number, color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(ox + x, oy + y, w, h);
  }

  private fillNoise(ox: number, oy: number, baseHex: string, variance: number, seedKey: string): void {
    const rgb = hexToRgb(baseHex);
    const rand = seededRand(hashStr(seedKey));
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const d = (rand() - 0.5) * 2 * variance;
        this.px(ox, oy, x, y, 1, 1, shade(rgb, d));
      }
    }
  }

  private drawProceduralTile(key: string, ox: number, oy: number): void {
    // Pixel-accurate Vanilla Oak Chest (chests use entity texture in Minecraft)
    if (key === 'chest_front' || key === 'chest_side' || key === 'chest_top') {
      this.fillNoise(ox, oy, '#b68036', 9, key);
      // Horizontal wood plank bands
      for (const py of [3, 7, 11]) {
        this.px(ox, oy, 1, py, 14, 1, '#8c5e22');
      }
      // Dark outer border frame
      this.px(ox, oy, 0, 0, 16, 1, '#4a3111');
      this.px(ox, oy, 0, 15, 16, 1, '#4a3111');
      this.px(ox, oy, 0, 0, 1, 16, '#4a3111');
      this.px(ox, oy, 15, 0, 1, 16, '#4a3111');
      // Inner bevel highlight
      this.px(ox, oy, 1, 1, 14, 1, '#cf9c4e');
      this.px(ox, oy, 1, 1, 1, 14, '#c79346');
      if (key !== 'chest_top') {
        // Lid seam
        this.px(ox, oy, 0, 5, 16, 1, '#3b250c');
      }
      if (key === 'chest_front') {
        // Classic Minecraft metallic latch
        this.px(ox, oy, 6, 3, 4, 5, '#424242');
        this.px(ox, oy, 7, 4, 2, 3, '#dedede');
        this.px(ox, oy, 7, 6, 2, 1, '#a8a8a8');
      }
      return;
    }

    if (key === 'glass' || key === 'glass_pane') {
      this.ctx.clearRect(ox, oy, TILE_SIZE, TILE_SIZE);
      // Transparent interior with crisp light-blue border & diagonal glint
      this.px(ox, oy, 0, 0, 16, 1, '#b8dce8');
      this.px(ox, oy, 0, 15, 16, 1, '#b8dce8');
      this.px(ox, oy, 0, 0, 1, 16, '#b8dce8');
      this.px(ox, oy, 15, 0, 1, 16, '#b8dce8');
      this.px(ox, oy, 1, 1, 14, 1, '#e6f5fa');
      this.px(ox, oy, 3, 4, 2, 1, '#ffffff');
      this.px(ox, oy, 4, 3, 1, 1, '#ffffff');
      this.px(ox, oy, 11, 12, 2, 1, '#dff2f8');
      return;
    }

    if (key === 'sugar_cane' || key === 'bamboo') {
      this.ctx.clearRect(ox, oy, TILE_SIZE, TILE_SIZE);
      // Crisp bamboo/sugarcane stalks with transparent gaps
      for (const sx of [2, 6, 11]) {
        this.px(ox, oy, sx, 0, 3, 16, '#6cb046');
        this.px(ox, oy, sx + 1, 0, 1, 16, '#96db6b');
        this.px(ox, oy, sx, 5, 3, 1, '#4b7d2f');
        this.px(ox, oy, sx, 11, 3, 1, '#4b7d2f');
      }
      return;
    }

    if (key === 'redstone_wire') {
      this.ctx.clearRect(ox, oy, TILE_SIZE, TILE_SIZE);
      this.px(ox, oy, 7, 1, 2, 14, '#e6e6e6');
      this.px(ox, oy, 1, 7, 14, 2, '#e6e6e6');
      this.px(ox, oy, 6, 6, 4, 4, '#ffffff');
      return;
    }

    if (key === 'observer_front') {
      this.fillNoise(ox, oy, '#63666c', 10, key);
      this.px(ox, oy, 0, 0, 16, 2, '#43464c');
      this.px(ox, oy, 0, 14, 16, 2, '#43464c');
      this.px(ox, oy, 2, 4, 4, 3, '#1e2024');
      this.px(ox, oy, 3, 5, 2, 1, '#e6e6e6');
      this.px(ox, oy, 10, 4, 4, 3, '#1e2024');
      this.px(ox, oy, 11, 5, 2, 1, '#e6e6e6');
      this.px(ox, oy, 5, 10, 6, 3, '#222429');
      return;
    }

    if (key === 'observer_back' || key === 'observer_back_on') {
      this.fillNoise(ox, oy, '#585b61', 10, key);
      this.px(ox, oy, 5, 5, 6, 6, '#3b3d42');
      this.px(ox, oy, 6, 6, 4, 4, key === 'observer_back_on' ? '#ff3b2f' : '#b8251d');
      this.px(ox, oy, 7, 7, 2, 2, '#ff7a6b');
      return;
    }

    if (key === 'observer_top' || key === 'observer_side') {
      this.fillNoise(ox, oy, '#5c5f66', 10, key);
      this.px(ox, oy, 6, 3, 4, 2, '#3a3d42');
      this.px(ox, oy, 4, 5, 8, 2, '#3a3d42');
      this.px(ox, oy, 7, 7, 2, 6, '#3a3d42');
      return;
    }

    if (key === 'piston_top' || key === 'piston_top_sticky') {
      this.fillNoise(ox, oy, '#b5925d', 12, key);
      for (let y = 0; y < 16; y += 4) this.px(ox, oy, 0, y, 16, 1, '#8c6e42');
      if (key === 'piston_top_sticky') {
        this.px(ox, oy, 2, 2, 12, 12, '#6eb84f');
        this.px(ox, oy, 4, 4, 8, 8, '#82cc62');
      }
      return;
    }

    if (key === 'piston_side') {
      this.fillNoise(ox, oy, '#757980', 10, key);
      this.px(ox, oy, 0, 0, 16, 4, '#b5925d');
      this.px(ox, oy, 0, 3, 16, 1, '#4c4f54');
      this.px(ox, oy, 6, 4, 4, 4, '#3e4147');
      return;
    }

    if (key === 'hopper_top' || key === 'hopper_side') {
      this.fillNoise(ox, oy, '#51545c', 8, key);
      if (key === 'hopper_top') {
        this.px(ox, oy, 2, 2, 12, 12, '#34363c');
        this.px(ox, oy, 5, 5, 6, 6, '#1e2024');
      }
      return;
    }

    if (key.startsWith('repeater_') || key.startsWith('comparator_')) {
      this.fillNoise(ox, oy, '#a6a8ad', 8, key);
      this.px(ox, oy, 7, 2, 2, 12, '#cf2a21');
      return;
    }

    if (key.includes('stained_glass') || key === 'tinted_glass') {
      const colorPrefix = Object.keys(COLOR_PALETTE).find((c) => key.startsWith(`${c}_`));
      const base =
        key === 'tinted_glass' ? '#322938' : colorPrefix ? COLOR_PALETTE[colorPrefix] : '#bfe0ed';
      const rgb = hexToRgb(base);
      this.px(ox, oy, 0, 0, 16, 16, shade(rgb, -6));
      this.px(ox, oy, 0, 0, 16, 1, shade(rgb, 36));
      this.px(ox, oy, 0, 15, 16, 1, shade(rgb, 36));
      this.px(ox, oy, 0, 0, 1, 16, shade(rgb, 36));
      this.px(ox, oy, 15, 0, 1, 16, shade(rgb, 36));
      return;
    }

    const baseHex = getBlockSwatch(key);
    this.fillNoise(ox, oy, baseHex, key.includes('concrete') ? 5 : 13, key);
  }
}
