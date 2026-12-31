import { describe, expect, it } from 'vitest';
import { SAMPLE_SCHEMATICS } from '../../schematic/samples';
import { fullSliceBounds, raycastSchematicDDA } from '../raycastDDA';

describe('3D DDA Voxel Raycaster', () => {
  it('hits the frontmost solid block and returns the correct face normal', () => {
    const farm = SAMPLE_SCHEMATICS[0].create();
    const bounds = fullSliceBounds(farm);

    // Shoot straight down onto top roof slab at (4, 6, 3)
    const hit = raycastSchematicDDA(
      farm,
      { origin: [4.5, 15, 3.5], direction: [0, -1, 0] },
      bounds,
      new Set()
    );

    expect(hit).not.toBeNull();
    expect(hit?.x).toBe(4);
    expect(hit?.y).toBe(6);
    expect(hit?.z).toBe(3);
    expect(hit?.normal).toEqual([0, 1, 0]);
  });

  it('respects slice bounds and skips hidden block types', () => {
    const farm = SAMPLE_SCHEMATICS[0].create();
    // Slice to maxY=4 so roof (y=6) is excluded, shoot down at (4, *, 2) where observer sits at y=4
    const sliced = { ...fullSliceBounds(farm), maxY: 4 };

    const hitObserver = raycastSchematicDDA(
      farm,
      { origin: [4.5, 15, 2.5], direction: [0, -1, 0] },
      sliced,
      new Set()
    );
    expect(hitObserver?.y).toBe(4);
    expect(farm.palette[hitObserver!.paletteIndex].id).toBe('minecraft:observer');

    // Now hide observers — ray should pass through y=4 and hit the piston at y=3
    const hitPiston = raycastSchematicDDA(
      farm,
      { origin: [4.5, 15, 2.5], direction: [0, -1, 0] },
      sliced,
      new Set(['minecraft:observer'])
    );
    expect(hitPiston?.y).toBe(3);
    expect(farm.palette[hitPiston!.paletteIndex].id).toBe('minecraft:piston');
  });
});
