import { CELL_RADIUS, LOAN_REFUND, LOAN_SIZES, REST_EVERY, REST_LIFE, REST_RADIUS, REST_STAND } from './config.ts';
import { CLEAR_RADIUS, DECISION_DEF, EnemyType, LOAN_EFFECT, type DecisionId } from './data.ts';
import { damageEnemy, pushEvent } from './combat.ts';
import { discScale } from './geometry.ts';
import { spawnEnemy } from './enemies.ts';
import { hpMax, type World } from './world.ts';

export { hpMax };

/** Aggregates a loan brings when it falls due, before the walker's advancement is counted. */
export function backlashSize(size: 0 | 1 | 2): number {
  return LOAN_SIZES[size].wave;
}

export function backlashCount(w: World): number {
  if (!w.loan) return 0;
  return Math.max(1, Math.round(backlashSize(w.loan.size) * (1 - w.adv.backlash)));
}

const COUNTDOWN_KEYS = ['disarm', 'shield', 'cloak', 'overdrive', 'xpBoost', 'surge', 'triple', 'stress', 'suppress', 'rush', 'flow'] as const;

export function updateTimers(w: World, dt: number): void {
  const t = w.timers;
  for (const k of COUNTDOWN_KEYS) if (t[k] > 0) t[k] = Math.max(0, t[k] - dt);
  if (t.sick > 0) {
    t.sick = Math.max(0, t.sick - dt);
    if (w.player.hp > 1) w.player.hp = Math.max(1, w.player.hp - t.sickDrain * dt);
  }
}

/** Every bacterium close enough is cleared, together with the comebacks waiting in the queue. */
function clearBacteria(w: World): void {
  const e = w.enemies, p = w.player;
  const r2 = CLEAR_RADIUS * CLEAR_RADIUS;
  for (let i = 0; i < e.n; i++) {
    if (!e.alive[i] || e.type[i] !== EnemyType.Opportunist) continue;
    const dx = e.x[i]! - p.x, dz = e.z[i]! - p.z;
    if (dx * dx + dz * dz <= r2) damageEnemy(w, i, 1e9, { area: true });
  }
  const r = w.reforms;
  let keep = 0;
  for (let k = 0; k < r.n; k++) {
    if (r.type[k] === EnemyType.Opportunist) continue;
    r.time[keep] = r.time[k]!; r.x[keep] = r.x[k]!; r.z[keep] = r.z[k]!; r.type[keep] = r.type[k]!;
    keep++;
  }
  r.n = keep;
}

function pulse(w: World, id: DecisionId): void {
  const t = w.timers;
  switch (id) {
    case 'coffee': t.cloak = Math.max(t.cloak, LOAN_EFFECT.coffee); break;
    case 'pushthrough': t.overdrive = Math.max(t.overdrive, LOAN_EFFECT.pushthrough); break;
    case 'leftover': clearBacteria(w); break;
    case 'allnighter': t.surge = Math.max(t.surge, LOAN_EFFECT.allnighter); break;
    case 'triple': t.triple = Math.max(t.triple, LOAN_EFFECT.triple); break;
    default: return;
  }
  if (w.loan) w.player.hp = Math.min(hpMax(w), w.player.hp + w.stats.maxHp * LOAN_SIZES[w.loan.size].pulse);
  pushEvent(w, { t: 'loan', phase: 'pulse' });
}

/** Lends the walker a share of its own pool for a while: the card's effect fires at once and then on a clock. */
export function openLoan(w: World, id: DecisionId): void {
  const def = DECISION_DEF[id];
  if (def.loan === undefined) return;
  const s = LOAN_SIZES[def.loan];
  const held = Math.min(Math.round(w.stats.maxHp * s.held), Math.max(0, w.stats.maxHp - 1));
  w.loan = { id, size: def.loan, held, amp: s.amp, left: s.secs, clock: def.every ?? 0, every: def.every ?? 0, extended: false };
  w.player.hp = Math.max(1, Math.min(w.player.hp - held, hpMax(w)));
  pushEvent(w, { t: 'loan', phase: 'open' });
  if (def.every) pulse(w, id);
}

function summonBacklash(w: World, n: number, size: 0 | 1 | 2): void {
  if (n === 0) return;
  const hpFactor = size === 2 ? 1.6 : 1;
  const p = w.player;
  const offset = w.rng.next() * Math.PI * 2;
  for (let k = 0; k < n; k++) {
    const a = offset + (k / n) * Math.PI * 2;
    const r = w.rng.range(24, 28);
    spawnEnemy(w, EnemyType.Collector, p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, hpFactor);
  }
  pushEvent(w, { t: 'backlash', n });
}

/** Closes the loan. Paying early returns everything that was held; running to term returns a share and calls in the aggregates. */
function closeLoan(w: World, due: boolean): void {
  const l = w.loan;
  if (!l) return;
  const wave = due ? backlashCount(w) : 0;
  w.loan = null;
  const back = due ? l.held * LOAN_REFUND : l.held;
  w.player.hp = Math.min(w.stats.maxHp, w.player.hp + back);
  pushEvent(w, { t: 'loan', phase: due ? 'due' : 'repaid' });
  if (due) summonBacklash(w, wave, l.size);
}

export function repayLoan(w: World): void {
  closeLoan(w, false);
}

export function updateLoan(w: World, dt: number): void {
  const l = w.loan;
  if (!l) return;
  if (l.every > 0) {
    l.clock -= dt;
    if (l.clock <= 0) { l.clock = l.every; pulse(w, l.id); }
  }
  l.left -= dt;
  if (l.left <= 0) closeLoan(w, true);
}

export function updateRest(w: World, dt: number): void {
  const r = w.rest, p = w.player;
  if (!r.active) {
    if (w.time < w.nextRestAt) return;
    w.nextRestAt += REST_EVERY;
    if (!w.loan) return;
    const a = w.rng.next() * Math.PI * 2, d = w.rng.range(6, 8.5);
    const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
    const s = discScale(x, z, CELL_RADIUS - 3);
    r.x = x * s;
    r.z = z * s;
    r.active = true; r.life = REST_LIFE; r.progress = 0;
    return;
  }
  r.life -= dt;
  if (r.life <= 0) { r.active = false; return; }
  const dx = p.x - r.x, dz = p.z - r.z;
  if (dx * dx + dz * dz <= REST_RADIUS * REST_RADIUS) {
    r.progress += dt;
    if (r.progress >= REST_STAND) {
      r.progress = 0;
      repayLoan(w);
      r.active = false;
    }
  } else {
    r.progress = Math.max(0, r.progress - dt * 0.5);
  }
}
