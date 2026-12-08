import { TRAIL_CAP, TRAIL_SLOW } from './config.ts';
import { CHARACTER_DEFS } from './data.ts';
import { queryGrid } from './spatial.ts';
import type { World } from './world.ts';

/** Drops a bead of newly made strand every `spacing` units walked, ages the beads, and slows the enemies standing in any of them. */
export function updateTrail(w: World, dt: number): void {
  const spec = CHARACTER_DEFS[w.character].trail;
  if (!spec) return;
  const t = w.trail, p = w.player, e = w.enemies;
  for (let k = t.n - 1; k >= 0; k--) {
    t.life[k] = t.life[k]! - dt;
    if (t.life[k]! > 0) continue;
    const last = --t.n;
    if (k !== last) { t.x[k] = t.x[last]!; t.z[k] = t.z[last]!; t.r[k] = t.r[last]!; t.life[k] = t.life[last]!; }
  }
  if (Math.hypot(p.x - t.lastX, p.z - t.lastZ) >= spec.spacing) {
    t.lastX = p.x; t.lastZ = p.z;
    if (t.n < TRAIL_CAP) {
      const k = t.n++, grow = 1 + w.adv.trail;
      t.x[k] = p.x; t.z[k] = p.z; t.r[k] = spec.radius * (1 + w.adv.trail * 0.5); t.life[k] = spec.life * grow;
    }
  }
  for (let k = 0; k < t.n; k++) {
    const cnt = queryGrid(w.grid, e.x, e.z, t.x[k]!, t.z[k]!, t.r[k]!, w.scratch);
    for (let c = 0; c < cnt; c++) {
      const i = w.scratch[c]!;
      if (e.alive[i]) e.slow[i] = Math.max(e.slow[i]!, TRAIL_SLOW);
    }
  }
}
