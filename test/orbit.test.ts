import { describe, expect, it } from 'vitest';
import { barrelAngle, orbitHit, proteasomeRings, proteasomeSpin, shieldRings, shieldSpin } from '../src/sim/orbit.ts';
import { spawnShot } from '../src/sim/shots.ts';
import { spawnEnemy } from '../src/sim/enemies.ts';
import { BASE_WEAPON_IDS, clathrin, COUNTER, EnemyType, MODS, MOD_BIT, peroxisome, PROTEASOME_MARKED, proteasome, protonpump, PUMP_BURST, type ModId } from '../src/sim/data.ts';
import { chooseCard, createGame, stepWorld } from '../src/sim/index.ts';
import { hpMax, type World } from '../src/sim/world.ts';
import { weaponAt } from './helpers.ts';
import { stepsOf, type BaseWeaponId } from '../src/sim/data.ts';

const S = (id: BaseWeaponId, lv: number) => stepsOf(weaponAt(id, lv));

const idle = { x: 0, z: 0 };

function armed(id: 'proteasome' | 'protonpump' | 'peroxisome' | 'clathrin', level = 3, mods: readonly ModId[] = []): World {
  const w = createGame(31);
  chooseCard(w, 0);
  w.enemies.n = 0;
  w.weapons.length = 0;
  w.spawnAcc = -1e9;
  w.burstAcc = 1e9;
  w.player.hp = w.stats.maxHp = 1e6;
  w.weapons.push(weaponAt(id, level, mods));
  return w;
}

function pin(w: World, i: number, x: number, z: number): void {
  w.enemies.x[i] = x; w.enemies.z[i] = z; w.enemies.px[i] = x; w.enemies.pz[i] = z;
}

function hold(w: World, spots: ReadonlyArray<readonly [number, number]>, ticks: number, type: number = EnemyType.Collector): number[] {
  const ids = spots.map(([x, z]) => { spawnEnemy(w, type, x, z); return w.enemies.n - 1; });
  const hp0 = ids.map((i) => w.enemies.hp[i]!);
  for (let k = 0; k < ticks; k++) {
    w.player.invuln = 1;
    stepWorld(w, idle);
    ids.forEach((i, n) => pin(w, i, spots[n]![0], spots[n]![1]));
  }
  return ids.map((i, k) => hp0[k]! - w.enemies.hp[i]!);
}

const perHit = (lv: number): number => proteasome(S('proteasome', lv)).dmg;

