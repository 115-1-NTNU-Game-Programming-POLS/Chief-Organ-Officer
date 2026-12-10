import { BLAST_WARNING, BOSS_EVERY, BOSS_LASER_LIFE, BOSS_LASER_WARNING, BOSS_PHASE_HP, BOSS_VICTORY_HEAL, CELL_RADIUS, ENEMY_DAMP, MAX_BLASTS } from './config.ts';
import { discScale } from './geometry.ts';
import { CAUSE, ENEMY_DEFS, EnemyType } from './data.ts';
import { pushEvent, hurtPlayer } from './combat.ts';
import { spawnEnemy } from './enemies.ts';
import { hpMax } from './loan.ts';
import type { BossFight, World } from './world.ts';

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

/** Circles a volley adds to the base count, by phase. The first phase is the baseline; the later ones press harder. */
const PHASE_EXTRA = [2, 4, 6] as const;
/** Seconds between attacks by phase, before the boss's power shortens it. */
const PHASE_WAIT = [3.85, 3.0, 2.4] as const;
const VOLLEY_CAP = 10;
const WAIT_FLOOR = 1.95;
/** A larger circle leaves no gap between its neighbours, so the radius stops here however strong the boss grows. */
const BLAST_RADIUS_CAP = 4.0;
/** Distances from the walker of the two rings the scattered circles alternate between. */
const RING_NEAR = 6.0;
const RING_FAR = 7.8;
/** Near the membrane the empty slot of the ring turns toward the middle of the cell, so the gap is somewhere the walker can stand. */
const RIM_MARGIN = 4.5;

export function bossVolleySize(variant: number, phase: number, power = 1): number {
  return Math.min(VOLLEY_CAP, Math.round(bossBlastCount(variant) * power) + PHASE_EXTRA[phase]!);
}

export function bossAttackWait(phase: number, power = 1): number {
  return Math.max(WAIT_FLOOR, PHASE_WAIT[phase]! / power);
}

function ringPosition(w: World, r: number, angle = w.rng.next() * Math.PI * 2): [number, number] {
  const a = angle;
  const x = w.player.x + Math.cos(a) * r, z = w.player.z + Math.sin(a) * r;
  const s = discScale(x, z, CELL_RADIUS);
  return [x * s, z * s];
}

function findFight(w: World, f: BossFight): number {
  const e = w.enemies;
  for (let i = 0; i < e.n; i++) if (e.alive[i] && e.uid[i] === f.uid) return i;
  return -1;
}

function dropBlasts(w: World, boss: number, count: number, variant: number, power: number, wall: boolean): void {
  const b = w.blasts, p = w.player;
  const radius = Math.min(BLAST_RADIUS_CAP, (2.6 + 0.15 * variant) * power);
  const spacing = radius * 1.79;
  const facing = Math.atan2(p.z - p.pz, p.x - p.px);
  const forward = (Math.abs(p.x - p.px) + Math.abs(p.z - p.pz)) > 0.001 ? facing : Math.atan2(p.z - w.enemies.z[boss]!, p.x - w.enemies.x[boss]!);
  const ox = Math.cos(forward), oz = Math.sin(forward);
  const safeCenter = discScale(p.x, p.z, CELL_RADIUS - radius - 1);
  // One circle sits on the walker; the rest share `count` ring slots with slot 1 left empty. That slot is a near-ring one, so
  // every circle beside it is far away and a point just outside the first circle stays uncovered whatever the radius.
  const u = w.rng.next();
  const hole = Math.hypot(p.x, p.z) > CELL_RADIUS - RIM_MARGIN ? Math.atan2(-p.z, -p.x) + (u - 0.5) * 0.8 : u * Math.PI * 2;
  const turn = hole - Math.PI * 2 / count;
  for (let k = 0; k < count && b.n < MAX_BLASTS; k++) {
    const slot = k < 2 ? k - 1 : k;
    const a = turn + slot * Math.PI * 2 / count;
    const across = (k - (count - 1) * 0.5) * spacing;
    const distance = k === 0 ? 0 : slot % 2 === 0 ? RING_FAR : RING_NEAR;
    let x = p.x + Math.cos(a) * distance, z = p.z + Math.sin(a) * distance;
    if (wall) {
      x = p.x * safeCenter + ox * (radius + 1.35) - oz * across;
      z = p.z * safeCenter + oz * (radius + 1.35) + ox * across;
    }
    // Skip collapsed circles near the membrane, leaving room to escape along the rim.
    if (Math.hypot(x, z) >= CELL_RADIUS + radius * 0.35) continue;
    const i = b.n++;
    b.x[i] = x; b.z[i] = z;
    b.fromX[i] = w.enemies.x[boss]!; b.fromZ[i] = w.enemies.z[boss]!;
    b.r[i] = radius;
    b.time[i] = BLAST_WARNING;
    b.dmg[i] = (18 + 4 * variant) * power;
  }
}

