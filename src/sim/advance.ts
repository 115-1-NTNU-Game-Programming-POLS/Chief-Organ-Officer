import { CELL_RADIUS } from './config.ts';
import { EnemyType, isBossType } from './data.ts';
import { pushEvent } from './combat.ts';
import { discScale } from './geometry.ts';
import type { World } from './world.ts';

/** Pulse tone numbers understood by the renderer. */
const SLIDE_TONE = 6, PULL_TONE = 7;

/** The branches that move enemies: kinesin-5 pushes them out, the cortical dynein draws them in. */
export function updateAdvance(w: World, dt: number): void {
  const slide = w.adv.slide, spec = slide ?? w.adv.pull;
  if (!spec) return;
  w.advCd -= dt;
  if (w.advCd > 0) return;
  const e = w.enemies, p = w.player, r2 = spec.radius * spec.radius;
  let moved = 0;
  for (let i = 0; i < e.n; i++) {
    if (!e.alive[i] || isBossType(e.type[i]!)) continue;
    const dx = e.x[i]! - p.x, dz = e.z[i]! - p.z, q = dx * dx + dz * dz;
    if (q > r2) continue;
    const d = Math.sqrt(q) || 0.01;
    const step = slide ? spec.dist : Math.min(spec.dist, Math.max(0, d - 1.2));
    const sign = slide ? 1 : -1;
    const nx = e.x[i]! + (dx / d) * step * sign, nz = e.z[i]! + (dz / d) * step * sign;
    const s = discScale(nx, nz, CELL_RADIUS);
    e.x[i] = nx * s;
    e.z[i] = nz * s;
    if (slide) e.slow[i] = Math.max(e.slow[i]!, 1);
    else if (spec.stun) { e.stun[i] = Math.max(e.stun[i]!, spec.stun); e.vx[i] = 0; e.vz[i] = 0; }
    moved++;
  }
  if (moved === 0) return;
  w.advCd = spec.every;
  pushEvent(w, { t: 'pulse', x: p.x, z: p.z, radius: spec.radius, tone: slide ? SLIDE_TONE : PULL_TONE });
}