describe('proteasome', () => {
  it('hits a standing enemy once for every barrel that passes it, not on every tick it overlaps', () => {
    const w = armed('proteasome');
    const [lost] = hold(w, [[2.9, 0]], 240);
    const hits = lost! / (perHit(3) * COUNTER[EnemyType.Collector]!.proteasome!);
    expect(Number.isInteger(Math.round(hits * 1000) / 1000)).toBe(true);
    // Three barrels turning at 2 rad/s for four seconds pass a point on the ring about 3.8 times.
    expect(hits).toBeGreaterThanOrEqual(3);
    expect(hits).toBeLessThanOrEqual(5);
  });

  it('does not hit anything outside the reach of its rings, however long it turns', () => {
    const w = armed('proteasome');
    const [far, near] = hold(w, [[7, 0], [0.4, 0]], 600);
    expect(far).toBe(0);
    expect(near).toBe(0);
  });

  it('hurts a marked enemy more by the marked factor, on top of the mark bonus every weapon gets', () => {
    const plain = hold(armed('proteasome'), [[2.9, 0]], 240)[0]!;
    const w = armed('proteasome');
    spawnEnemy(w, EnemyType.Collector, 2.9, 0);
    w.enemies.mark[0] = 999;
    const hp0 = w.enemies.hp[0]!;
    for (let k = 0; k < 240; k++) { w.player.invuln = 1; stepWorld(w, idle); pin(w, 0, 2.9, 0); w.enemies.mark[0] = 999; }
    expect((hp0 - w.enemies.hp[0]!) / plain).toBeCloseTo(PROTEASOME_MARKED * w.stats.markDamage, 1);
  });

  it('throws what it hits away from the walker, along the line from the walker to the enemy', () => {
    for (const [x, z] of [[2.9, 0], [0, -2.9], [-2.9, 0], [0, 2.9]] as const) {
      const w = armed('proteasome');
      spawnEnemy(w, EnemyType.Collector, x, z);
      let pushed = false;
      for (let k = 0; k < 240 && !pushed; k++) {
        w.player.invuln = 1;
        const hp = w.enemies.hp[0]!;
        stepWorld(w, idle);
        if (w.enemies.hp[0]! < hp) {
          pushed = true;
          expect(w.enemies.vx[0]! * x + w.enemies.vz[0]! * z).toBeGreaterThan(0);
        }
        pin(w, 0, x, z);
      }
      expect(pushed).toBe(true);
    }
  });

  it('stops while the walker is disarmed, and picks up where it was after', () => {
    const w = armed('proteasome');
    w.timers.disarm = 3;
    const [lost] = hold(w, [[2.9, 0]], 120);
    expect(lost).toBe(0);
    expect(w.weapons[0]!.aux).toBe(0);
    w.timers.disarm = 0;
    stepWorld(w, idle);
    expect(w.weapons[0]!.aux).toBeGreaterThan(0);
  });

  it('turns slower while suppressed and faster with a lower cooldown stat, as every weapon does', () => {
    const w = armed('proteasome');
    const base = proteasomeSpin(w, w.weapons[0]!);
    expect(base).toBeCloseTo(proteasome(S('proteasome', 3)).spin, 9);
    w.timers.suppress = 5; w.timers.suppressCd = 1.5;
    expect(proteasomeSpin(w, w.weapons[0]!)).toBeCloseTo(base / 1.5, 9);
    w.timers.suppress = 0;
    w.stats.cooldown = 0.5;
    expect(proteasomeSpin(w, w.weapons[0]!)).toBeCloseTo(base * 2, 9);
  });

  it('puts its barrels evenly on each ring and reaches further out with the area stat', () => {
    const w = armed('proteasome', 5);
    const ring = proteasomeRings(w, w.weapons[0]!)[0]!;
    expect(ring.count).toBe(proteasome(S('proteasome', 5)).count);
    const angles = Array.from({ length: ring.count }, (_, k) => barrelAngle(ring, k, 0.7));
    for (let k = 1; k < angles.length; k++) expect(angles[k]! - angles[k - 1]!).toBeCloseTo((Math.PI * 2) / ring.count, 9);
    w.stats.area = 1.5;
    expect(proteasomeRings(w, w.weapons[0]!)[0]!.radius).toBeCloseTo(ring.radius * 1.5, 9);
  });

  it('grows with its level: more barrels, further out, harder', () => {
    const lo = proteasome(S('proteasome', 1)), hi = proteasome(S('proteasome', 5));
    expect(hi.count).toBeGreaterThan(lo.count);
    expect(hi.radius).toBeGreaterThan(lo.radius);
    expect(hi.dmg).toBeGreaterThan(lo.dmg);
  });

  it('kills an invading bacterium that can reform, so it comes back, unlike one killed by the field', () => {
    const w = armed('proteasome');
    spawnEnemy(w, EnemyType.Opportunist, 2.9, 0);
    w.enemies.hp[0] = 0.01;
    for (let k = 0; k < 240 && w.reforms.n === 0; k++) { w.player.invuln = 1; stepWorld(w, idle); if (w.enemies.alive[0]) pin(w, 0, 2.9, 0); }
    expect(w.kills).toBe(1);
    expect(w.reforms.n).toBe(1);
  });
});

