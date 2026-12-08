/**
 * Compares how to answer life decisions, with the steering bot that refills its hit points every tick so the run
 * never ends: kills and crowd size show killing power, damage taken shows how dangerous the run was.
 *
 *   node tools/sim/decisions.ts [seeds=20] [seconds=600] [mono]
 *
 * With `mono`, upgrades only ever go to the first weapon, which shows whether decisions help a build that is struggling.
 */
import { DECISION_DEF, type Card, type World } from '../../src/sim/index.ts';
import { runBot, type RunResult } from './bot.ts';

type Policy = (w: World) => number;

const cost = (c: Card): number => (c.kind === 'decision' && DECISION_DEF[c.id].loan !== undefined ? DECISION_DEF[c.id].loan! + 1 : 0);
const isStrongCard = (c: Card): boolean => c.kind === 'decision' && (c.id === 'cytokine' || c.id === 'cortisol');

/** Upgrades: prefer new weapons, then the lowest-level one. Decisions: answered by the policy under test. */
function withDecisions(decide: Policy): Policy {
  return (w) => {
    if (w.choiceKind === 'decision') return decide(w);
    if (mono) {
      const own = w.choices.findIndex((c) => c.kind === 'weapon' && c.id === w.weapons[0]?.id);
      if (own >= 0) return own;
      const soft = w.choices.findIndex((c) => c.kind !== 'weapon');
      return soft >= 0 ? soft : 0;
    }
    const fresh = w.choices.findIndex((c) => c.kind === 'weapon' && c.isNew);
    if (fresh >= 0) return fresh;
    let best = -1, bestLv = 99;
    w.choices.forEach((c, i) => {
      if (c.kind !== 'weapon') return;
      const lv = w.weapons.find((x) => x.id === c.id)?.level ?? 0;
      if (lv < bestLv) { bestLv = lv; best = i; }
    });
    return best >= 0 ? best : 0;
  };
}

const lastIndex = (w: World): number => w.choices.length - 1;
const healthiest = (w: World): number => {
  let best = lastIndex(w), bestCost = Infinity;
  w.choices.forEach((c, i) => { if (c.kind === 'decision' && cost(c) < bestCost) { bestCost = cost(c); best = i; } });
  return best;
};

const POLICIES: Record<string, Policy> = {
  'decline all': lastIndex,
  'healthy only': (w) => {
    const free = w.choices.findIndex((c) => c.kind === 'decision' && cost(c) <= 0);
    return free >= 0 ? free : lastIndex(w);
  },
  'cheapest card': healthiest,
  'strong weapons first': (w) => {
    const s = w.choices.findIndex(isStrongCard);
    return s >= 0 ? s : healthiest(w);
  },
  'buff cards first': (w) => {
    const order = ['pushthrough', 'allnighter', 'triple', 'coffee', 'leftover'];
    let best = -1, rank = 99;
    w.choices.forEach((c, i) => {
      if (c.kind !== 'decision') return;
      const r = order.indexOf(c.id);
      if (r >= 0 && r < rank) { rank = r; best = i; }
    });
    return best >= 0 ? best : healthiest(w);
  },
  'biggest loan': (w) => {
    let best = lastIndex(w), most = -Infinity;
    w.choices.forEach((c, i) => { if (c.kind === 'decision' && cost(c) > most) { most = cost(c); best = i; } });
    return best;
  },
};

const seeds = Number(process.argv[2] ?? 20);
const seconds = Number(process.argv[3] ?? 600);
const mono = process.argv[4] === 'mono';
const avg = (xs: number[]): number => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);

console.log(`Life decisions (healing bot, ${seeds} seeds, ${seconds}s${mono ? ', single-weapon upgrades' : ''})`);
for (const [name, decide] of Object.entries(POLICIES)) {
  const rows: RunResult[] = [];
  for (let s = 1; s <= seeds; s++) {
    rows.push(runBot(s, seconds, withDecisions(decide), { immortal: false, heal: true, seekRest: true, tailSeconds: 60 }));
  }
  console.log(
    `${name.padEnd(22)} kills ${String(avg(rows.map((r) => r.kills))).padStart(5)}  crowd ${String(avg(rows.map((r) => r.tailEnemies))).padStart(4)}` +
    `  damage taken ${String(avg(rows.map((r) => r.damageTaken))).padStart(6)}  seconds on loan ${String(avg(rows.map((r) => r.loaned))).padStart(3)}`,
  );
}
