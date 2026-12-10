import { describe, expect, it } from 'vitest';
import { updateAdvance } from '../src/sim/advance.ts';
import { damageEnemy } from '../src/sim/combat.ts';
import { backlashCount, openLoan, repayLoan } from '../src/sim/loan.ts';
import { moveEnemies, spawnEnemy } from '../src/sim/enemies.ts';
import { addXp, applyCard, drawAdvance, xpNeeded } from '../src/sim/progression.ts';
import {
  ADVANCE_AT, ADVANCE_DEFS, ADVANCE_IDS, ADVANCE_DEF, CHARACTER_IDS, EnemyType, resolveAdvance, type AdvanceId, type CharacterId,
} from '../src/sim/data.ts';
import { LOAN_SIZES, MT_BOOST } from '../src/sim/config.ts';
import { LANES, chooseCard, createGame, laneHeading, lanePoint, rerollChoices, stepWorld } from '../src/sim/index.ts';
import type { World } from '../src/sim/world.ts';

const idle = { x: 0, z: 0 };

function walker(character: CharacterId, seed = 5): World {
  const w = createGame(seed, undefined, character);
  chooseCard(w, 0);
  w.enemies.n = 0;
  w.spawnAcc = -1e9;
  w.burstAcc = 1e9;
  return w;
}

function taken(character: CharacterId, id: AdvanceId, rank: 1 | 2 = 1): World {
  const w = walker(character);
  applyCard(w, { kind: 'advance', id, tier: 1 });
  if (rank === 2) applyCard(w, { kind: 'advance', id, tier: 2 });
  return w;
}

const owner = (id: AdvanceId): CharacterId => ADVANCE_DEF[id].character;

/** Brings the walker to the given level through the real choice flow and returns the choice kind it ends on. */
function reach(w: World, level: number): void {
  w.level = level - 1;
  w.xp = 0;
  addXp(w, xpNeeded(w.level) + 1, true);
}

describe('advancement flow', () => {
  it('opens a choice of three branches of the walker\'s own character right after the level-8 upgrade', () => {
    for (const character of CHARACTER_IDS) {
      const w = walker(character);
      reach(w, ADVANCE_AT[0]);
      expect(w.status).toBe('choosing');
      expect(w.choiceKind).toBe('level');
      chooseCard(w, 0);
      expect(w.status).toBe('choosing');
      expect(w.choiceKind).toBe('advance');
      expect(w.choices).toHaveLength(3);
      const ids = w.choices.map((c) => (c.kind === 'advance' ? c.id : ''));
      expect(new Set(ids).size).toBe(3);
      for (const id of ids) expect(owner(id as AdvanceId)).toBe(character);
      expect(w.rank).toBe(0);
      chooseCard(w, 1);
      expect(w.status).toBe('running');
      expect(w.rank).toBe(1);
      expect(w.branch).toBe(ids[1]);
    }
  });

  it('offers every branch of a character over many runs, and never another character\'s', () => {
    for (const character of CHARACTER_IDS) {
      const seen = new Set<string>();
      for (let seed = 1; seed <= 40; seed++) {
        const w = walker(character, seed);
        for (const c of drawAdvance(w)) if (c.kind === 'advance') seen.add(c.id);
      }
      expect([...seen].sort()).toEqual(ADVANCE_DEFS.filter((d) => d.character === character).map((d) => d.id).sort());
    }
  });

  it('matures the chosen branch at level 20 with a single card', () => {
    const w = taken('kinesin', 'k5');
    reach(w, ADVANCE_AT[1]);
    chooseCard(w, 0);
    expect(w.choiceKind).toBe('advance');
    expect(w.choices).toEqual([{ kind: 'advance', id: 'k5', tier: 2 }]);
    chooseCard(w, 0);
    expect(w.rank).toBe(2);
    expect(w.status).toBe('running');
    reach(w, ADVANCE_AT[1] + 5);
    chooseCard(w, 0);
    expect(w.status).toBe('running');
  });

  it('cannot be rerolled', () => {
    const w = walker('dynein');
    w.rerolls = 3;
    reach(w, ADVANCE_AT[0]);
    chooseCard(w, 0);
    expect(w.choiceKind).toBe('advance');
    const before = w.choices.slice();
    expect(rerollChoices(w)).toBe(false);
    expect(w.choices).toEqual(before);
    expect(w.rerolls).toBe(3);
  });

  it('follows a decision as well, and leaves the upgrade count for the decision cadence alone', () => {
    const w = walker('kinesin');
    w.upgrades = 4;
    reach(w, ADVANCE_AT[0]);
    expect(w.choiceKind).toBe('decision');
    expect(w.upgrades).toBe(5);
    chooseCard(w, w.choices.length - 1);
    expect(w.choiceKind).toBe('advance');
    expect(w.upgrades).toBe(5);
    chooseCard(w, 0);
    expect(w.status).toBe('running');
  });

  it('lets the next pending level-up through after the advancement', () => {
    const w = walker('kinesin');
    w.level = ADVANCE_AT[0] - 2;
    w.xp = 0;
    addXp(w, xpNeeded(w.level) + xpNeeded(w.level + 1) + 2, true);
    expect(w.level).toBe(ADVANCE_AT[0]);
    expect(w.pendingLevels).toBe(1);
    chooseCard(w, 0);
    expect(w.choiceKind).toBe('advance');
    chooseCard(w, 0);
    expect(w.status).toBe('choosing');
    expect(w.choiceKind).toBe('level');
  });

  it('keeps ids, definitions and the resolver consistent', () => {
    expect(ADVANCE_DEFS.map((d) => d.id).sort()).toEqual([...ADVANCE_IDS].sort());
    for (const d of ADVANCE_DEFS) {
      const one = resolveAdvance(d.id, 1), two = resolveAdvance(d.id, 2);
      expect(one).not.toEqual(resolveAdvance('', 0));
      expect(two).not.toEqual(one);
    }
    expect(resolveAdvance('k1', 0)).toEqual(resolveAdvance('', 0));
  });
});

