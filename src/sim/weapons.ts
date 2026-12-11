import { BILE_ENEMY_DAMAGE, BILE_PLAYER_DAMAGE, BILE_TICK, MAX_PROJECTILES, MAX_ZONES } from './config.ts';

/** Seconds an enemy stays slowed after it touches the actin barrier; refreshed every half second while it stays. */
const PLUG_SLOW = 0.6;
/** Damage, scaled with the enemies' hit points over time, that the barrier deals every half second to what it holds. */
const PLUG_DAMAGE = 1;
/** Seconds a plug takes to fly from the walker to the spot ahead of it. */
const PLUG_FLIGHT = 0.25;

/** Marks zone `k` as thrown from where the walker stands now: it flies for its whole delay. */
export function thrown(w: World, k: number): void {
  const z = w.zones;
  z.ox[k] = w.player.x; z.oz[k] = w.player.z; z.fly[k] = z.delay[k]!;
}
import { contactScale, hpScale } from './difficulty.ts';
import {
  ADRENALINE_TRIGGER, adrenaline, antibody, CAUSE, chaperone, CLATHRIN_COAT_SLOW, complement, cortisol, cough, cytokine, ENEMY_DEFS, fever, hasDutyMod, hasMod, inflammation, isStrong, macrophage, MACROPHAGE_NOVA, MACROPHAGE_SHOVE, nets, ORBIT_SHOVE, plug, present,
  PLUG_WALL, PROTEASOME_MARKED, protonpump, PUMP_BURST, PUMP_SLOW, summon, gbp, GBP_PIERCE, GBP_REACH, TETHER, tetherin, EnemyType,
  stepsOf, isBossType, type BaseWeaponId, type DutyId, type DutyModId, type ModId, type StrongWeaponId, type Steps,
} from './data.ts';
import { damageEnemy, hurtPlayer, pushEvent } from './combat.ts';
import { calciumRing, chainPulse, fusionBurst } from './combos.ts';
import { acidPool, pumpBeat, SYN, showSynergy, synOn } from './synergy.ts';
import { barrelAngle, isOrbit, orbitDamage, orbitHit, orbitKnock, orbitRings, orbitSlows, orbitSpin } from './orbit.ts';
import { MASTERY_STEP } from './mastery.ts';
import { queryGrid } from './spatial.ts';
import type { DutyState, WeaponState, World } from './world.ts';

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

/** Reach of the burst mod around the enemy a ligase hits. */
const SPLASH_RADIUS = 1.8;

/** Distance from the captain at which a net can be thrown. */
const NET_REACH = 10;

type BaseWeapon = WeaponState & { id: BaseWeaponId };

