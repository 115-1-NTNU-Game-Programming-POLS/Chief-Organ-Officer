import { CELL_RADIUS } from './config.ts';
import { CAUSE, ENEMY_DEFS, EnemyType } from './data.ts';
import { damageEnemy, hurtPlayer, pushEvent } from './combat.ts';
import { hpScale, contactScale } from './difficulty.ts';
import { fightOf } from './fights.ts';
import { discScale } from './geometry.ts';
import { addXp, xpNeeded } from './progression.ts';
import type { PressArm, PressDrag, Spectacle, World } from './world.ts';

/**
 * Three large random events, drawn from the terrain pool once the run has settled: a killing ring, a dividing cell's spindle, and a
 * finger-shaped push on the membrane. Only one runs at a time. Each is schematic: the sizes are exaggerated so that a ring or a spindle
 * fills a good part of the screen. The wording and the sources are in docs/design.md and docs/factcheck.md.
 */
export const SPECTACLE_KINDS = { pore: 4, spindle: 5, press: 6 } as const;
export const SPECTACLE_FIRST_AT = 200;
export const CHROMOSOME_BOOST = 1.5;
/** A boss is not made whole by a chromosome: it returns to this share of its new maximum, the lower one if it was below `split` before. */
export const BOSS_CHROMOSOME_REFILL = { hurt: 0.7, healthy: 0.85, split: 0.5 } as const;

export const SPEC = {
  /** A ring that assembles for `warn` seconds and then kills what stands in it; the walker loses `hit` of its pool but never the last point of it. */
  pore: { radius: 8.5, warn: 3.5, linger: 2.4, hit: 0.35, bonus: 2, boss: 0.12, reach: 20 },
  /** Two poles `half` from the middle, `chromosomes` worth `value` of a level each, three beams per pole turning at `spin`. */
  spindle: {
    half: 9, chromosomes: 7, spacing: 2.0, warn: 2.5, hold: 7, pull: 1.5, fade: 1.5, rayLen: 11.5, rays: 3, spin: 0.7, rayHalf: 0.55,
    rayEvery: 0.3, rayDamage: 4, rayHurt: 4, value: 0.25, grab: 1.4, edge: 16,
  },
  /** Each finger drops onto its lane, holds, then yanks targets along the lane toward the membrane. */
  press: {
    radius: 3.2, warn: 3, hold: 2.7, retract: 0.72, stagger: 0.30, curveSpan: 24, curveSteps: 8,
    minLen: 30, minDepth: 12, crush: 0.25, boss: 0.12, outside: 10, tipMargin: 8,
    pullWarn: 0.60, pullReach: 2.3, pullTime: 0.31, pullDistance: 8.8, pullHit: 0.15, pullEnemy: 0.36, pullBoss: 0.08,
  },
} as const;
export const PRESS_PULL_AT = SPEC.press.warn + SPEC.press.hold;
const PRESS_FLANKS = [
  { turn: 1.27, stop: 9.9, radius: 2.49, bend: -3.0 },
  { turn: -1.27, stop: 10.4, radius: 2.50, bend: 3.4 },
  { turn: 2.52, stop: 11.7, radius: 2.17, bend: 2.9 },
  { turn: -2.52, stop: 12.5, radius: 2.13, bend: -3.1 },
] as const;
export const PRESS_ARM_CAP = 1 + PRESS_FLANKS.length;

export const SPECTACLE_LENGTH = {
  [SPECTACLE_KINDS.pore]: SPEC.pore.warn + SPEC.pore.linger,
  [SPECTACLE_KINDS.spindle]: SPEC.spindle.warn + SPEC.spindle.hold + SPEC.spindle.pull + SPEC.spindle.fade,
  [SPECTACLE_KINDS.press]: PRESS_PULL_AT + SPEC.press.retract + (PRESS_ARM_CAP - 1) * SPEC.press.stagger,
} as const;

const JITTER = [0.3, -0.2, 0.1, -0.3, 0.2, -0.1, 0.25, -0.25];
const smooth = (x: number): number => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };

