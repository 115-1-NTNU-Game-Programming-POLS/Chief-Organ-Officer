import { MASTERY_STEP } from './mastery.ts';
import { BACTERIA_REFORM_DELAY, BOSS_KNOCK, COLONY_CELLS, CORTEX_GUARD, ENEMY_DAMP, ER_XP_BONUS, FORGE, MAX_GEMS, MAX_REFORMS, PLAYER_HURT_INVULN, REFORM_CAPACITY } from './config.ts';
import { CHAPERONE_REFOLD, CHARACTER_DEFS, COUNTER, ENEMY_DEFS, EnemyType, hasDutyMod, isBossType, IRON_LOCK_DAMAGE, OVERDRIVE_DAMAGE, SURGE_XP, type WeaponId } from './data.ts';
import { REGION, regionAt } from './geometry.ts';
import { synergyHitMul, synOn, wrapNet } from './synergy.ts';
import { hpMax, type SimEvent, type World } from './world.ts';

const MAX_EVENTS = 2048;

export function pushEvent(w: World, e: SimEvent): void {
  if (w.events.length < MAX_EVENTS) w.events.push(e);
}

export interface HitOpts {
  src?: WeaponId;
  /** Hurts immune enemies even without a mark, at half strength. */
  chip?: boolean;
  area?: boolean;
  /** Environmental damage: ignores the captain's damage bonuses. */
  raw?: boolean;
  mark?: number;
  /** Distance in world units that a unit-mass enemy is pushed along (kx, kz); heavier enemies move less. */
  knock?: number;
  kx?: number;
  kz?: number;
}

export function damageMul(w: World): number {
  const t = w.timers;
  return w.stats.damage * (t.overdrive > 0 ? OVERDRIVE_DAMAGE : 1) * (t.triple > 0 ? 3 : 1) * (t.stress > 0 ? t.stressMul : 1);
}

export function xpMul(w: World): number {
  return w.stats.xpGain * (w.timers.surge > 0 ? SURGE_XP : w.timers.xpBoost > 0 ? 2 : 1) * (regionAt(w.player.x, w.player.z) === REGION.perinuclear ? 1 + ER_XP_BONUS : 1);
}

export function damageEnemy(w: World, i: number, amount: number, opts: HitOpts): void {
  const e = w.enemies;
  if (!e.alive[i]) return;
  const def = ENEMY_DEFS[e.type[i]!]!;
  const suppressed = w.timers.suppress > 0;
  if (!suppressed && opts.mark && opts.mark > 0) e.mark[i] = Math.max(e.mark[i]!, opts.mark * w.stats.markDuration);
  const marked = e.mark[i]! > 0 && !suppressed;
  const chip = def.immune && !marked && opts.chip;
  if (def.immune && !marked && !chip) {
    pushEvent(w, { t: 'hit', x: e.x[i]!, z: e.z[i]!, marked: false, immune: true });
    return;
  }
  const refined = opts.src ? (1 + FORGE.refineStep * w.refine[opts.src]) * (1 + MASTERY_STEP.weapon * w.mastery[opts.src]) : 1;
  const base = (opts.raw ? amount * (chip ? 0.5 : 1) : amount * damageMul(w) * (marked ? w.stats.markDamage : 1) * (chip ? 0.5 : 1)) * refined;
  let dealt = base;
  if (opts.src) {
    dealt = base * (COUNTER[e.type[i]!]?.[opts.src] ?? 1) * (1 - w.adapt[opts.src]);
    w.recent[opts.src] += base;
  }
  dealt *= synergyHitMul(w, i, opts.src);
  if (e.type[i] === EnemyType.Collector) dealt *= 1 + w.adv.aggDamage;
  if (e.type[i] === EnemyType.Opportunist && w.timers.cloak > 0) dealt *= IRON_LOCK_DAMAGE;
  e.hp[i] = e.hp[i]! - dealt;
  e.flash[i] = 0.12;
  if (opts.knock) {
    const k = (opts.knock * ENEMY_DAMP * w.stats.knock * (isBossType(e.type[i]!) ? BOSS_KNOCK : 1)) / (1 + def.radius * e.power[i]! * 2);
    e.vx[i] = e.vx[i]! + (opts.kx ?? 0) * k;
    e.vz[i] = e.vz[i]! + (opts.kz ?? 0) * k;
  }
  pushEvent(w, { t: 'hit', x: e.x[i]!, z: e.z[i]!, marked, immune: false });
  if (e.hp[i]! <= 0) {
    const x = e.x[i]!, z = e.z[i]!, wrap = opts.src === 'gbp' && marked && synOn(w, 'xeno');
    killEnemy(w, i, !!opts.area);
    if (wrap) wrapNet(w, x, z);
  }
}

