/**
 * Measures what the permanent upgrades are worth: the same seeds with no upgrades, with every upgrade at full level and
 * with each line alone, using the immortal bot (kills, crowd), the healing bot (damage taken) and the mortal bot
 * (seconds lived, deaths).
 *
 *   node tools/sim/meta.ts [seeds=30] [maxSeconds=600] [items[=id,id]]
 *
 * With `items` every upgrade is taken alone at full level and only the mortal bot runs, which is much faster and shows
 * which single upgrade carries a line; `items=levelheal,regen` limits it to the named upgrades, and `all` or a line name
 * (`items=all,metabolism`) adds that whole set.
 */
import { emptyMastery, emptyMeta, MASTERY_IDS, masteryMax, META_DEFS, META_LINES, type MasteryLevels, type MetaLevels } from '../../src/sim/index.ts';
import { runBot } from './bot.ts';

const seeds = Number(process.argv[2] ?? 30);
const maxSeconds = Number(process.argv[3] ?? 600);
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

function levels(filter: (line: string) => boolean): MetaLevels {
  const m = emptyMeta();
  for (const d of META_DEFS) if (filter(d.line)) m[d.id] = d.max;
  return m;
}

const single = process.argv[4]?.startsWith('items') ?? false;
const only = process.argv[4]?.split('=')[1]?.split(',');
const fullMastery = (): MasteryLevels => {
  const m = emptyMastery();
  for (const id of MASTERY_IDS) m[id] = masteryMax(id);
  return m;
};
const cases: Array<[string, MetaLevels, MasteryLevels?]> = [['none', emptyMeta()]];
if (single) {
  for (const d of META_DEFS) if (!only || only.includes(d.id)) cases.push([d.id, { ...emptyMeta(), [d.id]: d.max }]);
  if (only?.includes('all')) cases.push(['all', levels(() => true)]);
  for (const line of META_LINES) if (only?.includes(line)) cases.push([line, levels((l) => l === line)]);
} else {
  cases.push(['all', levels(() => true)]);
  for (const line of META_LINES) cases.push([line, levels((l) => l === line)]);
  cases.push(['mastery', emptyMeta(), fullMastery()]);
  cases.push(['everything', levels(() => true), fullMastery()]);
}

for (const [name, meta, mastery] of cases) {
  const immortal = [], healed = [], mortal = [];
  for (let s = 1; s <= seeds; s++) {
    if (!single) {
      immortal.push(runBot(s, maxSeconds, undefined, { immortal: true, meta, mastery }));
      healed.push(runBot(s, maxSeconds, undefined, { heal: true, meta, mastery }));
    }
    mortal.push(runBot(s, maxSeconds, undefined, { seekRest: true, meta, mastery }));
  }
  const died = mortal.filter((r) => r.died).length;
  if (single) {
    console.log(`${name.padEnd(11)} lived ${mean(mortal.map((r) => r.seconds)).toFixed(0).padStart(4)} s  died ${died}/${seeds}  level ${mean(mortal.map((r) => r.level)).toFixed(1)}`);
    continue;
  }
  console.log(
    `${name.padEnd(11)} kills ${mean(immortal.map((r) => r.kills)).toFixed(0).padStart(6)}  crowd ${mean(immortal.map((r) => r.tailEnemies)).toFixed(0).padStart(4)}  ` +
      `damage taken ${mean(healed.map((r) => r.damageTaken)).toFixed(0).padStart(5)}  lived ${mean(mortal.map((r) => r.seconds)).toFixed(0).padStart(4)} s  died ${died}/${seeds}`,
  );
}