export function emptySpectacle(): Spectacle {
  return {
    kind: -1, t: 0, x: 0, z: 0, a: 0, struck: false, tick: 0, rx: 0, rz: 0, len: 0,
    pressFlanks: [], pressPlayerDrag: null, pressDraggedEnemies: new Map<number, PressDrag>(),
    cx: new Float32Array(8), cz: new Float32Array(8), calive: new Uint8Array(8),
  };
}

export const spectacleActive = (w: World, kind?: number): boolean => w.spec.kind >= 0 && (kind === undefined || w.spec.kind === kind);

export function startSpectacle(w: World, kind: number): void {
  const s = w.spec;
  Object.assign(s, emptySpectacle(), { kind });
  const p = w.player;
  if (kind === SPECTACLE_KINDS.pore) startPore(w);
  else if (kind === SPECTACLE_KINDS.spindle) startSpindle(w);
  else startPress(w);
  pushEvent(w, { t: 'spec', kind, phase: 0, x: s.x || p.x, z: s.z || p.z });
}

function startPore(w: World): void {
  const s = w.spec, e = w.enemies, p = w.player, r = SPEC.pore.radius;
  let best = -1, bx = 0, bz = 0;
  for (let k = 0; k < Math.min(e.n, 24); k++) {
    const i = Math.floor(w.rng.next() * e.n);
    if (!e.alive[i] || Math.hypot(e.x[i]! - p.x, e.z[i]! - p.z) > SPEC.pore.reach) continue;
    let near = 0;
    for (let j = 0; j < e.n; j++) if (e.alive[j] && Math.hypot(e.x[j]! - e.x[i]!, e.z[j]! - e.z[i]!) < r * 0.8) near++;
    if (near > best) { best = near; bx = e.x[i]!; bz = e.z[i]!; }
  }
  if (best < 0) {
    const a = w.rng.next() * Math.PI * 2;
    bx = p.x + Math.cos(a) * 9; bz = p.z + Math.sin(a) * 9;
  }
  const sc = discScale(bx, bz, CELL_RADIUS - 2);
  s.x = bx * sc; s.z = bz * sc;
}

function startSpindle(w: World): void {
  const s = w.spec, p = w.player, S = SPEC.spindle;
  const a = w.rng.next() * Math.PI * 2;
  const away = w.rng.next() * Math.PI * 2;
  const sc = discScale(p.x + Math.cos(away) * 9, p.z + Math.sin(away) * 9, CELL_RADIUS - S.edge);
  s.x = (p.x + Math.cos(away) * 9) * sc; s.z = (p.z + Math.sin(away) * 9) * sc;
  s.a = a;
  const vx = -Math.sin(a), vz = Math.cos(a), ux = Math.cos(a), uz = Math.sin(a);
  for (let k = 0; k < S.chromosomes; k++) {
    const off = (k - (S.chromosomes - 1) / 2) * S.spacing, jit = JITTER[k % JITTER.length]!;
    s.cx[k] = s.x + vx * off + ux * jit;
    s.cz[k] = s.z + vz * off + uz * jit;
    s.calive[k] = 1;
  }
}