function killEnemy(w: World, i: number, byArea: boolean): void {
  const e = w.enemies;
  e.alive[i] = 0;
  w.kills++;
  const type = e.type[i]!;
  const def = ENEMY_DEFS[type]!;
  const x = e.x[i]!, z = e.z[i]!;
  const xp = def.xp * e.power[i]!;
  w.killValue += xp;
  pushEvent(w, { t: 'kill', x, z, type });
  const g = w.gems;
  if (g.n < MAX_GEMS) {
    g.x[g.n] = x; g.z[g.n] = z; g.value[g.n] = xp; g.pull[g.n] = 0;
    g.n++;
  } else {
    w.xp += xp * xpMul(w);
  }
  if (type === EnemyType.Colony) {
    // The cells come out through the reform queue, a moment after the colony pops.
    const r = w.reforms;
    const turn = w.rng.next() * Math.PI * 2;
    const count = Math.round(COLONY_CELLS * e.power[i]!);
    for (let k = 0; k < count && r.n < REFORM_CAPACITY; k++) {
      const a = turn + (k / COLONY_CELLS) * Math.PI * 2;
      r.time[r.n] = 0.3; r.x[r.n] = x + Math.cos(a) * 0.9; r.z[r.n] = z + Math.sin(a) * 0.9; r.type[r.n] = EnemyType.Flyer;
      r.n++;
    }
  }
  if (def.reforms && !e.reformed[i] && !byArea && w.reforms.n < MAX_REFORMS) {
    const r = w.reforms;
    r.time[r.n] = BACTERIA_REFORM_DELAY; r.x[r.n] = x; r.z[r.n] = z; r.type[r.n] = type;
    r.n++;
  }
}

export function hurtPlayer(w: World, amount: number, cause: number): void {
  const p = w.player;
  if (p.invuln > 0) return;
  if (w.ward > 0) {
    w.ward--;
    p.invuln = PLAYER_HURT_INVULN;
    const refold = w.duties.find((d) => d.id === 'chaperone');
    if (refold && hasDutyMod(refold, 'chaperone.refold')) p.hp = Math.min(hpMax(w), p.hp + hpMax(w) * CHAPERONE_REFOLD);
    pushEvent(w, { t: 'pulse', x: p.x, z: p.z, radius: 2.6, tone: 3 });
    return;
  }
  const dealt = amount * (w.timers.shield > 0 ? 0.8 : 1) * (w.loan ? w.loan.amp : 1) * (regionAt(p.x, p.z) === REGION.cortex ? 1 - CORTEX_GUARD : 1);
  const lost = Math.min(dealt, Math.max(0, p.hp));
  p.hp -= dealt;
  w.hurtBy[cause] = w.hurtBy[cause]! + lost;
  w.lastCause = cause;
  p.invuln = PLAYER_HURT_INVULN + w.stats.guard;
  const run = CHARACTER_DEFS[w.character].run;
  if (run) p.run *= Math.min(1, run.keep + w.adv.keep);
  pushEvent(w, { t: 'hurt', x: p.x, z: p.z });
  if (p.hp <= 0) w.status = 'dead';
}
