import {
  BACKLASH_EVERY, CELL_RADIUS, REST_EVERY, REST_LIFE, REST_RADIUS, REST_STAND,
} from './config.ts';
import { EnemyType } from './data.ts';
import { pushEvent } from './combat.ts';
import { discScale } from './geometry.ts';
import { spawnEnemy } from './enemies.ts';
import type { World } from './world.ts';

export function backlashSize(debt: number): number {
  return debt <= 0 ? 0 : Math.ceil(debt * 1.6);
}

/** How many aggregates a backlash brings once the walker's advancement is counted. */
export function backlashCount(w: World): number {
  const n = backlashSize(w.debt);
  return n === 0 ? 0 : Math.max(1, Math.round(n * (1 - w.adv.backlash)));
}

const COUNTDOWN_KEYS = ['disarm', 'shield', 'cloak', 'overdrive', 'xpBoost', 'stress', 'suppress', 'rush', 'flow'] as const;

/** Counts temporary effects down; the end of the all-nighter calls in every backlash at once. */
export function updateTimers(w: World, dt: number): void {
  const t = w.timers;
  for (const k of COUNTDOWN_KEYS) if (t[k] > 0) t[k] = Math.max(0, t[k] - dt);
  if (t.sick > 0) {
    t.sick = Math.max(0, t.sick - dt);
    if (w.player.hp > 1) w.player.hp = Math.max(1, w.player.hp - t.sickDrain * dt);
  }
  if (t.triple > 0) {
    t.triple = Math.max(0, t.triple - dt);
    if (t.triple === 0) w.backlashNow = true;
  }
}

function summonBacklash(w: World): void {
  const n = backlashCount(w);
  if (n === 0) return;
  const hpFactor = w.debt >= 5 ? 1.6 : 1;
  const p = w.player;
  const offset = w.rng.next() * Math.PI * 2;
  for (let k = 0; k < n; k++) {
    const a = offset + (k / n) * Math.PI * 2;
    const r = w.rng.range(24, 28);
    spawnEnemy(w, EnemyType.Collector, p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, hpFactor);
  }
  pushEvent(w, { t: 'backlash', n });
}

export function updateBacklash(w: World): void {
  if (w.backlashNow) {
    w.backlashNow = false;
    summonBacklash(w);
  }
  if (w.time < w.backlashAt) return;
  w.backlashAt += BACKLASH_EVERY;
  if (w.mods.skipBacklash > 0) w.mods.skipBacklash = 0;
  else summonBacklash(w);
}

export function updateRest(w: World, dt: number): void {
  const r = w.rest, p = w.player;
  if (!r.active) {
    if (w.time < w.nextRestAt) return;
    w.nextRestAt += REST_EVERY;
    if (w.debt <= 0) return;
    const a = w.rng.next() * Math.PI * 2, d = w.rng.range(6, 8.5);
    const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
    const s = discScale(x, z, CELL_RADIUS - 3);
    r.x = x * s;
    r.z = z * s;
    r.active = true; r.life = REST_LIFE; r.progress = 0;
    return;
  }
  r.life -= dt;
  if (r.life <= 0) { r.active = false; return; }
  const dx = p.x - r.x, dz = p.z - r.z;
  if (dx * dx + dz * dz <= REST_RADIUS * REST_RADIUS) {
    r.progress += dt;
    if (r.progress >= REST_STAND) {
      r.progress = 0;
      w.debt = Math.max(0, w.debt - 1);
      if (w.debt === 0) r.active = false;
    }
  } else {
    r.progress = Math.max(0, r.progress - dt * 0.5);
  }
}