function startPress(w: World): void {
  const s = w.spec, p = w.player, R = CELL_RADIUS, P = SPEC.press;
  let ux = 1, uz = 0, dist = 0;
  const reach = (x: number, z: number, fromX = p.x, fromZ = p.z): number => {
    const b = fromX * x + fromZ * z;
    return -b + Math.sqrt(Math.max(0, b * b + R * R - fromX * fromX - fromZ * fromZ));
  };
  for (let tries = 0; tries < 8 && dist < P.minLen; tries++) {
    const a = w.rng.next() * Math.PI * 2;
    ux = Math.cos(a); uz = Math.sin(a);
    dist = reach(ux, uz);
  }
  if (dist < P.minLen) {
    const m = Math.hypot(p.x, p.z);
    ux = m > 0.5 ? -p.x / m : 1; uz = m > 0.5 ? -p.z / m : 0;
    dist = reach(ux, uz);
  }
  s.rx = p.x + ux * dist; s.rz = p.z + uz * dist;
  s.a = Math.atan2(-uz, -ux);
  const dx = Math.cos(s.a), dz = Math.sin(s.a);
  const chord = -2 * (s.rx * dx + s.rz * dz);
  s.len = Math.max(P.minDepth, Math.min(dist + 3, chord - P.tipMargin));
  s.x = p.x; s.z = p.z;

  const lead = pressArms(s)[0]!;
  const occupied = pressPath(lead, lead.len);
  const inset = discScale(p.x, p.z, R - 22), cx = p.x * inset, cz = p.z * inset;
  // Near the membrane, aim toward open ground. Leave a walkable gap between occupied lanes.
  for (const { turn, stop, radius, bend } of PRESS_FLANKS) {
    for (const adjust of [0, -0.18, 0.18, -0.34, 0.34]) {
      const a = s.a + turn + adjust;
      const fx = Math.cos(a), fz = Math.sin(a), distance = reach(-fx, -fz, cx, cz);
      if (distance - stop < P.minDepth * 0.75) continue;
      const arm = { rx: cx - fx * distance, rz: cz - fz * distance, a, len: distance - stop, radius, bend, delay: P.stagger * (s.pressFlanks.length + 1) };
      const path = pressPath(arm, arm.len);
      if (path.some((segment) => occupied.some((other) => capsulesCrowd(segment, other)))) continue;
      s.pressFlanks.push(arm);
      occupied.push(...path);
      break;
    }
  }
}

export function pressArms(s: Spectacle): PressArm[] {
  if (s.kind !== SPECTACLE_KINDS.press) return [];
  return [{ rx: s.rx, rz: s.rz, a: s.a, len: s.len, radius: SPEC.press.radius, delay: 0, bend: Math.sin(s.a) > 0 ? -3.8 : 3.8 }, ...s.pressFlanks];
}

/** Along the lane's axis, from the membrane to the front of the rounded tip. */
export function fingerDepth(s: Spectacle, arm?: PressArm): number {
  const P = SPEC.press, t = s.t - (arm?.delay ?? 0), len = arm?.len ?? s.len;
  if (t < P.warn) return 0;
  if (t < PRESS_PULL_AT) return len;
  const pull = Math.min(1, (t - PRESS_PULL_AT) / P.retract);
  return len * (1 - pull) ** 2;
}

export interface Capsule { ax: number; az: number; bx: number; bz: number; r: number }

/** Signed lateral offset of the centerline, interpolated at the same knots as the floor shader. */
export function pressOffset(end: number, bend: number, along: number): number {
  const start = Math.max(0, end - SPEC.press.curveSpan);
  const q = Math.max(0, Math.min(1, (along - start) / (end - start)));
  const steps = SPEC.press.curveSteps, i = Math.floor(q * steps);
  const a = i / steps, b = Math.min(1, (i + 1) / steps);
  return bend * 6.75 * (a * a * (1 - a) + (b * b * (1 - b) - a * a * (1 - a)) * (q * steps - i));
}

/** The first section is straight at the membrane, then the lane bends and hooks back at its tip. */
export function pressPath(arm: PressArm, depth: number): Capsule[] {
  const { rx, rz, a, radius } = arm, dx = Math.cos(a), dz = Math.sin(a);
  const end = arm.len - radius, front = Math.min(end, depth - radius);
  const start = Math.max(0, end - SPEC.press.curveSpan);
  const stops = [Math.min(start, front)];
  for (let i = 1; i <= SPEC.press.curveSteps && stops[stops.length - 1]! + 1e-6 < front; i++) {
    stops.push(Math.min(front, start + (end - start) * i / SPEC.press.curveSteps));
  }
  let ax = rx - dx * SPEC.press.outside, az = rz - dz * SPEC.press.outside;
  return stops.map((x) => {
    const z = pressOffset(end, arm.bend, x), bx = rx + dx * x - dz * z, bz = rz + dz * x + dx * z;
    const segment = { ax, az, bx, bz, r: radius };
    ax = bx; az = bz;
    return segment;
  });
}