function chargeLaser(w: World, f: BossFight, i: number, power: number): void {
  const e = w.enemies, x = e.x[i]!, z = e.z[i]!;
  const a = Math.atan2(w.player.z - z, w.player.x - x);
  const dx = Math.cos(a), dz = Math.sin(a), along = x * dx + z * dz;
  const length = Math.max(1, -along + Math.sqrt(Math.max(0, along * along + CELL_RADIUS ** 2 - x * x - z * z)));
  f.laser = { x, z, dx, dz, length, radius: Math.min(1.8, 0.92 * power), time: BOSS_LASER_WARNING,
    damage: Math.max(26, 29 + 4 * f.variant) * power, hitPlayer: false, swept: new Set() };
  pushEvent(w, { t: 'bossLaser', x, z, stage: 'charge' });
}

export function updateBossLaser(w: World, dt: number): void {
  if (w.boss.active) stepLaser(w, w.boss, dt);
  for (const f of w.summoned) stepLaser(w, f, dt);
}

function stepLaser(w: World, f: BossFight, dt: number): void {
  const beam = f.laser;
  if (!beam) return;
  const before = beam.time;
  beam.time -= dt;
  if (beam.time > 0) return;
  if (beam.time <= -BOSS_LASER_LIFE) { f.laser = null; return; }
  if (before > 0) pushEvent(w, { t: 'bossLaser', x: beam.x, z: beam.z, stage: 'fire' });
  const { x, z, dx, dz, length, radius } = beam;
  const distance = (px: number, pz: number): number => {
    const a = px - x, b = pz - z;
    const along = Math.max(0, Math.min(length, a * dx + b * dz));
    return Math.hypot(a - dx * along, b - dz * along);
  };
  if (!beam.hitPlayer && distance(w.player.x, w.player.z) <= radius) {
    beam.hitPlayer = true;
    hurtPlayer(w, beam.damage, CAUSE.Bomb);
  }
  const e = w.enemies;
  for (let i = 0; i < e.n; i++) {
    const uid = e.uid[i]!;
    if (!e.alive[i] || e.type[i] === EnemyType.Boss || beam.swept.has(uid)) continue;
    const ex = e.x[i]!, ez = e.z[i]!;
    if (distance(ex, ez) > radius + ENEMY_DEFS[e.type[i]!]!.radius * e.power[i]!) continue;
    beam.swept.add(uid);
    const lateral = (ez - z) * dx - (ex - x) * dz;
    const side = Math.abs(lateral) < 1e-5 ? (uid % 2 ? 1 : -1) : Math.sign(lateral);
    const px = ex + dx * 0.75 - dz * side * 0.63, pz = ez + dz * 0.75 + dx * side * 0.63;
    const scale = discScale(px, pz, CELL_RADIUS);
    e.x[i] = px * scale; e.z[i] = pz * scale;
    e.vx[i] = e.vx[i]! + ENEMY_DAMP * (dx * 3.7 - dz * side * 2.25);
    e.vz[i] = e.vz[i]! + ENEMY_DAMP * (dz * 3.7 + dx * side * 2.25);
  }
}

