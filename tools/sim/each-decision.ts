/**
 * Measures what a single life decision is worth. For every decision card, the run is offered that card at its first
 * decision (every other decision is declined), and the result is compared with a run of the same seed that declines
 * everything. The healing bot refills its hit points each tick, so `damage` shows how dangerous the run was and kills
 * and crowd show how strong it was; `debt` is what is still owed at the end.
 *
 *   node tools/sim/each-decision.ts [seeds=30] [seconds=600] [card|free|cost]
 *
 * `card` (default) offers the card as it is. `free` applies its effect and cancels the debt it adds, which shows what the
 * benefit is worth. `cost` adds only the debt and gives no effect, which shows what the debt alone costs. The card's net
 * value is about the first minus the second.
 */
import { DECISIONS, type Card, type DecisionId, type World } from '../../src/sim/index.ts';
import { applyCard } from '../../src/sim/progression.ts';
import { runBot, type RunResult } from './bot.ts';

const seeds = Number(process.argv[2] ?? 30);
const seconds = Number(process.argv[3] ?? 600);
const variant = process.argv[4] ?? 'card';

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
  let used = false;
  return (w) => {
    if (w.choiceKind !== 'decision') return upgrade(w);
    if (card === null || used) return w.choices.length - 1;
    used = true;
    if (variant !== 'card') {
      const def = DECISIONS.find((d) => d.id === card)!;
      if (variant === 'free') { applyCard(w, { kind: 'decision', id: card }); w.debt = Math.max(0, w.debt - def.debt); }
      else w.debt = Math.min(12, w.debt + def.debt);
      return w.choices.length - 1;
    }
    const at = w.choices.findIndex((c) => c.kind === 'decision' && c.id === card);
    if (at >= 0) return at;
    const forced: Card = { kind: 'decision', id: card };
    w.choices[0] = forced;
    return 0;
  };
}

const run = (seed: number, card: DecisionId | null): RunResult =>
  runBot(seed, seconds, policy(card), { immortal: false, heal: true, seekRest: true, tailSeconds: 60 });

const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const se = (xs: number[]): number => {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1)) / Math.sqrt(xs.length);
};
const fmt = (xs: number[]): string => `${(mean(xs) >= 0 ? '+' : '') + mean(xs).toFixed(0)} (±${se(xs).toFixed(0)})`.padStart(14);

const base: RunResult[] = [];
for (let s = 1; s <= seeds; s++) base.push(run(s, null));
console.log(`Single life decisions vs declining everything, variant ${variant} (${seeds} seeds, ${seconds}s, healing bot that walks to rest points)`);
console.log(`baseline: kills ${mean(base.map((r) => r.kills)).toFixed(0)}  crowd ${mean(base.map((r) => r.tailEnemies)).toFixed(0)}  damage ${mean(base.map((r) => r.damageTaken)).toFixed(0)}`);
console.log('card'.padEnd(14) + 'debt'.padStart(5) + 'kills'.padStart(14) + 'crowd'.padStart(14) + 'damage'.padStart(14) + 'debt left'.padStart(11));

for (const d of DECISIONS) {
  if (d.id === 'walk' || d.id === 'friend' || d.id === 'rollover') continue;
  const rows: RunResult[] = [];
  for (let s = 1; s <= seeds; s++) rows.push(run(s, d.id));
  const delta = (pick: (r: RunResult) => number): number[] => rows.map((r, i) => pick(r) - pick(base[i]!));
  console.log(
    d.id.padEnd(14) + String(d.debt).padStart(5) + fmt(delta((r) => r.kills)) + fmt(delta((r) => r.tailEnemies)) + fmt(delta((r) => r.damageTaken)) +
    mean(rows.map((r) => r.debt)).toFixed(1).padStart(11),
  );
}

