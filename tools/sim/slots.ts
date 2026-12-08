/**
 * How much the weapon slot cap narrows what a run ends up carrying: seconds lived, kills and how many different
 * final weapon sets show up, with a bot that takes any new weapon it is offered ("greedy") and one that picks at random.
 *
 *   node tools/sim/slots.ts [seeds=40] [seconds=600]
 */
import { MAX_WEAPONS, isStrong, type World } from '../../src/sim/index.ts';
import { runBot } from './bot.ts';

const seeds = Number(process.argv[2] ?? 40), secs = Number(process.argv[3] ?? 600);

const greedy = (w: World): number => {
  if (w.choiceKind === 'decision') return w.choices.length - 1;
  const fresh = w.choices.findIndex((c) => c.kind === 'weapon' && c.isNew);
  if (fresh >= 0) return fresh;
  const up = w.choices.findIndex((c) => c.kind === 'weapon');
  return up >= 0 ? up : 0;
};

function report(name: string, pick: ((w: World, rng: { int(n: number): number }) => number) | undefined): void {
  const sets = new Map<string, number>();
  let lived = 0, kills = 0, died = 0;
  for (let s = 1; s <= seeds; s++) {
    const r = runBot(s, secs, pick as never, { seekRest: true });
    lived += r.seconds; kills += r.kills; if (r.died) died++;
    const key = r.weapons.split(',').map((x) => x.replace(/\d+$/, '')).filter((x) => !isStrong(x as never)).sort().join('+');
    sets.set(key, (sets.get(key) ?? 0) + 1);
  }
  const top = Math.max(...sets.values());
  console.log(`${name.padEnd(8)} cap ${MAX_WEAPONS}  lived ${Math.round(lived / seeds)}s  kills ${Math.round(kills / seeds)}  died ${died}/${seeds}  distinct sets ${sets.size}  commonest ${top}/${seeds}`);
}
report('greedy', (w) => (w.choiceKind === 'opening' ? 0 : greedy(w)));
report('random', undefined);
