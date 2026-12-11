import { describe, expect, it } from 'vitest';
import { BOSS_EVERY, BOSS_FIRST_AT, DT, FISSION, PRION } from '../src/sim/config.ts';
import { BOSS_TYPE, EnemyType, type BossKind } from '../src/sim/data.ts';
import { damageEnemy } from '../src/sim/combat.ts';
import { moveEnemies, spawnEnemy } from '../src/sim/enemies.ts';
import { updateBoss } from '../src/sim/boss.ts';
import { newFight } from '../src/sim/boss-kinds.ts';
import { activeFights, chooseCard, createGame, fissionShare, type World } from '../src/sim/index.ts';

function empty(seed = 7, infection?: 'bacterial' | 'viral' | 'mixed'): World {
  const w = createGame(seed, undefined, undefined, infection);
  chooseCard(w, 0);
  w.enemies.n = 0;
  w.boss.nextAt = 1e9;
  w.player.x = 0; w.player.z = 0;
  return w;
}

/** Puts a scheduled boss of `kind` at (x, z) and returns its enemy index. */
function withBoss(w: World, kind: BossKind, x = 0, z = 0): number {
  spawnEnemy(w, BOSS_TYPE[kind], x, z);
  const i = w.enemies.n - 1;
  Object.assign(w.boss, newFight(kind, 0, w.enemies.uid[i]!, w.enemies.hp[i]!), { active: true });
  return i;
}

function run(w: World, seconds: number, each?: () => void): void {
  for (let t = 0; t < seconds; t += DT) {
    w.player.invuln = 0;
    each?.();
    updateBoss(w, DT);
  }
}

const count = (w: World, type: number): number => {
  let n = 0;
  for (let i = 0; i < w.enemies.n; i++) if (w.enemies.alive[i] && w.enemies.type[i] === type) n++;
  return n;
};

describe('boss schedule', () => {
  it('opens with the giant virus, then draws any boss but the one just fought', () => {
    const seen = new Set<BossKind>();
    for (let seed = 1; seed <= 12; seed++) {
      const w = empty(seed);
      const kinds: BossKind[] = [];
      for (let v = 0; v < 6; v++) {
        w.enemies.n = 0;
        Object.assign(w.boss, { active: false, variant: v, nextAt: w.time });
        updateBoss(w, DT);
        expect(w.enemies.type[w.enemies.n - 1]).toBe(BOSS_TYPE[w.boss.kind]);
        kinds.push(w.boss.kind);
      }
      expect(kinds[0]).toBe('virus');
      for (let k = 1; k < kinds.length; k++) expect(kinds[k]).not.toBe(kinds[k - 1]);
      for (const k of kinds) seen.add(k);
    }
    expect([...seen].sort()).toEqual(['fission', 'prion', 'virus']);
    expect(BOSS_FIRST_AT + BOSS_EVERY).toBe(900);
  });

  it('gives a boss the same hit points whatever the infection', () => {
    const hp = (infection: 'bacterial' | 'mixed'): number => {
      const w = empty(3, infection);
      w.time = 900;
      return w.enemies.hp[withBoss(w, 'fission')]!;
    };
    expect(hp('bacterial')).toBe(hp('mixed'));
  });
});

