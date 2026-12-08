/**
 * What the counter table is worth: the same four weapons under the same infection, once with the table and once with it
 * switched off, so weapon strength cancels out and only the counters remain. Kills and seconds lived saturate for a strong
 * build, so this reads the crowd left on the field (immortal bot) and the damage taken (healing bot). A build made for the
 * infection should gain, and a build made for the other one should gain much less or lose.
 *
 *   node tools/sim/counters.ts [seeds=24] [maxSeconds=600]
 */
import { COUNTER, INFECTION_IDS, type InfectionId, type WeaponId, type World } from '../../src/sim/index.ts';
import { runBot } from './bot.ts';

const seeds = Number(process.argv[2] ?? 16), secs = Number(process.argv[3] ?? 480);
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const se = (xs: number[]): number => Math.sqrt(mean(xs.map((x) => (x - mean(xs)) ** 2)) / xs.length);

const BUILDS: Record<string, WeaponId[]> = {
  'bacteria build': ['macrophage', 'nets', 'protonpump', 'complement'],
  'virus build': ['antibody', 'proteasome', 'peroxisome', 'inflammation'],
};

const saved = COUNTER.map((row) => ({ ...row }));
function setCounters(on: boolean): void {
  const table = COUNTER as Array<Partial<Record<WeaponId, number>>>;
  table.forEach((_, i) => { table[i] = on ? { ...saved[i] } : {}; });
}

const hold = (w: World): number => {
  const up = w.choices.findIndex((c) => c.kind === 'weapon' && !c.isNew);
  return up >= 0 ? up : w.choiceKind === 'decision' ? w.choices.length - 1 : 0;
};

function run(infection: InfectionId, build: WeaponId[], on: boolean): { crowd: number[]; damage: number[] } {
  setCounters(on);
  const crowd: number[] = [], damage: number[] = [];
  const common = {
    infection,
    onStart: (w: World) => {
      w.weapons.length = 0;
      for (const id of build) w.weapons.push({ id, level: 3, cd: 0, aux: 0, mods: 0, skin: 0 });
    },
  };
  const pick = ((w: World) => (w.choiceKind === 'opening' ? 0 : hold(w))) as never;
  for (let s = 1; s <= seeds; s++) {
    crowd.push(runBot(s, secs, pick, { ...common, immortal: true }).tailEnemies);
    damage.push(runBot(s, secs, pick, { ...common, heal: true }).damageTaken);
  }
  return { crowd, damage };
}

for (const infection of INFECTION_IDS) {
  if (infection === 'mixed') continue;
  for (const [name, build] of Object.entries(BUILDS)) {
    const on = run(infection, build, true), off = run(infection, build, false);
    const pct = (a: number[], b: number[]): string => `${((mean(a) / mean(b) - 1) * 100).toFixed(0)}%`;
    console.log(
      `${infection.padEnd(9)} ${name.padEnd(15)} crowd ${mean(off.crowd).toFixed(0)} -> ${mean(on.crowd).toFixed(0)} (${pct(on.crowd, off.crowd)}, se ${Math.hypot(se(on.crowd), se(off.crowd)).toFixed(0)})  damage taken ${mean(off.damage).toFixed(0)} -> ${mean(on.damage).toFixed(0)} (${pct(on.damage, off.damage)}, se ${Math.hypot(se(on.damage), se(off.damage)).toFixed(0)})`,
    );
  }
}
setCounters(true);
