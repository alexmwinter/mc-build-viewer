import { describe, expect, it } from 'vitest';
import { exportSpongeV2 } from '../exporter';
import { loadSchematicFromBytes } from '../loader';
import { encodeVarIntArray, nbt, TagType, writeNbt } from '../nbt';
import { SAMPLE_SCHEMATICS } from '../samples';
import { getBlockAt, posKey } from '../types';

describe('Schematic Loader & Exporter', () => {
  it('round-trips a Sponge v2 schematic losslessly including BlockEntities', () => {
    const sample = SAMPLE_SCHEMATICS[0].create();
    const exportedBytes = exportSpongeV2(sample);
    const reloaded = loadSchematicFromBytes(exportedBytes, 'roundtrip.schem');

    expect(reloaded.format).toBe('sponge-v2');
    expect(reloaded.width).toBe(sample.width);
    expect(reloaded.height).toBe(sample.height);
    expect(reloaded.length).toBe(sample.length);

    // Check key farm blocks match exactly
    expect(getBlockAt(reloaded, 1, 1, 4)?.raw).toBe('minecraft:chest[facing=south]');
    expect(getBlockAt(reloaded, 2, 1, 4)?.raw).toBe('minecraft:hopper[facing=west]');
    expect(getBlockAt(reloaded, 3, 3, 2)?.raw).toBe('minecraft:piston[extended=false,facing=south]');
    expect(getBlockAt(reloaded, 3, 4, 2)?.raw).toBe('minecraft:observer[facing=north,powered=false]');

    // Check chest BlockEntity survived round-trip
    const chestBe = reloaded.blockEntities.get(posKey(1, 1, 4));
    expect(chestBe).toBeDefined();
    expect(chestBe?.id).toBe('minecraft:chest');
  });

  it('parses Sponge v3 wrapped Schematic NBT layout', () => {
    const blockIndices = new Uint16Array([1, 2, 0, 1]);
    const v3Root = nbt.compound({
      Schematic: nbt.compound({
        Version: nbt.int(3),
        DataVersion: nbt.int(3700),
        Width: nbt.short(2),
        Height: nbt.short(1),
        Length: nbt.short(2),
        Offset: nbt.intArray(new Int32Array([-1, 0, -2])),
        Blocks: nbt.compound({
          Palette: nbt.compound({
            'minecraft:air': nbt.int(0),
            'minecraft:stone_bricks': nbt.int(1),
            'minecraft:repeater[delay=3,facing=east]': nbt.int(2),
          }),
          Data: nbt.byteArray(encodeVarIntArray(blockIndices)),
          BlockEntities: nbt.list(TagType.Compound, []),
        }),
      }),
    });

    const bytes = writeNbt('', v3Root, { gzip: true });
    const parsed = loadSchematicFromBytes(bytes, 'test_v3.schem');

    expect(parsed.format).toBe('sponge-v3');
    expect(parsed.offset).toEqual([-1, 0, -2]);
    expect(getBlockAt(parsed, 0, 0, 0)?.id).toBe('minecraft:stone_bricks');
    expect(getBlockAt(parsed, 1, 0, 0)?.raw).toBe('minecraft:repeater[delay=3,facing=east]');
    expect(getBlockAt(parsed, 0, 0, 1)?.isAir).toBe(true);
  });

  it('parses legacy MCEdit .schematic numeric IDs and metadata', () => {
    // 2x1x1: cobblestone (id=4, data=0) + chest facing south (id=54, data=3)
    const legacyRoot = nbt.compound({
      Width: nbt.short(2),
      Height: nbt.short(1),
      Length: nbt.short(1),
      Materials: nbt.string('Alpha'),
      Blocks: nbt.byteArray(new Int8Array([4, 54])),
      Data: nbt.byteArray(new Int8Array([0, 3])),
      TileEntities: nbt.list(TagType.Compound, []),
    });

    const bytes = writeNbt('Schematic', legacyRoot, { gzip: true });
    const parsed = loadSchematicFromBytes(bytes, 'legacy_farm.schematic');

    expect(parsed.format).toBe('legacy');
    expect(getBlockAt(parsed, 0, 0, 0)?.id).toBe('minecraft:cobblestone');
    expect(getBlockAt(parsed, 1, 0, 0)?.raw).toBe('minecraft:chest[facing=south]');
  });
});
