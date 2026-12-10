import { describe, expect, it } from 'vitest';
import {
  activeFights, applyForge, bountyFor, chooseCard, createGame, EnemyType, FORGE, forgeBlock, forgeCost, forgeUnit, hpMax, LEVEL_CAP, refundFor, stepWorld, type Input, type World,
} from '../src/sim/index.ts';
import { damageEnemy } from '../src/sim/combat.ts';
import { spawnEnemy } from '../src/sim/enemies.ts';
import { addXp, xpNeeded } from '../src/sim/progression.ts';

const idle: Input = { x: 0, z: 0 };

function capped(seed: number): World {
  const w = createGame(seed);
  chooseCard(w, 0);
  w.level = LEVEL_CAP;
  w.bank = 1e6;
  return w;
}

function run(w: World, seconds: number): void {
  for (let k = 0; k < Math.round(seconds * 60); k++) {
    w.player.invuln = 1;
    w.player.hp = hpMax(w);
    stepWorld(w, idle);
    w.events.length = 0;
  }
}

describe('the level cap and the experience bank', () => {
  it('stops buying levels at the cap and banks what is gathered after it', () => {
    const w = createGame(5);
    chooseCard(w, 0);
    w.level = LEVEL_CAP - 1;
    const surplus = 100 + 5 * xpNeeded(LEVEL_CAP);
    addXp(w, xpNeeded(LEVEL_CAP - 1) + surplus, true);
    expect(w.level).toBe(LEVEL_CAP);
    expect(w.status).toBe('choosing');
    expect(w.bank).toBe(surplus);
    while (w.status === 'choosing') chooseCard(w, 0);
    addXp(w, 500, true);
    expect(w.level).toBe(LEVEL_CAP);
    expect(w.xp).toBe(0);
    expect(w.bank).toBe(surplus + 500);
    expect(w.status).toBe('running');
  });

  it('does not bank anything below the cap', () => {
    const w = createGame(5);
    chooseCard(w, 0);
    addXp(w, 3, true);
    expect(w.bank).toBe(0);
    expect(w.xp).toBe(3);
  });
});

describe('what the cards behind a weapon cost', () => {
  it('records the experience of each card on the weapon it improved', () => {
    const w = createGame(5);
    chooseCard(w, 0);
    const first = w.weapons[0]!;
    expect(first.spent).toBe(0);
    w.level = 12;
    const card = { kind: 'weapon', id: first.id, isNew: false } as const;
    w.choices = [card];
    w.status = 'choosing';
    chooseCard(w, 0);
    expect(first.spent).toBe(xpNeeded(11));
  });
});

