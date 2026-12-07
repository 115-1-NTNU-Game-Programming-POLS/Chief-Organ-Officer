import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findViolations } from '../tools/check-boundaries.ts';
import { runBot } from '../tools/sim/bot.ts';
import { ENEMY_SOFT_CAP, MAX_ENEMIES, SPAWN_RING_MAX, SPAWN_RING_MIN } from '../src/sim/config.ts';
import { damageEnemy } from '../src/sim/combat.ts';
import { EnemyType, MARK_WEAPONS } from '../src/sim/data.ts';
import { spawnEnemy, updateSpawner } from '../src/sim/enemies.ts';
import { addXp, drawCards, updateAdaptation, xpNeeded } from '../src/sim/progression.ts';
import { createGrid, queryGrid, rebuildGrid } from '../src/sim/spatial.ts';
import { ADAPT } from '../src/sim/data.ts';
import { chooseCard, createGame, createWorld, stepWorld } from '../src/sim/index.ts';

function started(seed: number) {
  const w = createGame(seed);
  chooseCard(w, 0);
  return w;
}

describe('determinism', () => {
  it('replays the same seed to the same result', () => {
    const a = runBot(11, 90);
    const b = runBot(11, 90);
    expect(a).toEqual(b);
    expect(a.kills).toBeGreaterThan(0);
  });

  it('differs between seeds', () => {
    expect(runBot(11, 90)).not.toEqual(runBot(12, 90));
  });
});

describe('spatial grid', () => {
  it('matches a brute-force radius query', () => {
    const n = 400;
    const xs = new Float32Array(n), zs = new Float32Array(n);
    let s = 12345;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 100 - 50;
    for (let i = 0; i < n; i++) { xs[i] = rnd(); zs[i] = rnd(); }
    const grid = createGrid(n);
    rebuildGrid(grid, xs, zs, n);
    const out = new Int32Array(n);
    for (const [x, z, r] of [[0, 0, 5], [20, -30, 9], [-45, 45, 12]] as const) {
      const got = [...out.subarray(0, queryGrid(grid, xs, zs, x, z, r, out))].sort((p, q) => p - q);
      const want: number[] = [];
      for (let i = 0; i < n; i++) if ((xs[i]! - x) ** 2 + (zs[i]! - z) ** 2 <= r * r) want.push(i);
      expect(got).toEqual(want);
    }
  });
});

describe('combat rules', () => {
  it('makes the virus immune until it is marked', () => {
    const w = createWorld(1);
    spawnEnemy(w, EnemyType.Virus, 5, 0);
    const hp0 = w.enemies.hp[0]!;
    damageEnemy(w, 0, 50, {});
    expect(w.enemies.hp[0]).toBe(hp0);
    damageEnemy(w, 0, 1, { mark: 3 });
    expect(w.enemies.hp[0]).toBeLessThan(hp0);
    damageEnemy(w, 0, 500, {});
    expect(w.enemies.alive[0]).toBe(0);
  });

  it('lets area damage stop opportunist bacteria from reforming', () => {
    const w = createWorld(1);
    spawnEnemy(w, EnemyType.Opportunist, 5, 0);
    spawnEnemy(w, EnemyType.Opportunist, -5, 0);
    damageEnemy(w, 0, 999, {});
    damageEnemy(w, 1, 999, { area: true });
    expect(w.reforms.n).toBe(1);
  });
});

describe('progression', () => {
  it('opens a three-card choice on level up and resumes after picking', () => {
    const w = started(3);
    addXp(w, xpNeeded(1) + 1, true);
    expect(w.status).toBe('choosing');
    expect(w.choices).toHaveLength(3);
    expect(chooseCard(w, 0)).toBe(true);
    expect(w.status).toBe('running');
  });

  it('freezes the world while a choice is pending', () => {
    const w = started(3);
    addXp(w, xpNeeded(1) + 1, true);
    const tick = w.tick;
    stepWorld(w, { x: 1, z: 0 });
    expect(w.tick).toBe(tick);
  });

  it('guarantees a mark weapon by the second draw when none is owned', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const w = createWorld(seed);
      drawCards(w);
      const second = drawCards(w);
      expect(second.some((c) => c.kind === 'weapon' && MARK_WEAPONS.includes(c.id))).toBe(true);
    }
  });
});

