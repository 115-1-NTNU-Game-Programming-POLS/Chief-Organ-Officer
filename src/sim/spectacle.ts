import { CELL_RADIUS } from './config.ts';
import { CAUSE, EnemyType } from './data.ts';
import { damageEnemy, hurtPlayer, pushEvent } from './combat.ts';
import { hpScale, contactScale } from './difficulty.ts';
import { discScale } from './geometry.ts';
import { addXp, xpNeeded } from './progression.ts';
import type { Spectacle, World } from './world.ts';

/**
 * Three large random events, drawn from the terrain pool once the run has settled: a killing ring, a dividing cell's spindle, and a
 * finger-shaped push on the membrane. Only one runs at a time. Each is schematic: the sizes are exaggerated so that a ring or a spindle
 * fills a good part of the screen. The wording and the sources are in docs/design.md and docs/factcheck.md.
 */
export const SPECTACLE_KINDS = { pore: 4, spindle: 5, press: 6 } as const;
export const SPECTACLE_FIRST_AT = 200;

export const SPEC = {
  /** A ring that assembles for `warn` seconds and then kills what stands in it; the walker loses `hit` of its pool but never the last point of it. */
  pore: { radius: 8.5, warn: 3.5, linger: 2.4, hit: 0.35, bonus: 2, boss: 0.12, reach: 20 },
  /** Two poles `half` from the middle, `chromosomes` worth `value` of a level each, three beams per pole turning at `spin`. */
  spindle: {
    half: 9, chromosomes: 7, spacing: 2.0, warn: 2.5, hold: 7, pull: 1.5, fade: 1.5, rayLen: 11.5, rays: 3, spin: 0.7, rayHalf: 0.55,
    rayEvery: 0.3, rayDamage: 4, rayHurt: 4, value: 0.25, grab: 1.4, edge: 16,
  },
  /** A finger `radius` wide pushed in from the membrane along a lane shown for `warn` seconds, then held, then withdrawn. */
  press: { radius: 3.2, warn: 3, thrust: 0.9, hold: 3, retract: 1.5, minLen: 30, minDepth: 12, crush: 0.25, boss: 0.12, outside: 10, tipMargin: 8 },
} as const;

export const SPECTACLE_LENGTH = {
  [SPECTACLE_KINDS.pore]: SPEC.pore.warn + SPEC.pore.linger,
  [SPECTACLE_KINDS.spindle]: SPEC.spindle.warn + SPEC.spindle.hold + SPEC.spindle.pull + SPEC.spindle.fade,
  [SPECTACLE_KINDS.press]: SPEC.press.warn + SPEC.press.thrust + SPEC.press.hold + SPEC.press.retract,
} as const;

const JITTER = [0.3, -0.2, 0.1, -0.3, 0.2, -0.1, 0.25, -0.25];
const smooth = (x: number): number => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };

export function emptySpectacle(): Spectacle {
  return {
    kind: -1, t: 0, x: 0, z: 0, a: 0, struck: false, tick: 0, rx: 0, rz: 0, len: 0,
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
  const reach = (x: number, z: number): number => {
    const b = p.x * x + p.z * z;
    return -b + Math.sqrt(b * b + R * R - p.x * p.x - p.z * p.z);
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
}

/** How far the front of the finger has come in from the membrane, in world units; nothing shows until the warning is over. It bursts in and slows, so the last stretch is seen. */
export function fingerDepth(s: Spectacle): number {
  const P = SPEC.press, t = s.t;
  if (t < P.warn) return 0;
  const t1 = t - P.warn;
  if (t1 < P.thrust) return s.len * (1 - (1 - t1 / P.thrust) ** 3);
  const t2 = t1 - P.thrust;
  if (t2 < P.hold) return s.len;
  const t3 = t2 - P.hold;
  return s.len * (1 - smooth(t3 / P.retract));
}

export interface Capsule { ax: number; az: number; bx: number; bz: number; r: number }

/** The part of the finger that pushes things away: a segment from outside the membrane to the centre of its rounded end, and a radius. Null when none runs. */
export function fingerCapsule(w: World): Capsule | null {
  const s = w.spec;
  if (s.kind !== SPECTACLE_KINDS.press) return null;
  const dx = Math.cos(s.a), dz = Math.sin(s.a), depth = fingerDepth(s);
  return {
    ax: s.rx - dx * SPEC.press.outside, az: s.rz - dz * SPEC.press.outside,
    bx: s.rx + dx * (depth - SPEC.press.radius), bz: s.rz + dz * (depth - SPEC.press.radius), r: SPEC.press.radius,
  };
}

function nearestOnSegment(c: Capsule, x: number, z: number): [number, number] {
  const sx = c.bx - c.ax, sz = c.bz - c.az, len2 = sx * sx + sz * sz;
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - c.ax) * sx + (z - c.az) * sz) / len2)) : 0;
  return [c.ax + sx * t, c.az + sz * t];
}

