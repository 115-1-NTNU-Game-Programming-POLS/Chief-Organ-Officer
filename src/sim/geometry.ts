import { CELL_RADIUS, REGION_CORTEX_WIDTH, REGION_ER_RADIUS } from './config.ts';

/** 0 open cytoplasm, 1 perinuclear zone (nucleus and rough ER), 2 actin cortex band under the membrane. */
export const REGION = { cytoplasm: 0, perinuclear: 1, cortex: 2 } as const;
export function regionAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  if (r < REGION_ER_RADIUS) return REGION.perinuclear;
  if (r > CELL_RADIUS - REGION_CORTEX_WIDTH) return REGION.cortex;
  return REGION.cytoplasm;
}

/** Factor that pulls a point back inside a disc around the origin, keeping its direction from the centre. */
export function discScale(x: number, z: number, r: number): number {
  const d2 = x * x + z * z;
  return d2 > r * r ? r / Math.sqrt(d2) : 1;
}