describe('prion', () => {
  it('locks a lane on where the walker stood and charges through it, past that point', () => {
    const w = empty();
    const i = withBoss(w, 'prion');
    w.player.x = 10;
    w.boss.blastClock = 0;
    run(w, DT);
    const m = w.boss.move!;
    expect(m.kind).toBe('charge');
    expect(m.stage).toBe('aim');
    expect(m.dx).toBeCloseTo(1, 5);
    expect(m.length).toBeCloseTo(10 + PRION.overshoot, 5);
    const before = w.player.hp;
    run(w, PRION.aim + m.length / PRION.dashSpeed + 0.1);
    expect(w.player.hp).toBeLessThan(before);
    expect(w.enemies.x[i]).toBeCloseTo(10 + PRION.overshoot, 3);
  });

  it('misses a walker who steps off the lane while it aims', () => {
    const w = empty();
    withBoss(w, 'prion');
    w.player.x = 10;
    w.boss.blastClock = 0;
    run(w, DT);
    w.player.z = 3;
    const before = w.player.hp;
    run(w, PRION.aim + 1);
    expect(w.player.hp).toBe(before);
  });

  it('chains more charges as it weakens, leaves aggregates where they end and rests after the last', () => {
    for (const phase of [0, 1, 2] as const) {
      const w = empty();
      const i = withBoss(w, 'prion');
      w.enemies.hp[i] = w.enemies.maxHp[i]! * [1, 0.5, 0.2][phase]!;
      w.boss.summonClock = 1e9;
      w.player.x = 12;
      w.boss.blastClock = 0;
      let dashes = 0, rested = false;
      run(w, 8, () => {
        dashes += w.events.filter((e) => e.t === 'bossMove' && e.kind === 'dash').length;
        w.events.length = 0;
        rested ||= w.boss.move?.stage === 'rest';
        if (rested && !w.boss.move) w.boss.blastClock = 1e9;
      });
      expect(rested).toBe(true);
      expect(dashes).toBe(PRION.chain[phase]);
      expect(count(w, EnemyType.Collector)).toBe(PRION.chain[phase] * PRION.aggregates[phase]);
    }
  });

  it('misfolds the ordinary enemies round it in its last phase, and nothing else', () => {
    const w = empty();
    const i = withBoss(w, 'prion');
    w.enemies.hp[i] = w.enemies.maxHp[i]! * 0.2;
    w.boss.blastClock = 1e9;
    w.boss.summonClock = 0;
    w.player.x = 40;
    spawnEnemy(w, EnemyType.Salesman, 3, 0);
    spawnEnemy(w, EnemyType.Salesman, 0, PRION.pulseRadius + 3);
    const near = w.enemies.n - 2, far = w.enemies.n - 1;
    w.enemies.hp[near] = 1;
    run(w, DT);
    expect(w.boss.misfold).toBeGreaterThan(0);
    expect(w.enemies.power[near]).toBe(1);
    run(w, PRION.pulseWarn);
    expect(w.enemies.power[near]).toBeCloseTo(PRION.pulseBoost, 5);
    expect(w.enemies.hp[near]).toBe(w.enemies.maxHp[near]);
    expect(w.enemies.power[far]).toBe(1);
    expect(w.enemies.power[i]).toBe(1);
    run(w, PRION.pulseEvery + PRION.pulseWarn + 0.1);
    expect(w.enemies.power[near]).toBeCloseTo(PRION.pulseBoost, 5);
  });

  it('stands still while it aims and rests, instead of walking', () => {
    const w = empty();
    const i = withBoss(w, 'prion');
    w.player.x = 10;
    w.boss.blastClock = 0;
    run(w, DT);
    moveEnemies(w, DT);
    expect(w.enemies.x[i]).toBe(0);
  });
});

