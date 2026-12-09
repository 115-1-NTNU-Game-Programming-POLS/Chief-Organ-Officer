import {
  BILE_LIFE, BILE_RADIUS, BILE_WARNING, FLOW_DURATION, GAS_FIRST_AT, GAS_WARNING, MAX_GEMS, MAX_ZONES, MEAL_DURATION,
  TERRAIN_FIRST_AT, TERRAIN_GAP_MAX, TERRAIN_GAP_MIN,
} from './config.ts';
import { pushEvent } from './combat.ts';
import { CELL_RADIUS } from './config.ts';
import { discScale } from './geometry.ts';
import { spawnBurst } from './enemies.ts';
import { SPECTACLE_FIRST_AT, SPECTACLE_KINDS, spectacleActive, startSpectacle } from './spectacle.ts';
import type { World } from './world.ts';

/** Terrain events in the order the `terrain` event reports them. Internal ids are predecessor names: meal = 養分湧入, flow = 細胞質流動, bile = 氧化壓力區, gas = 病毒附著. */
export const TERRAIN_KINDS = ['meal', 'flow', 'bile', 'gas', 'pore', 'spindle', 'press'] as const;
export type TerrainKind = (typeof TERRAIN_KINDS)[number];

const WEIGHTS: Record<TerrainKind, number> = { meal: 0.3, flow: 0.3, bile: 0.25, gas: 0.15, pore: 0.2, spindle: 0.2, press: 0.15 };

const isSpectacle = (k: TerrainKind): boolean => TERRAIN_KINDS.indexOf(k) >= SPECTACLE_KINDS.pore;

export function pickTerrain(w: World): TerrainKind {
  const pool = TERRAIN_KINDS.filter((k) => (k !== 'gas' || w.time >= GAS_FIRST_AT) && (!isSpectacle(k) || (w.time >= SPECTACLE_FIRST_AT && !spectacleActive(w))));
  let r = w.rng.next() * pool.reduce((a, k) => a + WEIGHTS[k], 0);
  for (const k of pool) if ((r -= WEIGHTS[k]) < 0) return k;
  return pool[pool.length - 1]!;
}

/** A point at (x, z) pulled one unit inside the membrane. */
const inside = (x: number, z: number): [number, number] => {
  const s = discScale(x, z, CELL_RADIUS - 1);
  return [x * s, z * s];
};

function startEvent(w: World, kind: TerrainKind): void {
  const p = w.player;
  if (isSpectacle(kind)) {
    pushEvent(w, { t: 'terrain', kind: TERRAIN_KINDS.indexOf(kind), x: p.x, z: p.z });
    startSpectacle(w, TERRAIN_KINDS.indexOf(kind));
    return;
  }
  switch (kind) {
    case 'meal': {
      w.timers.xpBoost = Math.max(w.timers.xpBoost, MEAL_DURATION);
      const g = w.gems;
      for (let k = 0; k < 10 && g.n < MAX_GEMS; k++) {
        const a = (k / 10) * Math.PI * 2;
        const [gx, gz] = inside(p.x + Math.cos(a) * 5, p.z + Math.sin(a) * 5);
        g.x[g.n] = gx; g.z[g.n] = gz; g.value[g.n] = 2; g.pull[g.n] = 0;
        g.n++;
      }
      break;
    }
    case 'flow':
      w.timers.flow = Math.max(w.timers.flow, FLOW_DURATION);
      break;
    case 'bile': {
      const count = w.time > 300 ? 4 : 3;
      const turn = w.rng.next() * Math.PI * 2;
      for (let k = 0; k < count && w.zones.n < MAX_ZONES; k++) {
        const a = turn + (k / count) * Math.PI * 2 + w.rng.range(-0.3, 0.3);
        const d = w.rng.range(6, 13);
        const z = w.zones, i = z.n++;
        z.kind[i] = 2;
        [z.x[i], z.z[i]] = inside(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d);
        z.r[i] = BILE_RADIUS; z.delay[i] = BILE_WARNING; z.life[i] = BILE_LIFE; z.tick[i] = 0; z.hp[i] = z.hpMax[i] = 0;
      }
      break;
    }
    case 'gas':
      w.terrain.gasAt = w.time + GAS_WARNING;
      break;
  }
  pushEvent(w, { t: 'terrain', kind: TERRAIN_KINDS.indexOf(kind), x: p.x, z: p.z });
}

export function updateTerrain(w: World): void {
  const t = w.terrain;
  if (w.time >= t.nextAt) {
    t.nextAt = w.time + w.rng.range(TERRAIN_GAP_MIN, TERRAIN_GAP_MAX);
    startEvent(w, pickTerrain(w));
  }
  if (t.gasAt > 0 && w.time >= t.gasAt) {
    t.gasAt = -1;
    spawnBurst(w, 18);
    pushEvent(w, { t: 'pulse', x: w.player.x, z: w.player.z, radius: 10, tone: 0 });
  }
}

export { TERRAIN_FIRST_AT };
