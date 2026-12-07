import { PLAYER_RADIUS, SHOT_DAMAGE, SHOT_LIFE, SHOT_RADIUS, SHOT_SPEED } from './config.ts';
import { hurtPlayer } from './combat.ts';
import { CAUSE } from './data.ts';
import { contactScale } from './difficulty.ts';
import type { World } from './world.ts';

/** Aims a droplet at where the player stands now; moving sideways is enough to dodge it. */
export function spawnShot(w: World, x: number, z: number): boolean {
  const s = w.shots;
  if (s.n >= s.x.length) return false;
  const dx = w.player.x - x, dz = w.player.z - z, d = Math.hypot(dx, dz) || 1;
  const i = s.n++;
  s.x[i] = s.px[i] = x; s.z[i] = s.pz[i] = z;
  s.vx[i] = (dx / d) * SHOT_SPEED; s.vz[i] = (dz / d) * SHOT_SPEED;
  s.life[i] = SHOT_LIFE;
  w.events.push({ t: 'spit', x, z });
  return true;
}

export function updateShots(w: World, dt: number): void {
  const s = w.shots, p = w.player;
  const touch = SHOT_RADIUS + PLAYER_RADIUS;
  const dmg = SHOT_DAMAGE * contactScale(w.time);
  for (let i = s.n - 1; i >= 0; i--) {
    s.px[i] = s.x[i]!; s.pz[i] = s.z[i]!;
    s.x[i] = s.x[i]! + s.vx[i]! * dt;
    s.z[i] = s.z[i]! + s.vz[i]! * dt;
    s.life[i] = s.life[i]! - dt;
    const dx = p.x - s.x[i]!, dz = p.z - s.z[i]!;
    let gone = s.life[i]! <= 0;
    if (dx * dx + dz * dz < touch * touch) {
      // A droplet that lands during the hit protection window is spent, not saved for later.
      hurtPlayer(w, dmg, CAUSE.Droplet);
      gone = true;
    }
    if (!gone) continue;
    const last = --s.n;
    s.x[i] = s.x[last]!; s.z[i] = s.z[last]!; s.px[i] = s.px[last]!; s.pz[i] = s.pz[last]!;
    s.vx[i] = s.vx[last]!; s.vz[i] = s.vz[last]!; s.life[i] = s.life[last]!;
  }
}
