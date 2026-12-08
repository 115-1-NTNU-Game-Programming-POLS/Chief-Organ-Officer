/**
 * Compares the playable characters with the immortal bot (kills and crowd), the healing bot (damage taken) and the mortal
 * bot (seconds lived, and how many of the runs ended in death before the time limit).
 *
 *   node tools/sim/characters.ts [seeds=30] [maxSeconds=600]
 */
import { CHARACTER_IDS } from '../../src/sim/index.ts';
import { runBot } from './bot.ts';

const seeds = Number(process.argv[2] ?? 30);
const maxSeconds = Number(process.argv[3] ?? 600);
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs: number[]): number => Math.sqrt(mean(xs.map((x) => (x - mean(xs)) ** 2)));

for (const id of CHARACTER_IDS) {
  const immortal = [], healed = [], mortal = [];
  for (let s = 1; s <= seeds; s++) {
    immortal.push(runBot(s, maxSeconds, undefined, { immortal: true, character: id }));
    healed.push(runBot(s, maxSeconds, undefined, { heal: true, character: id }));
    mortal.push(runBot(s, maxSeconds, undefined, { seekRest: true, character: id }));
  }
  const kills = immortal.map((r) => r.kills), crowd = immortal.map((r) => r.tailEnemies), dmg = healed.map((r) => r.damageTaken);
  console.log(
    `${id.padEnd(8)} kills ${mean(kills).toFixed(0)} (sd ${sd(kills).toFixed(0)})  crowd ${mean(crowd).toFixed(0)}  damage taken ${mean(dmg).toFixed(0)} (sd ${sd(dmg).toFixed(0)})  lived ${mean(mortal.map((r) => r.seconds)).toFixed(0)}s (died ${mortal.filter((r) => r.died).length}/${seeds})`,
  );
}
