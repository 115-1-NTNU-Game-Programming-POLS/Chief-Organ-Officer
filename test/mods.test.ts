import { describe, expect, it } from 'vitest';
import { applyCard, drawCards } from '../src/sim/progression.ts';
import { spawnEnemy } from '../src/sim/enemies.ts';
import { ENEMY_DAMP } from '../src/sim/config.ts';
import { clathrinRings, clathrinSpin, proteasomeRings, proteasomeSpin, shieldRings, shieldSpin } from '../src/sim/orbit.ts';
import { spawnShot } from '../src/sim/shots.ts';
import {
  BASE_WEAPON_IDS, EnemyType, hasMod, MAX_MODS_PER_WEAPON, MOD_BIT, MOD_MIN_LEVEL, modCount, MODS, type BaseWeaponId, type ModId,
} from '../src/sim/data.ts';
import { chooseCard, createGame, stepWorld } from '../src/sim/index.ts';
import type { World } from '../src/sim/world.ts';
import { weaponAt } from './helpers.ts';

const idle = { x: 0, z: 0 };

function armed(id: BaseWeaponId, mods: readonly ModId[], level: number): World {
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

function put(w: World, x: number, z: number, type: number = EnemyType.Collector): number {
  spawnEnemy(w, type, x, z);
  return w.enemies.n - 1;
}

const polar = (r: number, deg: number): [number, number] => [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180)];

function tick(w: World, n = 1): void {
  for (let k = 0; k < n; k++) { w.player.invuln = 1; stepWorld(w, idle); }
}

const count = (w: World, t: string) => w.events.filter((e) => e.t === t).length;

/** Runs the fight with the given enemies pinned in place, so a ring or a field has something to hit that does not walk away. */
function pinned(w: World, spots: ReadonlyArray<readonly [number, number]>, ticks: number, type: number = EnemyType.Collector): { hit: number[]; ids: number[] } {
  const ids = spots.map(([x, z]) => { spawnEnemy(w, type, x, z); return w.enemies.n - 1; });
  const hp0 = ids.map((i) => w.enemies.hp[i]!);
  for (let k = 0; k < ticks; k++) {
    tick(w);
    ids.forEach((i, n) => { w.enemies.x[i] = spots[n]![0]; w.enemies.z[i] = spots[n]![1]; w.enemies.px[i] = spots[n]![0]; w.enemies.pz[i] = spots[n]![1]; });
  }
  return { hit: ids.map((i, k) => hp0[k]! - w.enemies.hp[i]!), ids };
}

/** Holds one enemy where the ring will pass and reads how hard and for how long the first touch throws and slows it. */
function strike(w: World, spot: readonly [number, number]): { push: number; slow: number } {
  spawnEnemy(w, EnemyType.Collector, spot[0], spot[1]);
  const i = w.enemies.n - 1, hp0 = w.enemies.hp[i]!;
  for (let k = 0; k < 600 && w.enemies.hp[i]! >= hp0; k++) {
    tick(w);
    if (w.enemies.hp[i]! >= hp0) { w.enemies.x[i] = spot[0]; w.enemies.z[i] = spot[1]; w.enemies.px[i] = spot[0]; w.enemies.pz[i] = spot[1]; }
  }
  return { push: Math.hypot(w.enemies.vx[i]!, w.enemies.vz[i]!), slow: w.enemies.slow[i]! };
}

type Probe = Record<string, number>;

