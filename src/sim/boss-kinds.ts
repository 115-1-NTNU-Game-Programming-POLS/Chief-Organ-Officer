import { CELL_RADIUS, ENEMY_DAMP, FISSION, PLAYER_RADIUS, PRION } from './config.ts';
import { discScale } from './geometry.ts';
import { ENEMY_DEFS, EnemyType, isBossType, type BossKind } from './data.ts';
import { hurtPlayer, pushEvent } from './combat.ts';
import { spawnEnemy } from './enemies.ts';
import type { BossFight, World } from './world.ts';

/** A fight just begun for the enemy `uid` with `hp` hit points. */
export function newFight(kind: BossKind, variant: number, uid: number, hp: number): BossFight {
  return { uid, kind, variant, maxHp: hp, hp, phase: 0, blastClock: 3, attack: 0, laser: null, summonClock: 6, move: null, misfold: 0, gen: 0 };
}

/** Pushes enemy `i` out of the way of something moving along (dx, dz) from (x, z), toward the side it already leans to. */
export function shoveAside(w: World, i: number, x: number, z: number, dx: number, dz: number): void {
  const e = w.enemies, ex = e.x[i]!, ez = e.z[i]!, uid = e.uid[i]!;
  const lateral = (ez - z) * dx - (ex - x) * dz;
  const side = Math.abs(lateral) < 1e-5 ? (uid % 2 ? 1 : -1) : Math.sign(lateral);
  const px = ex + dx * 0.75 - dz * side * 0.63, pz = ez + dz * 0.75 + dx * side * 0.63;
  const scale = discScale(px, pz, CELL_RADIUS);
  e.x[i] = px * scale; e.z[i] = pz * scale;
  e.vx[i] = e.vx[i]! + ENEMY_DAMP * (dx * 3.7 - dz * side * 2.25);
  e.vz[i] = e.vz[i]! + ENEMY_DAMP * (dz * 3.7 + dx * side * 2.25);
}

/** Distance from (px, pz) to the segment from (ax, az) to (bx, bz). */
function toSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const sx = bx - ax, sz = bz - az, len2 = sx * sx + sz * sz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * sx + (pz - az) * sz) / len2)) : 0;
  return Math.hypot(px - ax - sx * t, pz - az - sz * t);
}

/** How far a body of radius `body` at (x, z) can run along (dx, dz) before it meets the membrane. */
function roomAhead(x: number, z: number, dx: number, dz: number, body: number): number {
  const along = x * dx + z * dz, room = CELL_RADIUS - body;
  return Math.max(0, -along + Math.sqrt(Math.max(0, along * along + room * room - x * x - z * z)));
}

function aimCharge(w: World, f: BossFight, i: number, left: number, aim: number): void {
  const e = w.enemies, p = w.player, x = e.x[i]!, z = e.z[i]!;
  const body = ENEMY_DEFS[EnemyType.Prion]!.radius * e.power[i]!;
  let dx = p.x - x, dz = p.z - z;
  const d = Math.hypot(dx, dz) || 1;
  dx /= d; dz /= d;
  const length = Math.min(d + PRION.overshoot, roomAhead(x, z, dx, dz, body));
  f.move = { kind: 'charge', stage: 'aim', time: aim, full: aim, x, z, dx, dz, length, half: body + PLAYER_RADIUS, left, hit: false };
  pushEvent(w, { t: 'bossMove', x, z, kind: 'aim', radius: body, dir: Math.atan2(dz, dx), half: 0 });
}

/** Misfolds the ordinary enemies round the prion: stronger, larger and whole again. Ones already strengthened are left alone. */
function misfoldAround(w: World, i: number): void {
  const e = w.enemies, x = e.x[i]!, z = e.z[i]!;
  const r = PRION.pulseRadius * e.power[i]!, r2 = r * r;
  let n = 0;
  for (let k = 0; k < e.n && n < PRION.pulseMax; k++) {
    // Power is stored in single precision, so anything already strengthened is told apart by a margin above 1, not by equality.
    if (!e.alive[k] || isBossType(e.type[k]!) || e.power[k]! > 1.001) continue;
    const dx = e.x[k]! - x, dz = e.z[k]! - z;
    if (dx * dx + dz * dz > r2) continue;
    e.power[k] = e.power[k]! * PRION.pulseBoost;
    e.maxHp[k] = e.maxHp[k]! * PRION.pulseBoost;
    e.hp[k] = e.maxHp[k]!;
    e.boostedRadius = Math.max(e.boostedRadius, ENEMY_DEFS[e.type[k]!]!.radius * e.power[k]!);
    n++;
  }
  pushEvent(w, { t: 'bossMove', x, z, kind: 'misfold', radius: r, dir: 0, half: 0 });
}

