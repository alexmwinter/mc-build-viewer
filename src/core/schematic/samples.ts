import {
  blockIndex,
  parseBlockStateString,
  posKey,
  type BlockEntityRecord,
  type BlockState,
  type SchematicData,
} from './types';

class SchematicBuilder {
  private palette: BlockState[] = [parseBlockStateString('minecraft:air')];
  private paletteMap = new Map<string, number>([['minecraft:air', 0]]);
  private blocks: Uint16Array;
  private blockEntities = new Map<string, BlockEntityRecord>();

  constructor(
    public readonly name: string,
    public readonly width: number,
    public readonly height: number,
    public readonly length: number,
    public readonly metadata: Record<string, unknown> = {}
  ) {
    this.blocks = new Uint16Array(width * height * length);
  }

  private intern(raw: string): number {
    const parsed = parseBlockStateString(raw);
    const existing = this.paletteMap.get(parsed.raw);
    if (existing !== undefined) return existing;
    const idx = this.palette.length;
    this.paletteMap.set(parsed.raw, idx);
    this.palette.push(parsed);
    return idx;
  }

  set(x: number, y: number, z: number, block: string): this {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height || z < 0 || z >= this.length) {
      return this;
    }
    this.blocks[blockIndex(x, y, z, this.width, this.length)] = this.intern(block);
    return this;
  }

  fill(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, block: string): this {
    const id = this.intern(block);
    const minX = Math.max(0, Math.min(x1, x2));
    const maxX = Math.min(this.width - 1, Math.max(x1, x2));
    const minY = Math.max(0, Math.min(y1, y2));
    const maxY = Math.min(this.height - 1, Math.max(y1, y2));
    const minZ = Math.max(0, Math.min(z1, z2));
    const maxZ = Math.min(this.length - 1, Math.max(z1, z2));

    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          this.blocks[blockIndex(x, y, z, this.width, this.length)] = id;
        }
      }
    }
    return this;
  }

  addBlockEntity(x: number, y: number, z: number, id: string, plain: Record<string, unknown>): this {
    this.blockEntities.set(posKey(x, y, z), { x, y, z, id, plain });
    return this;
  }

  build(): SchematicData {
    return {
      name: this.name,
      format: 'sponge-v2',
      dataVersion: 3700,
      width: this.width,
      height: this.height,
      length: this.length,
      offset: [0, 0, 0],
      palette: this.palette,
      blocks: this.blocks,
      blockEntities: this.blockEntities,
      metadata: this.metadata,
    };
  }
}

export interface SampleSchematicMeta {
  id: string;
  label: string;
  subtitle: string;
  samplePatch: string;
  create: () => SchematicData;
}

/**
 * Sample 1: Compact 7-wide Automatic Sugarcane & Observer Farm
 */