function probe(id: BaseWeaponId, mods: readonly ModId[]): Probe {
  switch (id) {
    case 'macrophage': {
      const w = armed(id, mods, 3);
      const spots = [polar(1.5, 0), polar(4.4, 0), polar(2, 180), polar(3.4, 0)];
      const ids = spots.map(([x, z]) => put(w, x!, z!));
      const hp0 = ids.map((i) => w.enemies.hp[i]!);
      tick(w);
      const hit = ids.map((i, k) => hp0[k]! - w.enemies.hp[i]!);
      return { near: hit[0]!, far: hit[1]!, behind: hit[2]!, mid: hit[3]!, swings: count(w, 'swing'), cd: w.weapons[0]!.cd, push: w.enemies.vx[ids[0]!]!, slow: w.enemies.slow[ids[0]!]! };
    }
    case 'complement': {
      const w = armed(id, mods, 3);
      const spots = [polar(4, 0), polar(11, 0), polar(5, 30), polar(5, 38)];
      const ids = spots.map(([x, z]) => put(w, x!, z!));
      const hp0 = ids.map((i) => w.enemies.hp[i]!);
      tick(w);
      const hit = ids.map((i, k) => hp0[k]! - w.enemies.hp[i]!);
      return { near: hit[0]!, far: hit[1]!, side30: hit[2]!, side38: hit[3]!, mark: w.enemies.mark[ids[0]!]!, beams: count(w, 'beam'), cd: w.weapons[0]!.cd };
    }
    case 'inflammation': {
      const w = armed(id, mods, 3);
      const spots = [polar(3, 0), polar(6.2, 90), polar(7.2, 180)];
      const ids = spots.map(([x, z]) => put(w, x!, z!));
      const hp0 = ids.map((i) => w.enemies.hp[i]!);
      tick(w);
      const hit = ids.map((i, k) => hp0[k]! - w.enemies.hp[i]!);
      return { inner: hit[0]!, mid: hit[1]!, outer: hit[2]!, slow: w.enemies.slow[ids[0]!]!, rings: count(w, 'ring'), cd: w.weapons[0]!.cd };
    }
    case 'nets': {
      const w = armed(id, mods, 3);
      for (const [x, z] of [polar(5, 0), polar(5.3, 12), polar(4.7, -10), polar(6, 180), polar(6.3, 190), polar(5.8, 170)]) put(w, x!, z!);
      tick(w);
      const z = w.zones;
      return { zones: z.n, kind: z.kind[0]!, radius: z.r[0]!, life: z.life[0]!, cd: w.weapons[0]!.cd };
    }
    case 'antibody': {
      const w = armed(id, mods, 1);
      put(w, 4, 0);
      const b = put(w, 4, 1.2);
      put(w, -6, 0);
      const hp0 = w.enemies.hp[b]!;
      tick(w);
      const pr = w.projectiles;
      const out = { shots: pr.n, pierce: pr.pierce[0]!, dmg: pr.dmg[0]!, speed: Math.hypot(pr.vx[0]!, pr.vz[0]!), kind: pr.kind[0]!, cd: w.weapons[0]!.cd };
      tick(w, 45);
      return { ...out, splash: hp0 - w.enemies.hp[b]! };
    }
    case 'proteasome': {
      const w = armed(id, mods, 3);
      const wp = w.weapons[0]!;
      const rings = proteasomeRings(w, wp);
      const { hit } = pinned(w, [polar(2.9, 0), polar(4.6, 100), polar(4.65, 200)], 240);
      const touch = strike(armed(id, mods, 3), polar(2.9, 0));
      return { inner: hit[0]!, mid: hit[1]!, outer: hit[2]!, rings: rings.length, barrels: rings.reduce((n, r) => n + r.count, 0), spin: proteasomeSpin(w, wp), ...touch };
    }
    case 'peroxisome': {
      const w = armed(id, mods, 3);
      const wp = w.weapons[0]!;
      const rings = shieldRings(w, wp);
      const { hit } = pinned(w, [polar(2.3, 0), polar(4.0, 100)], 240);
      const t = armed(id, mods, 3);
      t.stats.maxHp = 100; t.player.hp = 50;
      let blocked = 0;
      for (let k = 0; k < 600; k++) {
        if (k % 20 === 0) spawnShot(t, 10 * Math.cos(k), 10 * Math.sin(k));
        tick(t);
        blocked += count(t, 'hit');
        t.events.length = 0;
      }
      const touch = strike(armed(id, mods, 3), polar(2.3, 0));
      return { inner: hit[0]!, mid: hit[1]!, orbs: rings.reduce((n, r) => n + r.count, 0), spin: shieldSpin(w, wp), blocked, healed: t.player.hp - 50, ...touch };
    }
    case 'clathrin': {
      const w = armed(id, mods, 3);
      const wp = w.weapons[0]!;
      const rings = clathrinRings(w, wp);
      const { hit } = pinned(w, [polar(3.7, 0), polar(6.4, 100)], 480);
      const touch = strike(armed(id, mods, 3), polar(3.7, 0));
      return { inner: hit[0]!, mid: hit[1]!, rings: rings.length, arms: rings.reduce((n, r) => n + r.count, 0), spin: clathrinSpin(w, wp), ...touch };
    }
    case 'protonpump': {
      const w = armed(id, mods, 3);
      const wp = w.weapons[0]!;
      const first = pinned(w, [polar(2, 0)], 1);
      const slow = w.enemies.slow[first.ids[0]!]!;
      const cd = wp.cd;
      const fight = armed(id, mods, 3);
      const { hit } = pinned(fight, [polar(2, 0), polar(4.4, 90), polar(5.8, 180)], 150);
      return { inner: hit[0]!, mid: hit[1]!, outer: hit[2]!, slow, cd };
    }
    case 'tetherin': {
      const w = armed(id, mods, 3);
      for (const a of [0, 60, 120, 180, 240, 300]) put(w, ...polar(5, a), EnemyType.Colony);
      tick(w);
      const first = { zones: w.zones.n, radius: w.zones.r[0]!, life: w.zones.life[0]!, cd: w.weapons[0]!.cd };
      const f = armed(id, mods, 3);
      const t = put(f, 8, 0, EnemyType.Colony);
      const hp0 = f.enemies.hp[t]!;
      let held = 0;
      for (let k = 0; k < 90; k++) { tick(f); if (f.enemies.pin[t]! > 0) held++; }
      return { ...first, dmg: hp0 - f.enemies.hp[t]!, held };
    }
    case 'gbp': {
      const w = armed(id, mods, 3);
      w.enemies.hp[put(w, 4, 0)] = 100;
      const b = put(w, 4, 1.2);
      w.enemies.hp[b] = 30;
      for (const [x, z] of [[-6, 0], [-6, 2], [-6, -2], [-3, 6]]) put(w, x!, z!);
      const hp0 = w.enemies.hp[b]!;
      tick(w);
      const pr = w.projectiles;
      const out = { shots: pr.n, pierce: pr.pierce[0]!, dmg: pr.dmg[0]!, kind: pr.kind[0]!, cd: w.weapons[0]!.cd };
      tick(w, 45);
      return { ...out, splash: hp0 - w.enemies.hp[b]! };
    }
  }
}