const baseOf = (character: CharacterId) => walker(character);

/** A lane that starts near the nucleus and runs most of the way out, so a short walk stays on it. */
const LONG_LANE = LANES.find((l) => l.r0 < 24 && l.r1 > 95)!;

/** Lane centre at the given radius: a point on a microtubule and the unit vector pointing out along it. */
function lane(r: number): { x: number; z: number; ox: number; oz: number } {
  const p = lanePoint(LONG_LANE, r), h = laneHeading(LONG_LANE, r);
  return { x: p.x, z: p.z, ox: h.x, oz: h.z };
}

function walkLane(w: World, outward: boolean, ticks: number): number {
  const L = lane(40);
  w.player.x = L.x; w.player.z = L.z; w.player.px = L.x; w.player.pz = L.z;
  const s = outward ? 1 : -1;
  const x0 = Math.hypot(w.player.x, w.player.z);
  for (let k = 0; k < ticks; k++) {
    const h = laneHeading(LONG_LANE, Math.hypot(w.player.x, w.player.z));
    w.player.invuln = 1;
    stepWorld(w, { x: h.x * s, z: h.z * s });
  }
  return Math.abs(Math.hypot(w.player.x, w.player.z) - x0);
}

describe('advancement effects', () => {
  it('k1 carries more: higher ATP and a wider pull on crystals, grown further at tier 2', () => {
    const b = baseOf('kinesin'), a = taken('kinesin', 'k1'), c = taken('kinesin', 'k1', 2);
    expect(a.stats.maxHp / b.stats.maxHp).toBeGreaterThan(1);
    expect(a.stats.magnet / b.stats.magnet).toBeCloseTo(1.5, 5);
    expect(c.stats.magnet).toBeGreaterThan(a.stats.magnet);
    expect(c.stats.xpGain).toBeGreaterThan(a.stats.xpGain);
    expect(c.stats.maxHp).toBeGreaterThan(a.stats.maxHp);
  });

  it('k3 runs faster and gains more from the lane', () => {
    const base = walkLane(walker('kinesin'), true, 90), a = walkLane(taken('kinesin', 'k3'), true, 90), c = walkLane(taken('kinesin', 'k3', 2), true, 90);
    expect(a).toBeGreaterThan(base * 1.2);
    expect(c).toBeGreaterThan(a * 1.1);
  });

  it('k5 slides nearby enemies outward and slows them, but not the giant virus and not far ones', () => {
    const w = taken('kinesin', 'k5');
    spawnEnemy(w, EnemyType.Collector, 3, 0);
    spawnEnemy(w, EnemyType.Collector, 14, 0);
    spawnEnemy(w, EnemyType.Boss, 0, 3);
    w.advCd = 0;
    updateAdvance(w, 0.01);
    const e = w.enemies;
    expect(e.x[0]!).toBeCloseTo(3 + ADVANCE_DEF.k5.t1.slide!.dist, 4);
    expect(e.slow[0]!).toBeGreaterThan(0);
    expect(e.x[1]!).toBeCloseTo(14, 4);
    expect(e.z[2]!).toBeCloseTo(3, 4);
    expect(w.advCd).toBeCloseTo(ADVANCE_DEF.k5.t1.slide!.every, 4);
    const second = taken('kinesin', 'k5', 2);
    expect(second.adv.slide!.every).toBeLessThan(w.adv.slide!.every);
    expect(second.adv.slide!.dist).toBeGreaterThan(w.adv.slide!.dist);
  });

  it('k14 gets the lane boost in both directions, the others only outward', () => {
    const trackOf = (w: World, outward: boolean) => {
      const L = lane(30);
      w.player.x = L.x; w.player.z = L.z;
      const s = outward ? 1 : -1;
      stepWorld(w, { x: L.ox * s, z: L.oz * s });
      return w.player.track;
    };
    expect(trackOf(walker('kinesin'), true)).toBe(true);
    expect(trackOf(walker('kinesin'), false)).toBe(false);
    expect(trackOf(taken('kinesin', 'k14'), true)).toBe(true);
    expect(trackOf(taken('kinesin', 'k14'), false)).toBe(true);
    expect(MT_BOOST).toBeGreaterThan(1);
  });

  it('d.bicd2 lasts longer: more ATP and a steady trickle back', () => {
    const b = baseOf('dynein'), a = taken('dynein', 'd.bicd2'), c = taken('dynein', 'd.bicd2', 2);
    expect(a.stats.maxHp).toBeGreaterThan(b.stats.maxHp * 1.15);
    expect(a.stats.regen).toBeCloseTo(b.stats.regen + 0.6, 5);
    expect(c.stats.regen).toBeGreaterThan(a.stats.regen);
    const w = taken('dynein', 'd.bicd2');
    w.player.hp = 10;
    for (let k = 0; k < 120; k++) { w.player.invuln = 1; stepWorld(w, idle); }
    expect(w.player.hp).toBeGreaterThan(11);
  });

  it('d.hook3 is faster, gets more from the lane and knocks harder', () => {
    const b = baseOf('dynein'), a = taken('dynein', 'd.hook3');
    expect(a.stats.speed).toBeCloseTo(b.stats.speed * 1.08, 5);
    expect(a.stats.knock).toBeCloseTo(b.stats.knock * 1.25, 5);
    const inward = (w: World) => walkLane(w, false, 90);
    expect(inward(a)).toBeGreaterThan(inward(walker('dynein')) * 1.15);
  });

  it('d.aggresome hurts aggregates harder, and only them, and shrinks the wave a loan brings when it falls due', () => {
    const hit = (w: World, type: number) => {
      spawnEnemy(w, type, 5, 0);
      const i = w.enemies.n - 1, hp0 = w.enemies.hp[i]!;
      damageEnemy(w, i, 3, { raw: true });
      return hp0 - w.enemies.hp[i]!;
    };
    const b = walker('dynein'), a = taken('dynein', 'd.aggresome');
    expect(hit(a, EnemyType.Collector)).toBeCloseTo(hit(b, EnemyType.Collector) * 1.4, 4);
    expect(hit(a, EnemyType.Salesman)).toBeCloseTo(hit(b, EnemyType.Salesman), 6);
    openLoan(b, 'triple'); openLoan(a, 'triple');
    const wave = LOAN_SIZES[2].wave;
    expect(backlashCount(b)).toBe(wave);
    expect(backlashCount(a)).toBe(Math.round(wave * 0.75));
    expect(backlashCount(a)).toBeLessThan(wave);
    const second = taken('dynein', 'd.aggresome', 2);
    openLoan(second, 'triple');
    expect(backlashCount(second)).toBeLessThan(backlashCount(a));
    repayLoan(a);
    expect(backlashCount(a)).toBe(0);
  });

  it('d.cortex pulls nearby enemies in without dragging them onto the walker, and leaves the giant virus', () => {
    const w = taken('dynein', 'd.cortex');
    spawnEnemy(w, EnemyType.Collector, 8, 0);
    spawnEnemy(w, EnemyType.Collector, 1.5, 0);
    spawnEnemy(w, EnemyType.Collector, 20, 0);
    spawnEnemy(w, EnemyType.Boss, 0, 6);
    w.advCd = 0;
    updateAdvance(w, 0.01);
    const e = w.enemies;
    expect(e.x[0]!).toBeCloseTo(8 - ADVANCE_DEF['d.cortex'].t1.pull!.dist, 4);
    expect(e.x[1]!).toBeGreaterThanOrEqual(1.19);
    expect(e.x[2]!).toBeCloseTo(20, 4);
    expect(e.z[3]!).toBeCloseTo(6, 4);
    const second = taken('dynein', 'd.cortex', 2);
    expect(second.adv.pull!.dist).toBeGreaterThan(w.adv.pull!.dist);
    expect(second.stats.area).toBeGreaterThan(w.stats.area);
  });

  it('d.cortex stuns what it pulls: a stunned enemy stays put and hurts nothing on contact until the stun runs out', () => {
    const run = (w: World, seconds: number) => { for (let k = 0; k < Math.round(seconds * 60); k++) { w.player.invuln = 0; moveEnemies(w, 1 / 60); } };
    for (const rank of [1, 2] as const) {
      const w = taken('dynein', 'd.cortex', rank), stun = w.adv.pull!.stun!;
      expect(stun).toBe(rank === 1 ? 1.5 : 2.5);
      spawnEnemy(w, EnemyType.Collector, 5, 0);
      w.advCd = 0;
      updateAdvance(w, 0.01);
      const e = w.enemies;
      expect(e.stun[0]).toBeCloseTo(stun, 5);
      e.x[0] = 0.2; e.z[0] = 0;
      const hp0 = w.player.hp;
      run(w, stun - 0.1);
      expect(w.player.hp).toBe(hp0);
      expect(e.x[0]).toBeCloseTo(0.2, 5);
      run(w, 0.3);
      expect(w.player.hp).toBeLessThan(hp0);
    }
  });

  it('a stunned sneezer neither spits nor winds its clock, and a pull without a stun stuns nothing', () => {
    const w = taken('dynein', 'd.cortex');
    spawnEnemy(w, EnemyType.Sneezer, 6, 0);
    w.advCd = 0;
    updateAdvance(w, 0.01);
    const e = w.enemies, cd = e.cd[0]!, shots = w.shots.n;
    for (let k = 0; k < 60; k++) moveEnemies(w, 1 / 60);
    expect(e.cd[0]).toBe(cd);
    expect(w.shots.n).toBe(shots);
    const k5 = taken('kinesin', 'k5');
    spawnEnemy(k5, EnemyType.Collector, 3, 0);
    k5.advCd = 0;
    updateAdvance(k5, 0.01);
    expect(k5.enemies.stun[0]).toBe(0);
  });

  it('waits for enemies instead of burning the cooldown on an empty field', () => {
    const w = taken('kinesin', 'k5');
    w.advCd = 0;
    updateAdvance(w, 0.01);
    expect(w.advCd).toBeLessThanOrEqual(0);
    spawnEnemy(w, EnemyType.Collector, 3, 0);
    updateAdvance(w, 0.01);
    expect(w.advCd).toBeGreaterThan(0);
  });

  it('heals the walker for exactly the ATP an advancement adds', () => {
    const w = walker('dynein');
    const oldMax = w.stats.maxHp;
    w.player.hp = 50;
    applyCard(w, { kind: 'advance', id: 'd.bicd2', tier: 1 });
    expect(w.stats.maxHp).toBeGreaterThan(oldMax);
    expect(w.player.hp).toBeCloseTo(Math.min(w.stats.maxHp, 50 + (w.stats.maxHp - oldMax)), 6);
  });
});
