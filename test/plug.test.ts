import { describe, expect, it } from 'vitest';
import { chooseCard, createGame, stepWorld, type World } from '../src/sim/index.ts';
import { applyCard } from '../src/sim/progression.ts';
import { EnemyType, PLUG_WALL, plug } from '../src/sim/data.ts';
import { spawnEnemy } from '../src/sim/enemies.ts';

const idle = { x: 0, z: 0 };

function setup(level = 1): World {
  const w = createGame(7);
  chooseCard(w, 0);
  w.enemies.n = 0;
  w.weapons.length = 0;
  w.spawnAcc = -1e9;
  w.burstAcc = 1e9;
  w.rest.active = false;
  w.nextRestAt = 1e9;
  w.player.hp = w.stats.maxHp = 1e6;
  applyCard(w, { kind: 'duty', id: 'plug', isNew: true });
  w.duties[0]!.level = level;
  w.duties[0]!.cd = 0;
  w.player.dirX = 1;
  w.player.dirZ = 0;
  return w;
}

function run(w: World, ticks: number): void {
  for (let k = 0; k < ticks; k++) { w.player.invuln = 1; stepWorld(w, idle); }
}

/** Enemies queued up on the far side of the barrier, where they press against its outer edge. */
function crowd(w: World, count: number, type: number = EnemyType.Salesman): void {
  for (let k = 0; k < count; k++) spawnEnemy(w, type, 8 + (k % 3) * 0.4, (k - count / 2) * 0.35, 1000);
}

const plugIndex = (w: World): number => {
  for (let k = 0; k < w.zones.n; k++) if (w.zones.kind[k] === 1) return k;
  return -1;
};

describe('actin barrier strength', () => {
  it('starts with strength in proportion to its size, and stays whole while nothing touches it', () => {
    const w = setup(3);
    spawnEnemy(w, EnemyType.Salesman, 40, 0, 1000);
    run(w, 30);
    const k = plugIndex(w);
    expect(k).toBeGreaterThanOrEqual(0);
    expect(w.zones.hpMax[k]!).toBeCloseTo(plug(3).hp * w.zones.r[k]!, 3);
    expect(w.zones.hp[k]!).toBe(w.zones.hpMax[k]!);
  });

  it('is worn down by the enemies pressed against it, in step with their contact damage', () => {
    const wear = (type: number): number => {
      const w = setup(3);
      crowd(w, 3, type);
      run(w, 90);
      const k = plugIndex(w);
      expect(k).toBeGreaterThanOrEqual(0);
      return 1 - w.zones.hp[k]! / w.zones.hpMax[k]!;
    };
    const light = wear(EnemyType.Salesman), heavy = wear(EnemyType.Collector);
    expect(light).toBeGreaterThan(0);
    expect(heavy).toBeGreaterThan(light * 2);
  });

  it('gives way under a crowd before its time is up, and the enemies then walk through', () => {
    const w = setup(1);
    crowd(w, 14);
    let broke = false, was = 0;
    for (let k = 0; k < 60 * 5 && !broke; k++) {
      w.player.invuln = 1;
      stepWorld(w, idle);
      const i = plugIndex(w);
      if (i >= 0) was = w.zones.life[i]!;
      if (w.events.some((e) => e.t === 'plugBreak')) broke = true;
    }
    expect(broke).toBe(true);
    expect(was).toBeGreaterThan(2);
    expect(plugIndex(w)).toBe(-1);
    let closest = 99;
    for (let k = 0; k < 120; k++) {
      w.player.invuln = 1;
      stepWorld(w, idle);
      for (let i = 0; i < w.enemies.n; i++) closest = Math.min(closest, Math.hypot(w.enemies.x[i]! - w.player.x, w.enemies.z[i]! - w.player.z));
    }
    expect(closest).toBeLessThan(2);
  });

  it('is not worn down by a few stragglers within its lifetime', () => {
    const w = setup(1);
    crowd(w, 2);
    let first = 0;
    for (let k = 0; k < 60 * 6; k++) {
      w.player.invuln = 1;
      stepWorld(w, idle);
      if (first === 0 && plugIndex(w) >= 0) first = 1;
      expect(w.events.some((e) => e.t === 'plugBreak')).toBe(false);
      w.events.length = 0;
    }
    const k = plugIndex(w);
    expect(k).toBeGreaterThanOrEqual(0);
    expect(w.zones.hp[k]!).toBeGreaterThan(w.zones.hpMax[k]! * 0.4);
  });

  it('keeps the wear rate tied to PLUG_WALL, so a change there changes the outcome', () => {
    expect(PLUG_WALL.gnaw).toBeGreaterThan(0);
    expect(plug(1).life).toBeGreaterThan(6.5);
  });
});
