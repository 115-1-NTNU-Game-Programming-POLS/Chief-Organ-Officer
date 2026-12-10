/**
 * Measures the endgame forge with the healing bot, which keeps ATP full but still takes hits so `damageTaken` shows the danger:
 * when the bot reaches the level cap, how much the bank fills per minute after it, and what a simple buying policy does to
 * kills, value and damage taken. The policy refines the weapons in turn and, in the last case, calls bosses whenever the bank
 * allows. Compared against runs that never open the forge.
 *
 *   node tools/sim/endgame.ts [seeds=8] [maxSeconds=1800]
 */
import { applyForge, forgeBlock, forgeCost, LEVEL_CAP, type World } from '../../src/sim/index.ts';
import { runBot } from './bot.ts';

const seeds = Number(process.argv[2] ?? 8);
const maxSeconds = Number(process.argv[3] ?? 1800);
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

type Policy = 'none' | 'refine' | 'summon';

function spend(w: World, policy: Policy): void {
  if (policy === 'none' || w.level < LEVEL_CAP || w.status !== 'running') return;
  if (policy === 'summon' && forgeBlock(w, { kind: 'summon' }) === null) applyForge(w, { kind: 'summon' });
  const weapons = [...w.weapons].sort((a, b) => w.refine[a.id] - w.refine[b.id]);
  for (const wp of weapons) {
    if (forgeBlock(w, { kind: 'refine', weapon: wp.id }) === null && forgeCost(w, { kind: 'refine', weapon: wp.id }) <= w.bank * 0.5) {
      applyForge(w, { kind: 'refine', weapon: wp.id });
      break;
    }
  }
}

for (const policy of ['none', 'refine', 'summon'] as const) {
  const kills: number[] = [], value: number[] = [], damage: number[] = [], cap: number[] = [], bank: number[] = [], bosses: number[] = [];
  for (let s = 1; s <= seeds; s++) {
    let capAt = -1, bankAt = -1, worth = 0, summoned = 0, last = 0;
    const r = runBot(s, maxSeconds, undefined, {
      heal: true,
      seekRest: true,
      onTick: (w) => {
        if (capAt < 0 && w.level >= LEVEL_CAP) capAt = w.time;
        if (capAt >= 0 && bankAt < 0 && w.time >= capAt + 300) bankAt = w.bank;
        if (w.tick % 30 === 0) spend(w, policy);
        if (w.summoned.length > last) summoned += w.summoned.length - last;
        last = w.summoned.length;
        worth = w.killValue;
      },
    });
    kills.push(r.kills);
    value.push(worth);
    damage.push(r.damageTaken);
    bosses.push(summoned);
    if (capAt >= 0) cap.push(capAt);
    if (bankAt >= 0) bank.push(bankAt);
  }
  console.log(
    `${policy.padEnd(7)} kills ${mean(kills).toFixed(0).padStart(6)}  value ${mean(value).toFixed(0).padStart(7)}  damage taken ${mean(damage).toFixed(0).padStart(6)}  ` +
      `summoned ${mean(bosses).toFixed(1)}  cap by ${cap.length}/${seeds} at ${cap.length ? mean(cap).toFixed(0) : '-'} s  bank 5 min after ${bank.length ? mean(bank).toFixed(0) : '-'}`,
  );
}
