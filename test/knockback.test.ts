import { describe, expect, it } from 'vitest';
import { BOSS_KNOCK, ENEMY_DAMP } from '../src/sim/config.ts';
import { damageEnemy } from '../src/sim/combat.ts';
import { cough, ENEMY_DEFS, EnemyType, inflammation, macrophage, type BaseWeaponId, type DutyId, type WeaponId } from '../src/sim/data.ts';
import { spawnEnemy } from '../src/sim/enemies.ts';
import { chooseCard, createGame, stepWorld } from '../src/sim/index.ts';
import type { World } from '../src/sim/world.ts';

const idle = { x: 0, z: 0 };

function calm(): World {
  const w = createGame(31);
  chooseCard(w, 0);
  w.enemies.n = 0;
  w.weapons.length = 0;
  w.spawnAcc = -1e9;
  w.burstAcc = 1e9;
  w.player.hp = w.stats.maxHp = 1e6;
  return w;
}

/** Total distance a push moves an enemy: its starting speed over the rate at which the push dies away. */
const pushed = (w: World, i: number): number => w.enemies.vx[i]! / ENEMY_DAMP;

function withWeapon(id: WeaponId, level = 3): World {
  const w = calm();
  w.weapons.push({ id, level, cd: 0, aux: 0, mods: 0, skin: 0 });
  return w;
}

function withDuty(id: DutyId, level = 2): World {
  const w = calm();
  w.duties.push({ id, level, cd: 0, mods: 0, skin: 0 });
  return w;
}

/** Puts a heavy enemy straight ahead, takes one step and reports how far its first push would carry it. */
function pushAfterOneStep(w: World, type: number, at = 1.6): number {
  spawnEnemy(w, type, at, 0);
  w.enemies.vx[0] = 0; w.enemies.vz[0] = 0;
  w.player.invuln = 1;
  stepWorld(w, idle);
  // Weapons fire after the enemies have moved, so the push is still at full strength.
  return pushed(w, 0);
}

describe('knockback', () => {
  it('moves an enemy by the distance asked for, divided by its mass, over the second that follows', () => {
    for (const type of [EnemyType.Flyer, EnemyType.Collector, EnemyType.Colony]) {
      const w = calm();
      w.player.x = -500; w.player.z = 0;
      spawnEnemy(w, type, 0, 0);
      w.enemies.vx[0] = 0; w.enemies.vz[0] = 0;
      damageEnemy(w, 0, 0.001, { knock: 2, kx: 1, kz: 0 });
      const mass = 1 + ENEMY_DEFS[type]!.radius * 2;
      expect(pushed(w, 0)).toBeCloseTo((2 * w.stats.knock) / mass, 5);
    }
  });

  it('is felt in the game: a hit really moves the enemy about as far as the weapon says, not a few hand-spans', () => {
    // Measured against the same enemy left alone, so the walk toward the captain cancels out.
    const move = (knock: number): number => {
      const xs: number[] = [];
      for (const hit of [false, true]) {
        const w = calm();
        spawnEnemy(w, EnemyType.Flyer, 12, 0);
        if (hit) damageEnemy(w, 0, 0.001, { knock, kx: 1, kz: 0 });
        for (let k = 0; k < 30; k++) { w.player.invuln = 1; stepWorld(w, idle); }
        xs.push(w.enemies.x[0]!);
      }
      return xs[1]! - xs[0]!;
    };
    const walker = calm().stats.knock;
    expect(move(2.4)).toBeCloseTo((2.4 * walker) / (1 + ENEMY_DEFS[EnemyType.Flyer]!.radius * 2), 1);
    expect(move(macrophage(1).knock)).toBeGreaterThan(1);
    expect(move(inflammation(1).knock)).toBeGreaterThan(1);
    expect(move(cough(1).knock)).toBeGreaterThan(3);
  });

  it('leaves the boss where it is', () => {
    expect(BOSS_KNOCK).toBe(0);
    const w = calm();
    spawnEnemy(w, EnemyType.Boss, 5, 0);
    w.enemies.vx[0] = 0;
    damageEnemy(w, 0, 0.001, { knock: 50, kx: 1, kz: 0 });
    expect(w.enemies.vx[0]).toBe(0);
  });

  it('is scaled by the walker: kinesin pushes harder than dynein by the character ratio', () => {
    const run = (character: 'kinesin' | 'dynein'): number => {
      const w = createGame(31, undefined, character);
      chooseCard(w, 0);
      w.enemies.n = 0;
      spawnEnemy(w, EnemyType.Flyer, 5, 0);
      w.enemies.vx[0] = 0;
      damageEnemy(w, 0, 0.001, { knock: 1, kx: 1, kz: 0 });
      return pushed(w, 0);
    };
    expect(run('kinesin') / run('dynein')).toBeCloseTo(1.35, 5);
  });
});

describe('which weapons push', () => {
  it('pushes with the lysosome swing and the calcium wave, away from the captain', () => {
    const lyso = pushAfterOneStep(withWeapon('macrophage'), EnemyType.Collector);
    expect(lyso).toBeGreaterThan(0.8);
    const wave = pushAfterOneStep(withWeapon('inflammation'), EnemyType.Collector, 2);
    expect(wave).toBeGreaterThan(0.8);
  });

  it('pushes hard with exocytosis, and the surge mod makes it harder', () => {
    const plain = pushAfterOneStep(withDuty('cough'), EnemyType.Collector);
    expect(plain).toBeGreaterThan(2);
    const w = withDuty('cough');
    w.duties[0]!.mods = 1 << 2;
    expect(pushAfterOneStep(w, EnemyType.Collector)).toBeGreaterThan(plain * 1.6);
  });

  it('only nudges with ligase hits', () => {
    const w = withWeapon('antibody', 1);
    spawnEnemy(w, EnemyType.Collector, 4, 0);
    for (let k = 0; k < 40; k++) { w.player.invuln = 1; stepWorld(w, idle); if (w.enemies.hp[0]! < 60) break; }
    expect(w.enemies.hp[0]!).toBeLessThan(60);
    expect(Math.abs(w.enemies.vx[0]!) / ENEMY_DAMP).toBeLessThan(0.3);
  });

  it('does not push with the weapons that mark, trap or smother', () => {
    const none: BaseWeaponId[] = ['complement', 'nets'];
    for (const id of none) {
      const w = withWeapon(id);
      spawnEnemy(w, EnemyType.Collector, 3, 0);
      w.enemies.vx[0] = 0; w.enemies.vz[0] = 0;
      for (let k = 0; k < 90; k++) { w.player.invuln = 1; stepWorld(w, idle); w.enemies.hp[0] = 1e6; }
      expect(Math.abs(w.enemies.vx[0]!)).toBeLessThan(1e-6);
    }
    for (const id of ['cytokine', 'cortisol'] as const) {
      const w = withWeapon(id);
      spawnEnemy(w, EnemyType.Collector, 3, 0);
      w.enemies.vx[0] = 0;
      for (let k = 0; k < 120; k++) { w.player.invuln = 1; stepWorld(w, idle); w.enemies.hp[0] = 1e6; }
      expect(Math.abs(w.enemies.vx[0]!)).toBeLessThan(1e-6);
    }
  });
});
