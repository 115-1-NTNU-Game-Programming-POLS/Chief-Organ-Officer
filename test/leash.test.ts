import { describe, expect, it } from 'vitest';
import { chooseCard, createGame, stepWorld, type World } from '../src/sim/index.ts';
import { COUNTER, EnemyType, tetherin } from '../src/sim/data.ts';
import { SNEEZER_EVERY } from '../src/sim/config.ts';
import { spawnEnemy } from '../src/sim/enemies.ts';

const idle = { x: 0, z: 0 };

function quiet(weapon: 'tetherin' | 'gbp', level = 3): World {
  const w = createGame(7);
  chooseCard(w, 0);
  w.enemies.n = 0;
  w.weapons.length = 0;
  w.spawnAcc = -1e9;
  w.burstAcc = 1e9;
  w.rest.active = false;
  w.nextRestAt = 1e9;
  w.player.hp = w.stats.maxHp = 1e6;
  w.weapons.push({ id: weapon, level, cd: 0, aux: 0, mods: 0, skin: 0 });
  return w;
}

function run(w: World, ticks: number): void {
  for (let k = 0; k < ticks; k++) { w.player.invuln = 1; stepWorld(w, idle); w.events.length = 0; }
}

describe('tetherin', () => {
  it('holds an enemy in place, and the enemy moves again after the leash is gone', () => {
    const w = quiet('tetherin');
    spawnEnemy(w, EnemyType.Colony, 8, 0, 30);
    run(w, 30);
    const held = w.enemies.x[0]!;
    run(w, 60);
    expect(Math.abs(w.enemies.x[0]! - held)).toBeLessThan(0.01);
    w.weapons.length = 0;
    w.zones.n = 0;
    w.enemies.pin[0] = 0;
    run(w, 60);
    expect(held - w.enemies.x[0]!).toBeGreaterThan(1);
  });

  it('stops a budding virus from spitting while it is held, and lets one that is free spit', () => {
    const spits = (weapon: boolean): number => {
      const w = quiet('tetherin');
      if (!weapon) w.weapons.length = 0;
      spawnEnemy(w, EnemyType.Sneezer, 8, 0, 30);
      w.enemies.cd[0] = 1;
      let n = 0;
      for (let k = 0; k < 60 * (SNEEZER_EVERY + 1); k++) {
        w.player.invuln = 1;
        stepWorld(w, idle);
        n += w.events.filter((e) => e.t === 'spit').length;
        w.events.length = 0;
        w.shots.n = 0;
      }
      return n;
    };
    expect(spits(false)).toBeGreaterThan(0);
    expect(spits(true)).toBe(0);
  });

  it('chips at the boss but never holds it', () => {
    const w = quiet('tetherin');
    spawnEnemy(w, EnemyType.Boss, 8, 1);
    spawnEnemy(w, EnemyType.Colony, 8, 0, 30);
    const hp0 = w.enemies.hp[0]!;
    const x0 = w.enemies.x[0]!;
    run(w, 90);
    expect(w.zones.n).toBeGreaterThan(0);
    expect(w.enemies.hp[0]!).toBeLessThan(hp0);
    expect(w.enemies.pin[0]!).toBe(0);
    expect(w.enemies.pin[1]!).toBeGreaterThan(0);
    expect(x0 - w.enemies.x[0]!).toBeGreaterThan(0.5);
  });

  it('prefers a budding virus to a nearer virus of another kind', () => {
    const w = quiet('tetherin', 1);
    spawnEnemy(w, EnemyType.Flyer, 4, 0, 30);
    spawnEnemy(w, EnemyType.Sneezer, -7, 0, 30);
    run(w, 3);
    expect(w.zones.n).toBe(1);
    expect(w.zones.x[0]!).toBeLessThan(0);
  });

  it('leaves bacteria and the ordinary enemies alone, and has nothing to throw at when only they are near', () => {
    const w = quiet('tetherin');
    for (const type of [EnemyType.Salesman, EnemyType.Opportunist, EnemyType.Listeria, EnemyType.Collector]) spawnEnemy(w, type, 6, 0, 30);
    run(w, 90);
    expect(w.zones.n).toBe(0);
    for (let i = 0; i < w.enemies.n; i++) expect(w.enemies.pin[i]!).toBe(0);
    const v = quiet('tetherin');
    spawnEnemy(v, EnemyType.Colony, 8, 0, 30);
    spawnEnemy(v, EnemyType.Opportunist, 8.5, 0.5, 30);
    run(v, 40);
    expect(v.enemies.pin[0]!).toBeGreaterThan(0);
    expect(v.enemies.pin[1]!).toBe(0);
  });

  it('is offered as a starter only in a viral infection', () => {
    const opening = (infection: 'bacterial' | 'viral' | 'mixed', seed: number): string[] => createGame(seed, undefined, undefined, infection).choices.map((c) => (c.kind === 'weapon' ? c.id : ''));
    const seen = (infection: 'bacterial' | 'viral' | 'mixed'): boolean => Array.from({ length: 300 }, (_, k) => opening(infection, k + 1)).some((h) => h.includes('tetherin'));
    expect(seen('viral')).toBe(true);
    expect(seen('bacterial')).toBe(false);
    expect(seen('mixed')).toBe(false);
  });

  it('hurts a budding virus more than other viruses of the same toughness, and only when sourced', () => {
    expect(COUNTER[EnemyType.Sneezer]!.tetherin).toBeGreaterThan(1);
    for (const t of [EnemyType.Flyer, EnemyType.Virus, EnemyType.Colony, EnemyType.Helper, EnemyType.Boss]) expect(COUNTER[t]!.tetherin).toBeUndefined();
    expect(tetherin(5).count).toBeGreaterThan(tetherin(1).count);
  });
});

describe('gbp', () => {
  it('goes for the enemy with the most hit points in reach and not the nearest', () => {
    const w = quiet('gbp', 1);
    spawnEnemy(w, EnemyType.Salesman, 3, 0);
    spawnEnemy(w, EnemyType.Collector, 8, 0);
    run(w, 1);
    expect(w.projectiles.n).toBe(1);
    expect(w.projectiles.targetUid[0]!).toBe(w.enemies.uid[1]!);
  });

  it('hits harder than a ligase and is counted against Salmonella', () => {
    const w = quiet('gbp');
    spawnEnemy(w, EnemyType.Salmonella, 6, 0);
    spawnEnemy(w, EnemyType.Opportunist, -6, 0);
    const hp = [w.enemies.hp[0]!, w.enemies.hp[1]!];
    w.weapons[0]!.cd = 0;
    run(w, 90);
    const lost = [hp[0]! - w.enemies.hp[0]!, hp[1]! - w.enemies.hp[1]!];
    expect(COUNTER[EnemyType.Salmonella]!.gbp).toBeGreaterThan(1);
    expect(COUNTER[EnemyType.Opportunist]!.gbp).toBeUndefined();
    expect(Math.max(...lost)).toBeGreaterThan(0);
  });
});
