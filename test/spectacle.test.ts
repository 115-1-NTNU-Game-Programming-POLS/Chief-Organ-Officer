import { describe, expect, it } from 'vitest';
import { CELL_RADIUS } from '../src/sim/config.ts';
import { EnemyType } from '../src/sim/data.ts';
import { chooseCard, createGame, DT, stepWorld, type World } from '../src/sim/index.ts';
import { spawnEnemy } from '../src/sim/enemies.ts';
import {
  chromosomeAt, fingerDepth, pressArms, pressOffset, pressPath, PRESS_ARM_CAP, PRESS_PULL_AT, rayAngle, SPEC, SPECTACLE_FIRST_AT, SPECTACLE_KINDS, SPECTACLE_LENGTH, spindlePole, startSpectacle, stepSpectacle, type Capsule,
} from '../src/sim/spectacle.ts';
import { pickTerrain, TERRAIN_KINDS } from '../src/sim/terrain.ts';

const idle = { x: 0, z: 0 };

function calm(): World {
  const w = createGame(77);
  chooseCard(w, 0);
  w.enemies.n = 0;
  w.weapons.length = 0;
  w.spawnAcc = -1e9;
  w.burstAcc = 1e9;
  w.terrain.nextAt = 1e9;
  w.level = 200;
  w.player.hp = w.stats.maxHp = 100;
  return w;
}

function run(w: World, seconds: number, hold?: () => void): void {
  for (let k = 0; k < Math.round(seconds / DT); k++) {
    hold?.();
    stepWorld(w, idle);
  }
}

/** Keeps an enemy where it is until the event's strike; the arrays are compacted after kills, so an index means nothing after that. */
const pinned = (w: World, i: number): (() => void) => {
  const x = w.enemies.x[i]!, z = w.enemies.z[i]!;
  return () => { if (!w.spec.struck) { w.enemies.x[i] = x; w.enemies.z[i] = z; } };
};
const all = (...fns: Array<() => void>): (() => void) => () => { for (const f of fns) f(); };

const put = (w: World, x: number, z: number, type: number = EnemyType.Salesman): number => {
  spawnEnemy(w, type, x, z);
  return w.enemies.n - 1;
};
const events = (w: World, t: string): number => w.events.filter((e) => e.t === t).length;

describe('large events: scheduling', () => {
  it('stay out of the pool until the run has settled, then join it, and never start while one is running', () => {
    const w = calm();
    w.time = SPECTACLE_FIRST_AT - 5;
    for (let k = 0; k < 400; k++) expect(TERRAIN_KINDS.indexOf(pickTerrain(w))).toBeLessThan(SPECTACLE_KINDS.pore);
    w.time = SPECTACLE_FIRST_AT + 5;
    const seen = new Set<string>();
    for (let k = 0; k < 600; k++) seen.add(pickTerrain(w));
    for (const k of ['pore', 'spindle', 'press']) expect(seen.has(k)).toBe(true);
    startSpectacle(w, SPECTACLE_KINDS.pore);
    for (let k = 0; k < 400; k++) expect(TERRAIN_KINDS.indexOf(pickTerrain(w))).toBeLessThan(SPECTACLE_KINDS.pore);
  });

  it('end on their own, report their turning points, and leave nothing running', () => {
    for (const kind of [SPECTACLE_KINDS.pore, SPECTACLE_KINDS.spindle, SPECTACLE_KINDS.press]) {
      const w = calm();
      w.player.x = 20; w.player.z = 0;
      const phases: number[] = [];
      startSpectacle(w, kind);
      for (let k = 0; k < Math.round((SPECTACLE_LENGTH[kind] + 2) / DT); k++) {
        w.events.length = 0;
        w.player.invuln = 1;
        stepWorld(w, idle);
        for (const e of w.events) if (e.t === 'spec') phases.push(e.phase);
      }
      expect(w.spec.kind).toBe(-1);
      expect(phases[phases.length - 1]).toBe(2);
      expect(phases).toContain(1);
    }
  });
});

