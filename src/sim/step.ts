import { DT, FLOW_SPEED, WORLD_HALF } from './config.ts';
import { updateBlasts, updateBoss } from './boss.ts';
import { updateBacklash, updateRest, updateTimers } from './debt.ts';
import { compactEnemies, moveEnemies, updateReforms, updateSpawner } from './enemies.ts';
import { updateAdaptation, updateGems } from './progression.ts';
import { updateShots } from './shots.ts';
import { updateTerrain } from './terrain.ts';
import { rebuildGrid } from './spatial.ts';
import { updateDuties, updateProjectiles, updateWeapons, updateZones } from './weapons.ts';
import type { World } from './world.ts';

export interface Input {
  x: number;
  z: number;
}

export function stepWorld(w: World, input: Input): void {
  if (w.status !== 'running') return;
  const p = w.player;
  w.tick++;
  w.time = w.tick * DT;

  p.px = p.x; p.pz = p.z;
  let ix = input.x, iz = input.z;
  const len = Math.hypot(ix, iz);
  if (len > 0) {
    ix /= len; iz /= len;
    p.dirX = ix; p.dirZ = iz;
    const speed = w.stats.speed * (w.timers.stress > 0 ? 1.2 : 1) * (w.timers.rush > 0 ? 1.5 : 1) * (w.timers.flow > 0 ? FLOW_SPEED : 1) * (w.timers.sick > 0 ? w.timers.sickSlow : 1);
    p.x = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, p.x + ix * speed * DT));
    p.z = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, p.z + iz * speed * DT));
  }
  if (p.invuln > 0) p.invuln -= DT;
  if (w.stats.regen > 0) p.hp = Math.min(w.stats.maxHp, p.hp + w.stats.regen * DT);

  updateTimers(w, DT);
  updateBacklash(w);
  updateRest(w, DT);
  updateTerrain(w);
  updateBoss(w, DT);
  updateBlasts(w, DT);
  updateSpawner(w, DT);
  updateReforms(w, DT);
  rebuildGrid(w.grid, w.enemies.x, w.enemies.z, w.enemies.n);
  moveEnemies(w, DT);
  updateShots(w, DT);
  if (w.status !== 'running') return;
  updateWeapons(w, DT);
  updateDuties(w, DT);
  updateProjectiles(w, DT);
  updateZones(w, DT);
  compactEnemies(w);
  updateGems(w, DT);
  updateAdaptation(w);
}
