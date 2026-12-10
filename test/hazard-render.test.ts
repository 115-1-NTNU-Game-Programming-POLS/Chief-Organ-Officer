import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createHazardLayer } from '../src/render/hazard.ts';
import { Fx } from '../src/render/fx.ts';
import { SpectacleView } from '../src/render/spectacle-view.ts';
import { createSpectacleGround } from '../src/render/spectacle-ground.ts';
import { BILE_TICK, BILE_WARNING, BLAST_WARNING, createWorld, pressArms, PRESS_ARM_CAP, PRESS_PULL_AT, rayAngle, SPEC, SPECTACLE_KINDS, spindlePole, startSpectacle } from '../src/sim/index.ts';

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
    zones.tick.set([0, 0, BILE_TICK / 2]);
    zones.life[2] = 2;

    const layer = createHazardLayer();
    layer.update(world);
    const geometry = layer.mesh.geometry;
    const position = geometry.getAttribute('iPos');
    const style = geometry.getAttribute('iStyle');
    expect(geometry.instanceCount).toBe(3);
    expect(Array.from(position.array).slice(0, 12)).toEqual([2, 5, 2, 0, 3, 6, 3, 1, 6, 7, 2.75, 0.5]);
    expect([style.getW(0), style.getW(1), style.getW(2)]).toEqual([0, 1, 0]);
    const oxide = geometry.getAttribute('iOxide');
    expect(oxide.getX(0)).toBe(1);
    expect(oxide.getY(1)).toBeCloseTo(0.5);
    expect(oxide.getX(2)).toBe(0);

    world.blasts.n = world.zones.n = 0;
    layer.update(world);
    expect(geometry.instanceCount).toBe(0);
  });
});

describe('large event ground markings', () => {
  it('shows the pore boundary immediately and clears it after impact', () => {
    const w = createWorld(17), layer = createSpectacleGround();
    startSpectacle(w, SPECTACLE_KINDS.pore);
    layer.update(w.spec, true);
    const { geometry } = layer.mesh;
    expect(geometry.instanceCount).toBe(1);
    const pose = geometry.getAttribute('iPose'), style = geometry.getAttribute('iStyle');
    expect(pose.getX(0)).toBeCloseTo(w.spec.x);
    expect(pose.getY(0)).toBeCloseTo(w.spec.z);
    expect(style.getX(0)).toBe(SPEC.pore.radius);
    expect(style.getY(0)).toBe(0);
    expect(style.getW(0)).toBeLessThan(1);

    w.spec.t = SPEC.pore.warn + SPEC.pore.linger * 0.5;
    layer.update(w.spec, true);
    expect(geometry.instanceCount).toBe(0);
  });

  it('uploads every spindle ray with the gameplay length, width and angle', () => {
    const w = createWorld(17), layer = createSpectacleGround();
    const S = SPEC.spindle;
    startSpectacle(w, SPECTACLE_KINDS.spindle);
    w.spec.t = S.warn + 1;
    layer.update(w.spec, false);
    const { geometry } = layer.mesh;
    const pose = geometry.getAttribute('iPose'), style = geometry.getAttribute('iStyle');
    expect(geometry.instanceCount).toBe(2 * S.rays);
    for (const side of [1, -1] as const) {
      const [x, z] = spindlePole(w.spec, side);
      for (let j = 0; j < S.rays; j++) {
        const i = (side === 1 ? 0 : S.rays) + j;
        expect(pose.getX(i)).toBeCloseTo(x);
        expect(pose.getY(i)).toBeCloseTo(z);
        expect(pose.getZ(i)).toBeCloseTo(rayAngle(w.spec, side, j));
        expect(pose.getW(i)).toBe(S.rayLen);
        expect(style.getX(i)).toBeCloseTo(S.rayHalf);
        expect(style.getY(i)).toBeCloseTo(w.spec.t / S.warn, 5);
        expect(style.getY(i)).toBeGreaterThanOrEqual(1);
      }
    }
    w.spec.t = S.warn + S.hold + S.pull;
    layer.update(w.spec, false);
    expect(geometry.instanceCount).toBe(0);
  });

  it('uploads each pressure curve and shows a wider reverse warning before it retracts', () => {
    const w = createWorld(17), layer = createSpectacleGround();
    const P = SPEC.press;
    startSpectacle(w, SPECTACLE_KINDS.press);
    w.spec.t = P.warn - 0.15;
    layer.update(w.spec, false);
    const { geometry } = layer.mesh;
    const pose = geometry.getAttribute('iPose'), style = geometry.getAttribute('iStyle');
    const arms = pressArms(w.spec), bend = geometry.getAttribute('iBend');
    expect(arms).toHaveLength(PRESS_ARM_CAP);
    expect(geometry.instanceCount).toBe(arms.length);
    expect(pose.getX(0)).toBeCloseTo(w.spec.rx);
    expect(pose.getY(0)).toBeCloseTo(w.spec.rz);
    expect(pose.getZ(0)).toBeCloseTo(w.spec.a);
    expect(pose.getW(0) + style.getX(0)).toBeCloseTo(w.spec.len);
    expect(style.getY(0)).toBeCloseTo(w.spec.t / P.warn);
    for (const [i, arm] of arms.entries()) {
      expect(pose.getX(i)).toBeCloseTo(arm.rx);
      expect(pose.getY(i)).toBeCloseTo(arm.rz);
      expect(pose.getZ(i)).toBeCloseTo(arm.a);
      expect(style.getX(i)).toBeCloseTo(arm.radius);
      expect(bend.getX(i)).toBeCloseTo(arm.bend);
    }
    expect(style.getY(1)).toBeLessThan(1);

    w.spec.t = P.warn + 0.05;
    layer.update(w.spec, false);
    expect(geometry.instanceCount).toBe(PRESS_ARM_CAP - 1);

    w.spec.t = PRESS_PULL_AT - P.pullWarn + 0.10;
    layer.update(w.spec, false);
    expect(geometry.instanceCount).toBe(1);
    expect(style.getX(0)).toBeCloseTo(arms[0]!.radius + P.pullReach);
    expect(style.getZ(0)).toBe(3);

    w.spec.t = PRESS_PULL_AT + (PRESS_ARM_CAP - 1) * P.stagger + 0.15;
    layer.update(w.spec, false);
    expect(geometry.instanceCount).toBe(0);
  });
});

describe('pressure camera recoil', () => {
  it('recoils on empty strikes and yanks, and honors reduced flashes', () => {
    const w = createWorld(17);
    startSpectacle(w, SPECTACLE_KINDS.press);
    const fx = new Fx(new THREE.Scene()), view = new SpectacleView(fx);
    for (const time of [SPEC.press.warn + 0.01, PRESS_PULL_AT + 0.01]) {
      w.spec.t = time;
      view.update(w, 1);
      expect(Math.hypot(view.recoil.x, view.recoil.z)).toBeGreaterThan(1);
    }
    fx.reduceFlash = true;
    view.update(w, 1);
    expect(view.recoil).toEqual({ x: 0, z: 0 });
  });
});
