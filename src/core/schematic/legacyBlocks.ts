/**
 * Maps legacy pre-1.13 MCEdit (.schematic) numeric block IDs + metadata
 * to modern flattened Minecraft block state strings.
 */

const COLORS = [
  'white',
  'orange',
  'magenta',
  'light_blue',
  'yellow',
  'lime',
  'pink',
  'gray',
  'light_gray',
  'cyan',
  'purple',
  'blue',
  'brown',
  'green',
  'red',
  'black',
];

const WOOD_TYPES = ['oak', 'spruce', 'birch', 'jungle', 'acacia', 'dark_oak'];

const FACING_6 = ['down', 'up', 'north', 'south', 'west', 'east'];
const FACING_HORIZONTAL_CHEST: Record<number, string> = {
  2: 'north',
  3: 'south',
  4: 'west',
  5: 'east',
};
const FACING_REPEATER = ['south', 'west', 'north', 'east'];
const FACING_STAIRS = ['east', 'west', 'south', 'north'];

export function legacyBlockToModern(id: number, data: number): string {
  const meta = data & 0x0f;
  switch (id) {
    case 0:
      return 'minecraft:air';
    case 1:
      return (
        [
          'minecraft:stone',
          'minecraft:granite',
          'minecraft:polished_granite',
          'minecraft:diorite',
          'minecraft:polished_diorite',
          'minecraft:andesite',
          'minecraft:polished_andesite',
        ][meta] ?? 'minecraft:stone'
      );
    case 2:
      return 'minecraft:grass_block';
    case 3:
      return meta === 1 ? 'minecraft:coarse_dirt' : meta === 2 ? 'minecraft:podzol' : 'minecraft:dirt';
    case 4:
      return 'minecraft:cobblestone';
    case 5:
      return `minecraft:${WOOD_TYPES[meta] ?? 'oak'}_planks`;
    case 7:
      return 'minecraft:bedrock';
    case 8:
    case 9:
      return `minecraft:water[level=${meta}]`;
    case 10:
    case 11:
      return `minecraft:lava[level=${meta}]`;
    case 12:
      return meta === 1 ? 'minecraft:red_sand' : 'minecraft:sand';
    case 13:
      return 'minecraft:gravel';
    case 14:
      return 'minecraft:gold_ore';
    case 15:
      return 'minecraft:iron_ore';
    case 16:
      return 'minecraft:coal_ore';
    case 17:
      return `minecraft:${WOOD_TYPES[meta & 3] ?? 'oak'}_log`;
    case 18:
      return `minecraft:${WOOD_TYPES[meta & 3] ?? 'oak'}_leaves`;
    case 19:
      return meta === 1 ? 'minecraft:wet_sponge' : 'minecraft:sponge';
    case 20:
      return 'minecraft:glass';
    case 23:
      return `minecraft:dispenser[facing=${FACING_6[meta & 7] ?? 'north'}]`;
    case 24:
      return 'minecraft:sandstone';
    case 25:
      return 'minecraft:note_block';
    case 27:
      return 'minecraft:powered_rail';
    case 28:
      return 'minecraft:detector_rail';
    case 29:
      return `minecraft:sticky_piston[facing=${FACING_6[meta & 7] ?? 'north'}]`;
    case 33:
      return `minecraft:piston[facing=${FACING_6[meta & 7] ?? 'north'}]`;
    case 34:
      return `minecraft:piston_head[facing=${FACING_6[meta & 7] ?? 'north'}]`;
    case 35:
      return `minecraft:${COLORS[meta] ?? 'white'}_wool`;
    case 41:
      return 'minecraft:gold_block';
    case 42:
      return 'minecraft:iron_block';
    case 43:
      return 'minecraft:smooth_stone';
    case 44:
      return `minecraft:smooth_stone_slab[type=${meta >= 8 ? 'top' : 'bottom'}]`;
    case 45:
      return 'minecraft:bricks';
    case 46:
      return 'minecraft:tnt';
    case 47:
      return 'minecraft:bookshelf';
    case 48:
      return 'minecraft:mossy_cobblestone';
    case 49:
      return 'minecraft:obsidian';
    case 50:
      return 'minecraft:torch';
    case 53:
      return `minecraft:oak_stairs[facing=${FACING_STAIRS[meta & 3]},half=${(meta & 4) ? 'top' : 'bottom'}]`;
    case 54:
      return `minecraft:chest[facing=${FACING_HORIZONTAL_CHEST[meta] ?? 'north'}]`;
    case 55:
      return `minecraft:redstone_wire[power=${meta}]`;
    case 57:
      return 'minecraft:diamond_block';
    case 58:
      return 'minecraft:crafting_table';
    case 60:
      return 'minecraft:farmland';
    case 61:
    case 62:
      return `minecraft:furnace[facing=${FACING_HORIZONTAL_CHEST[meta] ?? 'north'}]`;
    case 65:
      return `minecraft:ladder[facing=${FACING_HORIZONTAL_CHEST[meta] ?? 'north'}]`;
    case 66:
      return 'minecraft:rail';
    case 67:
      return `minecraft:cobblestone_stairs[facing=${FACING_STAIRS[meta & 3]},half=${(meta & 4) ? 'top' : 'bottom'}]`;
    case 69:
      return 'minecraft:lever';
    case 70:
      return 'minecraft:stone_pressure_plate';
    case 72:
      return 'minecraft:oak_pressure_plate';
    case 75:
    case 76:
      return 'minecraft:redstone_torch';
    case 77:
      return 'minecraft:stone_button';
    case 79:
      return 'minecraft:ice';
    case 80:
      return 'minecraft:snow_block';
    case 81:
      return 'minecraft:cactus';
    case 82:
      return 'minecraft:clay';
    case 83:
      return 'minecraft:sugar_cane';
    case 85:
      return 'minecraft:oak_fence';
    case 87:
      return 'minecraft:netherrack';
    case 88:
      return 'minecraft:soul_sand';
    case 89:
      return 'minecraft:glowstone';
    case 93:
    case 94:
      return `minecraft:repeater[facing=${FACING_REPEATER[meta & 3]},delay=${((meta >> 2) & 3) + 1}]`;
    case 95:
      return `minecraft:${COLORS[meta] ?? 'white'}_stained_glass`;
    case 96:
      return 'minecraft:oak_trapdoor';
    case 98:
      return 'minecraft:stone_bricks';
    case 101:
      return 'minecraft:iron_bars';
    case 102:
      return 'minecraft:glass_pane';
    case 109:
      return `minecraft:stone_brick_stairs[facing=${FACING_STAIRS[meta & 3]},half=${(meta & 4) ? 'top' : 'bottom'}]`;
    case 123:
      return 'minecraft:redstone_lamp[lit=false]';
    case 124:
      return 'minecraft:redstone_lamp[lit=true]';
    case 126:
      return `minecraft:${WOOD_TYPES[meta & 7] ?? 'oak'}_slab[type=${meta >= 8 ? 'top' : 'bottom'}]`;
    case 133:
      return 'minecraft:emerald_block';
    case 137:
      return `minecraft:command_block[facing=${FACING_6[meta & 7] ?? 'north'}]`;
    case 146:
      return `minecraft:trapped_chest[facing=${FACING_HORIZONTAL_CHEST[meta] ?? 'north'}]`;
    case 149:
    case 150:
      return `minecraft:comparator[facing=${FACING_REPEATER[meta & 3]},mode=${(meta & 4) ? 'subtract' : 'compare'}]`;
    case 152:
      return 'minecraft:redstone_block';
    case 154:
      return `minecraft:hopper[facing=${FACING_6[meta & 7] ?? 'down'}]`;
    case 155:
      return 'minecraft:quartz_block';
    case 158:
      return `minecraft:dropper[facing=${FACING_6[meta & 7] ?? 'north'}]`;
    case 159:
      return `minecraft:${COLORS[meta] ?? 'white'}_terracotta`;
    case 160:
      return `minecraft:${COLORS[meta] ?? 'white'}_stained_glass_pane`;
    case 165:
      return 'minecraft:slime_block';
    case 169:
      return 'minecraft:sea_lantern';
    case 170:
      return 'minecraft:hay_block';
    case 171:
      return `minecraft:${COLORS[meta] ?? 'white'}_carpet`;
    case 172:
      return 'minecraft:terracotta';
    case 173:
      return 'minecraft:coal_block';
    case 174:
      return 'minecraft:packed_ice';
    case 218:
      return `minecraft:observer[facing=${FACING_6[meta & 7] ?? 'north'}]`;
    case 251:
      return `minecraft:${COLORS[meta] ?? 'white'}_concrete`;
    case 252:
      return `minecraft:${COLORS[meta] ?? 'white'}_concrete_powder`;
    default:
      return `minecraft:legacy_block_${id}_${meta}`;
  }
}
