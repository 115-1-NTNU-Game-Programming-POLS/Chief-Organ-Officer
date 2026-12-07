/**
 * Follows the boss over 1500 seconds with a five-weapon build and a bot that heals every tick: when each boss appears,
 * how long it takes to bring down and how much hit points the captain loses meanwhile. Four seeds, so read it as a
 * range, not an average.
 *
 *   node tools/sim/boss.ts
 */
import { chooseCard, createGame, stepWorld } from '../../src/sim/index.ts';
import { botInput } from './bot.ts';
import type { World } from '../../src/sim/index.ts';
const pick = (w: World): number => {
  if (w.choiceKind === 'decision') { const f = w.choices.findIndex((c) => c.kind === 'decision' && c.id !== 'cytokine' && c.id !== 'cortisol'); return f >= 0 ? f : w.choices.length - 1; }
  const fresh = w.choices.findIndex((c) => c.kind === 'weapon' && c.isNew);
  if (fresh >= 0) return fresh;
  let best = -1, lo = 99;
  w.choices.forEach((c, i) => { if (c.kind === 'weapon') { const lv = w.weapons.find((x) => x.id === c.id)?.level ?? 0; if (lv < lo) { lo = lv; best = i; } } });
  return best >= 0 ? best : 0;
};
for (let seed = 1; seed <= 4; seed++) {
  const w = createGame(seed); let spawnT = -1; const log: string[] = []; let lost = 0, prev = 0;
  while (w.time < 1500) {
    if (w.status === 'choosing') { chooseCard(w, pick(w)); continue; }
    const wasActive = w.boss.active, def = w.boss.defeated; prev = w.player.hp;
    stepWorld(w, botInput(w, true)); w.events.length = 0;
    if (w.player.hp < prev) lost += prev - w.player.hp;
    w.player.hp = w.stats.maxHp;
    if (!wasActive && w.boss.active) { spawnT = w.time; lost = 0; log.push(`#${w.boss.variant + 1} in at ${w.time.toFixed(0)}s hp ${w.boss.maxHp.toFixed(0)}`); }
    if (w.boss.defeated > def) log.push(`  down after ${(w.time - spawnT).toFixed(0)}s, hp lost ${lost.toFixed(0)}`);
  }
  console.log('seed', seed, 'level', w.level, w.weapons.map((x) => x.id + x.level).join(','), '\n ' + log.join('\n '), w.boss.active ? `\n  still alive, boss hp ${(w.boss.hp / w.boss.maxHp * 100).toFixed(0)}% for ${(w.time - spawnT).toFixed(0)}s` : '');
}