describe('proton pump', () => {
  it('hurts everything inside its radius on every beat and nothing outside it', () => {
    const w = armed('protonpump');
    const r = protonpump(S('protonpump', 3)).radius;
    const [a, b, c] = hold(w, [[r - 0.3, 0], [0, -(r - 1)], [r + 0.4, 0]], 30);
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(0);
    expect(c).toBe(0);
  });

  it('beats at its own interval whatever the enemies do', () => {
    const w = armed('protonpump');
    const [lost] = hold(w, [[1.5, 0]], 60);
    // One second of beats at half-second intervals: the first beat comes at once, so two or three land.
    const beats = lost! / protonpump(S('protonpump', 3)).dmg;
    expect(Math.round(beats)).toBeGreaterThanOrEqual(2);
    expect(Math.round(beats)).toBeLessThanOrEqual(3);
  });

  it('follows the walker: it hurts what stands beside the new spot, not the old one', () => {
    const w = armed('protonpump');
    w.player.x = 30; w.player.z = 0; w.player.px = 30; w.player.pz = 0;
    const [here, there] = hold(w, [[31.5, 0], [1.5, 0]], 40);
    expect(here).toBeGreaterThan(0);
    expect(there).toBe(0);
  });

  it('hurts invading bacteria more, by the counter factor', () => {
    const lost = (type: number): number => hold(armed('protonpump'), [[1.5, 0]], 1, type)[0]!;
    const ratio = lost(EnemyType.Opportunist) / lost(EnemyType.Collector);
    expect(ratio).toBeCloseTo(COUNTER[EnemyType.Opportunist]!.protonpump!, 5);
  });

  it('does not let the enemies it kills come back, being an area effect', () => {
    const w = armed('protonpump');
    spawnEnemy(w, EnemyType.Opportunist, 1.5, 0);
    w.enemies.hp[0] = 0.01;
    w.player.invuln = 1;
    stepWorld(w, idle);
    expect(w.kills).toBe(1);
    expect(w.reforms.n).toBe(0);
  });

  it('throws its burst on every fourth beat only, wider and harder than a plain beat', () => {
    const w = armed('protonpump', 3, ['protonpump.burst']);
    const reach = protonpump(S('protonpump', 3)).radius;
    const wide = reach * ((PUMP_BURST.radius + 1) / 2);
    spawnEnemy(w, EnemyType.Collector, wide, 0);
    const hits: number[] = [];
    let hp = w.enemies.hp[0]!;
    for (let k = 0; k < 260; k++) {
      w.player.invuln = 1;
      stepWorld(w, idle);
      pin(w, 0, wide, 0);
      if (w.enemies.hp[0]! < hp) { hits.push(hp - w.enemies.hp[0]!); hp = w.enemies.hp[0]!; }
    }
    // Beats at 0, 0.5, 1.0 and 1.5 s: the fourth is the first burst, the eighth (3.5 s) the second, and the enemy is out of reach of the plain ones.
    expect(hits).toHaveLength(2);
    for (const h of hits) expect(h).toBeCloseTo(protonpump(S('protonpump', 3)).dmg * PUMP_BURST.damage, 5);
    expect(w.events.filter((e) => e.t === 'ring')).toHaveLength(2);
  });

  it('stops while the walker is disarmed', () => {
    const w = armed('protonpump');
    w.timers.disarm = 5;
    expect(hold(w, [[1.5, 0]], 60)[0]).toBe(0);
  });

  it('is one of the starters a run can open with, and has every mod it is meant to', () => {
    expect(MODS.filter((m) => m.weapon === 'proteasome')).toHaveLength(6);
    expect(MODS.filter((m) => m.weapon === 'protonpump')).toHaveLength(5);
  });
});

