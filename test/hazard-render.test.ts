import { describe, expect, it } from 'vitest';
import { createHazardLayer } from '../src/render/hazard.ts';
import { BILE_WARNING, BLAST_WARNING, createWorld } from '../src/sim/index.ts';

describe('combat hazard rendering', () => {
  it('uploads only damaging zones, with their simulation coordinates, radii and countdowns', () => {
    const world = createWorld(17);
    const { blasts, zones } = world;
    blasts.n = 1;
    blasts.x[0] = 6;
    blasts.z[0] = 7;
    blasts.r[0] = 2.75;
    blasts.time[0] = BLAST_WARNING / 2;

    zones.n = 3;
    zones.kind.set([0, 2, 2]);
    zones.x.set([1, 2, 3]);
    zones.z.set([4, 5, 6]);
    zones.r.set([1, 2, 3]);
    zones.delay.set([0, BILE_WARNING, 0]);

    const layer = createHazardLayer();
    layer.update(world);
    const geometry = layer.mesh.geometry;
    const position = geometry.getAttribute('iPos');
    const style = geometry.getAttribute('iStyle');
    expect(geometry.instanceCount).toBe(3);
    expect(Array.from(position.array).slice(0, 12)).toEqual([2, 5, 2, 0, 3, 6, 3, 1, 6, 7, 2.75, 0.5]);
    expect([style.getW(0), style.getW(1), style.getW(2)]).toEqual([0, 1, 0]);

    world.blasts.n = world.zones.n = 0;
    layer.update(world);
    expect(geometry.instanceCount).toBe(0);
  });
});
