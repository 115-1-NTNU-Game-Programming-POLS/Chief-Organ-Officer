/**
 * Compares card-picking policies with the steering bot, to see whether a single-weapon build is viable.
 *
 *   node tools/sim/policies.ts [seeds=12] [maxSeconds=1500]
 */
import { MARK_WEAPONS, WEAPON_IDS, type Card, type WeaponId, type World } from '../../src/sim/index.ts';
import { runBot, type RunResult } from './bot.ts';

type Pick = (w: World) => number;

const isWeapon = (c: Card, id: WeaponId): boolean => c.kind === 'weapon' && c.id === id;

/** Takes upgrades for one weapon, plus perks and supplies; never adds a second weapon unless forced. */
function mono(id: WeaponId): Pick {
  return (w) => {
    const own = w.choices.findIndex((c) => isWeapon(c, id));
    if (own >= 0) return own;
    const soft = w.choices.findIndex((c) => c.kind !== 'weapon');
    if (soft >= 0) return soft;
    return 0;
  };
}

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

const seeds = Number(process.argv[2] ?? 12);
const maxSeconds = Number(process.argv[3] ?? 1500);

function summarize(name: string, pick: Pick | undefined): void {
  const rows: RunResult[] = [];
  for (let s = 1; s <= seeds; s++) rows.push(runBot(s, maxSeconds, pick ? (w) => pick(w) : undefined));
  const times = rows.map((r) => r.seconds).sort((a, b) => a - b);
  const median = times[times.length >> 1]!;
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  console.log(`${name.padEnd(22)} median ${String(median).padStart(6)}s  mean ${mean.toFixed(0).padStart(4)}s  min ${times[0]}s  max ${times[times.length - 1]}s`);
}

summarize('random picks', undefined);
summarize('diverse picks', diverse);
for (const id of WEAPON_IDS) summarize(`mono ${id}${MARK_WEAPONS.includes(id) ? ' (mark)' : ''}`, mono(id));
