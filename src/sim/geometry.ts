import { CELL_RADIUS, MT_COUNT, MT_INNER, MT_LANE, MT_OFFSET } from './config.ts';

/** Factor that pulls a point back inside a disc around the origin, keeping its direction from the centre. */
export function discScale(x: number, z: number, r: number): number {
  const d2 = x * x + z * z;
  return d2 > r * r ? r / Math.sqrt(d2) : 1;
}

/**
 * True when a walker at (x, z) heading along (ix, iz) is on a microtubule lane and moving along it in the given
 * sense: +1 toward the cell edge (the plus ends), -1 toward the centre (the minus ends).
 */
export function onTrack(x: number, z: number, ix: number, iz: number, sense: 1 | -1): boolean {
  const r = Math.hypot(x, z);
  if (r < MT_INNER || r > CELL_RADIUS) return false;
  if (((ix * x + iz * z) / r) * sense < 0.7) return false;
  const step = (Math.PI * 2) / MT_COUNT;
  let a = Math.atan2(z, x) - MT_OFFSET;
  a -= Math.round(a / step) * step;
  return Math.abs(Math.sin(a)) * r <= MT_LANE;
}
