import type { BlockState } from '../schematic/types';

export type BlockCategory =
  | 'redstone'
  | 'storage'
  | 'fluid'
  | 'transparent'
  | 'organic'
  | 'lighting'
  | 'structural';

export type BlockShape =
  | 'cube'
  | 'slab'
  | 'stairs'
  | 'plate'
  | 'repeater'
  | 'comparator'
  | 'hopper'
  | 'torch'
  | 'wall_torch'
  | 'chest'
  | 'fluid'
  | 'cross'
  | 'pane';

export type FaceDir = 'top' | 'bottom' | 'north' | 'south' | 'east' | 'west';
export type FaceRotation = 0 | 90 | 180 | 270;
export type RenderPass = 'opaque' | 'cutout' | 'translucent';

export interface BlockVisualSpec {
  category: BlockCategory;
  shape: BlockShape;
  renderPass: RenderPass;
  opaque: boolean;
  transparent: boolean;
  opacity: number;
  isTechnical: boolean;
  swatchColor: string;
  directionalFacing?: 'north' | 'south' | 'east' | 'west' | 'up' | 'down';
  faceKeys: Record<FaceDir, string>;
  faceRotations: Partial<Record<FaceDir, FaceRotation>>;
  /** Optional per-face or whole-block RGB tint multiplier [0..1, 0..1, 0..1] */
  tintColor?: [number, number, number];
}

export const COLOR_PALETTE: Record<string, string> = {
  white: '#e8e8e6',
  orange: '#dc7c2b',
  magenta: '#b849ae',
  light_blue: '#5da6d8',
  yellow: '#e3c63a',
  lime: '#72b82e',
  pink: '#de8ca7',
  gray: '#484d53',
  light_gray: '#989a97',
  cyan: '#248991',
  purple: '#7c34a6',
  blue: '#3649a6',
  brown: '#744b2c',
  green: '#526e27',
  red: '#a9302c',
  black: '#1f2126',
};

const WOOD_SWATCH: Record<string, string> = {
  oak: '#b18f5c',
  spruce: '#745534',
  birch: '#d4c38e',
  jungle: '#a97954',
  acacia: '#b26137',
  dark_oak: '#4a321c',
  mangrove: '#7b3831',
  cherry: '#dfb1b5',
  bamboo: '#c5b055',
  crimson: '#74324e',
  warped: '#2d7671',
};

const REDSTONE_IDS = new Set([
  'redstone_wire',
  'redstone_torch',
  'redstone_wall_torch',
  'redstone_block',
  'redstone_lamp',
  'repeater',
  'comparator',
  'piston',
  'sticky_piston',
  'piston_head',
  'observer',
  'dispenser',
  'dropper',
  'lever',
  'tripwire_hook',
  'daylight_detector',
  'target',
  'sculk_sensor',
  'calibrated_sculk_sensor',
  'note_block',
  'tnt',
  'slime_block',
  'honey_block',
  'rail',
  'powered_rail',
  'detector_rail',
  'activator_rail',
  'command_block',
  'chain_command_block',
  'repeating_command_block',
]);

const STORAGE_IDS = new Set([
  'chest',
  'trapped_chest',
  'ender_chest',
  'barrel',
  'hopper',
  'furnace',
  'blast_furnace',
  'smoker',
  'crafter',
  'shulker_box',
]);

const LIGHTING_IDS = new Set([
  'glowstone',
  'sea_lantern',
  'shroomlight',
  'lantern',
  'soul_lantern',
  'torch',
  'wall_torch',
  'soul_torch',
  'ochre_froglight',
  'verdant_froglight',
  'pearlescent_froglight',
  'jack_o_lantern',
  'end_rod',
]);

export function hashColor(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const hue = Math.abs(h) % 360;
  const sat = 28 + (Math.abs(h >> 8) % 30);
  const light = 42 + (Math.abs(h >> 16) % 22);
  return hslToHex(hue, sat, light);
}

