import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findViolations } from '../tools/check-boundaries.ts';
import { runBot } from '../tools/sim/bot.ts';
import { MAX_ENEMIES } from '../src/sim/config.ts';
import { damageEnemy } from '../src/sim/combat.ts';
import { EnemyType, MARK_WEAPONS } from '../src/sim/data.ts';
import { spawnEnemy } from '../src/sim/enemies.ts';
import { addXp, drawCards, xpNeeded } from '../src/sim/progression.ts';
import { createGrid, queryGrid, rebuildGrid } from '../src/sim/spatial.ts';
import { chooseCard, createWorld, stepWorld } from '../src/sim/index.ts';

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
    const w = createWorld(3);
    addXp(w, xpNeeded(1) + 1, true);
    expect(w.status).toBe('choosing');
    expect(w.choices).toHaveLength(3);
    expect(chooseCard(w, 0)).toBe(true);
    expect(w.status).toBe('running');
  });

  it('freezes the world while a choice is pending', () => {
    const w = createWorld(3);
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

describe('limits', () => {
  it('never exceeds the enemy pool', () => {
    const r = runBot(5, 400);
    expect(r.maxEnemies).toBeLessThanOrEqual(MAX_ENEMIES);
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