function fire(w: World, wp: BaseWeapon): boolean {
  const p = w.player, e = w.enemies, s = w.stats, lv = stepsOf(wp), skin = wp.skin;
  switch (wp.id) {
    case 'macrophage': {
      const ring = hasMod(wp, 'macrophage.ring');
      const b = macrophage(lv), range = b.range * s.area * (hasMod(wp, 'macrophage.reach') ? 1.35 : 1) * (ring ? MACROPHAGE_NOVA.range : 1);
      const shove = hasMod(wp, 'macrophage.shove');
      const half = ring ? Math.PI : b.half;
      const dmg = b.dmg * (hasMod(wp, 'macrophage.acid') ? 1.4 : 1);
      const knock = b.knock * (shove ? MACROPHAGE_SHOVE.knock : 1) * (ring ? MACROPHAGE_NOVA.knock : 1);
      const t = nearestEnemy(w, p.x, p.z, range + 1.5);
      if (t < 0) return false;
      const dir = Math.atan2(e.z[t]! - p.z, e.x[t]! - p.x);
      const swings = hasMod(wp, 'macrophage.twin') && !ring ? [dir, dir + Math.PI] : [dir];
      for (const d of swings) {
        pushEvent(w, { t: 'swing', x: p.x, z: p.z, dir: d, range, half, skin });
        hitCone(w, d, range, half, (i, nx, nz) => {
          damageEnemy(w, i, dmg, { src: 'macrophage', knock, kx: nx, kz: nz });
          if (shove && e.alive[i]) e.slow[i] = Math.max(e.slow[i]!, MACROPHAGE_SHOVE.slow);
        });
      }
      if (synOn(w, 'acidify')) acidPool(w, e.x[t]!, e.z[t]!);
      return true;
    }
    case 'complement': {
      const f = complement(lv), range = f.range * s.area * (hasMod(wp, 'complement.long') ? 1.4 : 1);
      const half = f.half * (hasMod(wp, 'complement.wide') ? 1.8 : 1);
      const deep = hasMod(wp, 'complement.deep');
      const t = nearestEnemy(w, p.x, p.z, range);
      if (t < 0) return false;
      const dir = Math.atan2(e.z[t]! - p.z, e.x[t]! - p.x);
      const fan = hasMod(wp, 'complement.fan') ? [0, half * 1.8, -half * 1.8] : [0];
      for (const off of fan) {
        pushEvent(w, { t: 'beam', x: p.x, z: p.z, dir: dir + off, range, half, skin });
        hitCone(w, dir + off, range, half, (i) => damageEnemy(w, i, f.dmg * (deep ? 1.25 : 1), { src: 'complement', mark: f.mark * (deep ? 1.8 : 1) }));
      }
      return true;
    }
    case 'inflammation': {
      const r = inflammation(lv), radius = r.radius * s.area * (hasMod(wp, 'inflammation.broad') ? 1.35 : 1);
      const surge = hasMod(wp, 'inflammation.surge'), lull = hasMod(wp, 'inflammation.lull');
      if (nearestEnemy(w, p.x, p.z, radius * 1.2) < 0) return false;
      const waves = hasMod(wp, 'inflammation.echo') ? [[1, 1], [1.5, 0.6]] : [[1, 1]];
      for (const [scale, power] of waves) {
        const rr = radius * scale!;
        pushEvent(w, { t: 'ring', x: p.x, z: p.z, radius: rr, skin, source: 'inflammation' });
        const cnt = queryGrid(w.grid, e.x, e.z, p.x, p.z, rr, w.scratch);
        for (let k = 0; k < cnt; k++) {
          const i = w.scratch[k]!;
          const dx = e.x[i]! - p.x, dz = e.z[i]! - p.z, d = Math.hypot(dx, dz) || 1;
          damageEnemy(w, i, r.dmg * (surge ? 1.4 : 1) * power!, { src: 'inflammation', area: true, knock: r.knock * (surge ? 1.5 : 1), kx: dx / d, kz: dz / d });
          if (lull && e.alive[i]) e.slow[i] = Math.max(e.slow[i]!, 2);
        }
      }
      calciumRing(w);
      return true;
    }
    case 'nets': {
      const n = nets(lv), radius = n.radius * s.area * (hasMod(wp, 'nets.big') ? 1.4 : 1);
      const life = n.life * (hasMod(wp, 'nets.lasting') ? 1.6 : 1);
      const kind = hasMod(wp, 'nets.digest') ? 3 : 0;
      const pool = w.scratch.subarray(0, 100);
      const cnt = queryGrid(w.grid, e.x, e.z, p.x, p.z, NET_REACH, pool);
      if (cnt === 0) return false;
      const throws = hasMod(wp, 'nets.twin') ? 2 : 1;
      let placed = 0;
      for (let rep = 0; rep < throws && w.zones.n < MAX_ZONES; rep++) {
        let best = -1, bestN = -1;
        const tries = Math.min(6, cnt);
        for (let k = 0; k < tries; k++) {
          const i = pool[w.rng.int(cnt)]!;
          if (!e.alive[i]) continue;
          if (rep > 0 && Math.hypot(e.x[i]! - w.zones.x[w.zones.n - 1]!, e.z[i]! - w.zones.z[w.zones.n - 1]!) < radius) continue;
          const near = queryGrid(w.grid, e.x, e.z, e.x[i]!, e.z[i]!, radius, w.scratch.subarray(100));
          if (near > bestN) { bestN = near; best = i; }
        }
        if (best < 0) continue;
        const z = w.zones, k = z.n++;
        z.kind[k] = kind;
        z.x[k] = e.x[best]!; z.z[k] = e.z[best]!; z.r[k] = radius; z.life[k] = life; z.delay[k] = 0.45; z.tick[k] = 0; z.hp[k] = z.hpMax[k] = 0;
        thrown(w, k);
        pushEvent(w, { t: 'netThrow', x: p.x, z: p.z, tx: z.x[k]!, tz: z.z[k]!, radius, skin });
        placed++;
      }
      return placed > 0;
    }
    case 'proteasome':
    case 'peroxisome':
    case 'clathrin':
      // Orbiting weapons act every tick through `updateOrbit`, not on a cooldown.
      return false;
    case 'protonpump': {
      const a = protonpump(lv), radius = a.radius * s.area * (hasMod(wp, 'protonpump.wide') ? 1.35 : 1);
      const burst = hasMod(wp, 'protonpump.burst') && (wp.aux + 1) % PUMP_BURST.every === 0;
      const reach = burst ? radius * PUMP_BURST.radius : radius;
      const dmg = a.dmg * (hasMod(wp, 'protonpump.strong') ? 1.5 : 1) * (burst ? PUMP_BURST.damage : 1);
      const sticky = hasMod(wp, 'protonpump.sticky');
      const cnt = queryGrid(w.grid, e.x, e.z, p.x, p.z, reach, w.scratch);
      let hit = 0;
      for (let k = 0; k < cnt; k++) {
        const i = w.scratch[k]!;
        if (!e.alive[i] || Math.hypot(e.x[i]! - p.x, e.z[i]! - p.z) > reach) continue;
        damageEnemy(w, i, dmg, { src: 'protonpump', area: true });
        if (sticky && e.alive[i]) e.slow[i] = Math.max(e.slow[i]!, PUMP_SLOW);
        hit++;
      }
      // The beat is kept even when nothing is near, so the burst comes on the clock and not on the crowd.
      wp.aux += 1;
      if (burst && hit > 0) pushEvent(w, { t: 'ring', x: p.x, z: p.z, radius: reach, skin, source: 'protonpump' });
      return true;
    }
    case 'antibody': {
      const a = antibody(lv);
      const count = a.count + (hasMod(wp, 'antibody.volley') ? 2 : 0);
      const pierce = a.pierce + (hasMod(wp, 'antibody.pierce') ? 2 : 0);
      const dmg = a.dmg * (hasMod(wp, 'antibody.heavy') ? 1.5 : 1);
      const speed = a.speed * (hasMod(wp, 'antibody.swift') ? 1.3 : 1);
      const kind = hasMod(wp, 'antibody.burst') ? 2 : 0;
      const cnt = queryGrid(w.grid, e.x, e.z, p.x, p.z, 12, w.scratch);
      if (cnt === 0) return false;
      const taken: number[] = [];
      for (let shot = 0; shot < count && w.projectiles.n < MAX_PROJECTILES; shot++) {
        let best = -1, bestD = Infinity;
        for (let k = 0; k < cnt; k++) {
          const i = w.scratch[k]!;
          if (!e.alive[i] || taken.includes(i)) continue;
          const dx = e.x[i]! - p.x, dz = e.z[i]! - p.z, d = dx * dx + dz * dz;
          if (d < bestD) { bestD = d; best = i; }
        }
        if (best < 0) break;
        taken.push(best);
        const dir = Math.atan2(e.z[best]! - p.z, e.x[best]! - p.x) + (shot - (count - 1) / 2) * 0.18;
        const pr = w.projectiles, j = pr.n++;
        pr.kind[j] = kind;
        pr.x[j] = p.x; pr.z[j] = p.z;
        pr.vx[j] = Math.cos(dir) * speed; pr.vz[j] = Math.sin(dir) * speed;
        pr.life[j] = 2.5; pr.dmg[j] = dmg; pr.pierce[j] = pierce; pr.mark[j] = a.mark;
        pr.targetUid[j] = e.uid[best]!; pr.lastUid[j] = 0;
        pushEvent(w, { t: 'shot', x: p.x, z: p.z, skin });
      }
      return taken.length > 0;
    }
    case 'tetherin': {
      const a = tetherin(lv), radius = a.radius * s.area * (hasMod(wp, 'tetherin.wide') ? 1.4 : 1);
      const life = a.life * (hasMod(wp, 'tetherin.long') ? 1.7 : 1);
      const count = a.count + (hasMod(wp, 'tetherin.twin') ? 2 : 0);
      const cnt = queryGrid(w.grid, e.x, e.z, p.x, p.z, TETHER.reach, w.scratch);
      let placed = 0;
      for (let n = 0; n < count && w.zones.n < MAX_ZONES; n++) {
        // Viruses only: nearest first, with a budding virus counted as nearer than it is; a spot already under a leash this throw is skipped.
        let best = -1, bestScore = Infinity;
        for (let k = 0; k < cnt; k++) {
          const i = w.scratch[k]!;
          if (!e.alive[i] || !leashable(e.type[i]!)) continue;
          let covered = false;
          for (let q = w.zones.n - placed; q < w.zones.n; q++) {
            if (Math.hypot(e.x[i]! - w.zones.x[q]!, e.z[i]! - w.zones.z[q]!) < radius * 0.8) { covered = true; break; }
          }
          if (covered) continue;
          const score = Math.hypot(e.x[i]! - p.x, e.z[i]! - p.z) * (e.type[i] === EnemyType.Sneezer ? TETHER.shooterFirst : 1);
          if (score < bestScore) { bestScore = score; best = i; }
        }
        if (best < 0) break;
        const z = w.zones, k = z.n++;
        z.kind[k] = 4;
        z.x[k] = e.x[best]!; z.z[k] = e.z[best]!; z.r[k] = radius; z.life[k] = life; z.delay[k] = 0.2; z.tick[k] = 0; z.hp[k] = z.hpMax[k] = 0;
        thrown(w, k);
        pushEvent(w, { t: 'netThrow', x: p.x, z: p.z, tx: z.x[k]!, tz: z.z[k]!, radius, skin });
        placed++;
      }
      return placed > 0;
    }
    case 'gbp': {
      const a = gbp(lv);
      const count = a.count + (hasMod(wp, 'gbp.volley') ? 2 : 0);
      const pierce = GBP_PIERCE + (hasMod(wp, 'gbp.pierce') ? 2 : 0);
      const dmg = a.dmg * (hasMod(wp, 'gbp.heavy') ? 1.5 : 1);
      const kind = hasMod(wp, 'gbp.rupture') ? 4 : 3;
      const cnt = queryGrid(w.grid, e.x, e.z, p.x, p.z, GBP_REACH, w.scratch);
      if (cnt === 0) return false;
      const taken: number[] = [];
      for (let shot = 0; shot < count && w.projectiles.n < MAX_PROJECTILES; shot++) {
        // It goes for the toughest enemy in reach, the one the other weapons chip at longest.
        let best = -1, bestHp = -Infinity;
        for (let k = 0; k < cnt; k++) {
          const i = w.scratch[k]!;
          if (!e.alive[i] || taken.includes(i)) continue;
          if (e.hp[i]! > bestHp) { bestHp = e.hp[i]!; best = i; }
        }
        if (best < 0) break;
        taken.push(best);
        const dir = Math.atan2(e.z[best]! - p.z, e.x[best]! - p.x);
        const pr = w.projectiles, j = pr.n++;
        pr.kind[j] = kind;
        pr.x[j] = p.x; pr.z[j] = p.z;
        pr.vx[j] = Math.cos(dir) * a.speed; pr.vz[j] = Math.sin(dir) * a.speed;
        pr.life[j] = 2.8; pr.dmg[j] = dmg; pr.pierce[j] = pierce; pr.mark[j] = 0;
        pr.targetUid[j] = e.uid[best]!; pr.lastUid[j] = 0;
        pushEvent(w, { t: 'shot', x: p.x, z: p.z, skin });
      }
      return taken.length > 0;
    }
  }
}

