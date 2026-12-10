import { BLAST_WARNING, BOSS_EVERY, BOSS_PHASE_HP, BOSS_VICTORY_HEAL, CELL_RADIUS, MAX_BLASTS } from './config.ts';
import { discScale } from './geometry.ts';
import { CAUSE, EnemyType } from './data.ts';
import { pushEvent, hurtPlayer } from './combat.ts';
import { spawnEnemy } from './enemies.ts';
import { hpMax } from './loan.ts';
import type { World } from './world.ts';

/**
 * Multiplier on the boss's base hit points, on top of the time scaling every enemy gets. Time scaling alone would put
 * the third boss out of reach for a build whose damage stopped growing, so the variant factor stays modest.
 */
export function bossHpFactor(variant: number): number {
  return 0.47 + 0.17 * variant;
}

export function bossBlastCount(variant: number): number {
  return Math.min(8, 3 + variant);
}

function ringPosition(w: World, r: number): [number, number] {
  const a = w.rng.next() * Math.PI * 2;
  const x = w.player.x + Math.cos(a) * r, z = w.player.z + Math.sin(a) * r;
  const s = discScale(x, z, CELL_RADIUS);
  return [x * s, z * s];
}

function findBoss(w: World): number {
  const e = w.enemies;
  for (let i = 0; i < e.n; i++) if (e.alive[i] && e.uid[i] === w.boss.uid) return i;
  return -1;
}

function dropBlasts(w: World, count: number, variant: number, power: number): void {
  const b = w.blasts, p = w.player;
  for (let k = 0; k < count && b.n < MAX_BLASTS; k++) {
    const spread = k === 0 ? 0.6 : 5.5;
    const a = w.rng.next() * Math.PI * 2, d = w.rng.next() * spread;
    const i = b.n++;
    b.x[i] = p.x + Math.cos(a) * d;
    b.z[i] = p.z + Math.sin(a) * d;
    b.r[i] = Math.min(4, 2.6 + 0.2 * variant) * power;
    b.time[i] = BLAST_WARNING;
    b.dmg[i] = (18 + 4 * variant) * power;
  }
}

function summon(w: World, at: number, type: number, count: number, hpFactor: number): void {
  const e = w.enemies;
  for (let k = 0; k < count; k++) {
    const a = (k / count) * Math.PI * 2 + w.rng.next();
    if (!spawnEnemy(w, type, e.x[at]! + Math.cos(a) * 2.5, e.z[at]! + Math.sin(a) * 2.5, hpFactor)) break;
  }
}

export function updateBoss(w: World, dt: number): void {
  const s = w.boss;
  if (!s.active) {
    if (w.time < s.nextAt) return;
    const [x, z] = ringPosition(w, 27);
    if (!spawnEnemy(w, EnemyType.Boss, x, z, bossHpFactor(s.variant))) return;
    const e = w.enemies;
    s.active = true;
    s.uid = e.uid[e.n - 1]!;
    s.maxHp = s.hp = e.hp[e.n - 1]!;
    s.phase = 0;
    s.blastClock = 3;
    s.summonClock = 6;
    pushEvent(w, { t: 'boss', variant: s.variant });
    return;
  }
  const i = findBoss(w);
  if (i < 0) {
    s.active = false;
    s.defeated++;
    s.variant++;
    s.nextAt = Math.max(w.time + 30, s.nextAt + BOSS_EVERY);
    w.player.hp = Math.min(hpMax(w), w.player.hp + w.stats.maxHp * BOSS_VICTORY_HEAL);
    pushEvent(w, { t: 'bossDown', x: w.player.x, z: w.player.z });
    return;
  }
  const e = w.enemies;
  const power = e.power[i]!;
  s.hp = e.hp[i]!;
  const frac = s.hp / s.maxHp;
  s.phase = frac > BOSS_PHASE_HP[0] ? 0 : frac > BOSS_PHASE_HP[1] ? 1 : 2;
  s.blastClock -= dt * power;
  if (s.blastClock <= 0) {
    s.blastClock = s.phase === 0 ? 4 : 3.2;
    dropBlasts(w, Math.round(bossBlastCount(s.variant) * power), s.variant, power);
  }
  if (s.phase > 0) {
    s.summonClock -= dt * power;
    if (s.summonClock <= 0) {
      if (s.phase === 1) {
        s.summonClock = 8;
        summon(w, i, EnemyType.Virus, Math.round((3 + s.variant) * power), 1);
      } else {
        s.summonClock = 6;
        summon(w, i, EnemyType.Opportunist, Math.round((6 + 2 * s.variant) * power), 1.5 + 0.3 * s.variant);
      }
    }
  }
}

export function updateBlasts(w: World, dt: number): void {
  const b = w.blasts, p = w.player;
  for (let k = b.n - 1; k >= 0; k--) {
    b.time[k] = b.time[k]! - dt;
    if (b.time[k]! > 0) continue;
    const dx = p.x - b.x[k]!, dz = p.z - b.z[k]!;
    pushEvent(w, { t: 'blast', x: b.x[k]!, z: b.z[k]!, radius: b.r[k]! });
    if (dx * dx + dz * dz <= b.r[k]! * b.r[k]!) hurtPlayer(w, b.dmg[k]!, CAUSE.Bomb);
    const last = --b.n;
    if (k !== last) {
      b.x[k] = b.x[last]!; b.z[k] = b.z[last]!; b.r[k] = b.r[last]!; b.time[k] = b.time[last]!; b.dmg[k] = b.dmg[last]!;
    }
  }
}
