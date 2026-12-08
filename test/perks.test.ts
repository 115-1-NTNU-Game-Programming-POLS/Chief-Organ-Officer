import { describe, expect, it } from 'vitest';
import { hurtPlayer } from '../src/sim/combat.ts';
import { PLAYER_HURT_INVULN } from '../src/sim/config.ts';
import { EnemyType } from '../src/sim/data.ts';
import { spawnEnemy } from '../src/sim/enemies.ts';
import { chooseCard, createGame, stepWorld } from '../src/sim/index.ts';
import { hpMax, openLoan } from '../src/sim/loan.ts';
import { applyCard } from '../src/sim/progression.ts';
import type { World } from '../src/sim/world.ts';

const idle = { x: 0, z: 0 };

function calm(seed = 41): World {
  const w = createGame(seed);
  chooseCard(w, 0);
  w.enemies.n = 0;
  w.weapons.length = 0;
  w.spawnAcc = -1e9;
  w.burstAcc = 1e9;
  return w;
}

const take = (w: World, id: 'speed' | 'magnet' | 'mark', n = 3): void => { for (let k = 0; k < n; k++) applyCard(w, { kind: 'perk', id }); };

describe('perks that used to do nothing measurable', () => {
  it('footwork lengthens the protection after a hit, as well as the pace', () => {
    const w = calm();
    const speed0 = w.stats.speed;
    take(w, 'speed');
    expect(w.stats.speed).toBeCloseTo(speed0 * 1.3, 5);
    expect(w.stats.guard).toBeCloseTo(0.45, 9);
    w.player.invuln = 0;
    hurtPlayer(w, 1, 0);
    expect(w.player.invuln).toBeCloseTo(PLAYER_HURT_INVULN + 0.45, 9);
  });

  it('receptors restore a little ATP for every crystal picked up, and never beyond what a loan leaves open', () => {
    const w = calm();
    take(w, 'magnet');
    const heal = w.stats.gemHeal;
    expect(heal).toBeCloseTo(0.06, 9);
    w.stats.maxHp = 100; w.player.hp = 50;
    const g = w.gems;
    for (let k = 0; k < 5; k++) { g.x[k] = w.player.x; g.z[k] = w.player.z; g.value[k] = 0; g.pull[k] = 0; }
    g.n = 5;
    stepWorld(w, idle);
    expect(w.player.hp).toBeCloseTo(50 + heal * 5, 6);
    openLoan(w, 'triple');
    w.player.hp = hpMax(w);
    g.x[0] = w.player.x; g.z[0] = w.player.z; g.value[0] = 0; g.pull[0] = 0; g.n = 1;
    stepWorld(w, idle);
    expect(w.player.hp).toBeLessThanOrEqual(hpMax(w));
  });

  it('marking slows the marked enemy, in proportion to the level, and leaves the unmarked alone', () => {
    const travel = (levels: number, marked: boolean): number => {
      const w = calm();
      take(w, 'mark', levels);
      spawnEnemy(w, EnemyType.Salesman, 20, 0);
      const x0 = w.enemies.x[0]!;
      for (let k = 0; k < 60; k++) { w.player.invuln = 1; if (marked) w.enemies.mark[0] = 5; stepWorld(w, idle); }
      return x0 - w.enemies.x[0]!;
    };
    const plain = travel(0, false);
    expect(travel(3, false)).toBeCloseTo(plain, 5);
    expect(travel(3, true)).toBeCloseTo(plain * (1 - 0.07 * 3), 3);
    expect(travel(1, true)).toBeGreaterThan(travel(3, true));
  });

  it('marking lasts longer and counts for more', () => {
    const w = calm();
    const dur0 = w.stats.markDuration, dmg0 = w.stats.markDamage;
    take(w, 'mark');
    expect(w.stats.markDuration).toBeCloseTo(dur0 * 2.5, 9);
    expect(w.stats.markDamage).toBeCloseTo(dmg0 + 0.45, 9);
  });
});