function nearestOnSegment(c: Capsule, x: number, z: number): [number, number] {
  const sx = c.bx - c.ax, sz = c.bz - c.az, len2 = sx * sx + sz * sz;
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - c.ax) * sx + (z - c.az) * sz) / len2)) : 0;
  return [c.ax + sx * t, c.az + sz * t];
}

/** Moves a point out of the finger, to just beyond its surface. Returns whether it moved. */
function pushOut(path: readonly Capsule[], p: { x: number; z: number }, pad: number): boolean {
  const need = path[0]!.r + pad;
  let best = need * need, dx = 0, dz = 0, found: Capsule | undefined;
  for (const c of path) {
    if (p.x < Math.min(c.ax, c.bx) - need || p.x > Math.max(c.ax, c.bx) + need ||
        p.z < Math.min(c.az, c.bz) - need || p.z > Math.max(c.az, c.bz) + need) continue;
    const [x, z] = nearestOnSegment(c, p.x, p.z);
    const sx = p.x - x, sz = p.z - z, d = sx * sx + sz * sz;
    if (d < best) { best = d; dx = sx; dz = sz; found = c; }
  }
  if (!found) return false;
  if (best < 1e-8) {
    const x = found.ax - found.bx, z = found.bz - found.az;
    const k = need / Math.hypot(x, z);
    p.x -= z * k; p.z -= x * k;
  } else {
    const k = need / Math.sqrt(best) - 1;
    p.x += dx * k; p.z += dz * k;
  }
  return true;
}

function capsulesCrowd(a: Capsule, b: Capsule): boolean {
  const gap = a.r + b.r + 2.45;
  const ux = a.bx - a.ax, uz = a.bz - a.az, vx = b.bx - b.ax, vz = b.bz - b.az;
  const cross = ux * vz - uz * vx;
  if (Math.abs(cross) > 1e-6) {
    const x = b.ax - a.ax, z = b.az - a.az;
    const s = (x * vz - z * vx) / cross, t = (x * uz - z * ux) / cross;
    if (s >= 0 && s <= 1 && t >= 0 && t <= 1) return true;
  }
  const near = (c: Capsule, x: number, z: number): boolean => {
    const [px, pz] = nearestOnSegment(c, x, z);
    return Math.hypot(px - x, pz - z) < gap;
  };
  return near(a, b.ax, b.az) || near(a, b.bx, b.bz) || near(b, a.ax, a.az) || near(b, a.bx, a.bz);
}

/** A spindle's pole positions, +1 and -1 along the axis. */
export function spindlePole(s: Spectacle, side: 1 | -1): [number, number] {
  return [s.x + Math.cos(s.a) * SPEC.spindle.half * side, s.z + Math.sin(s.a) * SPEC.spindle.half * side];
}

/** Where chromosome k is now: on the plate while the spindle holds, then drawn toward its pole. */
export function chromosomeAt(s: Spectacle, k: number): [number, number] {
  const S = SPEC.spindle, since = s.t - S.warn - S.hold;
  if (since <= 0) return [s.cx[k]!, s.cz[k]!];
  const [px, pz] = spindlePole(s, k % 2 === 0 ? 1 : -1);
  const f = smooth(since / S.pull);
  return [s.cx[k]! + (px - s.cx[k]!) * f, s.cz[k]! + (pz - s.cz[k]!) * f];
}

/** The turning beams of one pole: the angle of each, as a start for the renderer and the collision check alike. */
export function rayAngle(s: Spectacle, side: 1 | -1, j: number): number {
  return s.a + (side === 1 ? 0 : Math.PI) + side * SPEC.spindle.spin * s.t + (j * Math.PI * 2) / SPEC.spindle.rays;
}