describe('the wide mods', () => {
  it('grow the body of each barrel or shield along with the orbit, so a longer track does not just thin the coverage', () => {
    for (const [id, wide] of [['proteasome', 'proteasome.wide'], ['peroxisome', 'peroxisome.wide']] as const) {
      const plain = armed(id, 3), big = armed(id, 3, [wide]);
      expect(orbitHit(big.weapons[0]!) / orbitHit(plain.weapons[0]!)).toBeCloseTo(1.35, 9);
      const ring = (w: World) => (id === 'proteasome' ? proteasomeRings(w, w.weapons[0]!) : shieldRings(w, w.weapons[0]!))[0]!.radius;
      expect(ring(big) / ring(plain)).toBeCloseTo(1.35, 9);
    }
  });

  it('let a barrel reach an enemy that the plain one misses', () => {
    const reachable = (mods: readonly ModId[]): number => {
      const w = armed('proteasome', 3, mods);
      const radius = proteasomeRings(w, w.weapons[0]!)[0]!.radius;
      spawnEnemy(w, EnemyType.Collector, radius + 1.3, 0);
      w.enemies.hp[0] = 1e6;
      const hp0 = w.enemies.hp[0]!;
      for (let k = 0; k < 360; k++) { w.player.invuln = 1; stepWorld(w, idle); w.enemies.x[0] = radius + 1.3; w.enemies.z[0] = 0; w.enemies.px[0] = radius + 1.3; w.enemies.pz[0] = 0; }
      return hp0 - w.enemies.hp[0]!;
    };
    expect(reachable([])).toBe(0);
    expect(reachable(['proteasome.wide'])).toBeGreaterThan(0);
  });
});