function createSugarcaneFarm(): SchematicData {
  const b = new SchematicBuilder('Auto_Sugarcane_Farm', 9, 7, 7, {
    Author: 'SchemGrid Sample',
    Description: 'Observer-triggered piston sugarcane farm with hopper collection line.',
  });

  // Base platform (stone bricks)
  b.fill(0, 0, 0, 8, 0, 6, 'minecraft:stone_bricks');

  // Collection channel at z=4, y=1 (hoppers flowing west to chest at x=1,z=4)
  b.set(1, 1, 4, 'minecraft:chest[facing=south]');
  b.addBlockEntity(1, 1, 4, 'minecraft:chest', {
    CustomName: '{"text":"Sugarcane Output"}',
    Items: [
      { Slot: 0, id: 'minecraft:sugar_cane', Count: 64 },
      { Slot: 1, id: 'minecraft:sugar_cane', Count: 42 },
    ],
  });
  for (let x = 2; x <= 7; x++) {
    b.set(x, 1, 4, 'minecraft:hopper[facing=west]');
  }

  // Water channel behind sand (z=2, y=1)
  b.fill(1, 1, 2, 7, 1, 2, 'minecraft:water[level=0]');
  b.set(0, 1, 2, 'minecraft:polished_deepslate');
  b.set(8, 1, 2, 'minecraft:polished_deepslate');

  // Sand bed for sugarcane (z=3, y=1)
  b.fill(1, 1, 3, 7, 1, 3, 'minecraft:sand');

  // Support walls on left/right and back
  b.fill(0, 1, 1, 0, 5, 5, 'minecraft:polished_deepslate');
  b.fill(8, 1, 1, 8, 5, 5, 'minecraft:polished_deepslate');
  b.fill(1, 1, 1, 7, 1, 1, 'minecraft:polished_deepslate');

  // Sugarcane stalks growing at z=3 (y=2..4)
  for (let x = 1; x <= 7; x++) {
    b.set(x, 2, 3, 'minecraft:sugar_cane');
    b.set(x, 3, 3, 'minecraft:sugar_cane');
    if (x % 2 === 1) {
      b.set(x, 4, 3, 'minecraft:sugar_cane');
    }
  }

  // Pistons at y=3, z=2 facing south
  for (let x = 1; x <= 7; x++) {
    b.set(x, 3, 2, 'minecraft:piston[facing=south,extended=false]');
  }

  // Observers at y=4, z=2 watching south (facing=south means face points south, output goes north)
  for (let x = 1; x <= 7; x++) {
    b.set(x, 4, 2, 'minecraft:observer[facing=north,powered=false]');
  }

  // Redstone wiring shelf behind pistons (z=1, y=2 support + y=3 redstone dust)
  b.fill(1, 2, 1, 7, 2, 1, 'minecraft:smooth_stone');
  b.fill(1, 3, 1, 7, 3, 1, 'minecraft:redstone_wire[power=0]');

  // Indicator redstone lamps on top corners
  b.set(0, 5, 2, 'minecraft:redstone_lamp[lit=false]');
  b.set(8, 5, 2, 'minecraft:redstone_lamp[lit=false]');

  // Front glass containment window (z=5, y=1..5)
  b.fill(1, 2, 5, 7, 5, 5, 'minecraft:glass');
  b.set(1, 1, 5, 'minecraft:smooth_stone_slab[type=bottom]');
  b.fill(2, 1, 5, 7, 1, 5, 'minecraft:stone_bricks');

  // Top roof slabs
  b.fill(0, 6, 1, 8, 6, 5, 'minecraft:stone_brick_slab[type=bottom]');

  // Decorative glowstone lighting in ceiling corners
  b.set(1, 5, 3, 'minecraft:sea_lantern');
  b.set(7, 5, 3, 'minecraft:sea_lantern');

  return b.build();
}

/**
 * Sample 2: 3-Slice ImpulseSV Automatic Item Sorter
 */