describe('the forge', () => {
  it('stays shut below the cap and while a choice is open', () => {
    const w = createGame(5);
    chooseCard(w, 0);
    w.bank = 1e6;
    expect(forgeBlock(w, { kind: 'heal' })).toBe('locked');
    const c = capped(5);
    c.status = 'choosing';
    expect(forgeBlock(c, { kind: 'summon' })).toBe('busy');
  });

  it('refines a weapon, each step dearer and each adding a share of damage, up to a limit', () => {
    const w = capped(5);
    const id = w.weapons[0]!.id;
    const a = { kind: 'refine', weapon: id } as const;
    const costs: number[] = [];
    for (let k = 0; k < FORGE.refineMax; k++) {
      costs.push(forgeCost(w, a));
      expect(applyForge(w, a)).toBe(true);
    }
    expect(costs[0]).toBe(forgeUnit());
    for (let k = 1; k < costs.length; k++) expect(costs[k]!).toBeGreaterThan(costs[k - 1]!);
    expect(w.bank).toBe(1e6 - costs.reduce((x, y) => x + y, 0));
    expect(forgeBlock(w, a)).toBe('maxed');
    expect(applyForge(w, a)).toBe(false);
  });

  it('counts what a refinement cost toward what dismantling returns', () => {
    const w = capped(5);
    const wp = w.weapons[0]!;
    wp.spent = 0;
    const paid = forgeCost(w, { kind: 'refine', weapon: wp.id });
    applyForge(w, { kind: 'refine', weapon: wp.id });
    expect(wp.spent).toBe(paid);
    expect(refundFor(w, wp.id)).toBe(Math.round(paid * FORGE.refund));
  });

  it('multiplies only the refined weapon damage', () => {
    const probe = (refined: boolean, src: 'macrophage' | 'complement'): number => {
      const w = capped(5);
      if (refined) w.refine.macrophage = 3;
      spawnEnemy(w, EnemyType.Collector, 5, 0);
      w.enemies.hp[0] = 1e5;
      w.enemies.maxHp[0] = 1e5;
      damageEnemy(w, 0, 100, { src });
      return 1e5 - w.enemies.hp[0]!;
    };
    expect(probe(true, 'macrophage') / probe(false, 'macrophage')).toBeCloseTo(1 + FORGE.refineStep * 3, 4);
    expect(probe(true, 'complement')).toBeCloseTo(probe(false, 'complement'), 4);
  });

  it('dismantles a weapon for most of what it cost and frees its slot and its refinements', () => {
    const w = capped(5);
    const wp = w.weapons[0]!;
    wp.spent = 1000;
    w.refine[wp.id] = 2;
    w.bank = 10;
    expect(refundFor(w, wp.id)).toBe(Math.round(1000 * FORGE.refund));
    expect(applyForge(w, { kind: 'dismantle', weapon: wp.id })).toBe(true);
    expect(w.weapons.some((x) => x.id === wp.id)).toBe(false);
    expect(w.bank).toBe(10 + Math.round(1000 * FORGE.refund));
    expect(w.refine[wp.id]).toBe(0);
    expect(forgeBlock(w, { kind: 'dismantle', weapon: wp.id })).toBe('missing');
  });

  it('lets the player pick again after a dismantle, by buying a card choice', () => {
    const w = capped(5);
    const wp = w.weapons[0]!;
    applyForge(w, { kind: 'dismantle', weapon: wp.id });
    const before = w.bank;
    expect(applyForge(w, { kind: 'redraw' })).toBe(true);
    expect(w.status).toBe('choosing');
    expect(w.choices.length).toBe(3);
    expect(before - w.bank).toBe(forgeCost(w, { kind: 'redraw' }));
    expect(w.choices.some((c) => c.kind === 'weapon' && c.isNew)).toBe(true);
  });

  it('restores ATP only when some is missing', () => {
    const w = capped(5);
    expect(forgeBlock(w, { kind: 'heal' })).toBe('full');
    w.player.hp = 10;
    expect(applyForge(w, { kind: 'heal' })).toBe(true);
    expect(w.player.hp).toBeCloseTo(Math.min(hpMax(w), 10 + w.stats.maxHp * FORGE.healShare), 5);
  });

  it('refuses what the bank cannot pay for', () => {
    const w = capped(5);
    w.bank = forgeCost(w, { kind: 'summon' }) - 1;
    expect(forgeBlock(w, { kind: 'summon' })).toBe('poor');
    expect(applyForge(w, { kind: 'summon' })).toBe(false);
    expect(w.summoned.length).toBe(0);
  });
});

