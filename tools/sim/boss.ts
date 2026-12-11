/**
 * Follows the boss over 1500 seconds with a five-weapon build and a bot that heals every tick: when each boss appears,
 * how long it takes to bring down and how much hit points the captain loses meanwhile. Four seeds, so read it as a
 * range, not an average. Naming a kind makes every boss after the first that kind, to compare the three on the same seeds; the
 * time to bring down a divided giant bacterium runs until its last piece is down.
 *
 *   node tools/sim/boss.ts [virus|prion|fission]
 */
import { BOSS_TYPE, chooseCard, createGame, stepWorld, type BossKind } from '../../src/sim/index.ts';
import { newFight } from '../../src/sim/boss-kinds.ts';
import { spawnEnemy } from '../../src/sim/enemies.ts';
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
const forced = process.argv[2] as BossKind | undefined;
/** Swaps a boss that just arrived for one of the forced kind, in the same place and with the same strength. */
function force(w: World): void {
  const e = w.enemies;
  for (let i = 0; i < e.n; i++) {
    if (!e.alive[i] || e.uid[i] !== w.boss.uid || !forced || w.boss.kind === forced) continue;
    e.alive[i] = 0;
    spawnEnemy(w, BOSS_TYPE[forced], e.x[i]!, e.z[i]!);
    const k = e.n - 1;
    e.maxHp[k] = e.hp[k] = e.maxHp[i]!;
    Object.assign(w.boss, newFight(forced, w.boss.variant, e.uid[k]!, e.hp[k]!));
    return;
  }
}
for (let seed = 1; seed <= 4; seed++) {
  const w = createGame(seed); let spawnT = -1; const log: string[] = []; let lost = 0, prev = 0;
  while (w.time < 1500) {
    if (w.status === 'choosing') { chooseCard(w, pick(w)); continue; }
    // A run that ends stops the clock; this bot only falls to one hit larger than all its hit points.
    if (w.status === 'dead') { log.push(`  the bot fell at ${w.time.toFixed(0)}s`); break; }
    const wasActive = w.boss.active, def = w.boss.defeated; prev = w.player.hp;
    stepWorld(w, botInput(w, true)); w.events.length = 0;
    if (w.player.hp < prev) lost += prev - w.player.hp;
    w.player.hp = w.stats.maxHp;
    if (!wasActive && w.boss.active) {
      if (w.boss.variant > 0) force(w);
      spawnT = w.time; lost = 0; log.push(`#${w.boss.variant + 1} ${w.boss.kind} in at ${w.time.toFixed(0)}s hp ${w.boss.maxHp.toFixed(0)}`);
    }
    if (w.boss.defeated > def) log.push(`  down after ${(w.time - spawnT).toFixed(0)}s, hp lost ${lost.toFixed(0)}`);
  }
  console.log('seed', seed, 'level', w.level, w.weapons.map((x) => x.id + x.level).join(','), '\n ' + log.join('\n '), w.boss.active ? `\n  still alive, boss hp ${(w.boss.hp / w.boss.maxHp * 100).toFixed(0)}% for ${(w.time - spawnT).toFixed(0)}s` : '');
}
