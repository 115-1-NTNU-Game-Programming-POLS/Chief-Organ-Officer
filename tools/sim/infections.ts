/**
 * Compares the three infections with the same bots as characters.ts, so that a run's infection can be seen to change what
 * arrives and not how hard the run is overall.
 *
 *   node tools/sim/infections.ts [seeds=30] [maxSeconds=600] [character=kinesin] [infection=all]
 */
import { INFECTION_IDS, isCharacter, type CharacterId } from '../../src/sim/index.ts';
import { runBot } from './bot.ts';

const seeds = Number(process.argv[2] ?? 30);
const maxSeconds = Number(process.argv[3] ?? 600);
const who = process.argv[4];
const character: CharacterId = isCharacter(who) ? who : 'kinesin';
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs: number[]): number => Math.sqrt(mean(xs.map((x) => (x - mean(xs)) ** 2)));
const se = (xs: number[]): number => sd(xs) / Math.sqrt(xs.length);

const only = process.argv[5];
for (const infection of INFECTION_IDS) {
  if (only && only !== infection) continue;
  const immortal = [], healed = [], mortal = [];
  for (let s = 1; s <= seeds; s++) {
    immortal.push(runBot(s, maxSeconds, undefined, { immortal: true, character, infection }));
    healed.push(runBot(s, maxSeconds, undefined, { heal: true, character, infection }));
    mortal.push(runBot(s, maxSeconds, undefined, { seekRest: true, character, infection }));
  }
  const kills = immortal.map((r) => r.kills), crowd = immortal.map((r) => r.tailEnemies), dmg = healed.map((r) => r.damageTaken);
  const lived = mortal.map((r) => r.seconds);
  console.log(
    `${infection.padEnd(9)} kills ${mean(kills).toFixed(0)} (se ${se(kills).toFixed(0)})  crowd ${mean(crowd).toFixed(0)}  damage taken ${mean(dmg).toFixed(0)} (se ${se(dmg).toFixed(0)})  lived ${mean(lived).toFixed(0)}s (se ${se(lived).toFixed(0)}, died ${mortal.filter((r) => r.died).length}/${seeds})`,
  );
}
