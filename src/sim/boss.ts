import { BLAST_WARNING, BOSS_EVERY, BOSS_FIRST_AT, BOSS_LASER_LIFE, BOSS_LASER_WARNING, BOSS_PHASE_HP, BOSS_VICTORY_HEAL, CELL_RADIUS, ENEMY_DAMP, MAX_BLASTS } from './config.ts';
import { discScale } from './geometry.ts';
import { BOSS_KINDS, BOSS_TYPE, CAUSE, ENEMY_DEFS, EnemyType, isBossType, type BossKind } from './data.ts';
import { newFight, shoveAside, stepFission, stepPrion } from './boss-kinds.ts';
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
    if (!e.alive[i] || isBossType(e.type[i]!) || beam.swept.has(uid)) continue;
    if (distance(e.x[i]!, e.z[i]!) > radius + ENEMY_DEFS[e.type[i]!]!.radius * e.power[i]!) continue;
    beam.swept.add(uid);
    shoveAside(w, i, x, z, dx, dz);
  }
}

function summon(w: World, at: number, type: number, count: number, hpFactor: number): void {
  const e = w.enemies;
  for (let k = 0; k < count; k++) {
    const a = (k / count) * Math.PI * 2 + w.rng.next();
    if (!spawnEnemy(w, type, e.x[at]! + Math.cos(a) * 2.5, e.z[at]! + Math.sin(a) * 2.5, hpFactor)) break;
  }
}

/** The kind of a boss after the first: any of them except the one just fought, so two fights in a row always differ. */
function nextKind(w: World, last: BossKind): BossKind {
  const choices = BOSS_KINDS.filter((k) => k !== last);
  return choices[w.rng.int(choices.length)]!;
}

export function updateBoss(w: World, dt: number): void {
  const s = w.boss;
  if (!s.active) {
    if (w.time >= s.nextAt) {
      const [x, z] = ringPosition(w, 27);
      const kind = s.variant === 0 ? 'virus' : nextKind(w, s.kind);
      if (spawnEnemy(w, BOSS_TYPE[kind], x, z, bossHpFactor(s.variant))) {
        const e = w.enemies;
        Object.assign(s, newFight(kind, s.variant, e.uid[e.n - 1]!, e.hp[e.n - 1]!), { active: true });
        pushEvent(w, { t: 'boss', variant: s.variant, kind });
      }
    }
  } else if (!stepFight(w, s, dt, true)) {
    // A divided boss goes on in its remaining pieces; the fight is won when the last is down.
    const piece = w.summoned.findIndex((f) => f.brood);
    if (piece >= 0) {
      Object.assign(s, w.summoned.splice(piece, 1)[0]!, { brood: undefined });
      return updateSummoned(w, dt);
    }
    s.active = false;
    s.laser = null;
    s.defeated++;
    s.variant++;
    s.nextAt = Math.max(w.time + 30, s.nextAt + BOSS_EVERY);
    w.player.hp = Math.min(hpMax(w), w.player.hp + w.stats.maxHp * BOSS_VICTORY_HEAL);
    pushEvent(w, { t: 'bossDown', x: w.player.x, z: w.player.z, kind: s.kind });
  }
  updateSummoned(w, dt);
}

function updateSummoned(w: World, dt: number): void {
  for (let k = w.summoned.length - 1; k >= 0; k--) {
    const f = w.summoned[k]!;
    if (stepFight(w, f, dt, false)) continue;
    w.killValue += f.bounty ?? 0;
    w.summoned.splice(k, 1);
    if (!f.brood) pushEvent(w, { t: 'bossDown', x: w.player.x, z: w.player.z, summoned: true, kind: f.kind });
  }
}

/** Calls two or three bosses at once, spread evenly round the walker, each worth `bounty` when it goes down. Returns how many arrived. */
export function summonBosses(w: World, bounty = 0): number {
  const count = 2 + w.rng.int(2);
  const start = w.rng.next() * Math.PI * 2;
  let made = 0;
  // The later bosses join the forge's call from the time they join the schedule.
  const mixed = w.time >= BOSS_FIRST_AT + BOSS_EVERY;
  for (let k = 0; k < count; k++) {
    const [x, z] = ringPosition(w, 27, start + (k * Math.PI * 2) / count);
    const kind: BossKind = mixed ? BOSS_KINDS[w.rng.int(BOSS_KINDS.length)]! : 'virus';
    if (!spawnEnemy(w, BOSS_TYPE[kind], x, z, bossHpFactor(w.boss.variant))) break;
    const e = w.enemies;
    const f = newFight(kind, w.boss.variant, e.uid[e.n - 1]!, e.hp[e.n - 1]!);
    f.bounty = bounty;
    f.blastClock += k * 1.3;
    w.summoned.push(f);
    pushEvent(w, { t: 'boss', variant: f.variant, kind });
    made++;
  }
  return made;
}

/** Advances one fight by a tick. Returns false once its boss is gone. */
function stepFight(w: World, s: BossFight, dt: number, scheduled: boolean): boolean {
  const i = findFight(w, s);
  if (i < 0) return false;
  const e = w.enemies;
  const power = e.power[i]!;
  s.hp = e.hp[i]!;
  if (s.kind === 'fission') {
    stepFission(w, s, i, dt, scheduled);
    s.hp = e.hp[i]!;
    return true;
  }
  const frac = s.hp / s.maxHp;
  s.phase = frac > BOSS_PHASE_HP[0] ? 0 : frac > BOSS_PHASE_HP[1] ? 1 : 2;
  if (s.kind === 'prion') {
    stepPrion(w, s, i, dt);
    return true;
  }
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
