import { describe, expect, it } from 'vitest';
import {
  CELL_RADIUS, CORTEX_GUARD, DT, ER_XP_BONUS, LANDMARK_EVERY, LANDMARK_FALLBACK_HEAL, LANDMARK_FAR, LANDMARK_FIRST_AT, LANDMARK_HEAL, LANDMARK_LIFE,
  LANDMARK_MAX, LANDMARK_NEAR, LANDMARK_NUCLEUS_CLEAR, LANDMARK_RING, LANDMARK_RING_SHARE, LANDMARK_RING_VALUE, REGION_CORTEX_WIDTH, REGION_ER_RADIUS,
} from '../src/sim/config.ts';
import { CAUSE } from '../src/sim/data.ts';
import { hurtPlayer } from '../src/sim/combat.ts';
import { REGION, chooseCard, createGame, regionAt, stepWorld, xpNeeded } from '../src/sim/index.ts';
import { placeLandmark } from '../src/sim/landmarks.ts';
import { openLoan } from '../src/sim/loan.ts';
import type { World } from '../src/sim/world.ts';

const idle = { x: 0, z: 0 };

function calm(seed = 41): World {
  const w = createGame(seed);
  chooseCard(w, 0);
  w.enemies.n = 0;
  w.weapons.length = 0;
  w.spawnAcc = -1e9;
  w.burstAcc = 1e9;
  w.player.hp = w.stats.maxHp = 1000;
  return w;
}

function tick(w: World, n = 1): void {
  for (let k = 0; k < n; k++) { w.player.invuln = 1; w.enemies.n = 0; stepWorld(w, idle); }
}

/** Time is derived from the tick count every step, so a test moves the clock by moving the tick. */
function setTime(w: World, seconds: number): void {
  w.tick = Math.round(seconds / DT);
  w.time = w.tick * DT;
}

function dropLandmark(w: World, kind: number): void {
  w.landmarks.push({ x: w.player.x, z: w.player.z, kind, life: LANDMARK_LIFE });
}

describe('regions', () => {
  it('splits the cell into a perinuclear zone, open cytoplasm and a cortex band', () => {
    expect(regionAt(0, 0)).toBe(REGION.perinuclear);
    expect(regionAt(REGION_ER_RADIUS - 0.5, 0)).toBe(REGION.perinuclear);
    expect(regionAt(REGION_ER_RADIUS + 0.5, 0)).toBe(REGION.cytoplasm);
    expect(regionAt(0, CELL_RADIUS - REGION_CORTEX_WIDTH - 0.5)).toBe(REGION.cytoplasm);
    expect(regionAt(0, CELL_RADIUS - REGION_CORTEX_WIDTH + 0.5)).toBe(REGION.cortex);
    expect(regionAt(-CELL_RADIUS, 0)).toBe(REGION.cortex);
  });

  it('gives more experience in the perinuclear zone and the plain amount elsewhere', () => {
    const gained = (x: number, z: number): number => {
      const w = calm();
      w.player.x = x; w.player.z = z;
      const g = w.gems;
      g.x[0] = x; g.z[0] = z; g.value[0] = 4; g.pull[0] = 0; g.n = 1;
      const before = w.xp;
      tick(w);
      return w.xp - before;
    };
    const inner = gained(5, 0), outer = gained(70, 0), rim = gained(CELL_RADIUS - 3, 0);
    expect(outer).toBeCloseTo(4, 6);
    expect(rim).toBeCloseTo(4, 6);
    expect(inner).toBeCloseTo(4 * (1 + ER_XP_BONUS), 6);
  });

  it('takes less damage inside the cortex band and the full amount elsewhere', () => {
    const lost = (x: number): number => {
      const w = calm();
      w.player.x = x; w.player.z = 0;
      w.player.invuln = 0;
      const before = w.player.hp;
      hurtPlayer(w, 20, CAUSE.Droplet);
      return before - w.player.hp;
    };
    expect(lost(5)).toBeCloseTo(20, 6);
    expect(lost(70)).toBeCloseTo(20, 6);
    expect(lost(CELL_RADIUS - 3)).toBeCloseTo(20 * (1 - CORTEX_GUARD), 6);
  });
});

