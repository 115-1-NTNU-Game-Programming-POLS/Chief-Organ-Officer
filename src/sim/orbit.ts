import { hasMod, PROTEASOME_OUTER, peroxisome, proteasome, type WeaponId } from './data.ts';
import type { WeaponState, World } from './world.ts';

const TAU = Math.PI * 2;

/** One ring of barrels around the walker. `speed` scales the turn rate of the weapon, `dir` is the sense of the turn. */
export interface OrbitRing {
  count: number;
  radius: number;
  dir: 1 | -1;
  speed: number;
}

/** The sim hits with these rings and the renderer draws them, so both read the same numbers. */
export function proteasomeRings(w: World, wp: Pick<WeaponState, 'level' | 'mods'>): OrbitRing[] {
  const s = proteasome(wp.level);
  const count = s.count + (hasMod(wp, 'proteasome.swarm') ? 2 : 0);
  const radius = s.radius * w.stats.area * (hasMod(wp, 'proteasome.wide') ? 1.35 : 1);
  const rings: OrbitRing[] = [{ count, radius, dir: 1, speed: 1 }];
  if (hasMod(wp, 'proteasome.counter')) {
    rings.push({ count: Math.max(2, count - 1), radius: radius * PROTEASOME_OUTER.radius, dir: -1, speed: PROTEASOME_OUTER.spin });
  }
  return rings;
}

/** The shields turn the other way from the barrels, so a build with both does not stack them on the same track. */
export function shieldRings(w: World, wp: Pick<WeaponState, 'level' | 'mods'>): OrbitRing[] {
  const s = peroxisome(wp.level);
  const count = s.count + (hasMod(wp, 'peroxisome.swarm') ? 2 : 0);
  const radius = s.radius * w.stats.area * (hasMod(wp, 'peroxisome.wide') ? 1.35 : 1);
  return [{ count, radius, dir: -1, speed: 1 }];
}

/** Reach of one barrel or shield; the wide mods grow the body along with the orbit, since a larger track alone only thins the coverage. */
export function orbitHit(wp: Pick<WeaponState, 'id' | 'level' | 'mods'>): number {
  if (wp.id === 'peroxisome') return peroxisome(wp.level).hit * (hasMod(wp, 'peroxisome.wide') ? 1.35 : 1);
  return proteasome(wp.level).hit * (hasMod(wp, 'proteasome.wide') ? 1.35 : 1);
}

export const orbitRings = (w: World, wp: Pick<WeaponState, 'id' | 'level' | 'mods'>): OrbitRing[] => (wp.id === 'peroxisome' ? shieldRings(w, wp) : proteasomeRings(w, wp));

/** Radians per second of the inner ring. A weapon is slowed by suppression and quickened by a lower cooldown stat like any other. */
export function proteasomeSpin(w: World, wp: Pick<WeaponState, 'level' | 'mods'>): number {
  const slow = (w.timers.suppress > 0 ? w.timers.suppressCd : 1) * w.stats.cooldown;
  return (proteasome(wp.level).spin * (hasMod(wp, 'proteasome.swift') ? 1.4 : 1)) / slow;
}

/** Angle of barrel k of a ring when the weapon's turn counter reads `phase`. */
export function barrelAngle(ring: OrbitRing, k: number, phase: number): number {
  return ring.dir * ring.speed * phase + (k / ring.count) * TAU;
}

export function shieldSpin(w: World, wp: Pick<WeaponState, 'level' | 'mods'>): number {
  const slow = (w.timers.suppress > 0 ? w.timers.suppressCd : 1) * w.stats.cooldown;
  return (peroxisome(wp.level).spin * (hasMod(wp, 'peroxisome.swift') ? 1.4 : 1)) / slow;
}

export const orbitSpin = (w: World, wp: Pick<WeaponState, 'id' | 'level' | 'mods'>): number => (wp.id === 'peroxisome' ? shieldSpin(w, wp) : proteasomeSpin(w, wp));

/** Whether a weapon id is one that orbits; its `aux` field is the turn counter, in radians. */
export const isOrbit = (id: WeaponId): boolean => id === 'proteasome' || id === 'peroxisome';