const base: Record<BaseWeaponId, Probe> = Object.fromEntries(BASE_WEAPON_IDS.map((id) => [id, probe(id, [])])) as Record<BaseWeaponId, Probe>;

/** What each mod must change, read against the same fight without it. */
const EXPECT: Record<ModId, (m: Probe, b: Probe) => boolean> = {
  'macrophage.acid': (m, b) => m.near > b.near * 1.3,
  'macrophage.reach': (m, b) => m.far > 0 && b.far === 0,
  'macrophage.ring': (m, b) => m.behind > 0 && b.behind === 0 && b.mid > 0 && m.mid === 0 && m.near >= b.near && m.push > b.push * 1.4,
  'macrophage.twin': (m, b) => m.behind > 0 && b.behind === 0 && m.swings === 2 && m.near >= b.near,
  'macrophage.rapid': (m, b) => m.cd < b.cd * 0.8,
  'complement.fan': (m, b) => m.beams === 3 && b.beams === 1 && m.side38 > 0 && b.side38 === 0,
  'complement.long': (m, b) => m.far > 0 && b.far === 0,
  'complement.wide': (m, b) => m.side30 > 0 && b.side30 === 0 && m.beams === 1,
  'complement.deep': (m, b) => m.mark > b.mark * 1.5 && m.near > b.near,
  'complement.rapid': (m, b) => m.cd < b.cd * 0.8,
  'inflammation.echo': (m, b) => m.rings === 2 && b.rings === 1 && m.outer > 0 && b.outer === 0,
  'inflammation.broad': (m, b) => m.mid > 0 && b.mid === 0,
  'inflammation.surge': (m, b) => m.inner > b.inner * 1.3,
  'inflammation.lull': (m, b) => m.slow > 1 && b.slow === 0,
  'inflammation.rapid': (m, b) => m.cd < b.cd * 0.8,
  'nets.twin': (m, b) => m.zones === 2 && b.zones === 1,
  'nets.big': (m, b) => m.radius > b.radius * 1.3,
  'nets.lasting': (m, b) => m.life > b.life * 1.4,
  'nets.digest': (m, b) => m.kind === 3 && b.kind === 0,
  'nets.rapid': (m, b) => m.cd < b.cd * 0.8,
  'antibody.volley': (m, b) => m.shots === b.shots + 2,
  'antibody.pierce': (m, b) => m.pierce === b.pierce + 2,
  'antibody.heavy': (m, b) => m.dmg > b.dmg * 1.4,
  'antibody.swift': (m, b) => m.speed > b.speed * 1.2 && m.cd < b.cd * 0.8,
  'antibody.burst': (m, b) => m.kind === 2 && m.splash > b.splash,
  'macrophage.shove': (m, b) => m.push > b.push * 2 && m.slow > 0.5 && b.slow === 0,
  'proteasome.heavy': (m, b) => m.inner > b.inner * 1.3,
  'proteasome.wide': (m, b) => m.mid > 0 && b.mid === 0,
  'proteasome.swarm': (m, b) => m.barrels === b.barrels + 2 && m.inner > b.inner,
  'proteasome.swift': (m, b) => m.spin > b.spin * 1.3 && m.inner > b.inner,
  'proteasome.counter': (m, b) => m.rings === 2 && b.rings === 1 && m.outer > 0 && b.outer === 0,
  'proteasome.recoil': (m, b) => m.push > b.push * 1.8 && m.slow > 0.5 && b.slow === 0,
  'peroxisome.heavy': (m, b) => m.inner > b.inner * 1.3,
  'peroxisome.wide': (m, b) => m.mid > 0 && b.mid === 0,
  'peroxisome.swarm': (m, b) => m.orbs === b.orbs + 2 && m.blocked > b.blocked,
  'peroxisome.swift': (m, b) => m.spin > b.spin * 1.3 && m.inner > b.inner,
  'peroxisome.catalase': (m, b) => m.healed > 0 && b.healed === 0,
  'peroxisome.bash': (m, b) => m.push > b.push * 1.8 && m.slow > 0.5 && b.slow === 0,
  'clathrin.heavy': (m, b) => m.inner > b.inner * 1.3,
  'clathrin.wide': (m, b) => m.mid > 0 && b.mid === 0,
  'clathrin.swarm': (m, b) => m.arms === b.arms + 2 && m.inner > b.inner,
  'clathrin.swift': (m, b) => m.spin > b.spin * 1.3 && m.inner > b.inner,
  'clathrin.coat': (m, b) => m.slow > 1 && b.slow === 0,
  'protonpump.strong': (m, b) => m.inner > b.inner * 1.3,
  'protonpump.wide': (m, b) => m.mid > 0 && b.mid === 0,
  'protonpump.rapid': (m, b) => m.cd < b.cd * 0.8 && m.inner > b.inner,
  'protonpump.sticky': (m, b) => m.slow > 0.3 && b.slow === 0,
  'protonpump.burst': (m, b) => m.outer > 0 && b.outer === 0,
  'tetherin.heavy': (m, b) => m.dmg > b.dmg * 1.4,
  'tetherin.wide': (m, b) => m.radius > b.radius * 1.3,
  'tetherin.twin': (m, b) => m.zones === b.zones + 2,
  'tetherin.rapid': (m, b) => m.cd < b.cd * 0.8,
  'tetherin.long': (m, b) => m.life > b.life * 1.4,
  'gbp.heavy': (m, b) => m.dmg > b.dmg * 1.4,
  'gbp.volley': (m, b) => m.shots === b.shots + 2,
  'gbp.swift': (m, b) => m.cd < b.cd * 0.8,
  'gbp.rupture': (m, b) => m.kind === 4 && b.kind === 3 && m.splash > b.splash,
  'gbp.pierce': (m, b) => m.pierce === b.pierce + 2,
};