describe('the killing ring', () => {
  it('lands where the crowd is, kills what stands in it for double crystals, and spares what stands outside', () => {
    const w = calm();
    w.player.x = 0; w.player.z = 0;
    const inside = [put(w, 12, 0), put(w, 13, 1), put(w, 12, -1), put(w, 11, 1)];
    const outside = put(w, -12, 0, EnemyType.Salesman);
    expect(outside).toBe(4);
    startSpectacle(w, SPECTACLE_KINDS.pore);
    expect(Math.hypot(w.spec.x - 12, w.spec.z)).toBeLessThan(3);
    const gemsBefore = w.gems.n;
    const hold = all(...[...inside, outside].map((i) => pinned(w, i)));
    run(w, SPEC.pore.warn - 0.2, hold);
    expect(w.kills).toBe(0);
    run(w, 0.5, hold);
    expect(w.kills).toBe(inside.length);
    expect(w.enemies.n).toBe(1);
    expect(w.enemies.x[0]).toBeLessThan(0);
    expect(w.gems.n).toBe(gemsBefore + inside.length);
    expect(w.gems.value[gemsBefore]).toBe(2);
  });

  it('takes a third of the walker standing in it, leaves the walker outside alone, and can never kill', () => {
    const inRing = calm();
    startSpectacle(inRing, SPECTACLE_KINDS.pore);
    inRing.spec.x = inRing.player.x + 2; inRing.spec.z = inRing.player.z;
    run(inRing, SPEC.pore.warn + 0.2);
    expect(inRing.player.hp).toBeCloseTo(100 * (1 - SPEC.pore.hit), 0);

    const outside = calm();
    startSpectacle(outside, SPECTACLE_KINDS.pore);
    outside.spec.x = outside.player.x + 30; outside.spec.z = outside.player.z;
    run(outside, SPEC.pore.warn + 0.2);
    expect(outside.player.hp).toBe(100);

    const frail = calm();
    frail.player.hp = 10;
    startSpectacle(frail, SPECTACLE_KINDS.pore);
    frail.spec.x = frail.player.x; frail.spec.z = frail.player.z;
    run(frail, SPEC.pore.warn + 0.2);
    expect(frail.status).toBe('running');
    expect(frail.player.hp).toBeGreaterThanOrEqual(0.99);
  });

  it('kills a latent virus that ordinary damage cannot touch, and only dents a giant virus', () => {
    const w = calm();
    const virus = put(w, 5, 0, EnemyType.Virus);
    const boss = put(w, 6, 1, EnemyType.Boss);
    w.enemies.hp[boss] = 1000;
    startSpectacle(w, SPECTACLE_KINDS.pore);
    w.spec.x = 5; w.spec.z = 0;
    run(w, SPEC.pore.warn + 0.2, all(pinned(w, virus), pinned(w, boss)));
    expect(w.kills).toBe(1);
    expect(w.enemies.n).toBe(1);
    expect(w.enemies.type[0]).toBe(EnemyType.Boss);
    expect(w.enemies.hp[0]).toBeCloseTo(1000 * (1 - SPEC.pore.boss), 0);
  });
});

