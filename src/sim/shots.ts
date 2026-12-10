import { PLAYER_RADIUS, SHOT_DAMAGE, SHOT_LIFE, SHOT_RADIUS, SHOT_SPEED } from './config.ts';
import { hurtPlayer } from './combat.ts';
import { CAUSE, PEROXISOME_HEAL, hasMod } from './data.ts';
import { barrelAngle, orbitHit, shieldRings } from './orbit.ts';
import { reflectShot } from './combos.ts';
import { contactScale } from './difficulty.ts';
import { hpMax, type World } from './world.ts';

/** Aims a droplet at where the player stands now; moving sideways is enough to dodge it. */
export function spawnShot(w: World, x: number, z: number, power = 1): boolean {
  const s = w.shots;
  if (s.n >= s.x.length) return false;
  const dx = w.player.x - x, dz = w.player.z - z, d = Math.hypot(dx, dz) || 1;
  const i = s.n++;
  s.x[i] = s.px[i] = x; s.z[i] = s.pz[i] = z;
  s.vx[i] = (dx / d) * SHOT_SPEED * power; s.vz[i] = (dz / d) * SHOT_SPEED * power;
  s.power[i] = power;
  s.life[i] = SHOT_LIFE;
  w.events.push({ t: 'spit', x, z });
  return true;
}

/** Where the shields are right now, as x, z pairs, and how far from a shield's centre a droplet is stopped. */
function shieldOrbs(w: World, out: number[]): number {
  out.length = 0;
  const wp = w.weapons.find((x) => x.id === 'peroxisome');
  if (!wp || w.timers.disarm > 0) return 0;
  for (const ring of shieldRings(w, wp)) {
    for (let k = 0; k < ring.count; k++) {
      const a = barrelAngle(ring, k, wp.aux);
      out.push(w.player.x + Math.cos(a) * ring.radius, w.player.z + Math.sin(a) * ring.radius);
    }
  }
  return orbitHit(wp);
}

function distanceToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const abx = bx - ax, abz = bz - az, len2 = abx * abx + abz * abz;
  const t = len2 > 1e-9 ? Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / len2)) : 0;
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

const ORBS: number[] = [];

export function updateShots(w: World, dt: number): void {
  const s = w.shots, p = w.player;
  const dmg = SHOT_DAMAGE * contactScale(w.time);
  const stop = shieldOrbs(w, ORBS);
  const catalase = stop > 0 && hasMod(w.weapons.find((x) => x.id === 'peroxisome')!, 'peroxisome.catalase');
  for (let i = s.n - 1; i >= 0; i--) {
    const power = s.power[i]!, radius = SHOT_RADIUS * power, touch = radius + PLAYER_RADIUS;
    s.px[i] = s.x[i]!; s.pz[i] = s.z[i]!;
    s.x[i] = s.x[i]! + s.vx[i]! * dt;
    s.z[i] = s.z[i]! + s.vz[i]! * dt;
    s.life[i] = s.life[i]! - dt;
    const dx = p.x - s.x[i]!, dz = p.z - s.z[i]!;
    let gone = s.life[i]! <= 0;
    let blocked = false;
    for (let k = 0; k < ORBS.length && !gone; k += 2) {
      if (distanceToSegment(ORBS[k]!, ORBS[k + 1]!, s.px[i]!, s.pz[i]!, s.x[i]!, s.z[i]!) < stop + radius) blocked = true;
    }
    if (blocked) {
      gone = true;
      if (catalase) p.hp = Math.min(hpMax(w), p.hp + PEROXISOME_HEAL);
      reflectShot(w, s.x[i]!, s.z[i]!);
      w.events.push({ t: 'hit', x: s.x[i]!, z: s.z[i]!, marked: false, immune: false });
    } else if (dx * dx + dz * dz < touch * touch) {
      // A droplet that lands during the hit protection window is spent, not saved for later.
      hurtPlayer(w, dmg * power, CAUSE.Droplet);
      gone = true;
    }
    if (!gone) continue;
    const last = --s.n;
    s.x[i] = s.x[last]!; s.z[i] = s.z[last]!; s.px[i] = s.px[last]!; s.pz[i] = s.pz[last]!;
    s.vx[i] = s.vx[last]!; s.vz[i] = s.vz[last]!; s.life[i] = s.life[last]!;
    s.power[i] = s.power[last]!;
  }
}