export function stepSpectacle(w: World, dt: number): void {
  const s = w.spec;
  if (s.kind < 0) return;
  s.t += dt;
  if (s.kind === SPECTACLE_KINDS.pore) stepPore(w);
  else if (s.kind === SPECTACLE_KINDS.spindle) stepSpindle(w, dt);
  else stepPress(w, dt);
  if (s.t >= (SPECTACLE_LENGTH[s.kind as 4 | 5 | 6] ?? 0)) {
    pushEvent(w, { t: 'spec', kind: s.kind, phase: 2, x: s.x, z: s.z });
    s.kind = -1;
  }
}

function stepPore(w: World): void {
  const s = w.spec, P = SPEC.pore;
  if (s.struck || s.t < P.warn) return;
  s.struck = true;
  const e = w.enemies, g0 = w.gems.n;
  for (let i = 0; i < e.n; i++) {
    if (!e.alive[i] || Math.hypot(e.x[i]! - s.x, e.z[i]! - s.z) > P.radius) continue;
    const boss = e.type[i] === EnemyType.Boss;
    damageEnemy(w, i, boss ? e.hp[i]! * P.boss : e.hp[i]! * 4 + 10, { area: true, raw: true, mark: 1 });
  }
  for (let k = g0; k < w.gems.n; k++) w.gems.value[k] = w.gems.value[k]! * P.bonus;
  const p = w.player;
  if (Math.hypot(p.x - s.x, p.z - s.z) < P.radius) hurtNonLethal(w, w.stats.maxHp * P.hit);
  pushEvent(w, { t: 'spec', kind: s.kind, phase: 1, x: s.x, z: s.z });
}

/** Takes up to `amount` of the pool but never the last point of it, allowing for what the hit multiplies it by. */
function hurtNonLethal(w: World, amount: number): void {
  const p = w.player;
  const cap = Math.max(0, p.hp - 1) / (w.loan ? w.loan.amp : 1);
  if (cap > 0) hurtPlayer(w, Math.min(amount, cap), CAUSE.Spectacle);
}

function stepSpindle(w: World, dt: number): void {
  const s = w.spec, S = SPEC.spindle, p = w.player, e = w.enemies;
  if (!s.struck && s.t >= S.warn + S.hold) {
    s.struck = true;
    pushEvent(w, { t: 'spec', kind: s.kind, phase: 1, x: s.x, z: s.z });
  }
  const live = s.t >= S.warn && s.t < S.warn + S.hold + S.pull;
  if (live) {
    for (let k = 0; k < S.chromosomes; k++) {
      if (!s.calive[k]) continue;
      const [cx, cz] = chromosomeAt(s, k);
      const playerDistance = Math.hypot(p.x - cx, p.z - cz);
      let closest = Math.min(playerDistance, S.grab), enemy = -1;
      for (let i = 0; i < e.n; i++) {
        if (!e.alive[i]) continue;
        const d = Math.hypot(e.x[i]! - cx, e.z[i]! - cz);
        if (d < closest || (d === closest && enemy < 0 && playerDistance > S.grab)) { closest = d; enemy = i; }
      }
      if (enemy < 0 && playerDistance > S.grab) continue;
      s.calive[k] = 0;
      if (enemy >= 0) {
        const fight = fightOf(w, e.uid[enemy]!);
        const isBoss = fight !== null;
        const share = e.hp[enemy]! / e.maxHp[enemy]!;
        e.chromosomes[enemy] = Math.min(65535, e.chromosomes[enemy]! + 1);
        e.power[enemy] = e.power[enemy]! * CHROMOSOME_BOOST;
        e.maxHp[enemy] = e.maxHp[enemy]! * CHROMOSOME_BOOST;
        e.hp[enemy] = isBoss ? e.maxHp[enemy]! * (share < BOSS_CHROMOSOME_REFILL.split ? BOSS_CHROMOSOME_REFILL.hurt : BOSS_CHROMOSOME_REFILL.healthy) : e.maxHp[enemy]!;
        e.boostedRadius = Math.max(e.boostedRadius, ENEMY_DEFS[e.type[enemy]!]!.radius * e.power[enemy]!);
        if (fight) { fight.maxHp = e.maxHp[enemy]!; fight.hp = e.hp[enemy]!; }
        pushEvent(w, { t: 'chromosomeBoost', x: cx, z: cz });
        continue;
      }
      pushEvent(w, { t: 'pickup', x: cx, z: cz });
      addXp(w, Math.max(4, Math.round(xpNeeded(w.level) * S.value)));
      if (w.status !== 'running') return;
    }
    s.tick -= dt;
    if (s.tick <= 0) {
      s.tick = S.rayEvery;
      for (const side of [1, -1] as const) {
        const [px, pz] = spindlePole(s, side);
        for (let j = 0; j < S.rays; j++) {
          const a = rayAngle(s, side, j), dx = Math.cos(a), dz = Math.sin(a);
          const hitsRay = (x: number, z: number, pad: number): boolean => {
            const t = Math.min(S.rayLen, Math.max(0, (x - px) * dx + (z - pz) * dz));
            return Math.hypot(x - (px + dx * t), z - (pz + dz * t)) < S.rayHalf + pad;
          };
          for (let i = 0; i < e.n; i++) {
            if (e.alive[i] && hitsRay(e.x[i]!, e.z[i]!, 0.4)) damageEnemy(w, i, S.rayDamage * hpScale(w.time), { area: true, raw: true });
          }
          if (hitsRay(p.x, p.z, 0.3)) hurtPlayer(w, S.rayHurt * contactScale(w.time), CAUSE.Spectacle);
        }
      }
    }
  }
}

