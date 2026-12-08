/**
 * Measures what a single life decision is worth. For every decision card, the run is offered that card at its first
 * decision (every other decision is declined), and the result is compared with a run of the same seed that declines
 * everything.
 *
 *   node tools/sim/each-decision.ts [seeds=30] [seconds=600] [card|free|cost] [mortal|heal] [nth=1] [only=id,id]
 *
 * The bot is mortal by default, because a loan holds ATP out of reach and amplifies damage: only a bot that can die shows
 * what that costs. With `heal` it refills its ATP every tick instead, so `damage` replaces seconds lived.
 *
 * `card` (default) offers the card as it is. `free` applies the card and then cancels what it holds and the amplification,
 * which shows what the benefit is worth. `cost` opens a loan of the same size that does nothing, which shows what the loan
 * alone costs. The card's net value is about the first minus the second.
 */
import { DECISIONS, LOAN_SIZES, type Card, type DecisionId, type World } from '../../src/sim/index.ts';
import { applyCard } from '../../src/sim/progression.ts';
import { runBot, type RunResult } from './bot.ts';

const seeds = Number(process.argv[2] ?? 30);
const seconds = Number(process.argv[3] ?? 600);
const variant = process.argv[4] ?? 'card';
const heal = process.argv[5] === 'heal';
/** Which decision of the run is the one under test; every earlier one is declined. */
const nth = Number(process.argv[6] ?? 1);
const only = process.argv[7] ? new Set(process.argv[7].split(',')) : null;

/** Upgrades: new weapons first, then the lowest-level one, the same way tools/sim/decisions.ts plays them. */
function upgrade(w: World): number {
  const fresh = w.choices.findIndex((c) => c.kind === 'weapon' && c.isNew);
  if (fresh >= 0) return fresh;
  let best = -1, bestLv = 99;
  w.choices.forEach((c, i) => {
    if (c.kind !== 'weapon') return;
    const lv = w.weapons.find((x) => x.id === c.id)?.level ?? 0;
    if (lv < bestLv) { bestLv = lv; best = i; }
  });
  return best >= 0 ? best : 0;
}

function policy(card: DecisionId | null): (w: World) => number {
  let used = false, seen = 0;
  return (w) => {
    if (w.choiceKind !== 'decision') return upgrade(w);
    if (card === null || used || ++seen < nth) return w.choices.length - 1;
    used = true;
    if (variant === 'free') {
      applyCard(w, { kind: 'decision', id: card });
      if (w.loan) { w.player.hp = Math.min(w.stats.maxHp, w.player.hp + w.loan.held); w.loan.held = 0; w.loan.amp = 1; }
      return w.choices.length - 1;
    }
    if (variant === 'cost') {
      const def = DECISIONS.find((d) => d.id === card)!;
      if (def.loan === undefined) return w.choices.length - 1;
      const s = LOAN_SIZES[def.loan];
      const held = Math.round(w.stats.maxHp * s.held);
      w.loan = { id: 'cytokine', size: def.loan, held, amp: s.amp, left: s.secs, clock: 0, every: 0, extended: false };
      w.player.hp = Math.max(1, w.player.hp - held);
      return w.choices.length - 1;
    }
    const at = w.choices.findIndex((c) => c.kind === 'decision' && c.id === card);
    if (at >= 0) return at;
    const forced: Card = { kind: 'decision', id: card };
    w.choices[0] = forced;
    return 0;
  };
}

/** What happened in the window that starts at the decision and lasts as long as the card's loan would. */
interface Windowed extends RunResult { windowKills: number; windowHurt: number }

const hurtTotal = (w: World): number => w.hurtBy.reduce((a, b) => a + b, 0);

/** Length of the window a card is judged over: its loan, or a default for cards that borrow nothing. */
const spanOf = (card: DecisionId): number => { const d = DECISIONS.find((x) => x.id === card)!; return d.loan !== undefined ? LOAN_SIZES[d.loan].secs : 80; };

function run(seed: number, card: DecisionId | null, span: number): Windowed {
  const pick = policy(card);
  let start = -1, k0 = 0, h0 = 0, windowKills = 0, windowHurt = 0, closed = false, decisions = 0;
  const res = runBot(seed, seconds, (w) => {
    if (w.choiceKind === 'decision' && start < 0 && ++decisions >= nth) { start = w.time; k0 = w.kills; h0 = hurtTotal(w); }
    return pick(w);
  }, {
    immortal: false, heal, seekRest: true, tailSeconds: 60,
    onTick: (w) => {
      if (start < 0 || closed) return;
      windowKills = w.kills - k0;
      windowHurt = hurtTotal(w) - h0;
      if (w.time >= start + span) closed = true;
    },
  });
  return { ...res, windowKills, windowHurt };
}

const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const se = (xs: number[]): number => {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1)) / Math.sqrt(xs.length);
};
const fmt = (xs: number[]): string => `${(mean(xs) >= 0 ? '+' : '') + mean(xs).toFixed(0)} (±${se(xs).toFixed(0)})`.padStart(14);
const third = (r: Windowed): number => (heal ? r.damageTaken : r.seconds);

/** A run that declines everything, judged over the same window as the card it is compared with. */
const bases = new Map<number, Windowed[]>();
function baseFor(span: number): Windowed[] {
  let rows = bases.get(span);
  if (!rows) { rows = []; for (let s = 1; s <= seeds; s++) rows.push(run(s, null, span)); bases.set(span, rows); }
  return rows;
}
const base = baseFor(80);
console.log(`Single life decisions vs declining everything, variant ${variant} (${seeds} seeds, ${seconds}s, ${heal ? 'healing' : 'mortal'} bot that walks to rest points)`);
console.log(`baseline: kills ${mean(base.map((r) => r.kills)).toFixed(0)}  crowd ${mean(base.map((r) => r.tailEnemies)).toFixed(0)}  ${heal ? 'damage' : 'seconds lived'} ${mean(base.map(third)).toFixed(0)}`);
console.log('card'.padEnd(14) + 'loan'.padStart(5) + 'kills'.padStart(14) + 'crowd'.padStart(14) + (heal ? 'damage' : 'seconds').padStart(14) + 'win kills'.padStart(14) + 'win hurt'.padStart(14) + 'on loan'.padStart(9));

for (const d of DECISIONS) {
  if (d.id === 'walk' || d.id === 'friend' || d.id === 'rollover') continue;
  if (variant !== 'card' && d.loan === undefined) continue;
  if (only && !only.has(d.id)) continue;
  const rows: Windowed[] = [];
  const span = spanOf(d.id);
  const mine = baseFor(span);
  for (let s = 1; s <= seeds; s++) rows.push(run(s, d.id, span));
  const delta = (pick: (r: Windowed) => number): number[] => rows.map((r, i) => pick(r) - pick(mine[i]!));
  console.log(
    d.id.padEnd(14) + String(d.loan === undefined ? '-' : d.loan + 1).padStart(5) + fmt(delta((r) => r.kills)) + fmt(delta((r) => r.tailEnemies)) + fmt(delta(third)) + fmt(delta((r) => r.windowKills)) + fmt(delta((r) => r.windowHurt)) +
    mean(rows.map((r) => r.loaned)).toFixed(0).padStart(9),
  );
}
