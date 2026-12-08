import { hasMod, PROTEASOME_OUTER, proteasome, type WeaponId } from './data.ts';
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

/** Radians per second of the inner ring. A weapon is slowed by suppression and quickened by a lower cooldown stat like any other. */
export function proteasomeSpin(w: World, wp: Pick<WeaponState, 'level' | 'mods'>): number {
  const slow = (w.timers.suppress > 0 ? w.timers.suppressCd : 1) * w.stats.cooldown;
  return (proteasome(wp.level).spin * (hasMod(wp, 'proteasome.swift') ? 1.4 : 1)) / slow;
}

/** Angle of barrel k of a ring when the weapon's turn counter reads `phase`. */
export function barrelAngle(ring: OrbitRing, k: number, phase: number): number {
  return ring.dir * ring.speed * phase + (k / ring.count) * TAU;
}

/** Whether a weapon id is the one that orbits; its `aux` field is the turn counter, in radians. */
export const isOrbit = (id: WeaponId): boolean => id === 'proteasome';
