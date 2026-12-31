import { describe, expect, it } from 'vitest';
import {
  resolveBlockVisual,
  resolveVanillaTextureName,
} from '../../blocks/blockCatalog';
import {
  computeMaterialsList,
  countLayerBlocks,
  formatMinecraftStacks,
} from '../materials';
import { SAMPLE_SCHEMATICS } from '../samples';
import { parseBlockStateString } from '../types';

describe('Bill of Materials & Minecraft Stack Math', () => {
  it('formats counts into stacks and shulker boxes cleanly', () => {
    expect(formatMinecraftStacks(0)).toBe('0');
    expect(formatMinecraftStacks(42)).toBe('42');
    expect(formatMinecraftStacks(64)).toBe('1 st');
    expect(formatMinecraftStacks(142)).toBe('2 st + 14');
    expect(formatMinecraftStacks(1728)).toBe('1 SB');
    expect(formatMinecraftStacks(1728 + 128 + 5)).toBe('1 SB + 2 st + 5');
  });

  it('computes accurate full-build and per-layer material lists', () => {
    const farm = SAMPLE_SCHEMATICS[0].create();
    const full = computeMaterialsList(farm, null);
    const layer0 = computeMaterialsList(farm, 0);

    expect(full.totalBlocks).toBeGreaterThan(layer0.totalBlocks);
    // Layer 0 is the 9x7 stone_bricks base platform = 63 blocks
    expect(countLayerBlocks(farm, 0)).toBe(63);
    expect(layer0.totalBlocks).toBe(63);
    expect(layer0.entries).toHaveLength(1);
    expect(layer0.entries[0].id).toBe('minecraft:stone_bricks');
    expect(layer0.entries[0].count).toBe(63);
  });
});

describe('Block Catalog Visual Resolution & Vanilla Texture Mapping', () => {
  it('assigns proper render passes, shapes, UV rotations, and tints', () => {
    const glass = resolveBlockVisual(parseBlockStateString('minecraft:glass'));
    expect(glass.renderPass).toBe('cutout');

    const water = resolveBlockVisual(parseBlockStateString('minecraft:water[level=0]'));
    expect(water.renderPass).toBe('translucent');
    expect(water.shape).toBe('fluid');

    const cane = resolveBlockVisual(parseBlockStateString('minecraft:sugar_cane'));
    expect(cane.renderPass).toBe('cutout');
    expect(cane.shape).toBe('cross');

    const piston = resolveBlockVisual(parseBlockStateString('minecraft:piston[facing=south]'));
    expect(piston.faceKeys.south).toBe('piston_top');
    expect(piston.faceRotations.top).toBe(180);

    const repeater = resolveBlockVisual(parseBlockStateString('minecraft:repeater[facing=east,delay=3]'));
    expect(repeater.shape).toBe('repeater');
    expect(repeater.faceRotations.top).toBe(90);

    const wireOff = resolveBlockVisual(parseBlockStateString('minecraft:redstone_wire[power=0]'));
    const wireOn = resolveBlockVisual(parseBlockStateString('minecraft:redstone_wire[power=15]'));
    expect(wireOff.renderPass).toBe('cutout');
    expect(wireOn.tintColor![0]).toBeGreaterThan(wireOff.tintColor![0]);
  });

  it('maps internal texture keys to authentic Vanilla 1.21 filenames', () => {
    expect(resolveVanillaTextureName('water')).toBe('water_still');
    expect(resolveVanillaTextureName('hopper_side')).toBe('hopper_outside');
    expect(resolveVanillaTextureName('redstone_lamp_off')).toBe('redstone_lamp');
    expect(resolveVanillaTextureName('chest_front')).toBeNull();
    expect(resolveVanillaTextureName('stone_brick_slab')).toBe('stone_bricks');
  });
});