function hslToHex(h: number, s: number, l: number): string {
  const sN = s / 100;
  const lN = l / 100;
  const a = sN * Math.min(lN, 1 - lN);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const color = lN - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function uniformFaces(key: string): Record<FaceDir, string> {
  return {
    top: key,
    bottom: key,
    north: key,
    south: key,
    east: key,
    west: key,
  };
}

function orientFaces(
  facing: string | undefined,
  frontKey: string,
  backKey: string,
  sideKey: string,
  topKey = sideKey,
  bottomKey = sideKey
): Record<FaceDir, string> {
  const f = facing ?? 'north';
  const faces: Record<FaceDir, string> = {
    top: topKey,
    bottom: bottomKey,
    north: sideKey,
    south: sideKey,
    east: sideKey,
    west: sideKey,
  };
  switch (f) {
    case 'north':
      faces.north = frontKey;
      faces.south = backKey;
      break;
    case 'south':
      faces.south = frontKey;
      faces.north = backKey;
      break;
    case 'east':
      faces.east = frontKey;
      faces.west = backKey;
      break;
    case 'west':
      faces.west = frontKey;
      faces.east = backKey;
      break;
    case 'up':
      faces.top = frontKey;
      faces.bottom = backKey;
      break;
    case 'down':
      faces.bottom = frontKey;
      faces.top = backKey;
      break;
  }
  return faces;
}

/**
 * Computes UV rotation for blocks whose side textures have a "head" at the top of the PNG
 * (pistons, sticky pistons, observers) so the head band / arrow always points toward `facing`.
 */
function directionalSideRotations(facing: string | undefined): Partial<Record<FaceDir, FaceRotation>> {
  switch (facing) {
    case 'up':
      return { north: 0, south: 0, east: 0, west: 0 };
    case 'down':
      return { north: 180, south: 180, east: 180, west: 180 };
    case 'north':
      return { top: 0, bottom: 180, east: 90, west: 270 };
    case 'south':
      return { top: 180, bottom: 0, east: 270, west: 90 };
    case 'east':
      return { top: 90, bottom: 90, north: 270, south: 90 };
    case 'west':
      return { top: 270, bottom: 270, north: 90, south: 270 };
    default:
      return {};
  }
}

function horizontalTopRotation(facing: string | undefined): FaceRotation {
  switch (facing) {
    case 'east':
      return 90;
    case 'south':
      return 180;
    case 'west':
      return 270;
    default:
      return 0;
  }
}

function extractColorPrefix(shortId: string): string | null {
  for (const color of Object.keys(COLOR_PALETTE)) {
    if (shortId.startsWith(`${color}_`)) return color;
  }
  return null;
}

function extractWoodPrefix(shortId: string): string | null {
  for (const wood of Object.keys(WOOD_SWATCH)) {
    if (shortId.startsWith(`${wood}_`)) return wood;
  }
  return null;
}

/**
 * Maps internal atlas texture keys to exact Vanilla 1.21 PNG filenames
 * under `assets/minecraft/textures/block/<name>.png`.
 * Returns `null` for textures that only exist as entity models (e.g. chests)
 * so our pixel-accurate procedural chest art is used instead.
 */
export function resolveVanillaTextureName(key: string): string | null {
  if (key.startsWith('chest_')) return null;

  const aliases: Record<string, string> = {
    water: 'water_still',
    lava: 'lava_still',
    hopper_side: 'hopper_outside',
    redstone_lamp_off: 'redstone_lamp',
    redstone_lamp_on: 'redstone_lamp_on',
    redstone_wire: 'redstone_dust_dot',
    redstone_wall_torch: 'redstone_torch',
    wall_torch: 'torch',
    repeater_top: 'repeater',
    repeater_top_on: 'repeater_on',
    comparator_top: 'comparator',
    comparator_top_on: 'comparator_on',
    quartz_block: 'quartz_block_side',
    sandstone: 'sandstone_top',
    hay_block: 'hay_block_side',
    scaffolding: 'scaffolding_top',
    grass_block_side: 'grass_block_side',
    grass_block_top: 'grass_block_top',
    glass_pane: 'glass',
    smooth_stone_slab: 'smooth_stone',
    stone_brick_slab: 'stone_bricks',
    deepslate_tile_slab: 'deepslate_tiles',
    deepslate_brick_slab: 'deepslate_bricks',
  };

  if (key in aliases) return aliases[key];

  // Clean up slab/stairs/wall/fence/carpet variants to base Vanilla block texture
  const stripped = key
    .replace(/_slab$/, '')
    .replace(/_stairs$/, '')
    .replace(/_wall$/, '')
    .replace(/_fence$/, '')
    .replace(/_carpet$/, '_wool')
    .replace(/_pane$/, '');

  if (stripped === 'stone_brick') return 'stone_bricks';
  if (stripped === 'deepslate_tile') return 'deepslate_tiles';
  if (stripped === 'deepslate_brick') return 'deepslate_bricks';
  if (stripped === 'oak' || stripped === 'spruce' || stripped === 'birch' || stripped === 'dark_oak' || stripped === 'jungle' || stripped === 'acacia') {
    return `${stripped}_planks`;
  }
  return stripped;
}

export function getBlockCategory(shortId: string): BlockCategory {
  if (
    REDSTONE_IDS.has(shortId) ||
    shortId.includes('button') ||
    shortId.includes('pressure_plate') ||
    shortId.includes('rail')
  ) {
    return 'redstone';
  }
  if (STORAGE_IDS.has(shortId) || shortId.endsWith('shulker_box')) {
    return 'storage';
  }
  if (shortId === 'water' || shortId === 'lava') {
    return 'fluid';
  }
  if (LIGHTING_IDS.has(shortId)) {
    return 'lighting';
  }
  if (
    shortId.includes('glass') ||
    shortId.includes('ice') ||
    shortId === 'iron_bars' ||
    shortId === 'scaffolding'
  ) {
    return 'transparent';
  }
  if (
    shortId.includes('leaves') ||
    shortId === 'sugar_cane' ||
    shortId === 'bamboo' ||
    shortId === 'grass_block' ||
    shortId === 'dirt' ||
    shortId === 'sand' ||
    shortId === 'red_sand' ||
    shortId === 'mud' ||
    shortId === 'farmland' ||
    shortId === 'cactus' ||
    shortId === 'moss_block'
  ) {
    return 'organic';
  }
  return 'structural';
}

export function getBlockSwatch(shortId: string): string {
  const staticSwatches: Record<string, string> = {
    stone: '#80848a',
    cobblestone: '#72757a',
    mossy_cobblestone: '#62735c',
    stone_bricks: '#7d8187',
    smooth_stone: '#9c9fa3',
    deepslate: '#4a4e57',
    polished_deepslate: '#42464f',
    deepslate_bricks: '#464a53',
    deepslate_tiles: '#393c44',
    obsidian: '#221830',
    bedrock: '#4c4d52',
    bricks: '#9c5645',
    sandstone: '#d8cb9a',
    quartz_block: '#e9e5dc',
    iron_block: '#d8dbde',
    gold_block: '#e8c443',
    diamond_block: '#5ad8d2',
    emerald_block: '#3dc96c',
    coal_block: '#25262b',
    dirt: '#855c3c',
    grass_block: '#669948',
    sand: '#dccfa0',
    red_sand: '#bd6832',
    gravel: '#827e7d',
    clay: '#9ea5b3',
    mud: '#423c3f',
    soul_sand: '#544033',
    netherrack: '#6e3232',
    glass: '#b9d8e5',
    tinted_glass: '#3b3342',
    water: '#3f76e4',
    lava: '#e85d1a',
    ice: '#89b7e8',
    packed_ice: '#88b3e3',
    blue_ice: '#6ea1e6',
    slime_block: '#73c25b',
    honey_block: '#e39a2b',
    redstone_wire: '#d92821',
    redstone_block: '#c9231c',
    redstone_torch: '#e83b2c',
    redstone_wall_torch: '#e83b2c',
    redstone_lamp: '#9c683a',
    repeater: '#a6a4a4',
    comparator: '#a19f9f',
    piston: '#a1865b',
    sticky_piston: '#79a854',
    observer: '#63666c',
    dispenser: '#767980',
    dropper: '#767980',
    hopper: '#4d5057',
    chest: '#b07b3a',
    trapped_chest: '#b0703a',
    barrel: '#87633b',
    furnace: '#6c6f75',
    glowstone: '#e3c068',
    sea_lantern: '#a8dbd2',
    sugar_cane: '#7ec458',
    bamboo: '#7cb83e',
    tnt: '#cc3d2f',
  };

  if (staticSwatches[shortId]) return staticSwatches[shortId];

  const stripped = shortId
    .replace(/_slab$/, '')
    .replace(/_stairs$/, '')
    .replace(/_wall$/, '')
    .replace(/_fence$/, '')
    .replace(/_pane$/, '');
  if (staticSwatches[stripped]) return staticSwatches[stripped];
  if (stripped === 'stone_brick') return staticSwatches.stone_bricks;
  if (stripped === 'deepslate_tile') return staticSwatches.deepslate_tiles;
  if (stripped === 'deepslate_brick') return staticSwatches.deepslate_bricks;

  const color = extractColorPrefix(shortId);
  if (color) return COLOR_PALETTE[color];

  const wood = extractWoodPrefix(shortId);
  if (wood) return WOOD_SWATCH[wood];

  return hashColor(shortId);
}

export function resolveBlockVisual(state: BlockState): BlockVisualSpec {
  const id = state.shortId;
  const props = state.properties;
  const category = getBlockCategory(id);
  const swatchColor = getBlockSwatch(id);
  const isTechnical = category === 'redstone' || category === 'storage';

  // Determine 3D geometry shape
  let shape: BlockShape = 'cube';
  if (id === 'repeater') {
    shape = 'repeater';
  } else if (id === 'comparator') {
    shape = 'comparator';
  } else if (id.endsWith('_slab') && props.type !== 'double') {
    shape = 'slab';
  } else if (id.endsWith('_stairs')) {
    shape = 'stairs';
  } else if (
    id === 'redstone_wire' ||
    id.endsWith('_carpet') ||
    id.includes('rail') ||
    id.includes('pressure_plate') ||
    id.endsWith('_trapdoor')
  ) {
    shape = 'plate';
  } else if (id === 'hopper') {
    shape = 'hopper';
  } else if (id === 'redstone_wall_torch' || id === 'wall_torch' || id === 'soul_wall_torch') {
    shape = 'wall_torch';
  } else if (id.includes('torch') || id === 'lever' || id === 'end_rod') {
    shape = 'torch';
  } else if (id === 'chest' || id === 'trapped_chest' || id === 'ender_chest') {
    shape = 'chest';
  } else if (id === 'water' || id === 'lava') {
    shape = 'fluid';
  } else if (
    id === 'sugar_cane' ||
    id === 'bamboo' ||
    id.includes('sapling') ||
    id.includes('flower') ||
    id.includes('fern')
  ) {
    shape = 'cross';
  } else if (id.endsWith('_pane') || id === 'iron_bars') {
    shape = 'pane';
  }

  // Render pass & transparency
  let renderPass: RenderPass = 'opaque';
  let transparent = false;
  let opacity = 1.0;

  if (
    id === 'glass' ||
    id === 'glass_pane' ||
    id === 'sugar_cane' ||
    id === 'bamboo' ||
    id === 'redstone_wire' ||
    id.includes('leaves') ||
    id === 'iron_bars' ||
    id.includes('rail') ||
    id.includes('sapling') ||
    id.includes('flower') ||
    id.endsWith('_trapdoor')
  ) {
    renderPass = 'cutout';
    transparent = true;
    opacity = 1.0;
  } else if (id === 'tinted_glass') {
    renderPass = 'translucent';
    transparent = true;
    opacity = 0.65;
  } else if (id.includes('stained_glass')) {
    renderPass = 'translucent';
    transparent = true;
    opacity = 0.56;
  } else if (id === 'water') {
    renderPass = 'translucent';
    transparent = true;
    opacity = 0.72;
  } else if (id === 'ice') {
    renderPass = 'translucent';
    transparent = true;
    opacity = 0.68;
  } else if (id === 'slime_block' || id === 'honey_block') {
    renderPass = 'translucent';
    transparent = true;
    opacity = 0.82;
  }

  const opaque = shape === 'cube' && renderPass === 'opaque';

  // Directional indicator for technical blocks
  let directionalFacing: BlockVisualSpec['directionalFacing'];
  if (
    isTechnical &&
    props.facing &&
    ['north', 'south', 'east', 'west', 'up', 'down'].includes(props.facing)
  ) {
    directionalFacing = props.facing as BlockVisualSpec['directionalFacing'];
  }

  // Optional dynamic state tint (e.g. redstone wire brightness by power level)
  let tintColor: [number, number, number] | undefined;
  if (id === 'redstone_wire') {
    const p = Number(props.power ?? 0);
    const t = Math.max(0, Math.min(15, Number.isFinite(p) ? p : 0)) / 15;
    // Minecraft redstone dust ramp: unpowered dark crimson -> bright scarlet
    tintColor = [0.46 + t * 0.54, 0.04 + t * 0.14, 0.04 + t * 0.08];
  }

  // Resolve face texture keys & UV rotations
  let faceKeys: Record<FaceDir, string> = uniformFaces(id);
  let faceRotations: Partial<Record<FaceDir, FaceRotation>> = {};

  if (id === 'grass_block') {
    faceKeys = {
      top: 'grass_block_top',
      bottom: 'dirt',
      north: 'grass_block_side',
      south: 'grass_block_side',
      east: 'grass_block_side',
      west: 'grass_block_side',
    };
  } else if (id === 'observer') {
    const obsFacing = props.facing ?? 'north';
    faceKeys = orientFaces(
      obsFacing,
      'observer_front',
      props.powered === 'true' ? 'observer_back_on' : 'observer_back',
      'observer_side',
      'observer_top',
      'observer_top'
    );
    // Observer arrow on top/sides points from front toward back (output), which is opposite of facing
    const opposite: Record<string, string> = {
      north: 'south',
      south: 'north',
      east: 'west',
      west: 'east',
      up: 'down',
      down: 'up',
    };
    faceRotations = directionalSideRotations(opposite[obsFacing] ?? obsFacing);
  } else if (id === 'piston' || id === 'sticky_piston') {
    const pFacing = props.facing ?? 'north';
    faceKeys = orientFaces(
      pFacing,
      id === 'sticky_piston' ? 'piston_top_sticky' : 'piston_top',
      'piston_bottom',
      'piston_side',
      'piston_side',
      'piston_side'
    );
    faceRotations = directionalSideRotations(pFacing);
  } else if (id === 'dispenser' || id === 'dropper') {
    faceKeys = orientFaces(
      props.facing ?? 'north',
      `${id}_front`,
      'furnace_side',
      'furnace_side',
      'furnace_top',
      'furnace_top'
    );
  } else if (id === 'furnace' || id === 'blast_furnace' || id === 'smoker') {
    faceKeys = orientFaces(
      props.facing ?? 'north',
      props.lit === 'true' ? 'furnace_front_on' : 'furnace_front',
      'furnace_side',
      'furnace_side',
      'furnace_top',
      'furnace_top'
    );
  } else if (id === 'chest' || id === 'trapped_chest' || id === 'ender_chest') {
    faceKeys = orientFaces(
      props.facing ?? 'south',
      'chest_front',
      'chest_side',
      'chest_side',
      'chest_top',
      'chest_top'
    );
  } else if (id === 'barrel') {
    faceKeys = orientFaces(
      props.facing ?? 'up',
      'barrel_top',
      'barrel_bottom',
      'barrel_side',
      'barrel_side',
      'barrel_side'
    );
  } else if (id === 'hopper') {
    faceKeys = {
      top: 'hopper_top',
      bottom: 'hopper_side',
      north: 'hopper_side',
      south: 'hopper_side',
      east: 'hopper_side',
      west: 'hopper_side',
    };
  } else if (id === 'repeater') {
    faceKeys = {
      top: props.powered === 'true' ? 'repeater_top_on' : 'repeater_top',
      bottom: 'smooth_stone',
      north: 'smooth_stone',
      south: 'smooth_stone',
      east: 'smooth_stone',
      west: 'smooth_stone',
    };
    faceRotations = { top: horizontalTopRotation(props.facing) };
  } else if (id === 'comparator') {
    faceKeys = {
      top: props.powered === 'true' ? 'comparator_top_on' : 'comparator_top',
      bottom: 'smooth_stone',
      north: 'smooth_stone',
      south: 'smooth_stone',
      east: 'smooth_stone',
      west: 'smooth_stone',
    };
    faceRotations = { top: horizontalTopRotation(props.facing) };
  } else if (id === 'redstone_lamp') {
    faceKeys = uniformFaces(props.lit === 'true' ? 'redstone_lamp_on' : 'redstone_lamp_off');
  } else if (id === 'redstone_torch' || id === 'redstone_wall_torch') {
    faceKeys = uniformFaces(props.lit === 'false' ? 'redstone_torch_off' : 'redstone_torch');
  } else if (id === 'tnt') {
    faceKeys = {
      top: 'tnt_top',
      bottom: 'tnt_bottom',
      north: 'tnt_side',
      south: 'tnt_side',
      east: 'tnt_side',
      west: 'tnt_side',
    };
  } else if (id.endsWith('_log')) {
    const top = `${id}_top`;
    if (props.axis === 'x') {
      faceKeys = { top: id, bottom: id, north: id, south: id, east: top, west: top };
      faceRotations = { north: 90, south: 90, top: 90, bottom: 90 };
    } else if (props.axis === 'z') {
      faceKeys = { top: id, bottom: id, north: top, south: top, east: id, west: id };
      faceRotations = { east: 90, west: 90 };
    } else {
      faceKeys = { top, bottom: top, north: id, south: id, east: id, west: id };
    }
  } else if (id.endsWith('_slab') || id.endsWith('_stairs')) {
    const base = id.replace(/_(slab|stairs)$/, '');
    const mapped =
      base === 'stone_brick'
        ? 'stone_bricks'
        : base === 'deepslate_tile'
          ? 'deepslate_tiles'
          : base === 'deepslate_brick'
            ? 'deepslate_bricks'
            : base;
    faceKeys = uniformFaces(mapped);
  }

  return {
    category,
    shape,
    renderPass,
    opaque,
    transparent,
    opacity,
    isTechnical,
    swatchColor,
    directionalFacing,
    faceKeys,
    faceRotations,
    tintColor,
  };
}