/** Moves a point out of the finger, to just beyond its surface. Returns whether it moved. */
function pushOut(c: Capsule, p: { x: number; z: number }, pad: number, ox: number, oz: number): boolean {
  const [qx, qz] = nearestOnSegment(c, p.x, p.z);
  let dx = p.x - qx, dz = p.z - qz;
  const d = Math.hypot(dx, dz), need = c.r + pad;
  if (d >= need) return false;
  if (d < 1e-4) { dx = ox; dz = oz; } else { dx /= d; dz /= d; }
  p.x = qx + dx * need; p.z = qz + dz * need;
  return true;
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
      if (Math.hypot(p.x - cx, p.z - cz) > S.grab) continue;
      s.calive[k] = 0;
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
  const s = w.spec, P = SPEC.press, c = fingerCapsule(w)!;
  const thrusting = s.t >= P.warn && s.t < P.warn + P.thrust;
  const e = w.enemies, p = w.player;
  const before = s.tick;
  s.tick = Math.max(0, s.tick - dt);
  if (thrusting) {
    const tipR = P.radius + 1.1;
    for (let i = 0; i < e.n; i++) {
      if (!e.alive[i] || Math.hypot(e.x[i]! - c.bx, e.z[i]! - c.bz) > tipR) continue;
      const boss = e.type[i] === EnemyType.Boss;
      if (boss && before > 0) continue;
      damageEnemy(w, i, boss ? e.hp[i]! * P.boss : e.hp[i]! * 4 + 10, { area: true, raw: true, mark: 1 });
      if (boss) s.tick = 1;
    }
    if (!s.struck && Math.hypot(p.x - c.bx, p.z - c.bz) < tipR + 0.4) {
      s.struck = true;
      hurtNonLethal(w, w.stats.maxHp * P.crush);
    }
    if (s.t - dt < P.warn) pushEvent(w, { t: 'spec', kind: s.kind, phase: 1, x: c.bx, z: c.bz });
  }
  const ox = -Math.sin(s.a), oz = Math.cos(s.a);
  for (let pass = 0; pass < 2; pass++) {
    if (pushOut(c, p, 0.5, ox, oz)) {
      const sc = discScale(p.x, p.z, CELL_RADIUS);
      p.x *= sc; p.z *= sc;
    }
    for (let i = 0; i < e.n; i++) {
      if (!e.alive[i]) continue;
      const q = { x: e.x[i]!, z: e.z[i]! };
      if (pushOut(c, q, 0.4, ox, oz)) { e.x[i] = q.x; e.z[i] = q.z; }
    }
    const g = w.gems;
    for (let k = 0; k < g.n; k++) {
      const q = { x: g.x[k]!, z: g.z[k]! };
      if (pushOut(c, q, 0.3, ox, oz)) { g.x[k] = q.x; g.z[k] = q.z; }
    }
  }
}
