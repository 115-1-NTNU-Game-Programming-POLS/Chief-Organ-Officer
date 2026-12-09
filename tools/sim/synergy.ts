/**
 * Sets each weapon combination against itself: the same weapons at the same level, once with the combination working and once
 * with it held off, with the immortal bot. A good combination gains a clear amount (kills up, crowd down) without taking over.
 *
 *   node tools/sim/synergy.ts [seeds=16] [seconds=240] [level=3] [only=<combination id>] [tail=60]
 */
import { applyCard } from '../../src/sim/progression.ts';
import { SYNERGY_BIT, SYNERGY_IDS, type BaseWeaponId, type SynergyId, type World } from '../../src/sim/index.ts';
import { SYNERGY_MEMBERS } from '../../src/sim/synergy.ts';
import { runBot } from './bot.ts';

const seeds = Number(process.argv[2] ?? 16), secs = Number(process.argv[3] ?? 240), level = Number(process.argv[4] ?? 3), only = process.argv[5], tail = Number(process.argv[6] ?? 60);
const avg = (xs: number[]): number => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);

/** Hands the members out, raises each of them to `level` by taking steps on every route in turn, and leaves the rest of the run alone. */
function arm(members: readonly BaseWeaponId[]) {
  return (w: World): void => {
    w.weapons.length = 0;
    for (const id of members) applyCard(w, { kind: 'weapon', id, isNew: true });
    for (let l = 1; l < level; l++) for (const wp of w.weapons) applyCard(w, { kind: 'weapon', id: wp.id as BaseWeaponId, isNew: false });
  };
}

const keep = (w: World): number => (w.choiceKind === 'decision' ? w.choices.length - 1 : Math.max(0, w.choices.findIndex((c) => c.kind === 'perk')));

function run(members: readonly BaseWeaponId[], off: number): { kills: number; crowd: number } {
  const rows = [];
  for (let s = 1; s <= seeds; s++) {
    rows.push(runBot(s, secs, (w) => (w.choiceKind === 'opening' ? 0 : keep(w)), {
      immortal: true, tailSeconds: tail,
      onStart: (w) => { arm(members)(w); w.synOff = off; },
    }));
  }
  return { kills: avg(rows.map((r) => r.kills)), crowd: avg(rows.map((r) => r.tailEnemies)) };
}

console.log(`level ${level} for every member, ${seeds} seeds, ${secs} s, immortal bot, picks perks only\n`);
for (const id of SYNERGY_IDS as readonly SynergyId[]) {
  if (only && id !== only) continue;
  const members = SYNERGY_MEMBERS[id];
  const on = run(members, 0), off = run(members, SYNERGY_BIT[id]);
  const gain = off.kills > 0 ? Math.round((on.kills / off.kills - 1) * 100) : 0;
  console.log(id.padEnd(9), members.join('+').padEnd(36), 'kills off', String(off.kills).padStart(5), 'on', String(on.kills).padStart(5), `(${gain >= 0 ? '+' : ''}${gain}%)`, ' crowd off', String(off.crowd).padStart(4), 'on', String(on.crowd).padStart(4));
}