describe('the dividing cell', () => {
  it('sets the chromosomes between two poles and never beyond the membrane', () => {
    for (const [x, z] of [[0, 0], [110, 0], [0, -112], [80, 80]] as const) {
      const w = calm();
      w.player.x = x; w.player.z = z;
      startSpectacle(w, SPECTACLE_KINDS.spindle);
      for (const side of [1, -1] as const) expect(Math.hypot(...spindlePole(w.spec, side))).toBeLessThan(CELL_RADIUS);
      for (let k = 0; k < SPEC.spindle.chromosomes; k++) {
        expect(w.spec.calive[k]).toBe(1);
        const [cx, cz] = chromosomeAt(w.spec, k);
        expect(Math.hypot(cx - w.spec.x, cz - w.spec.z)).toBeLessThan(SPEC.spindle.half * 0.8);
      }
    }
  });

  it('pays a part of a level for a chromosome that is picked up, once, and only after the warning', () => {
    const w = calm();
    w.level = 5;
    startSpectacle(w, SPECTACLE_KINDS.spindle);
    w.player.x = w.spec.cx[3]!; w.player.z = w.spec.cz[3]!;
    const xp = w.xp;
    run(w, SPEC.spindle.warn - 0.3, () => { w.player.invuln = 1; });
    expect(w.spec.calive[3]).toBe(1);
    run(w, 0.6, () => { w.player.invuln = 1; });
    expect(w.spec.calive[3]).toBe(0);
    expect(w.xp).toBeGreaterThan(xp);
    const after = w.xp;
    run(w, 0.5, () => { w.player.invuln = 1; });
    expect(w.xp).toBe(after);
  });

  it('awards each pair once to the nearest collector and stacks an enemy’s full health and power', () => {
    const w = calm();
    startSpectacle(w, SPECTACLE_KINDS.spindle);
    const s = w.spec, e = w.enemies;
    s.t = SPEC.spindle.warn - DT * 0.5;
    s.calive.fill(0);
    s.calive[2] = s.calive[3] = 1;
    Object.assign(w.player, { x: s.cx[2]! + 0.35, z: s.cz[2]! });
    const i = put(w, s.cx[2]!, s.cz[2]!, EnemyType.Salesman);
    const max = e.maxHp[i]!;
    e.hp[i] = 1;
    stepSpectacle(w, DT);
    expect(s.calive[2]).toBe(0);
    expect(w.xp).toBe(0);
    expect(e.power[i]).toBe(1.5);
    expect(e.hp[i]).toBeCloseTo(max * 1.5);
    Object.assign(w.player, { x: 50, z: 0 });
    e.x[i] = s.cx[3]!; e.z[i] = s.cz[3]!; e.hp[i] = 1;
    stepSpectacle(w, DT);
    expect(e.power[i]).toBe(2.25);
    expect(e.chromosomes[i]).toBe(2);
    expect(e.maxHp[i]).toBeCloseTo(max * 2.25);
    expect(e.hp[i]).toBe(e.maxHp[i]);
    expect(w.events.filter((event) => event.t === 'chromosomeBoost')).toHaveLength(2);
  });

  it('does not make a boss whole: it returns to 70% of its new maximum if it was under half, otherwise 85%', () => {
    for (const [before, share] of [[0.1, 0.7], [0.49, 0.7], [0.5, 0.85], [1, 0.85]] as const) {
      const w = calm();
      startSpectacle(w, SPECTACLE_KINDS.spindle);
      const s = w.spec, e = w.enemies;
      s.t = SPEC.spindle.warn - DT * 0.5;
      s.calive.fill(0);
      s.calive[2] = 1;
      Object.assign(w.player, { x: 50, z: 0 });
      const i = put(w, s.cx[2]!, s.cz[2]!, EnemyType.Boss);
      const max = e.maxHp[i]!;
      w.boss.active = true; w.boss.uid = e.uid[i]!;
      e.hp[i] = max * before;
      stepSpectacle(w, DT);
      expect(e.power[i], `before ${before}`).toBe(1.5);
      expect(e.maxHp[i], `before ${before}`).toBeCloseTo(max * 1.5);
      expect(e.hp[i], `before ${before}`).toBeCloseTo(max * 1.5 * share);
      expect(w.boss.maxHp).toBeCloseTo(e.maxHp[i]!);
      expect(w.boss.hp).toBeCloseTo(e.hp[i]!);
      expect(e.hp[i]!).toBeGreaterThan(max * before);
    }
  });

  it('draws the chromosomes that were left toward the poles, and the beams hurt both sides', () => {
    const w = calm();
    startSpectacle(w, SPECTACLE_KINDS.spindle);
    const S = SPEC.spindle;
    w.player.x = w.spec.x + 60; w.player.z = w.spec.z;
    w.spec.t = S.warn + S.hold + S.pull;
    const [px, pz] = spindlePole(w.spec, 1);
    const [cx, cz] = chromosomeAt(w.spec, 0);
    expect(Math.hypot(cx - px, cz - pz)).toBeLessThan(0.01);
    expect(Math.hypot(...chromosomeAt(w.spec, 2).map((v, i) => v - [px, pz][i]!) as [number, number])).toBeLessThan(0.01);

    const hit = calm();
    startSpectacle(hit, SPECTACLE_KINDS.spindle);
    hit.spec.t = S.warn + 0.01;
    const [qx, qz] = spindlePole(hit.spec, 1);
    const a = rayAngle(hit.spec, 1, 0);
    const near = put(hit, qx + Math.cos(a) * 6, qz + Math.sin(a) * 6);
    hit.enemies.hp[near] = 1e5;
    const hp = hit.enemies.hp[near]!;
    hit.player.x = qx + Math.cos(a) * 4; hit.player.z = qz + Math.sin(a) * 4;
    const mine = hit.player.hp;
    stepSpectacle(hit, DT);
    expect(hit.enemies.hp[near]!).toBeLessThan(hp);
    expect(hit.player.hp).toBeLessThan(mine);
  });
});

