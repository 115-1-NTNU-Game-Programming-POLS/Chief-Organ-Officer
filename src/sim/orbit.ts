import { clathrin, hasMod, ORBIT_SHOVE, PROTEASOME_OUTER, peroxisome, proteasome, stepsOf, type ModId, type ProteasomeStats, type Steps, type WeaponId } from './data.ts';
import type { WeaponState, World } from './world.ts';

const TAU = Math.PI * 2;

/** One ring of barrels around the walker. `speed` scales the turn rate of the weapon, `dir` is the sense of the turn. */
export interface OrbitRing {
  count: number;
  radius: number;
  dir: 1 | -1;
  speed: number;
}

export type OrbitId = 'proteasome' | 'peroxisome' | 'clathrin';
type Held = Pick<WeaponState, 'id' | 'level' | 'steps' | 'mods'>;
type Levelled = Pick<WeaponState, 'level' | 'steps' | 'mods'>;

interface OrbitDef {
  stats: (st: Steps) => ProteasomeStats;
  /** Sense of the turn; the shields and the cage turn the other way from the barrels, so a build with several does not stack them on one track. */
  dir: 1 | -1;
  heavy: { mod: ModId; mul: number };
  wide: ModId;
  swarm: ModId;
  swift: ModId;
  /** Mod that throws what the weapon touches far further and slows it; the cage does that by itself. */
  recoil: ModId | null;
}

const ORBITS: Record<OrbitId, OrbitDef> = {
  proteasome: { stats: proteasome, dir: 1, heavy: { mod: 'proteasome.heavy', mul: 1.5 }, wide: 'proteasome.wide', swarm: 'proteasome.swarm', swift: 'proteasome.swift', recoil: 'proteasome.recoil' },
  peroxisome: { stats: peroxisome, dir: -1, heavy: { mod: 'peroxisome.heavy', mul: 1.6 }, wide: 'peroxisome.wide', swarm: 'peroxisome.swarm', swift: 'peroxisome.swift', recoil: 'peroxisome.bash' },
  clathrin: { stats: clathrin, dir: 1, heavy: { mod: 'clathrin.heavy', mul: 1.5 }, wide: 'clathrin.wide', swarm: 'clathrin.swarm', swift: 'clathrin.swift', recoil: null },
};

/** Whether a weapon id is one that orbits; its `aux` field is the turn counter, in radians. */
export const isOrbit = (id: WeaponId): id is OrbitId => id === 'proteasome' || id === 'peroxisome' || id === 'clathrin';

const WIDE = 1.35;

function ringsOf(id: OrbitId, w: World, wp: Levelled): OrbitRing[] {
  const d = ORBITS[id], s = d.stats(stepsOf(wp));
  const count = s.count + (hasMod(wp, d.swarm) ? 2 : 0);
  const radius = s.radius * w.stats.area * (hasMod(wp, d.wide) ? WIDE : 1);
  return [{ count, radius, dir: d.dir, speed: 1 }];
}

/** The sim hits with these rings and the renderer draws them, so both read the same numbers. */
export function proteasomeRings(w: World, wp: Levelled): OrbitRing[] {
  const rings = ringsOf('proteasome', w, wp);
  if (hasMod(wp, 'proteasome.counter')) {
    const inner = rings[0]!;
    rings.push({ count: Math.max(2, inner.count - 1), radius: inner.radius * PROTEASOME_OUTER.radius, dir: -1, speed: PROTEASOME_OUTER.spin });
  }
  return rings;
}

export const shieldRings = (w: World, wp: Levelled): OrbitRing[] => ringsOf('peroxisome', w, wp);
export const clathrinRings = (w: World, wp: Levelled): OrbitRing[] => ringsOf('clathrin', w, wp);

export const orbitRings = (w: World, wp: Held): OrbitRing[] => (wp.id === 'proteasome' ? proteasomeRings(w, wp) : ringsOf(wp.id as OrbitId, w, wp));

/** Reach of one barrel, shield or triskelion; the wide mods grow the body along with the orbit, since a larger track alone only thins the coverage. */
export function orbitHit(wp: Held): number {
  const d = ORBITS[wp.id as OrbitId];
  return d.stats(stepsOf(wp)).hit * (hasMod(wp, d.wide) ? WIDE : 1);
}

/** Reach of one barrel, shield or triskelion before any mod. */
export const orbitBaseHit = (wp: Held): number => ORBITS[wp.id as OrbitId].stats(stepsOf(wp)).hit;

/** Damage of one touch, before the captain's damage bonuses. */
export function orbitDamage(wp: Held): number {
  const d = ORBITS[wp.id as OrbitId];
  return d.stats(stepsOf(wp)).dmg * (hasMod(wp, d.heavy.mod) ? d.heavy.mul : 1);
}

/** The push of one touch, in the units `damageEnemy` takes. */
export function orbitKnock(wp: Held): number {
  const d = ORBITS[wp.id as OrbitId];
  return d.stats(stepsOf(wp)).knock * (d.recoil && hasMod(wp, d.recoil) ? ORBIT_SHOVE.knock : 1);
}

/** Whether the weapon's touch also leaves the enemy slowed: the recoil mods and the cage's coat mod. */
export function orbitSlows(wp: Held): boolean {
  const d = ORBITS[wp.id as OrbitId];
  return (d.recoil !== null && hasMod(wp, d.recoil)) || hasMod(wp, 'clathrin.coat');
}

/** Radians per second of the inner ring. A weapon is slowed by suppression and quickened by a lower cooldown stat like any other. */
export function orbitSpin(w: World, wp: Held): number {
  const d = ORBITS[wp.id as OrbitId];
  const slow = (w.timers.suppress > 0 ? w.timers.suppressCd : 1) * w.stats.cooldown;
  return (d.stats(stepsOf(wp)).spin * (hasMod(wp, d.swift) ? 1.4 : 1)) / slow;
}

export const proteasomeSpin = (w: World, wp: Levelled): number => orbitSpin(w, { ...wp, id: 'proteasome' });
export const shieldSpin = (w: World, wp: Levelled): number => orbitSpin(w, { ...wp, id: 'peroxisome' });
export const clathrinSpin = (w: World, wp: Levelled): number => orbitSpin(w, { ...wp, id: 'clathrin' });

/** Angle of barrel k of a ring when the weapon's turn counter reads `phase`. */
export function barrelAngle(ring: OrbitRing, k: number, phase: number): number {
  return ring.dir * ring.speed * phase + (k / ring.count) * TAU;
}
