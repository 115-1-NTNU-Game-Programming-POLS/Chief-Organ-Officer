import { MAX_ZONES } from './config.ts';
import { hasMod, protonpump, stepsOf, type BaseWeaponId } from './data.ts';
import type { World } from './world.ts';

/**
 * Weapon combinations that work together the way their real counterparts do. A combination is complete while every member is held
 * and then changes how those weapons act. The game never names them: the player sees the result in the fight and can read the cell
 * biology behind it in the manual (docs/design.md, section 6).
 */
export const SYNERGY_IDS = ['acidify', 'chain', 'fusion', 'xeno', 'endo', 'calcium', 'tether', 'pexo'] as const;
export type SynergyId = (typeof SYNERGY_IDS)[number];

export const SYNERGY_MEMBERS: Record<SynergyId, readonly BaseWeaponId[]> = {
  acidify: ['macrophage', 'protonpump'],
  chain: ['complement', 'antibody', 'proteasome'],
  fusion: ['nets', 'macrophage'],
  xeno: ['gbp', 'complement', 'nets'],
  endo: ['clathrin', 'protonpump', 'macrophage'],
  calcium: ['inflammation', 'macrophage'],
  tether: ['tetherin', 'antibody'],
  pexo: ['peroxisome', 'antibody'],
};

export const SYNERGY_BIT = Object.fromEntries(SYNERGY_IDS.map((id, k) => [id, 1 << k])) as Record<SynergyId, number>;
export const synergyIndex = (id: SynergyId): number => SYNERGY_IDS.indexOf(id);

/** The numbers behind each combination. */
export const SYN = {
  /** Lysosome hits on enemies inside the acid field, and the pool each strike leaves where it lands. */
  acidify: { mul: 1.8, pool: { radius: 1.7, life: 3.2, dmg: 1 } },
  /** A mark-carrying hit by a chain or a barrel passes the mark on to neighbours and hurts them. */
  chain: { radius: 2, share: 0.35, mark: 1.5, every: 0.6 },
  /** A net that runs out fuses and bursts. */
  fusion: { mul: 24, radius: 1.35 },
  /** A coat marks and slows what it hits; whatever it kills leaves a net behind. */
  xeno: { mark: 1.5, slow: 1.5, radius: 2, life: 2.5, every: 1 },
  /** A cage closing acidifies the enemy, and so does standing inside the turning cages; lysosome and acid hit harder for a while. */
  endo: { time: 3, mul: 2.2, inside: 1.2 },
  /** Every calcium wave sets off a ring of the lysosome's strike. */
  calcium: { share: 3, slow: 1 },
  /** A leash keeps its prey marked; a chain landing on a pinned enemy hits harder. */
  tether: { mark: 1.2, mul: 6, leash: 20 },
  /** A droplet stopped by a shield is sent back as a chain. */
  pexo: { dmg: 0.9, speed: 9 },
} as const;

export function activeSynergies(w: World): number {
  let mask = 0;
  for (const id of SYNERGY_IDS) {
    if (SYNERGY_MEMBERS[id].every((m) => w.weapons.some((x) => x.id === m))) mask |= SYNERGY_BIT[id];
  }
  return mask;
}

export const synOn = (w: World, id: SynergyId): boolean => (w.syn & SYNERGY_BIT[id]) !== 0;

/** Radius of the acid field the walker stands in, 0 when there is none. */
export function pumpRadius(w: World): number {
  const wp = w.weapons.find((x) => x.id === 'protonpump');
  if (!wp || w.timers.disarm > 0) return 0;
  return protonpump(stepsOf(wp)).radius * w.stats.area * (hasMod(wp, 'protonpump.wide') ? 1.35 : 1);
}

/** Shows a combination at a spot, at most a few times a second so a busy fight stays readable. */
export function showSynergy(w: World, id: SynergyId, x: number, z: number, radius: number, every = 0.35): void {
  const k = synergyIndex(id);
  if (w.synCd[k]! > 0 || w.events.length >= 2048) return;
  w.synCd[k] = every;
  w.events.push({ t: 'synergy', id: k, x, z, radius });
}

/** Multiplier on one hit from the combinations: the lysosome in the acid field and on acidified enemies. */
export function synergyHitMul(w: World, i: number, src: string | undefined): number {
  if (w.syn === 0 || (src !== 'macrophage' && src !== 'protonpump')) return 1;
  const e = w.enemies;
  let m = 1;
  if (src === 'macrophage' && synOn(w, 'acidify')) {
    const r = pumpRadius(w);
    if (r > 0 && Math.hypot(e.x[i]! - w.player.x, e.z[i]! - w.player.z) <= r) m *= SYN.acidify.mul;
  }
  if (synOn(w, 'endo') && e.acid[i]! > 0) m *= SYN.endo.mul;
  return m;
}

/** Seconds the autophagosome takes to fly from the walker to where the marked enemy fell. */
const WRAP_FLIGHT = 0.3;

/** Whatever a marking coat kills leaves a digesting net behind where it fell, thrown there from the walker. */
export function wrapNet(w: World, x: number, z: number): void {
  const zn = w.zones;
  if (zn.n >= MAX_ZONES || w.synCd[synergyIndex('xeno')]! > 0) return;
  const k = zn.n++;
  zn.kind[k] = 3;
  zn.x[k] = x; zn.z[k] = z; zn.r[k] = SYN.xeno.radius; zn.life[k] = SYN.xeno.life; zn.delay[k] = WRAP_FLIGHT; zn.tick[k] = 0; zn.hp[k] = zn.hpMax[k] = 0;
  zn.ox[k] = w.player.x; zn.oz[k] = w.player.z; zn.fly[k] = WRAP_FLIGHT;
  showSynergy(w, 'xeno', x, z, SYN.xeno.radius, SYN.xeno.every);
}

/** Seconds the acid takes to fly from the walker to where the lysosome struck. */
const POOL_FLIGHT = 0.22;

/** Where a lysosome strike landed, a pool of acid keeps working for a few seconds; a pool already there is topped up instead. */
export function acidPool(w: World, x: number, z: number): void {
  const zn = w.zones;
  for (let k = 0; k < zn.n; k++) {
    if (zn.kind[k] === 5 && Math.hypot(zn.x[k]! - x, zn.z[k]! - z) < SYN.acidify.pool.radius * 0.6) { zn.life[k] = SYN.acidify.pool.life; return; }
  }
  if (zn.n >= MAX_ZONES) return;
  const k = zn.n++;
  zn.kind[k] = 5;
  zn.x[k] = x; zn.z[k] = z; zn.r[k] = SYN.acidify.pool.radius; zn.life[k] = SYN.acidify.pool.life; zn.delay[k] = POOL_FLIGHT; zn.tick[k] = 0; zn.hp[k] = zn.hpMax[k] = 0;
  zn.ox[k] = w.player.x; zn.oz[k] = w.player.z; zn.fly[k] = POOL_FLIGHT;
  showSynergy(w, 'acidify', x, z, SYN.acidify.pool.radius, 0.3);
}

/** What one beat of the acid field deals: the pump's own numbers, since a pool carries none. */
export function pumpBeat(w: World): number {
  const wp = w.weapons.find((x) => x.id === 'protonpump');
  return wp ? protonpump(stepsOf(wp)).dmg * (hasMod(wp, 'protonpump.strong') ? 1.5 : 1) : 0;
}