function distanceToPath(path: readonly Capsule[], x: number, z: number): number {
  return Math.min(...path.map((c) => {
    const sx = c.bx - c.ax, sz = c.bz - c.az;
    const along = Math.min(1, Math.max(0, ((x - c.ax) * sx + (z - c.az) * sz) / (sx * sx + sz * sz)));
    return Math.hypot(x - c.ax - sx * along, z - c.az - sz * along);
  }));
}

describe('pressure from the membrane', () => {
  it('adds staggered approaches from other entrances and leaves space on both sides of the lead lane', () => {
    for (const [x, z] of [[0, 0], [70, 10], [-100, 30], [0, 119.5]] as const) {
      const w = calm();
      w.player.x = x; w.player.z = z;
      startSpectacle(w, SPECTACLE_KINDS.press);
      const [lead, ...flanks] = pressArms(w.spec);
      expect(flanks.length).toBeGreaterThanOrEqual(2);
      if (x === 0 && z === 0) expect(flanks.length + 1).toBe(PRESS_ARM_CAP);
      const leadPath = pressPath(lead!, lead!.len);
      for (const [i, arm] of flanks.entries()) {
        expect(Math.hypot(arm.rx, arm.rz)).toBeCloseTo(CELL_RADIUS);
        expect(Math.hypot(arm.rx - lead!.rx, arm.rz - lead!.rz)).toBeGreaterThan(20);
        expect(arm.delay).toBeCloseTo((i + 1) * SPEC.press.stagger);
        const path = pressPath(arm, arm.len);
        const clearance = Math.min(...path.map((segment) => distanceToPath(leadPath, segment.bx, segment.bz)));
        expect(clearance - arm.radius - lead!.radius).toBeGreaterThan(2);
        expect(Math.abs(pressOffset(arm.len - arm.radius, arm.bend, arm.len - arm.radius - 6))).toBeGreaterThan(1);
        w.spec.t = SPEC.press.warn + arm.delay - DT;
        expect(fingerDepth(w.spec, arm)).toBe(0);
        w.spec.t += DT * 2;
        expect(fingerDepth(w.spec, arm)).toBeGreaterThan(0);
      }
    }
  });

  it('applies a flank impact at its own tip while limiting the player to one hit for the event', () => {
    const w = calm(), P = SPEC.press;
    startSpectacle(w, SPECTACLE_KINDS.press);
    for (const arm of pressArms(w.spec)) {
      w.spec.t = P.warn + arm.delay - DT * 0.5;
      const front = pressPath(arm, arm.len).at(-1)!;
      put(w, front.bx, front.bz);
      Object.assign(w.player, { x: front.bx, z: front.bz, invuln: 0 });
      stepSpectacle(w, DT);
    }
    expect(w.kills).toBe(PRESS_ARM_CAP);
    expect(w.player.hp).toBeCloseTo(100 * (1 - P.crush));
  });

  it('comes in from the membrane along a lane of at least the minimum length and stops inside the cell', () => {
    for (const [x, z] of [[0, 0], [70, 10], [-100, 30], [0, 115]] as const) {
      const w = calm();
      w.player.x = x; w.player.z = z;
      startSpectacle(w, SPECTACLE_KINDS.press);
      const s = w.spec;
      expect(Math.hypot(s.rx, s.rz)).toBeCloseTo(CELL_RADIUS, 0);
      expect(s.len).toBeGreaterThanOrEqual(SPEC.press.minDepth);
      s.t = SPEC.press.warn + 0.1;
      const c = pressPath(pressArms(s)[0]!, fingerDepth(s)).at(-1)!;
      expect(Math.hypot(c.bx, c.bz)).toBeLessThan(CELL_RADIUS - 4);
      expect(fingerDepth(s)).toBeCloseTo(s.len, 3);
    }
  });

  it('has no contact while overhead, lands at full depth, then snaps back', () => {
    const w = calm();
    startSpectacle(w, SPECTACLE_KINDS.press);
    const s = w.spec, P = SPEC.press;
    const at = (t: number): number => { s.t = t; return fingerDepth(s); };
    expect(at(0)).toBe(0);
    expect(at(P.warn - 0.01)).toBe(0);
    expect(at(P.warn)).toBeCloseTo(s.len, 3);
    expect(at(PRESS_PULL_AT - 0.01)).toBeCloseTo(s.len, 3);
    expect(at(PRESS_PULL_AT + P.retract * 0.5)).toBeLessThan(s.len * 0.31);
    expect(at(PRESS_PULL_AT + P.retract + 0.01)).toBe(0);
  });

  it('never lets the walker, an enemy or a crystal stay inside it', () => {
    const w = calm();
    w.player.x = 40; w.player.z = 0;
    startSpectacle(w, SPECTACLE_KINDS.press);
    const s = w.spec;
    const arm = pressArms(s)[0]!;
    const mid = SPEC.press.warn + 0.5;
    const dx = Math.cos(s.a), dz = Math.sin(s.a);
    const lane = (d: number): [number, number] => {
      const offset = pressOffset(arm.len - arm.radius, arm.bend, d);
      return [s.rx + dx * d - dz * offset, s.rz + dz * d + dx * offset];
    };
    const [ex, ez] = lane(s.len - arm.radius - 8);
    const e = put(w, ex, ez, EnemyType.Boss);
    w.enemies.hp[e] = 1e6;
    const [gx, gz] = lane(s.len - arm.radius - 5);
    w.gems.x[0] = gx; w.gems.z[0] = gz; w.gems.value[0] = 1; w.gems.pull[0] = 0; w.gems.n = 1;
    [w.player.x, w.player.z] = lane(s.len - arm.radius - 9.5);
    s.t = mid;
    for (let k = 0; k < 30; k++) {
      w.player.invuln = 1;
      stepWorld(w, idle);
      const path = pressPath(arm, fingerDepth(s));
      expect(distanceToPath(path, w.player.x, w.player.z)).toBeGreaterThanOrEqual(arm.radius);
      expect(distanceToPath(path, w.enemies.x[e]!, w.enemies.z[e]!)).toBeGreaterThanOrEqual(arm.radius);
      expect(distanceToPath(path, w.gems.x[0]!, w.gems.z[0]!)).toBeGreaterThanOrEqual(arm.radius);
    }
  });

  it('crushes what the tip meets, hurts the walker once and never fatally, and only pushes along the sides', () => {
    const w = calm();
    w.player.x = 30; w.player.z = 0;
    startSpectacle(w, SPECTACLE_KINDS.press);
    const s = w.spec, dx = Math.cos(s.a), dz = Math.sin(s.a);
    const side = put(w, s.rx + dx * 20 - dz * 6, s.rz + dz * 20 + dx * 6);
    const front = put(w, s.rx + dx * (s.len - 1), s.rz + dz * (s.len - 1));
    expect([side, front]).toEqual([0, 1]);
    w.player.x = s.rx + dx * (s.len + 0.5); w.player.z = s.rz + dz * (s.len + 0.5);
    w.player.hp = 100;
    s.t = SPEC.press.warn - DT * 0.5;
    const stay = (i: number): (() => void) => { const x = w.enemies.x[i]!, z = w.enemies.z[i]!; return () => { w.enemies.x[i] = x; w.enemies.z[i] = z; }; };
    const holdFront = stay(front), holdSide = stay(side);
    run(w, 0.1, () => { holdFront(); holdSide(); });
    expect(w.kills).toBe(1);
    expect(w.enemies.n).toBe(1);
    expect(Math.hypot(w.enemies.x[0]! - (s.rx + dx * 20), w.enemies.z[0]! - (s.rz + dz * 20))).toBeGreaterThan(SPEC.press.radius);
    expect(w.player.hp).toBeCloseTo(100 * (1 - SPEC.press.crush), 0);
    expect(w.status).toBe('running');
  });

  it('warns then yanks the walker and enemies toward the membrane, with one hit per target', () => {
    const w = calm(), P = SPEC.press;
    startSpectacle(w, SPECTACLE_KINDS.press);
    const arm = pressArms(w.spec)[0]!;
    const dx = Math.cos(arm.a), dz = Math.sin(arm.a);
    const start = (along: number, across: number) =>
      [arm.rx + dx * along - dz * across, arm.rz + dz * along + dx * across] as const;
    const [px, pz] = start(arm.len * 0.48, arm.radius + 0.6);
    const [ex, ez] = start(arm.len * 0.32, arm.radius + 0.8);
    const [safeX, safeZ] = start(arm.len * 0.36, arm.radius + P.pullReach + 2);
    Object.assign(w.player, { x: px, z: pz });
    const hit = put(w, ex, ez), safe = put(w, safeX, safeZ);
    w.enemies.pin[hit] = P.pullTime + 0.15;
    const hp = w.enemies.hp[hit]!, safeHp = w.enemies.hp[safe]!;
    const outward = (x: number, z: number, fromX: number, fromZ: number) => (fromX - x) * dx + (fromZ - z) * dz;
    w.spec.t = PRESS_PULL_AT - P.pullWarn / 2;
    stepSpectacle(w, DT);
    expect(w.player.hp).toBe(100);
    expect(w.enemies.hp[hit]).toBe(hp);
    w.spec.t = PRESS_PULL_AT - DT / 2;
    stepSpectacle(w, DT);
    expect(w.player.hp).toBeCloseTo(100 * (1 - P.pullHit));
    expect(w.enemies.hp[hit]).toBeCloseTo(hp * (1 - P.pullEnemy));
    expect(w.enemies.hp[safe]).toBe(safeHp);
    expect(outward(w.enemies.x[hit]!, w.enemies.z[hit]!, ex, ez)).toBeGreaterThan(0.4);
    expect(w.events.some((e) => e.t === 'spec' && e.phase === 3)).toBe(true);

    run(w, P.pullTime + DT);
    expect(outward(w.player.x, w.player.z, px, pz)).toBeGreaterThan(P.pullDistance * 0.9);
    expect(outward(w.enemies.x[hit]!, w.enemies.z[hit]!, ex, ez)).toBeGreaterThan(3);
    expect(w.player.hp).toBeCloseTo(100 * (1 - P.pullHit));
    expect(w.enemies.hp[hit]).toBeCloseTo(hp * (1 - P.pullEnemy));
  });

  it('leaves a walker alone who stands well away from the lane', () => {
    const w = calm();
    startSpectacle(w, SPECTACLE_KINDS.press);
    const s = w.spec;
    w.player.x = s.rx + Math.cos(s.a) * 10 - Math.sin(s.a) * 25;
    w.player.z = s.rz + Math.sin(s.a) * 10 + Math.cos(s.a) * 25;
    const hp = w.player.hp, x = w.player.x, z = w.player.z;
    run(w, SPECTACLE_LENGTH[SPECTACLE_KINDS.press] - 0.5);
    expect(w.player.hp).toBe(hp);
    expect(Math.hypot(w.player.x - x, w.player.z - z)).toBeLessThan(0.01);
  });
});