/**
 * The prion walks at the walker, stops to aim a charge down a lane, runs it through where the walker stood and rests after the
 * last charge of a chain. The lane is locked when the aim begins, so stepping off it is the whole defence.
 */
export function stepPrion(w: World, f: BossFight, i: number, dt: number): void {
  const e = w.enemies, p = w.player, power = e.power[i]!;
  const m = f.move;
  if (!m) {
    f.blastClock -= dt;
    if (f.blastClock <= 0) aimCharge(w, f, i, PRION.chain[f.phase]!, PRION.aim);
  } else if (m.stage === 'aim') {
    e.flash[i] = 0.1;
    m.time -= dt;
    if (m.time <= 0) {
      m.stage = 'go';
      m.full = m.time = m.length / PRION.dashSpeed;
      pushEvent(w, { t: 'bossMove', x: m.x, z: m.z, kind: 'dash', radius: m.half, dir: Math.atan2(m.dz, m.dx), half: 0 });
    }
  } else if (m.stage === 'go') {
    const step = Math.min(PRION.dashSpeed * dt, m.time * PRION.dashSpeed);
    m.time -= dt;
    const ax = e.x[i]!, az = e.z[i]!, bx = ax + m.dx * step, bz = az + m.dz * step;
    if (!m.hit && toSegment(p.x, p.z, ax, az, bx, bz) <= m.half) {
      m.hit = true;
      hurtPlayer(w, (PRION.damage + PRION.damageStep * f.variant) * power, EnemyType.Prion);
    }
    for (let k = 0; k < e.n; k++) {
      if (!e.alive[k] || isBossType(e.type[k]!)) continue;
      if (toSegment(e.x[k]!, e.z[k]!, ax, az, bx, bz) <= m.half - PLAYER_RADIUS + ENEMY_DEFS[e.type[k]!]!.radius * e.power[k]!) shoveAside(w, k, ax, az, m.dx, m.dz);
    }
    const s = discScale(bx, bz, CELL_RADIUS);
    e.x[i] = bx * s; e.z[i] = bz * s;
    e.vx[i] = 0; e.vz[i] = 0;
    if (m.time <= 0) {
      const x = e.x[i]!, z = e.z[i]!;
      pushEvent(w, { t: 'bossMove', x, z, kind: 'impact', radius: m.half * 2, dir: Math.atan2(m.dz, m.dx), half: 0 });
      const clumps = PRION.aggregates[f.phase]!;
      for (let k = 0; k < clumps; k++) {
        const side = (k % 2 ? 1 : -1) * (m.half + 0.8);
        spawnEnemy(w, EnemyType.Collector, x - m.dz * side - m.dx, z + m.dx * side - m.dz, PRION.aggregateHp);
      }
      if (m.left > 1) aimCharge(w, f, i, m.left - 1, PRION.reaim);
      else { m.stage = 'rest'; m.full = m.time = PRION.rest; }
    }
  } else {
    m.time -= dt;
    if (m.time <= 0) {
      f.move = null;
      f.blastClock = Math.max(PRION.chaseFloor, PRION.chase[f.phase]! / power);
    }
  }
  if (f.phase < 2) return;
  if (f.misfold > 0) {
    f.misfold -= dt;
    if (f.misfold <= 0) { f.misfold = 0; misfoldAround(w, i); }
  } else {
    f.summonClock -= dt;
    if (f.summonClock <= 0) { f.summonClock = PRION.pulseEvery; f.misfold = PRION.pulseWarn; }
  }
}

