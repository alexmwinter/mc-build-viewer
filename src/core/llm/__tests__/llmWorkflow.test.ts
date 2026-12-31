import { describe, expect, it } from 'vitest';
import { exportSpongeV2 } from '../../schematic/exporter';
import { loadSchematicFromBytes } from '../../schematic/loader';
import { SAMPLE_SCHEMATICS } from '../../schematic/samples';
import { getBlockAt } from '../../schematic/types';
import { fullSliceBounds } from '../../viewer/raycastDDA';
import { applyPatchWithDiff, parsePatchInput } from '../patchEngine';
import { buildLlmPrompt } from '../promptBuilder';

describe('LLM Prompt Builder & Patch Engine', () => {
  it('generates structured Markdown prompt with ASCII Y-slices, pins, and schema', () => {
    const farm = SAMPLE_SCHEMATICS[0].create();
    const res = buildLlmPrompt({
      schematic: farm,
      goal: 'Replace roof slabs with deepslate and add a repeater at (4,3,1)',
      region: { min: { x: 1, y: 3, z: 1 }, max: { x: 5, y: 4, z: 3 } },
      sliceBounds: fullSliceBounds(farm),
      pins: [
        {
          id: 'p1',
          pos: { x: 4, y: 3, z: 1 },
          note: 'Insert 2-tick repeater here',
          blockRaw: 'minecraft:redstone_wire[power=0]',
        },
      ],
      detailLevel: 'standard',
      includePatchSchema: true,
    });

    expect(res.markdown).toContain('Auto_Sugarcane_Farm');
    expect(res.markdown).toContain('Insert 2-tick repeater here');
    expect(res.markdown).toContain('### Y = 3');
    expect(res.markdown).toContain('### Y = 4');
    expect(res.markdown).toContain('SchemGrid Patch JSON');
    expect(res.approxTokens).toBeGreaterThan(50);
  });

  it('parses markdown-fenced JSON patches and computes accurate diffs', () => {
    const farm = SAMPLE_SCHEMATICS[0].create();
    const llmReply = [
      'Sure! Here is the updated patch for your sugarcane farm:',
      '```json',
      SAMPLE_SCHEMATICS[0].samplePatch,
      '```',
    ].join('\n');

    const parsed = parsePatchInput(llmReply);
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.sourceFormat).toBe('json');
    expect(parsed.operations.length).toBe(5);

    const applied = applyPatchWithDiff(farm, parsed.operations, false);
    expect(applied.addedCount).toBe(1); // sea_lantern at (4,5,3)
    expect(applied.modifiedCount).toBeGreaterThan(10); // roof slabs + repeater + lamps
    expect(applied.removedCount).toBe(0);
    expect(getBlockAt(applied.patched, 4, 3, 1)?.raw).toBe('minecraft:repeater[delay=2,facing=east]');

    // Ensure patched schematic exports and reloads cleanly
    const reloaded = loadSchematicFromBytes(exportSpongeV2(applied.patched), 'patched.schem');
    expect(getBlockAt(reloaded, 4, 3, 1)?.raw).toBe('minecraft:repeater[delay=2,facing=east]');
  });

  it('falls back to parsing raw Minecraft setblock and fill commands and auto-expands bounds', () => {
    const sorter = SAMPLE_SCHEMATICS[1].create();
    const commands = `
      /setblock 2 5 5 minecraft:sea_lantern
      fill 7 0 0 7 0 7 minecraft:polished_deepslate
    `;

    const parsed = parsePatchInput(commands);
    expect(parsed.sourceFormat).toBe('commands');
    expect(parsed.operations).toHaveLength(2);

    const applied = applyPatchWithDiff(sorter, parsed.operations, true);
    expect(applied.expanded).toBe(true);
    expect(applied.patched.width).toBe(sorter.width + 1);
    expect(getBlockAt(applied.patched, 7, 0, 3)?.id).toBe('minecraft:polished_deepslate');
    expect(getBlockAt(applied.patched, 2, 5, 5)?.id).toBe('minecraft:sea_lantern');
  });
});
