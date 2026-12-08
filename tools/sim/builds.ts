/**
 * Measures the two strong weapons against the baseline builds, with the healing bot: kills, crowd at the end and the
 * hit points lost. The strong weapon is granted at the start with its overdraft cleared (set KEEP_DEBT to keep it),
 * so the numbers show the weapon's own cost, not the decision card's.
 *
 *   node tools/sim/builds.ts [seconds=420]
 */
import { applyCard } from '../../src/sim/progression.ts';
import { repayLoan } from '../../src/sim/loan.ts';
import type { World, WeaponId } from '../../src/sim/index.ts';
import { runBot } from './bot.ts';

const only = (focus: WeaponId[]) => (w: World): number => {
  const i = w.choices.findIndex((c) => c.kind === 'weapon' && focus.includes(c.id));
  if (i >= 0) return i;
  const soft = w.choices.findIndex((c) => c.kind !== 'weapon' && c.kind !== 'decision');
  if (w.choiceKind === 'decision') return w.choices.length - 1;
  return soft >= 0 ? soft : 0;
};
const diverse = (w: World): number => {
  if (w.choiceKind === 'decision') return w.choices.length - 1;
  const fresh = w.choices.findIndex((c) => c.kind === 'weapon' && c.isNew);
  if (fresh >= 0) return fresh;
  let best = -1, lo = 99;
  w.choices.forEach((c, i) => { if (c.kind === 'weapon') { const lv = w.weapons.find((x) => x.id === c.id)?.level ?? 0; if (lv < lo) { lo = lv; best = i; } } });
  return best >= 0 ? best : 0;
};
const grant = (...ids: ('cytokine' | 'cortisol')[]) => (w: World) => { for (const id of ids) applyCard(w, { kind: 'decision', id }); if (!process.env.KEEP_LOAN) repayLoan(w); };
const first = (w: World): number => (w.choiceKind === 'opening' ? w.choices.findIndex((c) => c.kind === 'weapon' && c.id === 'macrophage') >= 0 ? w.choices.findIndex((c) => c.kind === 'weapon' && c.id === 'macrophage') : 0 : -1);

const seeds = 12, secs = Number(process.argv[2] ?? 420);
const avg = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
function run(name: string, pick: (w: World) => number, onStart?: (w: World) => void) {
  const rows = [];
  for (let s = 1; s <= seeds; s++) rows.push(runBot(s, secs, (w) => (w.choiceKind === 'opening' ? 0 : pick(w)), { heal: true, seekRest: true, tailSeconds: 60, onStart }));
  console.log(name.padEnd(28), 'kills', String(avg(rows.map((r) => r.kills))).padStart(5), ' crowd', String(avg(rows.map((r) => r.tailEnemies))).padStart(4), ' damage taken', String(avg(rows.map((r) => r.damageTaken))).padStart(6));
}
run('diverse base weapons', diverse);
run('mono start weapon', only([]));
run('mono cytokine (+start)', only(['cytokine']), grant('cytokine'));
run('mono cortisol (+start)', only(['cortisol']), grant('cortisol'));
run('cytokine + diverse', diverse, grant('cytokine'));
run('cortisol + diverse', diverse, grant('cortisol'));
run('both strong + diverse', diverse, grant('cytokine', 'cortisol'));