/** Splits a piece in two: it shrinks in place and a sibling with its own fight appears beside it. */
function divide(w: World, f: BossFight, i: number, scheduled: boolean): void {
  const e = w.enemies;
  const power = e.power[i]! * FISSION.scale, hp = f.maxHp * FISSION.childHp;
  const a = w.rng.next() * Math.PI * 2, ox = Math.cos(a), oz = Math.sin(a);
  const gap = ENEMY_DEFS[EnemyType.Fission]!.radius * power * 1.05;
  const x = e.x[i]!, z = e.z[i]!;
  const s = discScale(x - ox * gap, z - oz * gap, CELL_RADIUS);
  e.x[i] = (x - ox * gap) * s; e.z[i] = (z - oz * gap) * s;
  e.vx[i] = -ox * ENEMY_DAMP * 2; e.vz[i] = -oz * ENEMY_DAMP * 2;
  e.power[i] = power;
  e.maxHp[i] = e.hp[i] = hp;
  f.root ??= f.uid;
  f.gen++;
  f.phase = f.gen;
  f.maxHp = f.hp = hp;
  f.move = null;
  f.blastClock = FISSION.wait[f.gen]! * 0.6;
  pushEvent(w, { t: 'bossMove', x, z, kind: 'split', radius: gap * 2.4, dir: a, half: 0 });
  if (!spawnEnemy(w, EnemyType.Fission, x + ox * gap, z + oz * gap)) return;
  const c = e.n - 1;
  e.power[c] = power;
  e.maxHp[c] = e.hp[c] = hp;
  e.vx[c] = ox * ENEMY_DAMP * 2; e.vz[c] = oz * ENEMY_DAMP * 2;
  const child = newFight('fission', f.variant, e.uid[c]!, hp);
  child.gen = child.phase = f.gen;
  child.root = f.root;
  child.blastClock = f.blastClock + 0.8;
  child.attack = 1;
  if (f.bounty !== undefined) { f.bounty /= 2; child.bounty = f.bounty; }
  if (scheduled || f.brood) child.brood = true;
  w.summoned.push(child);
}

/** Hit points a fresh piece of generation `gen` stands for, its own and those of the pieces it will divide into. */
function wholeOf(maxHp: number, gen: number): number {
  return gen >= 2 ? maxHp : maxHp * (1 - FISSION.split) + 2 * wholeOf(maxHp * FISSION.childHp, gen + 1);
}

/**
 * How much of a divided giant bacterium is left, 1 when it arrived and 0 when its last piece is down: every piece counts the
 * hit points it has before it next divides plus those of the pieces still to come, so the share never jumps back up at a division.
 */
export function fissionShare(pieces: readonly BossFight[]): number {
  if (pieces.length === 0) return 0;
  let left = 0;
  for (const f of pieces) {
    left += f.gen >= 2 ? Math.max(0, f.hp) : Math.max(0, f.hp - f.maxHp * FISSION.split) + 2 * wholeOf(f.maxHp * FISSION.childHp, f.gen + 1);
  }
  const first = pieces[0]!;
  return Math.max(0, Math.min(1, left / wholeOf(first.maxHp / FISSION.childHp ** first.gen, 0)));
}

/**
 * The giant bacterium walks at the walker and lashes a fan of flagella at it when close; an undivided one sometimes spins a full
 * circle instead. At half its hit points a piece divides, until the pieces have divided twice.
 */
export function stepFission(w: World, f: BossFight, i: number, dt: number, scheduled: boolean): void {
  const e = w.enemies, p = w.player;
  if (f.gen < 2 && e.hp[i]! <= f.maxHp * FISSION.split) { divide(w, f, i, scheduled); return; }
  const power = e.power[i]!;
  const m = f.move;
  if (!m) {
    f.blastClock -= dt;
    if (f.blastClock > 0) return;
    const spin = f.gen === 0 && f.attack % FISSION.spinEvery === FISSION.spinEvery - 1;
    const reach = (spin ? FISSION.spinReach : FISSION.reach) * power;
    const dx = p.x - e.x[i]!, dz = p.z - e.z[i]!;
    if (Math.hypot(dx, dz) > reach + FISSION.slack) return;
    f.attack++;
    const a = Math.atan2(dz, dx);
    f.move = { kind: 'lash', stage: 'aim', time: FISSION.aim, full: FISSION.aim, x: e.x[i]!, z: e.z[i]!, dx: Math.cos(a), dz: Math.sin(a), length: reach, half: spin ? Math.PI : FISSION.half, left: 1, hit: false };
    pushEvent(w, { t: 'bossMove', x: e.x[i]!, z: e.z[i]!, kind: 'aim', radius: reach, dir: a, half: f.move.half });
    return;
  }
  m.x = e.x[i]!; m.z = e.z[i]!;
  e.flash[i] = 0.1;
  m.time -= dt;
  if (m.time > 0) return;
  const dx = p.x - m.x, dz = p.z - m.z, d = Math.hypot(dx, dz);
  const off = Math.abs(Math.atan2(m.dx * dz - m.dz * dx, m.dx * dx + m.dz * dz));
  if (d <= m.length + PLAYER_RADIUS && (m.half >= Math.PI || d < PLAYER_RADIUS || off <= m.half)) {
    hurtPlayer(w, (FISSION.damage + FISSION.damageStep * f.variant) * power, EnemyType.Fission);
  }
  pushEvent(w, { t: 'bossMove', x: m.x, z: m.z, kind: 'lash', radius: m.length, dir: Math.atan2(m.dz, m.dx), half: m.half });
  f.move = null;
  f.blastClock = FISSION.wait[f.gen]!;
}