function stepPress(w: World, dt: number): void {
  const s = w.spec, arms = pressArms(s), prev = s.t - dt;
  const bossReady = s.tick <= 0;
  s.tick = Math.max(0, s.tick - dt);
  for (const arm of arms) {
    const dropAt = SPEC.press.warn + arm.delay, pullAt = PRESS_PULL_AT + arm.delay;
    if (prev < dropAt && s.t >= dropAt) landFinger(w, arm, bossReady);
    if (prev < pullAt && s.t >= pullAt) yankFinger(w, arm);
  }
  const drag = s.pressPlayerDrag;
  if (drag && drag.left > 0) dragTowardMembrane(w.player, drag, dt);
  if (s.pressDraggedEnemies.size > 0) {
    const e = w.enemies;
    for (let i = 0; i < e.n; i++) {
      const drag = s.pressDraggedEnemies.get(e.uid[i]!);
      if (!e.alive[i] || !drag || drag.left <= 0) continue;
      const target = { x: e.x[i]!, z: e.z[i]! };
      dragTowardMembrane(target, drag, dt);
      e.x[i] = target.x; e.z[i] = target.z;
    }
  }
  for (const arm of arms) {
    const depth = fingerDepth(s, arm);
    if (depth > 0) pushFinger(w, pressPath(arm, depth), arm.radius);
  }
}

function dragTowardMembrane(p: { x: number; z: number }, drag: PressDrag, dt: number): void {
  const left = Math.max(0, drag.left - dt);
  const portion = (drag.left ** 2 - left ** 2) / SPEC.press.pullTime ** 2;
  const x = p.x + drag.x * portion, z = p.z + drag.z * portion;
  const scale = discScale(x, z, CELL_RADIUS);
  p.x = x * scale; p.z = z * scale;
  drag.left = left;
}

