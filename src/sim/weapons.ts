import { MAX_PROJECTILES, MAX_ZONES } from './config.ts';
import {
  antibody, complement, cortisol, cytokine, inflammation, isStrong, macrophage, nets, type BaseWeaponId, type StrongWeaponId,
} from './data.ts';
import { damageEnemy, pushEvent } from './combat.ts';
import { queryGrid } from './spatial.ts';
import type { WeaponState, World } from './world.ts';

function nearestEnemy(w: World, x: number, z: number, r: number): number {
  const e = w.enemies;
  const cnt = queryGrid(w.grid, e.x, e.z, x, z, r, w.scratch);
  let best = -1, bestD = Infinity;
  for (let k = 0; k < cnt; k++) {
    const i = w.scratch[k]!;
    if (!e.alive[i]) continue;
    const dx = e.x[i]! - x, dz = e.z[i]! - z, d = dx * dx + dz * dz;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

function hitCone(w: World, dir: number, range: number, half: number, apply: (i: number, dx: number, dz: number) => void): void {
  const e = w.enemies, p = w.player;
  const cnt = queryGrid(w.grid, e.x, e.z, p.x, p.z, range + 0.6, w.scratch);
  const fx = Math.cos(dir), fz = Math.sin(dir), cosHalf = Math.cos(half);
  for (let k = 0; k < cnt; k++) {
    const i = w.scratch[k]!;
    if (!e.alive[i]) continue;
    const dx = e.x[i]! - p.x, dz = e.z[i]! - p.z, d = Math.hypot(dx, dz) || 1;
    if (d > range + 0.4 || (dx * fx + dz * fz) / d < cosHalf) continue;
    apply(i, dx / d, dz / d);
  }
}

function fire(w: World, id: BaseWeaponId, lv: number): boolean {
  const p = w.player, e = w.enemies, s = w.stats;
  switch (id) {
    case 'macrophage': {
      const b = macrophage(lv), range = b.range * s.area;
      const t = nearestEnemy(w, p.x, p.z, range + 1.5);
      if (t < 0) return false;
      const dir = Math.atan2(e.z[t]! - p.z, e.x[t]! - p.x);
      pushEvent(w, { t: 'swing', x: p.x, z: p.z, dir, range, half: b.half });
      hitCone(w, dir, range, b.half, (i, nx, nz) => damageEnemy(w, i, b.dmg, { src: 'macrophage', knock: b.knock, kx: nx, kz: nz }));
      return true;
    }
    case 'complement': {
      const f = complement(lv), range = f.range * s.area;
      const t = nearestEnemy(w, p.x, p.z, range);
      if (t < 0) return false;
      const dir = Math.atan2(e.z[t]! - p.z, e.x[t]! - p.x);
      pushEvent(w, { t: 'beam', x: p.x, z: p.z, dir, range, half: f.half });
      hitCone(w, dir, range, f.half, (i) => damageEnemy(w, i, f.dmg, { src: 'complement', mark: f.mark }));
      return true;
    }
    case 'inflammation': {
      const r = inflammation(lv), radius = r.radius * s.area;
      if (nearestEnemy(w, p.x, p.z, radius * 1.2) < 0) return false;
      pushEvent(w, { t: 'ring', x: p.x, z: p.z, radius });
      const cnt = queryGrid(w.grid, e.x, e.z, p.x, p.z, radius, w.scratch);
      for (let k = 0; k < cnt; k++) {
        const i = w.scratch[k]!;
        const dx = e.x[i]! - p.x, dz = e.z[i]! - p.z, d = Math.hypot(dx, dz) || 1;
        damageEnemy(w, i, r.dmg, { src: 'inflammation', area: true, knock: r.knock, kx: dx / d, kz: dz / d });
      }
      return true;
    }
    case 'nets': {
      const n = nets(lv), radius = n.radius * s.area;
      if (w.zones.n >= MAX_ZONES) return false;
      const pool = w.scratch.subarray(0, 100);
      const cnt = queryGrid(w.grid, e.x, e.z, p.x, p.z, 10, pool);
      if (cnt === 0) return false;
      let best = -1, bestN = -1;
      const tries = Math.min(6, cnt);
      for (let k = 0; k < tries; k++) {
        const i = pool[w.rng.int(cnt)]!;
        if (!e.alive[i]) continue;
        const near = queryGrid(w.grid, e.x, e.z, e.x[i]!, e.z[i]!, radius, w.scratch.subarray(100));
        if (near > bestN) { bestN = near; best = i; }
      }
      if (best < 0) return false;
      const z = w.zones, k = z.n++;
      z.x[k] = e.x[best]!; z.z[k] = e.z[best]!; z.r[k] = radius; z.life[k] = n.life; z.delay[k] = 0.45; z.tick[k] = 0;
      pushEvent(w, { t: 'netThrow', x: p.x, z: p.z, tx: z.x[k]!, tz: z.z[k]!, radius });
      return true;
    }
    case 'antibody': {
      const a = antibody(lv);
      const cnt = queryGrid(w.grid, e.x, e.z, p.x, p.z, 12, w.scratch);
      if (cnt === 0) return false;
      const taken: number[] = [];
      for (let shot = 0; shot < a.count && w.projectiles.n < MAX_PROJECTILES; shot++) {
        let best = -1, bestD = Infinity;
        for (let k = 0; k < cnt; k++) {
          const i = w.scratch[k]!;
          if (!e.alive[i] || taken.includes(i)) continue;
          const dx = e.x[i]! - p.x, dz = e.z[i]! - p.z, d = dx * dx + dz * dz;
          if (d < bestD) { bestD = d; best = i; }
        }
        if (best < 0) break;
        taken.push(best);
        const dir = Math.atan2(e.z[best]! - p.z, e.x[best]! - p.x) + (shot - (a.count - 1) / 2) * 0.18;
        const pr = w.projectiles, j = pr.n++;
        pr.x[j] = p.x; pr.z[j] = p.z;
        pr.vx[j] = Math.cos(dir) * a.speed; pr.vz[j] = Math.sin(dir) * a.speed;
        pr.life[j] = 2.5; pr.dmg[j] = a.dmg; pr.pierce[j] = a.pierce; pr.mark[j] = a.mark;
        pr.targetUid[j] = e.uid[best]!; pr.lastUid[j] = 0;
        pushEvent(w, { t: 'shot', x: p.x, z: p.z });
      }
      return taken.length > 0;
    }
  }
}

const COOLDOWN: Record<BaseWeaponId, (lv: number) => number> = {
  macrophage: (lv) => macrophage(lv).cd,
  complement: (lv) => complement(lv).cd,
  inflammation: (lv) => inflammation(lv).cd,
  nets: (lv) => nets(lv).cd,
  antibody: (lv) => antibody(lv).cd,
};

function cooldownMul(w: World, id: BaseWeaponId): number {
  const t = w.timers;
  let m = t.suppress > 0 ? t.suppressCd : 1;
  if (t.overdrive > 0 && (id === 'antibody' || id === 'inflammation')) m *= 1.5;
  return m;
}

function strikeAll(w: World, radius: number, dmg: number, src: StrongWeaponId): void {
  const e = w.enemies, p = w.player;
  const r2 = radius * radius;
  for (let i = 0; i < e.n; i++) {
    if (!e.alive[i]) continue;
    const dx = e.x[i]! - p.x, dz = e.z[i]! - p.z;
    if (dx * dx + dz * dz > r2) continue;
    damageEnemy(w, i, dmg, { src, area: true, chip: true });
  }
}

/** Strong weapons run on a fixed cycle; their side effects grow with the level. */
function updateStrong(w: World, wp: WeaponState, dt: number): void {
  const t = w.timers;
  if (wp.id === 'cytokine') {
    const c = cytokine(wp.level), cycle = c.storm + c.side + c.rest;
    const before = wp.cd;
    wp.cd += dt;
    let wrapped = false;
    if (wp.cd >= cycle) { wp.cd -= cycle; wrapped = true; }
    if (wrapped) wp.aux = 0;
    if (wp.cd < c.storm) {
      wp.aux -= dt;
      if (wp.aux <= 0) {
        wp.aux += c.tick;
        strikeAll(w, c.radius * w.stats.area, c.dmg, 'cytokine');
        pushEvent(w, { t: 'pulse', x: w.player.x, z: w.player.z, radius: c.radius * w.stats.area, tone: 0 });
      }
    } else if (!wrapped && before < c.storm) {
      t.sick = c.side; t.sickSlow = c.slow; t.sickDrain = c.drain;
    }
    return;
  }
  const c = cortisol(wp.level);
  wp.cd += dt;
  if (wp.cd < c.cycle) return;
  wp.cd -= c.cycle;
  strikeAll(w, c.radius * w.stats.area, c.dmg, 'cortisol');
  pushEvent(w, { t: 'pulse', x: w.player.x, z: w.player.z, radius: c.radius * w.stats.area, tone: 1 });
  t.stress = c.buff; t.stressMul = c.buffMul;
  t.suppress = c.suppress; t.suppressCd = c.cdMul;
}

export function updateWeapons(w: World, dt: number): void {
  const armed = w.timers.disarm <= 0;
  for (const wp of w.weapons) {
    if (isStrong(wp.id)) {
      if (armed) updateStrong(w, wp, dt);
      continue;
    }
    wp.cd -= dt;
    if (wp.cd > 0 || !armed) continue;
    if (fire(w, wp.id, wp.level)) wp.cd = COOLDOWN[wp.id](wp.level) * w.stats.cooldown * cooldownMul(w, wp.id);
    else wp.cd = 0;
  }
}

export function updateProjectiles(w: World, dt: number): void {
  const pr = w.projectiles, e = w.enemies;
  for (let k = pr.n - 1; k >= 0; k--) {
    pr.life[k] = pr.life[k]! - dt;
    let remove = pr.life[k]! <= 0;
    if (!remove) {
      let target = -1;
      for (let i = 0; i < e.n; i++) if (e.uid[i] === pr.targetUid[k] && e.alive[i]) { target = i; break; }
      if (target < 0) {
        target = nearestEnemy(w, pr.x[k]!, pr.z[k]!, 8);
        pr.targetUid[k] = target >= 0 ? e.uid[target]! : 0;
      }
      if (target >= 0) {
        const dx = e.x[target]! - pr.x[k]!, dz = e.z[target]! - pr.z[k]!, d = Math.hypot(dx, dz) || 1;
        const speed = Math.hypot(pr.vx[k]!, pr.vz[k]!) || 1;
        const turn = Math.min(1, 9 * dt);
        pr.vx[k] = pr.vx[k]! + ((dx / d) * speed - pr.vx[k]!) * turn;
        pr.vz[k] = pr.vz[k]! + ((dz / d) * speed - pr.vz[k]!) * turn;
        const sp2 = Math.hypot(pr.vx[k]!, pr.vz[k]!) || 1;
        pr.vx[k] = (pr.vx[k]! / sp2) * speed; pr.vz[k] = (pr.vz[k]! / sp2) * speed;
      }
      pr.x[k] = pr.x[k]! + pr.vx[k]! * dt;
      pr.z[k] = pr.z[k]! + pr.vz[k]! * dt;
      const cnt = queryGrid(w.grid, e.x, e.z, pr.x[k]!, pr.z[k]!, 0.7, w.scratch);
      for (let c = 0; c < cnt; c++) {
        const i = w.scratch[c]!;
        if (!e.alive[i] || e.uid[i] === pr.lastUid[k]) continue;
        damageEnemy(w, i, pr.dmg[k]!, { src: 'antibody', mark: pr.mark[k]!, knock: 1.5, kx: pr.vx[k]! * 0.1, kz: pr.vz[k]! * 0.1 });
        pr.lastUid[k] = e.uid[i]!;
        if (pr.pierce[k]! > 0) pr.pierce[k] = pr.pierce[k]! - 1;
        else remove = true;
        break;
      }
    }
    if (remove) {
      const last = --pr.n;
      if (k !== last) {
        pr.x[k] = pr.x[last]!; pr.z[k] = pr.z[last]!; pr.vx[k] = pr.vx[last]!; pr.vz[k] = pr.vz[last]!;
        pr.life[k] = pr.life[last]!; pr.dmg[k] = pr.dmg[last]!; pr.pierce[k] = pr.pierce[last]!;
        pr.mark[k] = pr.mark[last]!; pr.targetUid[k] = pr.targetUid[last]!; pr.lastUid[k] = pr.lastUid[last]!;
      }
    }
  }
}

export function updateZones(w: World, dt: number): void {
  const z = w.zones, e = w.enemies;
  for (let k = z.n - 1; k >= 0; k--) {
    if (z.delay[k]! > 0) {
      z.delay[k] = z.delay[k]! - dt;
    } else {
      z.life[k] = z.life[k]! - dt;
      z.tick[k] = z.tick[k]! - dt;
      const strike = z.tick[k]! <= 0;
      if (strike) z.tick[k] = 0.5;
      const cnt = queryGrid(w.grid, e.x, e.z, z.x[k]!, z.z[k]!, z.r[k]!, w.scratch);
      for (let c = 0; c < cnt; c++) {
        const i = w.scratch[c]!;
        if (!e.alive[i]) continue;
        e.slow[i] = 0.25;
        if (strike) damageEnemy(w, i, nets(1).dmg, { src: 'nets', area: true });
      }
    }
    if (z.life[k]! <= 0) {
      const last = --z.n;
      if (k !== last) {
        z.x[k] = z.x[last]!; z.z[k] = z.z[last]!; z.r[k] = z.r[last]!; z.life[k] = z.life[last]!;
        z.delay[k] = z.delay[last]!; z.tick[k] = z.tick[last]!;
      }
    }
  }
}