describe('weapon mods', () => {
  it('has a distinct bit for every mod of a weapon and an expectation for every mod', () => {
    for (const id of BASE_WEAPON_IDS) {
      const own = MODS.filter((m) => m.weapon === id);
      expect(new Set(own.map((m) => MOD_BIT[m.id])).size).toBe(own.length);
    }
    expect(Object.keys(EXPECT).sort()).toEqual(MODS.map((m) => m.id).sort());
  });

  for (const def of MODS) {
    it(`${def.id} changes the fight the way it says`, () => {
      const m = probe(def.weapon, [def.id]);
      expect(EXPECT[def.id](m, base[def.weapon])).toBe(true);
    });
  }

  it('leaves the baseline fights doing something, so the comparisons mean anything', () => {
    expect(base.macrophage.near).toBeGreaterThan(0);
    expect(base.complement.near).toBeGreaterThan(0);
    expect(base.inflammation.inner).toBeGreaterThan(0);
    expect(base.nets.zones).toBe(1);
    expect(base.antibody.shots).toBe(1);
    expect(base.proteasome.inner).toBeGreaterThan(0);
    expect(base.proteasome.rings).toBe(1);
    expect(base.protonpump.inner).toBeGreaterThan(0);
    expect(base.protonpump.mid).toBe(0);
    expect(base.peroxisome.inner).toBeGreaterThan(0);
    expect(base.peroxisome.mid).toBe(0);
    expect(base.peroxisome.blocked).toBeGreaterThan(5);
    expect(base.peroxisome.healed).toBe(0);
    expect(base.clathrin.inner).toBeGreaterThan(0);
    expect(base.clathrin.mid).toBe(0);
    expect(base.clathrin.rings).toBe(1);
    expect(base.clathrin.push).toBeGreaterThan(base.proteasome.push);
    expect(base.tetherin.zones).toBe(2);
    expect(base.tetherin.held).toBeGreaterThan(60);
    expect(base.tetherin.dmg).toBeGreaterThan(0);
    expect(base.gbp.shots).toBe(2);
    expect(base.gbp.dmg).toBeGreaterThan(base.antibody.dmg);
  });

  it('applies a mod card to the weapon and gives it the mod skin', () => {
    const w = armed('macrophage', [], 2);
    applyCard(w, { kind: 'mod', id: 'macrophage.ring' });
    const wp = w.weapons[0]!;
    expect(hasMod(wp, 'macrophage.ring')).toBe(true);
    expect(hasMod(wp, 'macrophage.acid')).toBe(false);
    expect(wp.skin).toBe(MODS.find((m) => m.id === 'macrophage.ring')!.skin);
    expect(modCount(wp)).toBe(1);
  });

  it('offers mods only for weapons at the minimum level, never more than the cap, and never ones already taken', () => {
    const seen = new Set<string>();
    const low = armed('macrophage', [], MOD_MIN_LEVEL - 1);
    for (let k = 0; k < 60; k++) for (const c of drawCards(low)) if (c.kind === 'mod') seen.add(c.id);
    expect(seen.size).toBe(0);

    const mid = armed('macrophage', ['macrophage.acid'], MOD_MIN_LEVEL);
    for (let k = 0; k < 120; k++) for (const c of drawCards(mid)) if (c.kind === 'mod') seen.add(c.id);
    expect(seen.size).toBeGreaterThan(1);
    expect(seen.has('macrophage.acid')).toBe(false);
    for (const id of seen) expect(MODS.find((m) => m.id === id)!.weapon).toBe('macrophage');

    const full = armed('macrophage', ['macrophage.acid', 'macrophage.reach', 'macrophage.rapid'], 5);
    expect(modCount(full.weapons[0]!)).toBe(MAX_MODS_PER_WEAPON);
    for (let k = 0; k < 60; k++) for (const c of drawCards(full)) expect(c.kind).not.toBe('mod');
  });

  it('never offers a mod that another mod on the same weapon would make useless, in either order', () => {
    for (const [have, other] of [['macrophage.ring', 'macrophage.twin'], ['macrophage.twin', 'macrophage.ring']] as const) {
      const w = armed('macrophage', [have], MOD_MIN_LEVEL);
      const seen = new Set<string>();
      for (let k = 0; k < 200; k++) for (const c of drawCards(w)) if (c.kind === 'mod') seen.add(c.id);
      expect(seen.size).toBeGreaterThan(2);
      expect(seen.has(other)).toBe(false);
    }
  });

  it('never offers mods for strong weapons', () => {
    const w = armed('macrophage', [], 3);
    w.weapons.length = 0;
    w.weapons.push({ id: 'cytokine', level: 3, cd: 0, aux: 0, mods: 0, skin: 0 });
    for (let k = 0; k < 60; k++) for (const c of drawCards(w)) expect(c.kind).not.toBe('mod');
  });

  it('cancels out when removed again: the same fight without the bit equals the baseline', () => {
    for (const def of MODS) {
      const wp = { id: def.weapon, level: 3, cd: 0, aux: 0, mods: MOD_BIT[def.id], skin: 0 };
      wp.mods &= ~MOD_BIT[def.id];
      expect(hasMod(wp, def.id)).toBe(false);
    }
    expect(probe('nets', [])).toEqual(base.nets);
  });
});