describe('giant bacterium', () => {
  it('divides at half its hit points into two pieces of a smaller size, then into four, and no further', () => {
    const w = empty();
    const i = withBoss(w, 'fission');
    const full = w.enemies.maxHp[i]!;
    w.enemies.hp[i] = full * FISSION.split;
    run(w, DT);
    expect(activeFights(w)).toHaveLength(2);
    for (const f of activeFights(w)) {
      expect(f.gen).toBe(1);
      expect(f.phase).toBe(1);
      expect(f.maxHp).toBeCloseTo(full * FISSION.childHp, 5);
    }
    expect(w.summoned[0]!.brood).toBe(true);
    for (let k = 0; k < w.enemies.n; k++) expect(w.enemies.power[k]).toBeCloseTo(FISSION.scale, 5);
    for (let k = 0; k < w.enemies.n; k++) w.enemies.hp[k] = w.enemies.maxHp[k]! * 0.4;
    run(w, DT);
    expect(activeFights(w)).toHaveLength(4);
    expect(count(w, EnemyType.Fission)).toBe(4);
    for (let k = 0; k < w.enemies.n; k++) w.enemies.hp[k] = 1;
    run(w, DT);
    expect(activeFights(w)).toHaveLength(4);
  });

  it('counts as one boss: it falls, heals and pays once, when the last piece is down', () => {
    const w = empty();
    const i = withBoss(w, 'fission');
    w.enemies.hp[i] = 1;
    run(w, DT);
    for (let k = 0; k < w.enemies.n; k++) w.enemies.hp[k] = 1;
    run(w, DT);
    expect(activeFights(w)).toHaveLength(4);
    w.player.hp = 10;
    for (let piece = 0; piece < 4; piece++) {
      expect(w.boss.active).toBe(true);
      expect(w.boss.defeated).toBe(0);
      const k = [...Array(w.enemies.n).keys()].find((x) => w.enemies.alive[x])!;
      damageEnemy(w, k, 1e9, {});
      updateBoss(w, DT);
    }
    expect(w.boss.active).toBe(false);
    expect(w.boss.defeated).toBe(1);
    expect(w.summoned).toHaveLength(0);
    expect(w.player.hp).toBeGreaterThan(10);
    expect(w.events.filter((e) => e.t === 'bossDown')).toHaveLength(1);
  });

  it('shows a divided bacterium as one boss whose share left only falls', () => {
    const w = empty();
    const i = withBoss(w, 'fission');
    const shares: number[] = [fissionShare(activeFights(w))];
    expect(shares[0]).toBe(1);
    for (let hit = 0; hit < 400 && activeFights(w).length > 0; hit++) {
      const k = [...Array(w.enemies.n).keys()].find((x) => w.enemies.alive[x])!;
      damageEnemy(w, k, w.enemies.maxHp[i]! * 0.03, {});
      updateBoss(w, DT);
      shares.push(fissionShare(activeFights(w)));
    }
    expect(activeFights(w)).toHaveLength(0);
    expect(shares[1]).toBeLessThan(1);
    for (let k = 1; k < shares.length; k++) expect(shares[k]).toBeLessThanOrEqual(shares[k - 1]! + 1e-9);
    expect(shares.at(-1)).toBe(0);
    expect(new Set(w.summoned.map((f) => f.root)).size).toBeLessThanOrEqual(1);
  });

  it('splits the bounty of a summoned bacterium among its pieces', () => {
    const w = empty();
    spawnEnemy(w, EnemyType.Fission, 0, 0);
    const f = newFight('fission', 0, w.enemies.uid[0]!, w.enemies.hp[0]!);
    f.bounty = 8;
    w.summoned.push(f);
    w.enemies.hp[0] = 1;
    run(w, DT);
    for (let k = 0; k < w.enemies.n; k++) w.enemies.hp[k] = 1;
    run(w, DT);
    expect(w.summoned).toHaveLength(4);
    expect(w.summoned.every((x) => x.bounty === 2 && !x.brood)).toBe(true);
  });

  it('lashes a fan toward where the walker was when it aimed; an undivided one sometimes spins a full circle', () => {
    for (const [attack, behind, hurt] of [[0, false, true], [0, true, false], [FISSION.spinEvery - 1, true, true]] as const) {
      const w = empty();
      withBoss(w, 'fission');
      w.player.x = 4;
      w.boss.blastClock = 0;
      w.boss.attack = attack;
      run(w, DT);
      expect(w.boss.move?.kind).toBe('lash');
      if (behind) w.player.x = -4;
      const before = w.player.hp;
      run(w, FISSION.aim + DT);
      expect(w.player.hp < before).toBe(hurt);
    }
  });

  it('waits to lash until the walker is in reach', () => {
    const w = empty();
    withBoss(w, 'fission');
    w.player.x = FISSION.reach + FISSION.slack + 1;
    w.boss.blastClock = 0;
    let aimed = false;
    run(w, 1, () => { aimed ||= w.boss.move !== null; });
    expect(aimed).toBe(false);
  });

  it('walks faster as it divides, whatever its smaller size', () => {
    const pace = (gen: number): number => {
      const w = empty();
      const i = withBoss(w, 'fission', 20, 0);
      w.boss.gen = gen;
      w.boss.blastClock = 1e9;
      w.enemies.power[i] = FISSION.scale ** gen;
      moveEnemies(w, DT);
      return 20 - w.enemies.x[i]!;
    };
    expect(pace(2) / pace(0)).toBeCloseTo(FISSION.pace[2], 3);
  });
});
