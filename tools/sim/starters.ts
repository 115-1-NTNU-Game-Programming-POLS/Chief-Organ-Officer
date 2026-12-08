/**
 * Early-game strength of each weapon as the only starting weapon, using the steering bot.
 * A starter that clears far fewer enemies than the others is a trap pick.
 *
 *   node tools/sim/starters.ts [seeds=16] [infection=mixed] [weapon=all]
 */
import { BASE_WEAPON_IDS, chooseCard, createGame, isInfection, stepWorld, type World } from '../../src/sim/index.ts';
import { botInput } from './bot.ts';

const seeds = Number(process.argv[2] ?? 16);
const infection = isInfection(process.argv[3]) ? process.argv[3] : 'mixed';

function upgradeOwn(w: World): number {
  const id = w.weapons[0]?.id;
  const own = w.choices.findIndex((c) => c.kind === 'weapon' && c.id === id);
  if (own >= 0) return own;
  const soft = w.choices.findIndex((c) => c.kind !== 'weapon');
  return soft >= 0 ? soft : 0;
}

const only = process.argv[4];
for (const id of BASE_WEAPON_IDS) {
  if (only && only !== id) continue;
  let k60 = 0, k120 = 0, lv = 0, alive = 0;
  for (let s = 1; s <= seeds; s++) {
    const w = createGame(s, undefined, undefined, infection);
    w.choices = [{ kind: 'weapon', id, isNew: true }];
    chooseCard(w, 0);
    let at60 = -1;
    while (w.status !== 'dead' && w.time < 120) {
      if (w.status === 'choosing') { chooseCard(w, upgradeOwn(w)); continue; }
      stepWorld(w, botInput(w));
      w.events.length = 0;
      if (at60 < 0 && w.time >= 60) at60 = w.kills;
    }
    k60 += at60 < 0 ? w.kills : at60;
    k120 += w.kills;
    lv += w.level;
    if (w.status !== 'dead') alive++;
  }
  console.log(`${id.padEnd(13)} kills@60s ${(k60 / seeds).toFixed(0).padStart(4)}  kills@120s ${(k120 / seeds).toFixed(0).padStart(4)}  level@120s ${(lv / seeds).toFixed(1).padStart(4)}  survived to 120s ${alive}/${seeds}`);
}
