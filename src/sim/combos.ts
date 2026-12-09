import { MAX_PROJECTILES } from './config.ts';
import { damageEnemy } from './combat.ts';
import { antibody, hasMod, macrophage, stepsOf } from './data.ts';
import { queryGrid } from './spatial.ts';
import { SYN, showSynergy, synOn, synergyIndex } from './synergy.ts';
import type { World } from './world.ts';

/** A mark-carrying hit by a chain or a barrel passes the mark on to the neighbours and hurts them. */
export function chainPulse(w: World, i: number, dmg: number): void {
  if (!synOn(w, 'chain') || w.synCd[synergyIndex('chain')]! > 0) return;
  const e = w.enemies, x = e.x[i]!, z = e.z[i]!;
  w.synCd[synergyIndex('chain')] = SYN.chain.every;
  const cnt = queryGrid(w.grid, e.x, e.z, x, z, SYN.chain.radius, w.scratch);
  const near: number[] = [];
  for (let k = 0; k < cnt; k++) near.push(w.scratch[k]!);
  for (const o of near) {
    if (o === i || !e.alive[o]) continue;
    damageEnemy(w, o, dmg * SYN.chain.share, { area: true, mark: SYN.chain.mark });
  }
  w.events.push({ t: 'synergy', id: synergyIndex('chain'), x, z, radius: SYN.chain.radius });
}

/** A net that runs out fuses with the lysosome and bursts. */
export function fusionBurst(w: World, x: number, z: number, radius: number, dmg: number): void {
  if (!synOn(w, 'fusion')) return;
  const e = w.enemies, r = radius * SYN.fusion.radius;
  const cnt = queryGrid(w.grid, e.x, e.z, x, z, r, w.scratch);
  const near: number[] = [];
  for (let k = 0; k < cnt; k++) near.push(w.scratch[k]!);
  for (const i of near) {
    if (!e.alive[i]) continue;
    const dx = e.x[i]! - x, dz = e.z[i]! - z, d = Math.hypot(dx, dz) || 1;
    damageEnemy(w, i, dmg * SYN.fusion.mul, { src: 'nets', area: true, knock: 0.6, kx: dx / d, kz: dz / d });
  }
  w.events.push({ t: 'synergy', id: synergyIndex('fusion'), x, z, radius: r });
}

/** A calcium wave sets off a ring of the lysosome's strike around the walker. */
export function calciumRing(w: World): void {
  if (!synOn(w, 'calcium')) return;
  const wp = w.weapons.find((x) => x.id === 'macrophage');
  if (!wp) return;
  const b = macrophage(stepsOf(wp)), p = w.player, e = w.enemies;
  const range = b.range * w.stats.area * (hasMod(wp, 'macrophage.reach') ? 1.35 : 1);
  const cnt = queryGrid(w.grid, e.x, e.z, p.x, p.z, range, w.scratch);
  const near: number[] = [];
  for (let k = 0; k < cnt; k++) near.push(w.scratch[k]!);
  for (const i of near) {
    if (!e.alive[i]) continue;
    const dx = e.x[i]! - p.x, dz = e.z[i]! - p.z, d = Math.hypot(dx, dz) || 1;
    damageEnemy(w, i, b.dmg * SYN.calcium.share, { src: 'macrophage', area: true, knock: b.knock * 0.5, kx: dx / d, kz: dz / d });
    if (e.alive[i]) e.slow[i] = Math.max(e.slow[i]!, SYN.calcium.slow);
  }
  w.events.push({ t: 'synergy', id: synergyIndex('calcium'), x: p.x, z: p.z, radius: range });
}

/** A droplet a shield stopped goes back at the nearest enemy as a chain. */
export function reflectShot(w: World, x: number, z: number): void {
  if (!synOn(w, 'pexo')) return;
  const wp = w.weapons.find((s) => s.id === 'antibody');
  const pr = w.projectiles, e = w.enemies;
  if (!wp || pr.n >= MAX_PROJECTILES) return;
  const cnt = queryGrid(w.grid, e.x, e.z, x, z, 12, w.scratch);
  let best = -1, bestD = Infinity;
  for (let k = 0; k < cnt; k++) {
    const i = w.scratch[k]!;
    if (!e.alive[i]) continue;
    const d = (e.x[i]! - x) ** 2 + (e.z[i]! - z) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  if (best < 0) return;
  const a = antibody(stepsOf(wp)), dir = Math.atan2(e.z[best]! - z, e.x[best]! - x), j = pr.n++;
  pr.kind[j] = 0;
  pr.x[j] = x; pr.z[j] = z;
  pr.vx[j] = Math.cos(dir) * SYN.pexo.speed; pr.vz[j] = Math.sin(dir) * SYN.pexo.speed;
  pr.life[j] = 2; pr.dmg[j] = a.dmg * SYN.pexo.dmg; pr.pierce[j] = 0; pr.mark[j] = a.mark;
  pr.targetUid[j] = e.uid[best]!; pr.lastUid[j] = 0;
  showSynergy(w, 'pexo', x, z, 1.4, 0.15);
}