function landFinger(w: World, arm: PressArm, bossReady: boolean): void {
  const s = w.spec, P = SPEC.press, tip = pressPath(arm, arm.len).at(-1)!;
  const e = w.enemies, p = w.player;
  const tipR = arm.radius + 1.1;
  for (let i = 0; i < e.n; i++) {
    if (!e.alive[i] || Math.hypot(e.x[i]! - tip.bx, e.z[i]! - tip.bz) > tipR) continue;
    const boss = e.type[i] === EnemyType.Boss;
    if (boss && !bossReady) continue;
    damageEnemy(w, i, boss ? e.hp[i]! * P.boss : e.hp[i]! * 4 + 10, { area: true, raw: true, mark: 1 });
    if (boss) s.tick = 1;
  }
  if (!s.struck && Math.hypot(p.x - tip.bx, p.z - tip.bz) < tipR + 0.4) {
    s.struck = true;
    hurtNonLethal(w, w.stats.maxHp * P.crush);
  }
  pushEvent(w, { t: 'spec', kind: s.kind, phase: 1, x: tip.bx, z: tip.bz });
}

function yankFinger(w: World, arm: PressArm): void {
  const s = w.spec, P = SPEC.press, path = pressPath(arm, arm.len), tip = path[path.length - 1]!;
  const p = w.player, e = w.enemies;
  const reach = arm.radius + P.pullReach;
  const alongLane = (x: number, z: number): [number, number] | null => {
    let best = reach ** 2, segment: Capsule | undefined;
    for (const c of path) {
      const [bx, bz] = nearestOnSegment(c, x, z);
      const d = (x - bx) ** 2 + (z - bz) ** 2;
      if (d <= best) { best = d; segment = c; }
    }
    if (!segment) return null;
    const dx = segment.ax - segment.bx, dz = segment.az - segment.bz, length = Math.hypot(dx, dz);
    return [dx / length, dz / length];
  };
  if (!s.pressPlayerDrag) {
    const direction = alongLane(p.x, p.z);
    if (direction) {
      s.pressPlayerDrag = { x: P.pullDistance * direction[0], z: P.pullDistance * direction[1], left: P.pullTime };
      hurtNonLethal(w, w.stats.maxHp * P.pullHit);
    }
  }
  for (let i = 0; i < e.n; i++) {
    const uid = e.uid[i]!;
    if (!e.alive[i] || s.pressDraggedEnemies.has(uid)) continue;
    const direction = alongLane(e.x[i]!, e.z[i]!);
    if (!direction) continue;
    const boss = e.type[i] === EnemyType.Boss;
    const distance = P.pullDistance * (boss ? 0.38 : 1);
    s.pressDraggedEnemies.set(uid, { x: direction[0] * distance, z: direction[1] * distance, left: P.pullTime });
    damageEnemy(w, i, e.hp[i]! * (boss ? P.pullBoss : P.pullEnemy), { area: true, raw: true, mark: 1, chip: true });
  }
  pushEvent(w, { t: 'spec', kind: s.kind, phase: 3, x: tip.bx, z: tip.bz });
}

function pushFinger(w: World, path: readonly Capsule[], radius: number): void {
  const e = w.enemies, p = w.player;
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const q of path) {
    minX = Math.min(minX, q.ax, q.bx); minZ = Math.min(minZ, q.az, q.bz);
    maxX = Math.max(maxX, q.ax, q.bx); maxZ = Math.max(maxZ, q.az, q.bz);
  }
  const reach = radius + 0.5;
  const near = (x: number, z: number): boolean => x >= minX - reach && x <= maxX + reach && z >= minZ - reach && z <= maxZ + reach;
  for (let pass = 0; pass < 3; pass++) {
    if (pushOut(path, p, 0.5)) {
      const sc = discScale(p.x, p.z, CELL_RADIUS);
      p.x *= sc; p.z *= sc;
    }
    for (let i = 0; i < e.n; i++) {
      if (!e.alive[i] || !near(e.x[i]!, e.z[i]!)) continue;
      const q = { x: e.x[i]!, z: e.z[i]! };
      if (pushOut(path, q, 0.4)) { e.x[i] = q.x; e.z[i] = q.z; }
    }
    const g = w.gems;
    for (let k = 0; k < g.n; k++) {
      if (!near(g.x[k]!, g.z[k]!)) continue;
      const q = { x: g.x[k]!, z: g.z[k]! };
      if (pushOut(path, q, 0.3)) { g.x[k] = q.x; g.z[k] = q.z; }
    }
  }
}