describe('opening choice', () => {
  it('offers three distinct weapons, at least one of which marks enemies', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const w = createGame(seed);
      expect(w.status).toBe('choosing');
      expect(w.choiceKind).toBe('opening');
      const ids = w.choices.map((c) => (c.kind === 'weapon' ? c.id : 'x'));
      expect(new Set(ids).size).toBe(3);
      expect(ids.some((id) => (MARK_WEAPONS as readonly string[]).includes(id))).toBe(true);
    }
  });

  it('starts the run with exactly the chosen weapon', () => {
    const w = createGame(4);
    const first = w.choices[1]!;
    chooseCard(w, 1);
    expect(w.status).toBe('running');
    expect(w.weapons).toHaveLength(1);
    expect(first.kind === 'weapon' && w.weapons[0]!.id === first.id).toBe(true);
  });
});

describe('counters and adaptation', () => {
  it('applies the counter multiplier for a matching weapon', () => {
    const w = createWorld(1);
    spawnEnemy(w, EnemyType.Salesman, 5, 0);
    spawnEnemy(w, EnemyType.Salesman, -5, 0);
    const hp0 = w.enemies.hp[0]!;
    damageEnemy(w, 0, 1, { src: 'macrophage' });
    damageEnemy(w, 1, 1, { src: 'nets' });
    const matched = hp0 - w.enemies.hp[0]!;
    const plain = hp0 - w.enemies.hp[1]!;
    expect(matched / plain).toBeCloseTo(1.3, 5);
  });

  it('leaves a balanced weapon mix with no resistance', () => {
    const w = createWorld(1);
    for (const id of Object.keys(w.recent) as Array<keyof typeof w.recent>) w.recent[id] = 100;
    updateAdaptation(w);
    for (const v of Object.values(w.adapt)) expect(v).toBe(0);
  });

  it('builds resistance to a weapon that supplies nearly all damage, capped at maxCut', () => {
    const w = createWorld(1);
    w.recent.macrophage = 1000;
    updateAdaptation(w);
    expect(w.adapt.macrophage).toBeGreaterThan(ADAPT.maxCut * 0.95);
    expect(w.adapt.macrophage).toBeLessThanOrEqual(ADAPT.maxCut);
    expect(w.adapt.nets).toBe(0);
  });

  it('applies that resistance to the damage dealt', () => {
    const w = createWorld(1);
    spawnEnemy(w, EnemyType.Collector, 5, 0);
    spawnEnemy(w, EnemyType.Collector, -5, 0);
    w.adapt.nets = 0;
    w.adapt.antibody = 0.4;
    const hp0 = w.enemies.hp[0]!;
    damageEnemy(w, 0, 1, { src: 'antibody' });
    damageEnemy(w, 1, 1, { src: 'inflammation' });
    expect((hp0 - w.enemies.hp[0]!) / (hp0 - w.enemies.hp[1]!)).toBeCloseTo(0.6, 5);
  });
});

describe('limits', () => {
  it('never exceeds the enemy pool', () => {
    const r = runBot(5, 400);
    expect(r.maxEnemies).toBeLessThanOrEqual(MAX_ENEMIES);
  });
});

describe('spawner at the cap', () => {
  it('keeps feeding the ring by recycling far enemies instead of going quiet', () => {
    const w = createWorld(2);
    for (let i = 0; i < ENEMY_SOFT_CAP; i++) spawnEnemy(w, EnemyType.Salesman, 40 + (i % 10) * 0.1, 0);
    expect(w.enemies.n).toBe(ENEMY_SOFT_CAP);
    updateSpawner(w, 3);
    expect(w.enemies.n).toBe(ENEMY_SOFT_CAP);
    let onRing = 0;
    for (let i = 0; i < w.enemies.n; i++) {
      const d = Math.hypot(w.enemies.x[i]! - w.player.x, w.enemies.z[i]! - w.player.z);
      if (d >= SPAWN_RING_MIN - 0.01 && d <= SPAWN_RING_MAX + 0.01) onRing++;
    }
    expect(onRing).toBeGreaterThan(0);
  });
});

describe('boundary checker', () => {
  it('flags forbidden imports and nondeterminism (positive control)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'coo-sim-'));
    writeFileSync(join(dir, 'bad.ts'), "import * as THREE from 'three';\nexport const r = Math.random();\n");
    const found = findViolations(dir);
    expect(found.length).toBeGreaterThanOrEqual(2);
  });

  it('accepts the real simulation', () => {
    expect(findViolations(join(import.meta.dirname, '..', 'src', 'sim'))).toEqual([]);
  });
});