function createItemSorter(): SchematicData {
  const b = new SchematicBuilder('ImpulseSV_Item_Sorter_3Slice', 7, 6, 8, {
    Author: 'SchemGrid Sample',
    Description: 'Overflow-protected 3-slice item sorter with comparator lock circuits.',
  });

  // Floor
  b.fill(0, 0, 0, 6, 0, 7, 'minecraft:polished_deepslate');

  // Build 3 identical slices at x = 2, 3, 4
  const filterItems = ['minecraft:iron_ingot', 'minecraft:gold_ingot', 'minecraft:redstone'];

  for (let s = 0; s < 3; s++) {
    const x = 2 + s;
    const itemName = filterItems[s];

    // Output chests (front, z=6, y=1..2)
    b.set(x, 1, 6, 'minecraft:chest[facing=south]');
    b.set(x, 2, 6, 'minecraft:chest[facing=south]');
    b.addBlockEntity(x, 1, 6, 'minecraft:chest', {
      Items: [{ Slot: 0, id: itemName, Count: 64 }],
    });

    // Bottom hopper pointing into lower chest (z=5, y=1)
    b.set(x, 1, 5, 'minecraft:hopper[facing=south]');
    // Locking hopper pointing into upper chest (z=5, y=2)
    b.set(x, 2, 5, 'minecraft:hopper[facing=south]');
    // Filter hopper pointing away (north into comparator) at z=5, y=3
    b.set(x, 3, 5, 'minecraft:hopper[facing=north]');
    b.addBlockEntity(x, 3, 5, 'minecraft:hopper', {
      Items: [
        { Slot: 0, id: itemName, Count: 41 },
        { Slot: 1, id: 'minecraft:paper', Count: 1, CustomName: 'Filter_Filler' },
        { Slot: 2, id: 'minecraft:paper', Count: 1, CustomName: 'Filter_Filler' },
        { Slot: 3, id: 'minecraft:paper', Count: 1, CustomName: 'Filter_Filler' },
        { Slot: 4, id: 'minecraft:paper', Count: 1, CustomName: 'Filter_Filler' },
      ],
    });

    // Input hopper bus on top (y=4, z=5) flowing east
    b.set(x, 4, 5, 'minecraft:hopper[facing=east]');

    // Redstone torch locking the y=2 hopper (attached to z=4, y=2 block)
    b.set(x, 2, 4, 'minecraft:redstone_wall_torch[facing=south,lit=true]');

    // Circuit blocks (classic ImpulseSV staircase)
    b.set(x, 2, 3, 'minecraft:smooth_stone');
    b.set(x, 1, 3, 'minecraft:repeater[facing=south,delay=1]');
    b.set(x, 1, 2, 'minecraft:stone_bricks');
    b.set(x, 2, 2, 'minecraft:stone_bricks');
    b.set(x, 3, 2, 'minecraft:redstone_wire[power=2]');
    b.set(x, 3, 3, 'minecraft:redstone_wire[power=3]');
    b.set(x, 3, 4, 'minecraft:comparator[facing=north,mode=compare]');
    b.set(x, 2, 1, 'minecraft:smooth_stone');
    b.set(x, 3, 1, 'minecraft:redstone_wire[power=1]');
  }

  // Input barrel on left (x=1, y=4, z=5) & overflow chest on right (x=5, y=4, z=5)
  b.set(1, 4, 5, 'minecraft:barrel[facing=east]');
  b.set(5, 4, 5, 'minecraft:hopper[facing=down]');
  b.set(5, 3, 5, 'minecraft:chest[facing=south]');

  // Side glass frames for clean visual framing
  b.fill(1, 1, 1, 1, 4, 4, 'minecraft:tinted_glass');
  b.fill(5, 1, 1, 5, 4, 4, 'minecraft:tinted_glass');

  return b.build();
}

export const SAMPLE_SCHEMATICS: SampleSchematicMeta[] = [
  {
    id: 'sugarcane-farm',
    label: 'Auto Sugarcane Farm',
    subtitle: '9×7×7 • Observers, Pistons & Hopper Line',
    create: createSugarcaneFarm,
    samplePatch: JSON.stringify(
      {
        summary: 'Upgrade lighting to sea lanterns, swap roof slabs to deepslate, and add redstone repeaters for signal boost.',
        operations: [
          { op: 'replace', from: [0, 6, 1], to: [8, 6, 5], match: 'minecraft:stone_brick_slab', block: 'minecraft:deepslate_tile_slab[type=bottom]' },
          { op: 'set', pos: [4, 5, 3], block: 'minecraft:sea_lantern' },
          { op: 'set', pos: [4, 3, 1], block: 'minecraft:repeater[facing=east,delay=2]' },
          { op: 'set', pos: [0, 5, 2], block: 'minecraft:redstone_lamp[lit=true]' },
          { op: 'set', pos: [8, 5, 2], block: 'minecraft:redstone_lamp[lit=true]' },
        ],
      },
      null,
      2
    ),
  },
  {
    id: 'item-sorter',
    label: '3-Slice Item Sorter',
    subtitle: '7×6×8 • ImpulseSV Redstone Sorter',
    create: createItemSorter,
    samplePatch: JSON.stringify(
      {
        summary: 'Replace side tinted glass with lime stained glass and add a 4th overflow chest below x=5.',
        operations: [
          { op: 'replace', from: [1, 1, 1], to: [5, 4, 4], match: 'minecraft:tinted_glass', block: 'minecraft:lime_stained_glass' },
          { op: 'set', pos: [5, 2, 5], block: 'minecraft:hopper[facing=down]' },
          { op: 'set', pos: [5, 1, 5], block: 'minecraft:chest[facing=south]' },
        ],
      },
      null,
      2
    ),
  },
];
