/**
 * Compares card-picking policies with the steering bot, to see whether a single-weapon build is viable.
 *
 *   node tools/sim/policies.ts [seeds=30] [maxSeconds=1500]
 */
import { BASE_WEAPON_IDS, type World } from '../../src/sim/index.ts';
import { runBot, type RunResult } from './bot.ts';

type Pick = (w: World) => number;

/** Keeps the first weapon it was given and only upgrades that one; otherwise takes perks and supplies. */
const mono: Pick = (w) => {
  if (w.weapons.length === 0) return 0;
  const id = w.weapons[0]!.id;
  const own = w.choices.findIndex((c) => c.kind === 'weapon' && c.id === id);
  if (own >= 0) return own;
  const soft = w.choices.findIndex((c) => c.kind !== 'weapon');
  return soft >= 0 ? soft : 0;
};

/** Prefers new weapons, then upgrades the lowest-level one. */
const diverse: Pick = (w) => {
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

const seeds = Number(process.argv[2] ?? 30);
const maxSeconds = Number(process.argv[3] ?? 1500);

function stats(rows: RunResult[]): string {
  const times = rows.map((r) => r.seconds).sort((a, b) => a - b);
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  const capped = rows.filter((r) => !r.died).length;
  return `n ${String(times.length).padStart(2)}  median ${String(times[times.length >> 1]).padStart(6)}s  mean ${mean.toFixed(0).padStart(4)}s  min ${times[0]}s  max ${times[times.length - 1]}s  survived-to-cap ${capped}`;
}

function summarize(name: string, pick: Pick | undefined, groupByStart = false): void {
  const rows: RunResult[] = [];
  for (let s = 1; s <= seeds; s++) rows.push(runBot(s, maxSeconds, pick ? (w) => pick(w) : undefined));
  console.log(`${name.padEnd(16)} ${stats(rows)}`);
  if (!groupByStart) return;
  for (const id of BASE_WEAPON_IDS) {
    const group = rows.filter((r) => r.weapons.startsWith(id));
    if (group.length > 0) console.log(`  start ${id.padEnd(13)} ${stats(group)}`);
  }
}

/** Build strength without kiting: an immortal bot, so only killing power and crowd size matter. */
function power(name: string, pick: Pick | undefined): void {
  const horizon = 420;
  const rows: RunResult[] = [];
  for (let s = 1; s <= seeds; s++) rows.push(runBot(s, horizon, pick ? (w) => pick(w) : undefined, { immortal: true, tailSeconds: 60 }));
  const avg = (xs: number[]): number => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
  console.log(`${name.padEnd(16)} kills in ${horizon}s ${String(avg(rows.map((r) => r.kills))).padStart(5)}   crowd over the last 60s ${String(avg(rows.map((r) => r.tailEnemies))).padStart(4)}`);
}

console.log('Survival time (mortal bot; includes kiting, read with care)');
summarize('random picks', undefined);
summarize('diverse picks', diverse);
summarize('mono', mono, true);
console.log('');
console.log('Build strength (immortal bot; higher kills and a smaller crowd mean a stronger build)');
power('random picks', undefined);
power('diverse picks', diverse);
power('mono', mono);