const COOLDOWN: Record<BaseWeaponId, (st: Steps) => number> = {
  macrophage: (st) => macrophage(st).cd,
  complement: (st) => complement(st).cd,
  inflammation: (st) => inflammation(st).cd,
  nets: (st) => nets(st).cd,
  antibody: (st) => antibody(st).cd,
  proteasome: () => 0,
  peroxisome: () => 0,
  clathrin: () => 0,
  protonpump: (st) => protonpump(st).cd,
  tetherin: (st) => tetherin(st).cd,
  gbp: (st) => gbp(st).cd,
};

const RAPID: Partial<Record<BaseWeaponId, ModId>> = {
  macrophage: 'macrophage.rapid', complement: 'complement.rapid', inflammation: 'inflammation.rapid', nets: 'nets.rapid', antibody: 'antibody.swift', protonpump: 'protonpump.rapid',
  tetherin: 'tetherin.rapid', gbp: 'gbp.swift',
};

function cooldownMul(w: World, wp: BaseWeapon): number {
  const id = wp.id;
  const t = w.timers;
  let m = t.suppress > 0 ? t.suppressCd : 1;
  const rapid = RAPID[id];
  if (rapid && hasMod(wp, rapid)) m *= 0.75;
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

function dutyCooldownMul(w: World, id: DutyId): number {
  return (w.timers.suppress > 0 ? w.timers.suppressCd : 1) * (1 - MASTERY_STEP.duty * w.mastery[id]);
}

const mod = (d: DutyState, id: DutyModId): boolean => hasDutyMod(d, id);

export function updateDuties(w: World, dt: number): void {
  if (w.timers.disarm > 0) return;
  const p = w.player, e = w.enemies;
  for (const d of w.duties) {
    if (d.id === 'chaperone' && w.ward >= (mod(d, 'chaperone.double') ? 2 : 1)) {
      d.cd = chaperone(stepsOf(d)).cd * (mod(d, 'chaperone.rapid') ? 0.75 : 1) * w.stats.cooldown * dutyCooldownMul(w, d.id);
      continue;
    }
    d.cd -= dt;
    if (d.cd > 0) continue;
    let fired = false;
    let cd = 0;
    switch (d.id) {
      case 'present': {
        const s = present(stepsOf(d));
        const radius = s.radius * (mod(d, 'present.wide') ? 1.5 : 1);
        cd = s.cd * (mod(d, 'present.rapid') ? 0.75 : 1);
        const markFor = s.mark * (mod(d, 'present.long') ? 1.8 : 1);
        const r2 = radius * radius;
        let n = 0;
        for (let i = 0; i < e.n; i++) {
          if (!e.alive[i]) continue;
          const dx = e.x[i]! - p.x, dz = e.z[i]! - p.z;
          if (dx * dx + dz * dz > r2) continue;
          if (w.timers.suppress <= 0) e.mark[i] = Math.max(e.mark[i]!, markFor * w.stats.markDuration);
          n++;
        }
        if (n > 0) { fired = true; pushEvent(w, { t: 'pulse', x: p.x, z: p.z, radius, tone: 2, skin: d.skin }); }
        break;
      }
      case 'plug': {
        const s = plug(stepsOf(d));
        cd = s.cd;
        if (w.zones.n >= MAX_ZONES || w.enemies.n === 0) break;
        const radius = s.radius * w.stats.area * (mod(d, 'plug.broad') ? 1.5 : 1);
        const reach = Math.max(s.ahead * w.stats.area, radius + 0.5);
        const life = s.life * (mod(d, 'plug.lasting') ? 1.7 : 1);
        for (const side of mod(d, 'plug.twin') ? [1, -1] : [1]) {
          if (w.zones.n >= MAX_ZONES) break;
          const z = w.zones, k = z.n++;
          z.kind[k] = 1;
          z.x[k] = p.x + p.dirX * reach * side; z.z[k] = p.z + p.dirZ * reach * side;
          z.r[k] = radius; z.life[k] = life; z.delay[k] = PLUG_FLIGHT; z.tick[k] = 0;
          z.hp[k] = z.hpMax[k] = s.hp * radius;
          thrown(w, k);
        }
        fired = true;
        break;
      }
      case 'fever': {
        const s = fever(stepsOf(d));
        const radius = s.radius * (mod(d, 'fever.wide') ? 1.4 : 1);
        cd = s.cd * (mod(d, 'fever.rapid') ? 0.75 : 1);
        const slow = s.slow * (mod(d, 'fever.deep') ? 1.6 : 1);
        const r2 = radius * radius;
        let n = 0;
        for (let i = 0; i < e.n; i++) {
          if (!e.alive[i]) continue;
          const dx = e.x[i]! - p.x, dz = e.z[i]! - p.z;
          if (dx * dx + dz * dz > r2) continue;
          e.slow[i] = Math.max(e.slow[i]!, slow);
          n++;
        }
        if (n > 0) { fired = true; pushEvent(w, { t: 'pulse', x: p.x, z: p.z, radius, tone: 3, skin: d.skin }); }
        break;
      }
      case 'cough': {
        const s = cough(stepsOf(d));
        cd = s.cd;
        const r = s.radius * w.stats.area * (mod(d, 'cough.wide') ? 1.4 : 1), r2 = r * r;
        const dmg = s.dmg * (mod(d, 'cough.heavy') ? 1.6 : 1), knock = s.knock * (mod(d, 'cough.surge') ? 1.8 : 1);
        let n = 0;
        for (let i = 0; i < e.n; i++) {
          if (!e.alive[i]) continue;
          const dx = e.x[i]! - p.x, dz = e.z[i]! - p.z, q = dx * dx + dz * dz;
          if (q > r2) continue;
          const dist = Math.sqrt(q) || 1;
          damageEnemy(w, i, dmg, { area: true, knock, kx: dx / dist, kz: dz / dist });
          n++;
        }
        if (n > 0) { fired = true; pushEvent(w, { t: 'pulse', x: p.x, z: p.z, radius: r, tone: 4, skin: d.skin }); }
        break;
      }
      case 'adrenaline': {
        const s = adrenaline(stepsOf(d));
        cd = s.cd * (mod(d, 'adrenaline.rapid') ? 0.75 : 1);
        const need = mod(d, 'adrenaline.eager') ? ADRENALINE_TRIGGER.count - 1 : ADRENALINE_TRIGGER.count;
        const r2 = ADRENALINE_TRIGGER.radius * ADRENALINE_TRIGGER.radius;
        let near = 0;
        for (let i = 0; i < e.n && near < need; i++) {
          if (!e.alive[i]) continue;
          const dx = e.x[i]! - p.x, dz = e.z[i]! - p.z;
          if (dx * dx + dz * dz <= r2) near++;
        }
        if (near < need) break;
        w.timers.rush = s.dur * (mod(d, 'adrenaline.long') ? 1.6 : 1);
        p.invuln = Math.max(p.invuln, s.guard);
        pushEvent(w, { t: 'pulse', x: p.x, z: p.z, radius: 3, tone: 5, skin: d.skin });
        fired = true;
        break;
      }
      case 'chaperone': {
        cd = chaperone(stepsOf(d)).cd * (mod(d, 'chaperone.rapid') ? 0.75 : 1);
        w.ward++;
        pushEvent(w, { t: 'pulse', x: p.x, z: p.z, radius: 2.2, tone: 2, skin: d.skin });
        fired = true;
        break;
      }
      case 'summon': {
        const s = summon(stepsOf(d));
        cd = s.cd;
        if (w.enemies.n === 0) break;
        const pr = w.projectiles;
        const count = s.count + (mod(d, 'summon.swarm') ? 3 : 0);
        const life = s.life * (mod(d, 'summon.durable') ? 1.6 : 1), dmg = s.dmg * (mod(d, 'summon.heavy') ? 1.6 : 1);
        for (let c = 0; c < count && pr.n < MAX_PROJECTILES; c++) {
          const a = (c / count) * Math.PI * 2, j = pr.n++;
          pr.kind[j] = 1;
          pr.x[j] = p.x + Math.cos(a) * 1.2; pr.z[j] = p.z + Math.sin(a) * 1.2;
          pr.vx[j] = Math.cos(a) * s.speed; pr.vz[j] = Math.sin(a) * s.speed;
          pr.life[j] = life; pr.dmg[j] = dmg; pr.pierce[j] = 99; pr.mark[j] = 0;
          pr.targetUid[j] = 0; pr.lastUid[j] = 0;
        }
        pushEvent(w, { t: 'summon', x: p.x, z: p.z });
        fired = true;
        break;
      }
    }
    d.cd = fired ? cd * w.stats.cooldown * dutyCooldownMul(w, d.id) : 0.5;
  }
}

/**
 * Barrels hit an enemy at the moment they first touch it: the pair overlaps now and did not at the last tick, using the
 * enemy's and the walker's previous positions. That needs no memory per enemy, and a barrel sweeping over an enemy that
 * stands still hits it once per pass.
 */
function updateOrbit(w: World, wp: WeaponState, dt: number): void {
  const p = w.player, e = w.enemies;
  const next = wp.aux + orbitSpin(w, wp) * dt;
  const dmg = orbitDamage(wp), knock = orbitKnock(wp), slows = orbitSlows(wp);
  const slowFor = hasMod(wp, 'clathrin.coat') ? CLATHRIN_COAT_SLOW : ORBIT_SHOVE.slow;
  const live = wp.id === 'proteasome' && w.timers.suppress <= 0;
  const hit = orbitHit(wp);
  for (const ring of orbitRings(w, wp)) {
    for (let k = 0; k < ring.count; k++) {
      const a0 = barrelAngle(ring, k, wp.aux), a1 = barrelAngle(ring, k, next);
      const x0 = p.px + Math.cos(a0) * ring.radius, z0 = p.pz + Math.sin(a0) * ring.radius;
      const x1 = p.x + Math.cos(a1) * ring.radius, z1 = p.z + Math.sin(a1) * ring.radius;
      const cnt = queryGrid(w.grid, e.x, e.z, x1, z1, hit + Math.max(1.2, e.boostedRadius), w.scratch);
      for (let c = 0; c < cnt; c++) {
        const i = w.scratch[c]!;
        if (!e.alive[i]) continue;
        const reach = hit + ENEMY_DEFS[e.type[i]!]!.radius * e.power[i]!;
        if (Math.hypot(e.x[i]! - x1, e.z[i]! - z1) >= reach || Math.hypot(e.px[i]! - x0, e.pz[i]! - z0) < reach) continue;
        const dx = e.x[i]! - p.x, dz = e.z[i]! - p.z, d = Math.hypot(dx, dz) || 1;
        const carried = e.mark[i]! > 0, hurt = dmg * (live && carried ? PROTEASOME_MARKED : 1);
        damageEnemy(w, i, hurt, { src: wp.id, knock, kx: dx / d, kz: dz / d });
        if (slows && e.alive[i]) e.slow[i] = Math.max(e.slow[i]!, slowFor);
        if (wp.id === 'proteasome' && carried) chainPulse(w, i, hurt);
        if (wp.id === 'clathrin' && e.alive[i] && synOn(w, 'endo')) {
          e.acid[i] = SYN.endo.time;
          showSynergy(w, 'endo', e.x[i]!, e.z[i]!, 1.0, 0.15);
        }
      }
    }
  }
  wp.aux = next;
  if (wp.id === 'clathrin' && synOn(w, 'endo')) {
    let outer = 0;
    for (const ring of orbitRings(w, wp)) outer = Math.max(outer, ring.radius);
    const cnt = queryGrid(w.grid, e.x, e.z, p.x, p.z, outer, w.scratch);
    for (let c = 0; c < cnt; c++) {
      const i = w.scratch[c]!;
      if (e.alive[i]) e.acid[i] = Math.max(e.acid[i]!, SYN.endo.inside);
    }
  }
}

export function updateWeapons(w: World, dt: number): void {
  const armed = w.timers.disarm <= 0;
  for (const wp of w.weapons) {
    if (isStrong(wp.id)) {
      if (armed) updateStrong(w, wp, dt);
      continue;
    }
    if (isOrbit(wp.id)) {
      if (armed) updateOrbit(w, wp, dt);
      continue;
    }
    wp.cd -= dt;
    if (wp.cd > 0 || !armed) continue;
    const bw = wp as BaseWeapon;
    if (fire(w, bw)) wp.cd = COOLDOWN[bw.id](stepsOf(wp)) * w.stats.cooldown * cooldownMul(w, bw);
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
      if (target < 0 && pr.kind[k] === 1) {
        const px = w.player.x - pr.x[k]!, pz = w.player.z - pr.z[k]!, pd = Math.hypot(px, pz) || 1;
        const sp = Math.hypot(pr.vx[k]!, pr.vz[k]!) || 1, f = pd < 2.5 ? 0.25 : 1;
        pr.vx[k] = pr.vx[k]! + ((px / pd) * sp * f - pr.vx[k]!) * Math.min(1, 6 * dt);
        pr.vz[k] = pr.vz[k]! + ((pz / pd) * sp * f - pr.vz[k]!) * Math.min(1, 6 * dt);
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
      const ally = pr.kind[k] === 1;
      if (ally) pr.mark[k] = pr.mark[k]! - dt;
      const cnt = queryGrid(w.grid, e.x, e.z, pr.x[k]!, pr.z[k]!, ally ? 0.9 : 0.7, w.scratch);
      for (let c = 0; c < cnt; c++) {
        const i = w.scratch[c]!;
        if (!e.alive[i]) continue;
        if (ally) {
          if (pr.mark[k]! > 0) break;
          pr.mark[k] = 0.3;
          damageEnemy(w, i, pr.dmg[k]!, { area: true, knock: 0.1, kx: pr.vx[k]! * 0.1, kz: pr.vz[k]! * 0.1 });
          break;
        }
        if (e.uid[i] === pr.lastUid[k]) continue;
        const src = pr.kind[k]! >= 3 ? 'gbp' : 'antibody';
        const carried = e.mark[i]! > 0, leashed = e.pin[i]! > 0;
        let dmg = pr.dmg[k]!, mark = pr.mark[k]!;
        if (src === 'antibody' && leashed && synOn(w, 'tether')) { dmg *= SYN.tether.mul; showSynergy(w, 'tether', e.x[i]!, e.z[i]!, 1.1, 0.2); }
        if (src === 'gbp' && synOn(w, 'xeno')) mark = Math.max(mark, SYN.xeno.mark);
        damageEnemy(w, i, dmg, { src, mark, knock: 0.15, kx: pr.vx[k]! * 0.1, kz: pr.vz[k]! * 0.1 });
        if (src === 'gbp' && e.alive[i] && synOn(w, 'xeno')) e.slow[i] = Math.max(e.slow[i]!, SYN.xeno.slow);
        if (src === 'antibody' && carried) chainPulse(w, i, dmg);
        pr.lastUid[k] = e.uid[i]!;
        if (pr.kind[k] === 2 || pr.kind[k] === 4) {
          const hx = e.x[i]!, hz = e.z[i]!, near = queryGrid(w.grid, e.x, e.z, hx, hz, SPLASH_RADIUS, w.scratch);
          for (let s = 0; s < near; s++) {
            const o = w.scratch[s]!;
            if (o !== i && e.alive[o]) damageEnemy(w, o, pr.dmg[k]! * 0.5, { src, area: true });
          }
        }
        if (pr.pierce[k]! > 0) pr.pierce[k] = pr.pierce[k]! - 1;
        else remove = true;
        break;
      }
    }
    if (remove) {
      const last = --pr.n;
      if (k !== last) {
        pr.kind[k] = pr.kind[last]!;
        pr.x[k] = pr.x[last]!; pr.z[k] = pr.z[last]!; pr.vx[k] = pr.vx[last]!; pr.vz[k] = pr.vz[last]!;
        pr.life[k] = pr.life[last]!; pr.dmg[k] = pr.dmg[last]!; pr.pierce[k] = pr.pierce[last]!;
        pr.mark[k] = pr.mark[last]!; pr.targetUid[k] = pr.targetUid[last]!; pr.lastUid[k] = pr.lastUid[last]!;
      }
    }
  }
}

/** A leash is thrown only at viruses, and the giant virus is too big to be held (it still takes the beats of a leash laid next to it). */
const leashable = (type: number): boolean => ENEMY_DEFS[type]!.group === 'viral' && !isBossType(type);

/** What one beat of a leash deals: the weapon's own numbers, since a zone carries none. */
function leashDamage(w: World): number {
  const wp = w.weapons.find((x) => x.id === 'tetherin');
  return tetherin(wp ? stepsOf(wp) : 1).dmg * (wp && hasMod(wp, 'tetherin.heavy') ? 1.6 : 1) * (synOn(w, 'tether') ? SYN.tether.leash : 1);
}

/** What one beat of a net deals: the weapon's own numbers, since a zone carries none. */
function netDamage(w: World): number {
  const wp = w.weapons.find((x) => x.id === 'nets');
  return nets(wp ? stepsOf(wp) : 1).dmg;
}

export function updateZones(w: World, dt: number): void {
  const z = w.zones, e = w.enemies;
  for (let k = z.n - 1; k >= 0; k--) {
    if (z.delay[k]! > 0) {
      z.delay[k] = z.delay[k]! - dt;
      if (z.delay[k]! <= 0 && z.fly[k]! > 0) pushEvent(w, { t: 'land', x: z.x[k]!, z: z.z[k]!, radius: z.r[k]!, kind: z.kind[k]! });
    }
    // A zone starts working on the tick it lands, so a thrown plug never lets an enemy stand inside it for a frame.
    if (z.delay[k]! <= 0) {
      z.life[k] = z.life[k]! - dt;
      z.tick[k] = z.tick[k]! - dt;
      const strike = z.tick[k]! <= 0;
      const plugged = z.kind[k] === 1;
      const bile = z.kind[k] === 2;
      const leash = z.kind[k] === 4;
      const pool = z.kind[k] === 5;
      if (strike) z.tick[k] = bile ? BILE_TICK : 0.5;
      if (bile && strike) {
        const dx = w.player.x - z.x[k]!, dz = w.player.z - z.z[k]!;
        if (dx * dx + dz * dz < z.r[k]! * z.r[k]!) hurtPlayer(w, BILE_PLAYER_DAMAGE * contactScale(w.time), CAUSE.Bile);
      }
      const cnt = queryGrid(w.grid, e.x, e.z, z.x[k]!, z.z[k]!, z.r[k]! + (plugged ? 0.6 : 0), w.scratch);
      for (let c = 0; c < cnt; c++) {
        const i = w.scratch[c]!;
        if (!e.alive[i]) continue;
        if (bile) {
          if (strike) {
            const dx = e.x[i]! - z.x[k]!, dz = e.z[i]! - z.z[k]!;
            if (dx * dx + dz * dz < z.r[k]! * z.r[k]!) damageEnemy(w, i, BILE_ENEMY_DAMAGE * hpScale(w.time), { area: true, raw: true });
          }
          continue;
        }
        if (pool) {
          if (strike) damageEnemy(w, i, pumpBeat(w) * SYN.acidify.pool.dmg, { src: 'protonpump', area: true });
          continue;
        }
        if (leash) {
          if (ENEMY_DEFS[e.type[i]!]!.group !== 'viral') continue;
          if (!isBossType(e.type[i]!)) e.pin[i] = Math.max(e.pin[i]!, TETHER.pin);
          if (strike) damageEnemy(w, i, leashDamage(w), { src: 'tetherin', area: true });
          if (strike && e.alive[i] && synOn(w, 'tether')) e.mark[i] = Math.max(e.mark[i]!, SYN.tether.mark * w.stats.markDuration);
          continue;
        }
        if (plugged) {
          const dx = e.x[i]! - z.x[k]!, dz = e.z[i]! - z.z[k]!, d = Math.hypot(dx, dz) || 0.01;
          if (d < z.r[k]!) { e.x[i] = z.x[k]! + (dx / d) * z.r[k]!; e.z[i] = z.z[k]! + (dz / d) * z.r[k]!; }
          if (d < z.r[k]! + PLUG_WALL.touch) z.hp[k] = z.hp[k]! - ENEMY_DEFS[e.type[i]!]!.contact * contactScale(w.time) * PLUG_WALL.gnaw * dt * e.power[i]!;
          e.slow[i] = Math.max(e.slow[i]!, PLUG_SLOW);
          if (strike) damageEnemy(w, i, PLUG_DAMAGE * hpScale(w.time), { area: true });
          continue;
        }
        e.slow[i] = Math.max(e.slow[i]!, 0.25);
        if (strike) damageEnemy(w, i, netDamage(w) * (z.kind[k] === 3 ? 2.5 : 1), { src: 'nets', area: true });
      }
    }
    if (z.kind[k] === 1 && z.delay[k]! <= 0 && z.hp[k]! <= 0 && z.life[k]! > 0) {
      z.life[k] = 0;
      pushEvent(w, { t: 'plugBreak', x: z.x[k]!, z: z.z[k]!, radius: z.r[k]! });
    }
    if (z.life[k]! <= 0) {
      if ((z.kind[k] === 0 || z.kind[k] === 3) && z.delay[k]! <= 0) fusionBurst(w, z.x[k]!, z.z[k]!, z.r[k]!, netDamage(w));
      const last = --z.n;
      if (k !== last) {
        z.kind[k] = z.kind[last]!;
        z.x[k] = z.x[last]!; z.z[k] = z.z[last]!; z.r[k] = z.r[last]!; z.life[k] = z.life[last]!;
        z.delay[k] = z.delay[last]!; z.tick[k] = z.tick[last]!; z.hp[k] = z.hp[last]!; z.hpMax[k] = z.hpMax[last]!;
        z.ox[k] = z.ox[last]!; z.oz[k] = z.oz[last]!; z.fly[k] = z.fly[last]!;
      }
    }
  }
}
