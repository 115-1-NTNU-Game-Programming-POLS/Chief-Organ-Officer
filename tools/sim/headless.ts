/**
 * Runs the steering bot over several seeds without any rendering.
 *
 *   node tools/sim/headless.ts [seeds=6] [maxSeconds=1500]
 */
import { runBot } from './bot.ts';

const seeds = Number(process.argv[2] ?? 6);
const maxSeconds = Number(process.argv[3] ?? 1500);
const t0 = Date.now();
const rows = [];
for (let s = 1; s <= seeds; s++) {
  const r = runBot(s, maxSeconds);
  rows.push(r);
  console.log(`seed ${r.seed}: ${r.died ? 'died' : 'alive'} at ${r.seconds}s, level ${r.level}, kills ${r.kills}, max enemies ${r.maxEnemies}, ${r.weapons}`);
}
const times = rows.map((r) => r.seconds).sort((a, b) => a - b);
console.log(`median ${times[times.length >> 1]}s, min ${times[0]}s, max ${times[times.length - 1]}s, wall ${((Date.now() - t0) / 1000).toFixed(1)}s`);
