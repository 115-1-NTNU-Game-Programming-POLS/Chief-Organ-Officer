import { CELL_RADIUS, MT_INNER, MT_LANES, MT_SEED } from './config.ts';
import { createRng } from './rng.ts';

const TAU = Math.PI * 2;

/**
 * One microtubule. Its direction at radius r is `a0 + sweep * (r - r0) / (CELL_RADIUS - r0) + amp / (r + 20) * sin(freq * r + phase)`,
 * so `amp` is roughly how far, in world units, the lane wanders sideways.
 * `createCellMaterial` evaluates the same formula on the GPU, so the drawn lane and the lane that boosts are one thing.
 */
export interface Lane {
  a0: number;
  r0: number;
  r1: number;
  half: number;
  sweep: number;
  amp: number;
  freq: number;
  phase: number;
  /** Used only to draw: brightness and where in its dash cycle the lane starts. */
  bright: number;
  dash: number;
}

/** A lane is ignored beyond this many radians from the point, which also keeps the far side of the cell out of the test. */
const NEAR = 0.9;

/**
 * The shader only looks at lanes n-1 .. n+2 for a point in sector n of the regular spacing, so every lane has to stay
 * within this many sectors of its regular place, including its half width at the start; test/lanes.test.ts holds the bound.
 */
export const LANE_WINDOW = { before: 1, after: 2 } as const;

function makeLanes(): readonly Lane[] {
  const rng = createRng(MT_SEED);
  const step = TAU / MT_LANES;
  const lanes: Lane[] = [];
  for (let i = 0; i < MT_LANES; i++) {
    const r0 = MT_INNER + 10 * rng.next();
    const reach = CELL_RADIUS - 3 - 40 * rng.next() ** 3;
    lanes.push({
      a0: i * step + (rng.next() - 0.5) * 0.5 * step,
      r0,
      r1: Math.max(reach, r0 + 40),
      half: 1.2 + 0.7 * rng.next(),
      sweep: (rng.next() - 0.5) * 0.44,
      amp: 1.8 + 2.4 * rng.next(),
      freq: 0.055 + 0.07 * rng.next(),
      phase: rng.next() * TAU,
      bright: 0.7 + 0.5 * rng.next(),
      dash: rng.next() * TAU,
    });
  }
  return lanes;
}

export const LANES: readonly Lane[] = makeLanes();

export function laneAngle(l: Lane, r: number): number {
  return l.a0 + (l.sweep * (r - l.r0)) / (CELL_RADIUS - l.r0) + (l.amp / (r + 20)) * Math.sin(l.freq * r + l.phase);
}

/** Change of direction per unit of radius. */
function laneSlope(l: Lane, r: number): number {
  const u = l.freq * r + l.phase;
  return l.sweep / (CELL_RADIUS - l.r0) + (l.amp * l.freq * Math.cos(u)) / (r + 20) - (l.amp * Math.sin(u)) / ((r + 20) * (r + 20));
}

/** A point on the lane's centre line. */
export function lanePoint(l: Lane, r: number): { x: number; z: number } {
  const a = laneAngle(l, r);
  return { x: Math.cos(a) * r, z: Math.sin(a) * r };
}

/** Unit vector along the lane toward the plus end (the membrane) at radius r. */
export function laneHeading(l: Lane, r: number): { x: number; z: number } {
  const a = laneAngle(l, r), k = r * laneSlope(l, r);
  const x = Math.cos(a) - k * Math.sin(a), z = Math.sin(a) + k * Math.cos(a);
  const len = Math.hypot(x, z);
  return { x: x / len, z: z / len };
}

/** Whether a point at radius r and polar angle `ang` lies on the lane, wherever the walker is heading. */
export function onLane(l: Lane, r: number, ang: number): boolean {
  if (r < l.r0 || r > l.r1) return false;
  let d = laneAngle(l, r) - ang;
  d -= TAU * Math.floor(d / TAU + 0.5);
  return Math.abs(d) <= NEAR && Math.abs(Math.sin(d)) * r <= l.half;
}

/** Index of a lane under the point, or -1; ignores the heading. */
export function laneAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  if (r < MT_INNER || r > CELL_RADIUS) return -1;
  const ang = Math.atan2(z, x);
  for (let i = 0; i < LANES.length; i++) if (onLane(LANES[i]!, r, ang)) return i;
  return -1;
}

/**
 * True when a walker at (x, z) heading along the unit vector (ix, iz) is on a microtubule and moving along it in the
 * given sense: +1 toward the cell edge (the plus ends), -1 toward the centre (the minus ends).
 */
export function onTrack(x: number, z: number, ix: number, iz: number, sense: 1 | -1): boolean {
  const r = Math.hypot(x, z);
  if (r < MT_INNER || r > CELL_RADIUS) return false;
  const ang = Math.atan2(z, x);
  for (let i = 0; i < LANES.length; i++) {
    const l = LANES[i]!;
    if (!onLane(l, r, ang)) continue;
    const h = laneHeading(l, r);
    if ((ix * h.x + iz * h.z) * sense >= 0.7) return true;
  }
  return false;
}