describe('peroxisome shields', () => {
  const spit = (w: World, x: number, z: number): void => { spawnShot(w, x, z); };

  it('stops a droplet that crosses a shield, and spares the walker', () => {
    const w = armed('peroxisome');
    w.player.hp = 100;
    spit(w, 10, 0);
    for (let k = 0; k < 120 && w.shots.n > 0; k++) { w.player.invuln = 0; stepWorld(w, idle); w.player.invuln = 0; }
    expect(w.shots.n).toBe(0);
    expect(w.player.hp).toBe(100);
    expect(w.hurtBy.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('lets the same droplet through when no shield is on its path, and through when there are no shields at all', () => {
    const gap = armed('peroxisome');
    gap.player.hp = 100;
    gap.weapons[0]!.aux = -Math.PI / 3;
    spit(gap, 10, 0);
    for (let k = 0; k < 120 && gap.shots.n > 0; k++) { gap.player.invuln = 0; stepWorld(gap, idle); }
    expect(gap.player.hp).toBeLessThan(100);
    const none = armed('proteasome');
    none.player.hp = 100;
    spit(none, 10, 0);
    for (let k = 0; k < 120 && none.shots.n > 0; k++) { none.player.invuln = 0; stepWorld(none, idle); }
    expect(none.player.hp).toBeLessThan(100);
  });

  it('stops blocking while the walker is disarmed', () => {
    const w = armed('peroxisome');
    w.player.hp = 100;
    w.timers.disarm = 5;
    spit(w, 10, 0);
    for (let k = 0; k < 120 && w.shots.n > 0; k++) { w.player.invuln = 0; stepWorld(w, idle); }
    expect(w.player.hp).toBeLessThan(100);
  });

  it('turns the opposite way from the barrels, and grows with its level', () => {
    const w = armed('peroxisome', 3);
    const wp = w.weapons[0]!;
    expect(shieldRings(w, wp)[0]!.dir).toBe(-1);
    expect(proteasomeRings(w, { level: 3, mods: 0 })[0]!.dir).toBe(1);
    expect(shieldSpin(w, wp)).toBeCloseTo(peroxisome(S('peroxisome', 3)).spin, 9);
    expect(peroxisome(S('peroxisome', 5)).count).toBeGreaterThan(peroxisome(S('peroxisome', 1)).count);
    expect(peroxisome(S('peroxisome', 5)).dmg).toBeGreaterThan(peroxisome(S('peroxisome', 1)).dmg);
  });

  it('restores ATP for each droplet it stops with the catalase mod, never past what a loan leaves open', () => {
    const run = (mods: readonly ModId[], loan: boolean): number[] => {
      const w = armed('peroxisome', 3, mods);
      w.stats.maxHp = 100;
      w.player.hp = loan ? 60 : 50;
      if (loan) w.loan = { id: 'coffee', size: 0, held: 30, amp: 1, left: 1e6, clock: 0, every: 0, extended: false };
      const hp0 = w.player.hp;
      for (let k = 0; k < 40; k++) { spit(w, 10 * Math.cos(k), 10 * Math.sin(k)); for (let t = 0; t < 30; t++) { w.player.invuln = 1; stepWorld(w, idle); } }
      return [w.player.hp - hp0, hpMax(w) - w.player.hp];
    };
    const plain = run([], false);
    const heal = run(['peroxisome.catalase'], false);
    expect(plain[0]).toBe(0);
    expect(heal[0]).toBeGreaterThan(3);
    const loaned = run(['peroxisome.catalase'], true);
    expect(loaned[1]).toBeGreaterThanOrEqual(-1e-9);
    expect(loaned[0]).toBeGreaterThan(0);
  });

  it('grazes and throws what it touches, once per pass', () => {
    const w = armed('peroxisome');
    const [lost] = hold(w, [[2.5, 0]], 240);
    const hits = lost! / peroxisome(S('peroxisome', 3)).dmg;
    expect(hits).toBeGreaterThanOrEqual(3);
    expect(hits).toBeLessThanOrEqual(7);
    expect(MODS.filter((m) => m.weapon === 'peroxisome')).toHaveLength(6);
  });
});

describe('the clathrin cage', () => {
  /** Holds an enemy where the weapon will pass and reads the push of the first touch. */
  const push = (w: World, spot: readonly [number, number]): number => {
    spawnEnemy(w, EnemyType.Collector, spot[0], spot[1]);
    const i = w.enemies.n - 1, hp0 = w.enemies.hp[i]!;
    for (let k = 0; k < 600 && w.enemies.hp[i]! >= hp0; k++) {
      w.player.invuln = 1;
      stepWorld(w, idle);
      if (w.enemies.hp[i]! >= hp0) pin(w, i, spot[0], spot[1]);
    }
    return Math.hypot(w.enemies.vx[i]!, w.enemies.vz[i]!);
  };

  it('is one of the starters a run can open with, and has its own five mods', () => {
    expect(BASE_WEAPON_IDS).toContain('clathrin');
    expect(MODS.filter((m) => m.weapon === 'clathrin').map((m) => m.id).sort()).toEqual(['clathrin.coat', 'clathrin.heavy', 'clathrin.swarm', 'clathrin.swift', 'clathrin.wide']);
  });

  it('throws what it touches much further than the barrels or the shields, and hurts it less', () => {
    const cage = push(armed('clathrin'), [clathrin(S('clathrin', 3)).radius, 0]);
    const barrel = push(armed('proteasome'), [proteasome(S('proteasome', 3)).radius, 0]);
    const shield = push(armed('peroxisome'), [peroxisome(S('peroxisome', 3)).radius, 0]);
    expect(cage).toBeGreaterThan(barrel * 1.8);
    expect(cage).toBeGreaterThan(shield * 2.5);
    expect(clathrin(S('clathrin', 3)).dmg).toBeLessThan(proteasome(S('proteasome', 3)).dmg);
  });

  it('keeps wide of the walker, further out than the barrels', () => {
    for (const lv of [1, 3, 5]) expect(clathrin(S('clathrin', lv)).radius).toBeGreaterThan(proteasome(S('proteasome', lv)).radius + 0.5);
  });

  it('does not stop droplets', () => {
    const w = armed('clathrin');
    w.player.hp = 100;
    spawnShot(w, 10, 0);
    for (let k = 0; k < 120 && w.shots.n > 0; k++) { w.player.invuln = 0; stepWorld(w, idle); }
    expect(w.player.hp).toBeLessThan(100);
  });

  it('adds triskelions and damage with its level', () => {
    expect(clathrin(S('clathrin', 5)).count).toBeGreaterThan(clathrin(S('clathrin', 1)).count);
    expect(clathrin(S('clathrin', 5)).dmg).toBeGreaterThan(clathrin(S('clathrin', 1)).dmg);
  });
});