function summon(w: World, at: number, type: number, count: number, hpFactor: number): void {
  const e = w.enemies;
  for (let k = 0; k < count; k++) {
    const a = (k / count) * Math.PI * 2 + w.rng.next();
    if (!spawnEnemy(w, type, e.x[at]! + Math.cos(a) * 2.5, e.z[at]! + Math.sin(a) * 2.5, hpFactor)) break;
  }
}

function resetFight(f: BossFight, uid: number, hp: number): void {
  f.uid = uid;
  f.maxHp = f.hp = hp;
  f.phase = 0;
  f.blastClock = 3;
  f.attack = 0;
  f.laser = null;
  f.summonClock = 6;
}

export function updateBoss(w: World, dt: number): void {
  const s = w.boss;
  if (!s.active) {
    if (w.time >= s.nextAt) {
      const [x, z] = ringPosition(w, 27);
      if (spawnEnemy(w, EnemyType.Boss, x, z, bossHpFactor(s.variant))) {
        const e = w.enemies;
        s.active = true;
        resetFight(s, e.uid[e.n - 1]!, e.hp[e.n - 1]!);
        pushEvent(w, { t: 'boss', variant: s.variant });
      }
    }
  } else if (!stepFight(w, s, dt)) {
    s.active = false;
    s.laser = null;
    s.defeated++;
    s.variant++;
    s.nextAt = Math.max(w.time + 30, s.nextAt + BOSS_EVERY);
    w.player.hp = Math.min(hpMax(w), w.player.hp + w.stats.maxHp * BOSS_VICTORY_HEAL);
    pushEvent(w, { t: 'bossDown', x: w.player.x, z: w.player.z });
  }
  for (let k = w.summoned.length - 1; k >= 0; k--) {
    const f = w.summoned[k]!;
    if (stepFight(w, f, dt)) continue;
    w.killValue += f.bounty ?? 0;
    w.summoned.splice(k, 1);
    pushEvent(w, { t: 'bossDown', x: w.player.x, z: w.player.z, summoned: true });
  }
}

/** Calls two or three bosses at once, spread evenly round the walker, each worth `bounty` when it goes down. Returns how many arrived. */
export function summonBosses(w: World, bounty = 0): number {
  const count = 2 + w.rng.int(2);
  const start = w.rng.next() * Math.PI * 2;
  let made = 0;
  for (let k = 0; k < count; k++) {
    const [x, z] = ringPosition(w, 27, start + (k * Math.PI * 2) / count);
    if (!spawnEnemy(w, EnemyType.Boss, x, z, bossHpFactor(w.boss.variant))) break;
    const e = w.enemies;
    const f: BossFight = { uid: 0, variant: w.boss.variant, maxHp: 1, hp: 1, phase: 0, blastClock: 0, attack: 0, laser: null, summonClock: 0, bounty };
    resetFight(f, e.uid[e.n - 1]!, e.hp[e.n - 1]!);
    f.blastClock += k * 1.3;
    w.summoned.push(f);
    pushEvent(w, { t: 'boss', variant: f.variant });
    made++;
  }
  return made;
}

/** Advances one fight by a tick. Returns false once its boss is gone. */
function stepFight(w: World, s: BossFight, dt: number): boolean {
  const i = findFight(w, s);
  if (i < 0) return false;
  const e = w.enemies;
  const power = e.power[i]!;
  s.hp = e.hp[i]!;
  const frac = s.hp / s.maxHp;
  s.phase = frac > BOSS_PHASE_HP[0] ? 0 : frac > BOSS_PHASE_HP[1] ? 1 : 2;
  s.blastClock -= dt;
  if (s.blastClock <= 0 && !s.laser) {
    const pattern = s.phase === 2 ? [0, 2, 1, 2][s.attack % 4]! : s.attack % 3;
    s.attack++;
    s.blastClock = bossAttackWait(s.phase, power);
    if (pattern === 2) chargeLaser(w, s, i, power);
    else dropBlasts(w, i, bossVolleySize(s.variant, s.phase, power), s.variant, power, pattern === 1);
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
  return true;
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
      b.fromX[k] = b.fromX[last]!; b.fromZ[k] = b.fromZ[last]!;
    }
  }
}