describe('summoned bosses', () => {
  it('arrive two or three at a time, apart, and block a second call while they live', () => {
    const w = capped(7);
    const before = w.bank;
    expect(applyForge(w, { kind: 'summon' })).toBe(true);
    expect(w.summoned.length).toBeGreaterThanOrEqual(2);
    expect(w.summoned.length).toBeLessThanOrEqual(3);
    expect(before - w.bank).toBe(forgeCost(w, { kind: 'summon' }));
    const e = w.enemies;
    const spots = w.summoned.map((f) => {
      const i = [...Array(e.n).keys()].find((k) => e.uid[k] === f.uid)!;
      expect(e.type[i]).toBe(EnemyType.Boss);
      return [e.x[i]!, e.z[i]!];
    });
    for (let a = 0; a < spots.length; a++) for (let b = a + 1; b < spots.length; b++) expect(Math.hypot(spots[a]![0]! - spots[b]![0]!, spots[a]![1]! - spots[b]![1]!)).toBeGreaterThan(10);
    expect(new Set(w.summoned.map((f) => f.uid)).size).toBe(w.summoned.length);
    expect(forgeBlock(w, { kind: 'summon' })).toBe('ongoing');
    expect(activeFights(w).length).toBe(w.summoned.length);
  });

  it('each attack on their own clock', () => {
    const w = capped(7);
    applyForge(w, { kind: 'summon' });
    run(w, 8);
    expect(w.summoned.length).toBeGreaterThanOrEqual(2);
    expect(w.summoned.every((f) => f.attack > 0)).toBe(true);
    expect(w.summoned.map((f) => f.blastClock).some((t, k, all) => all.findIndex((u) => Math.abs(u - t) < 1e-6) !== k)).toBe(false);
  });

  it('stand still while charging a beam, like the scheduled boss does', () => {
    const w = capped(7);
    applyForge(w, { kind: 'summon' });
    const f = w.summoned[0]!;
    const index = (): number => [...Array(w.enemies.n).keys()].find((k) => w.enemies.uid[k] === f.uid)!;
    const at = (): number[] => [w.enemies.x[index()]!, w.enemies.z[index()]!];
    f.blastClock = 99;
    const free = at();
    run(w, 1);
    const moved = Math.hypot(at()[0]! - free[0]!, at()[1]! - free[1]!);
    expect(moved).toBeGreaterThan(0.5);
    f.laser = { x: 0, z: 0, dx: 1, dz: 0, length: 5, radius: 1, time: 5, damage: 0, hitPlayer: true, swept: new Set() };
    const held = at();
    run(w, 1);
    expect(Math.hypot(at()[0]! - held[0]!, at()[1]! - held[1]!)).toBeLessThan(0.01);
  });

  it('end their fight when killed without touching the scheduled boss or its count', () => {
    const w = capped(7);
    applyForge(w, { kind: 'summon' });
    const count = w.summoned.length;
    const defeated = w.boss.defeated;
    for (let i = 0; i < w.enemies.n; i++) if (w.enemies.type[i] === EnemyType.Boss) damageEnemy(w, i, 1e9, { raw: true });
    const downs: boolean[] = [];
    for (let k = 0; k < 120; k++) {
      w.player.invuln = 1;
      stepWorld(w, idle);
      for (const ev of w.events) if (ev.t === 'bossDown') downs.push(ev.summoned === true);
      w.events.length = 0;
    }
    expect(w.summoned.length).toBe(0);
    expect(downs.length).toBe(count);
    expect(downs.every(Boolean)).toBe(true);
    expect(w.boss.defeated).toBe(defeated);
    expect(w.boss.active).toBe(false);
  });

  it('pay a bounty into the kill value, and nothing into the bank, when they go down', () => {
    const w = capped(7);
    applyForge(w, { kind: 'summon' });
    const count = w.summoned.length;
    for (const f of w.summoned) expect(f.bounty).toBe(bountyFor());
    const bank = w.bank, value = w.killValue;
    for (let i = 0; i < w.enemies.n; i++) if (w.enemies.type[i] === EnemyType.Boss) damageEnemy(w, i, 1e9, { raw: true });
    const dropped = w.killValue - value;
    for (let k = 0; k < 60; k++) { w.player.invuln = 1; stepWorld(w, idle); w.events.length = 0; }
    expect(w.killValue - value - dropped).toBe(count * bountyFor());
    expect(w.bank).toBe(bank);
  });

  it('are the same for the same seed', () => {
    const a = capped(11), b = capped(11);
    applyForge(a, { kind: 'summon' });
    applyForge(b, { kind: 'summon' });
    run(a, 5);
    run(b, 5);
    expect(a.summoned.map((f) => [f.uid, f.attack, f.hp])).toEqual(b.summoned.map((f) => [f.uid, f.attack, f.hp]));
    expect(a.blasts.n).toBe(b.blasts.n);
  });
});