describe('landmarks', () => {
  it('does not appear before the first time and appears once at it, inside the rules for placement', () => {
    const w = calm();
    setTime(w, LANDMARK_FIRST_AT - 1);
    tick(w, 30);
    expect(w.landmarks.length).toBe(0);
    tick(w, 60);
    expect(w.landmarks.length).toBe(1);
    const m = w.landmarks[0]!;
    const fromWalker = Math.hypot(m.x - w.player.x, m.z - w.player.z);
    expect(fromWalker).toBeGreaterThanOrEqual(LANDMARK_NEAR * 0.6 - 1e-6);
    expect(fromWalker).toBeLessThanOrEqual(LANDMARK_FAR + 1e-6);
    expect(Math.hypot(m.x, m.z)).toBeGreaterThanOrEqual(LANDMARK_NUCLEUS_CLEAR - 1e-6);
    expect(Math.hypot(m.x, m.z)).toBeLessThan(CELL_RADIUS);
    expect(m.life).toBeGreaterThan(LANDMARK_LIFE - 3);
  });

  it('keeps at most the cap however long the walker waits, sampled every second so no overlap of lifetimes is missed', () => {
    const w = calm();
    setTime(w, LANDMARK_FIRST_AT - 0.1);
    let most = 0;
    for (let s = 0; s < 600; s++) {
      tick(w, 60);
      most = Math.max(most, w.landmarks.length);
      expect(w.landmarks.length).toBeLessThanOrEqual(LANDMARK_MAX);
    }
    expect(most).toBe(LANDMARK_MAX);
  });

  it('brings the second landmark one interval after the first, not sooner', () => {
    const w = calm();
    setTime(w, LANDMARK_FIRST_AT - 0.1);
    tick(w, 60 * 2);
    expect(w.landmarks.length).toBe(1);
    tick(w, 60 * (LANDMARK_EVERY - 4));
    expect(w.landmarks.length).toBe(1);
    tick(w, 60 * 6);
    expect(w.landmarks.length).toBe(2);
  });

  it('places landmarks legally from many starting spots: far enough from the walker, outside the nucleus, inside the membrane, apart from each other', () => {
    let placed = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const w = calm(seed);
      const a = (seed * 2.399) % (Math.PI * 2), r = (seed * 7) % 118;
      w.player.x = Math.cos(a) * r; w.player.z = Math.sin(a) * r;
      placeLandmark(w);
      placeLandmark(w);
      for (const m of w.landmarks) {
        placed++;
        expect(Math.hypot(m.x, m.z)).toBeGreaterThanOrEqual(LANDMARK_NUCLEUS_CLEAR - 1e-6);
        expect(Math.hypot(m.x, m.z)).toBeLessThan(CELL_RADIUS);
        expect(Math.hypot(m.x - w.player.x, m.z - w.player.z)).toBeGreaterThanOrEqual(LANDMARK_NEAR * 0.6 - 1e-6);
      }
      for (let i = 0; i < w.landmarks.length; i++) for (let j = i + 1; j < w.landmarks.length; j++) {
        expect(Math.hypot(w.landmarks[i]!.x - w.landmarks[j]!.x, w.landmarks[i]!.z - w.landmarks[j]!.z)).toBeGreaterThanOrEqual(20 - 1e-6);
      }
    }
    expect(placed).toBeGreaterThan(600);
  });

  it('expires after its life if nobody touches it', () => {
    const w = calm();
    w.landmarks.push({ x: 50, z: 0, kind: 1, life: 0.5 });
    w.nextLandmarkAt = 1e9;
    tick(w, 20);
    expect(w.landmarks.length).toBe(1);
    tick(w, 20);
    expect(w.landmarks.length).toBe(0);
    expect(w.events.some((e) => e.t === 'landmark')).toBe(false);
  });

  it('a Golgi station drops a ring of experience crystals around the walker', () => {
    const w = calm();
    w.nextLandmarkAt = 1e9;
    dropLandmark(w, 0);
    tick(w);
    expect(w.landmarks.length).toBe(0);
    expect(w.gems.n).toBe(LANDMARK_RING);
    for (let i = 0; i < w.gems.n; i++) expect(w.gems.value[i]).toBe(LANDMARK_RING_VALUE);
    expect(w.events.filter((e) => e.t === 'landmark')).toHaveLength(1);
  });

  it('a Golgi station keeps its worth late in the run: the ring is a share of the next level once that is more than the floor', () => {
    const w = calm();
    w.nextLandmarkAt = 1e9;
    w.level = 30;
    dropLandmark(w, 0);
    tick(w);
    const expected = (LANDMARK_RING_SHARE * xpNeeded(30)) / LANDMARK_RING;
    expect(expected).toBeGreaterThan(LANDMARK_RING_VALUE);
    expect(w.gems.n).toBe(LANDMARK_RING);
    for (let i = 0; i < w.gems.n; i++) expect(w.gems.value[i]).toBeCloseTo(expected, 4);
  });

  it('a lysosome station heals a share of the maximum ATP, never past it', () => {
    const w = calm();
    w.nextLandmarkAt = 1e9;
    w.player.hp = 100;
    dropLandmark(w, 1);
    tick(w);
    expect(w.player.hp).toBeCloseTo(100 + w.stats.maxHp * LANDMARK_HEAL, 6);
    w.player.hp = w.stats.maxHp - 5;
    dropLandmark(w, 1);
    tick(w);
    expect(w.player.hp).toBe(w.stats.maxHp);
  });

  it('a chaperone station pays a loan back in full, and heals a little when there is none', () => {
    const w = calm();
    w.nextLandmarkAt = 1e9;
    openLoan(w, 'coffee');
    dropLandmark(w, 2);
    tick(w);
    expect(w.loan).toBeNull();
    w.player.hp = 100;
    dropLandmark(w, 2);
    tick(w);
    expect(w.loan).toBeNull();
    expect(w.player.hp).toBeCloseTo(100 + w.stats.maxHp * LANDMARK_FALLBACK_HEAL, 6);
  });

  it('does not pay out when the walker is out of reach', () => {
    const w = calm();
    w.nextLandmarkAt = 1e9;
    w.landmarks.push({ x: w.player.x + 20, z: w.player.z, kind: 1, life: LANDMARK_LIFE });
    w.player.hp = 100;
    tick(w, 10);
    expect(w.landmarks.length).toBe(1);
    expect(w.player.hp).toBe(100);
  });

  it('offers the chaperone station only while the walker carries a loan', () => {
    const kinds = (loan: boolean): Set<number> => {
      const seen = new Set<number>();
      for (let seed = 1; seed <= 60; seed++) {
        const w = calm(seed);
        if (loan) openLoan(w, 'coffee');
        setTime(w, LANDMARK_FIRST_AT - 0.05);
        tick(w, 10);
        for (const m of w.landmarks) seen.add(m.kind);
      }
      return seen;
    };
    expect(kinds(false).has(2)).toBe(false);
    expect(kinds(false).size).toBe(2);
    expect(kinds(true).has(2)).toBe(true);
  });

  it('places the same landmarks for the same seed', () => {
    const run = (): string => {
      const w = calm(77);
      setTime(w, LANDMARK_FIRST_AT - 0.05);
      tick(w, Math.ceil(LANDMARK_EVERY * 60 * 2));
      return JSON.stringify(w.landmarks);
    };
    expect(run()).toBe(run());
    expect(run()).not.toBe('[]');
  });
});
