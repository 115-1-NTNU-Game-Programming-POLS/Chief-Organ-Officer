import { MAX_GEMS, MAX_REFORMS, PLAYER_HURT_INVULN } from './config.ts';
import { COUNTER, ENEMY_DEFS, type WeaponId } from './data.ts';
import type { SimEvent, World } from './world.ts';

const MAX_EVENTS = 2048;

export function pushEvent(w: World, e: SimEvent): void {
  if (w.events.length < MAX_EVENTS) w.events.push(e);
}

export interface HitOpts {
  src?: WeaponId;
  area?: boolean;
  mark?: number;
  knock?: number;
  kx?: number;
  kz?: number;
}

export function damageEnemy(w: World, i: number, amount: number, opts: HitOpts): void {
  const e = w.enemies;
  if (!e.alive[i]) return;
  const def = ENEMY_DEFS[e.type[i]!]!;
  if (opts.mark && opts.mark > 0) e.mark[i] = Math.max(e.mark[i]!, opts.mark * w.stats.markDuration);
  const marked = e.mark[i]! > 0;
  if (def.immune && !marked) {
    pushEvent(w, { t: 'hit', x: e.x[i]!, z: e.z[i]!, marked: false, immune: true });
    return;
  }
  const base = amount * w.stats.damage * (marked ? w.stats.markDamage : 1);
  let dealt = base;
  if (opts.src) {
    dealt = base * (COUNTER[e.type[i]!]?.[opts.src] ?? 1) * (1 - w.adapt[opts.src]);
    w.recent[opts.src] += base;
  }
  e.hp[i] = e.hp[i]! - dealt;
  e.flash[i] = 0.12;
  if (opts.knock) {
    const k = opts.knock / (1 + def.radius * 2);
    e.vx[i] = e.vx[i]! + (opts.kx ?? 0) * k;
    e.vz[i] = e.vz[i]! + (opts.kz ?? 0) * k;
  }
  pushEvent(w, { t: 'hit', x: e.x[i]!, z: e.z[i]!, marked, immune: false });
  if (e.hp[i]! <= 0) killEnemy(w, i, !!opts.area);
}

function killEnemy(w: World, i: number, byArea: boolean): void {
  const e = w.enemies;
  e.alive[i] = 0;
  w.kills++;
  const type = e.type[i]!;
  const def = ENEMY_DEFS[type]!;
  const x = e.x[i]!, z = e.z[i]!;
  pushEvent(w, { t: 'kill', x, z, type });
  const g = w.gems;
  if (g.n < MAX_GEMS) {
    g.x[g.n] = x; g.z[g.n] = z; g.value[g.n] = def.xp; g.pull[g.n] = 0;
    g.n++;
  } else {
    w.xp += def.xp * w.stats.xpGain;
  }
  if (def.reforms && !e.reformed[i] && !byArea && w.reforms.n < MAX_REFORMS) {
    const r = w.reforms;
    r.time[r.n] = 6; r.x[r.n] = x; r.z[r.n] = z; r.type[r.n] = type;
    r.n++;
  }
}

export function hurtPlayer(w: World, amount: number): void {
  const p = w.player;
  if (p.invuln > 0) return;
  p.hp -= amount;
  p.invuln = PLAYER_HURT_INVULN;
  pushEvent(w, { t: 'hurt', x: p.x, z: p.z });
  if (p.hp <= 0) w.status = 'dead';
}
