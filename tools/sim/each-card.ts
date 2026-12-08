/**
 * Measures what one non-decision card is worth, as a paired difference against the same seed without it. The healing bot
 * refills its hit points every tick, so kills and crowd size show killing power and `damage` shows how dangerous the run was.
 *
 *   node tools/sim/each-card.ts base|perks|duties|mods[-survive] [seeds=30] [seconds=420]
 *
 * With the -survive suffix the bot is not healed: seconds lived (up to the limit) replaces damage taken, which is the
 * measure for the cards that keep the walker alive (hit points, regeneration, speed, shields, pushes).
 *
 * perks:  every passive at its top level, on top of the usual diverse weapon play.
 * duties: every duty at level 2 added to the same play.
 * mods:   every weapon mod on a lone level-3 weapon, against the same weapon without it (no other weapon is taken).
 *           A fifth argument limits it to the named weapons, as a comma separated list.
 */
import { applyCard } from '../../src/sim/progression.ts';
import { DUTY_IDS, MAX_PERK_LEVEL, MODS, PERK_IDS, type BaseWeaponId, type Card, type World } from '../../src/sim/index.ts';
import { runBot, type RunResult } from './bot.ts';

const mode = process.argv[2] ?? 'perks';
const seeds = Number(process.argv[3] ?? 30);
const seconds = Number(process.argv[4] ?? 420);
const survive = mode.endsWith('-survive');
const kind = mode.replace('-survive', '');

function diverse(w: World): number {
  if (w.choiceKind === 'decision') return w.choices.length - 1;
  const fresh = w.choices.findIndex((c) => c.kind === 'weapon' && c.isNew);
  if (fresh >= 0) return fresh;
  let best = -1, lo = 99;
  w.choices.forEach((c, i) => {
    if (c.kind !== 'weapon') return;
    const lv = w.weapons.find((x) => x.id === c.id)?.level ?? 0;
    if (lv < lo) { lo = lv; best = i; }
  });
  return best >= 0 ? best : 0;
}

/** Takes the level-up of the one weapon it owns and nothing else that changes the build. */
function lone(w: World): number {
  if (w.choiceKind === 'decision') return w.choices.length - 1;
  const up = w.choices.findIndex((c) => c.kind === 'weapon' && !c.isNew);
  if (up >= 0) return up;
  const plain = w.choices.findIndex((c) => c.kind === 'perk' || c.kind === 'heal' || c.kind === 'bonus');
  return plain >= 0 ? plain : 0;
}

const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const se = (xs: number[]): number => {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1)) / Math.sqrt(xs.length);
};
const fmt = (xs: number[]): string => `${(mean(xs) >= 0 ? '+' : '') + mean(xs).toFixed(0)} (±${se(xs).toFixed(0)})`.padStart(15);

function runs(pick: (w: World) => number, onStart?: (w: World) => void, opening?: BaseWeaponId): RunResult[] {
  const out: RunResult[] = [];
  for (let s = 1; s <= seeds; s++) {
    out.push(runBot(s, seconds, (w) => {
      if (w.choiceKind === 'opening' && opening) {
        const at = w.choices.findIndex((c) => c.kind === 'weapon' && c.id === opening);
        if (at >= 0) return at;
        w.choices[0] = { kind: 'weapon', id: opening, isNew: true } as Card;
        return 0;
      }
      return w.choiceKind === 'opening' ? 0 : pick(w);
    }, { heal: !survive, seekRest: true, tailSeconds: 60, onStart }));
  }
  return out;
}

const third = (r: RunResult): number => (survive ? r.seconds : r.damageTaken);
function row(name: string, rows: RunResult[], base: RunResult[]): void {
  const d = (f: (r: RunResult) => number): number[] => rows.map((r, i) => f(r) - f(base[i]!));
  console.log(name.padEnd(22) + fmt(d((r) => r.kills)) + fmt(d((r) => r.tailEnemies)) + fmt(d(third)));
}
const head = (base: RunResult[]): void => {
  console.log(`${mode}: paired against the same seed without the card (${seeds} seeds, ${seconds}s)`);
  console.log(`baseline: kills ${mean(base.map((r) => r.kills)).toFixed(0)}  crowd ${mean(base.map((r) => r.tailEnemies)).toFixed(0)}  ${survive ? 'seconds lived' : 'damage'} ${mean(base.map(third)).toFixed(0)}`);
  console.log('card'.padEnd(22) + 'kills'.padStart(15) + 'crowd'.padStart(15) + (survive ? 'seconds' : 'damage').padStart(15));
};

if (kind === 'base') {
  const base = runs(diverse);
  console.log(`baseline: kills ${mean(base.map((r) => r.kills)).toFixed(0)}  crowd ${mean(base.map((r) => r.tailEnemies)).toFixed(0)}  damage ${mean(base.map((r) => r.damageTaken)).toFixed(0)}`);
} else if (kind === 'perks') {
  const base = runs(diverse);
  head(base);
  for (const id of PERK_IDS) {
    row(`${id} x${MAX_PERK_LEVEL}`, runs(diverse, (w) => { for (let k = 0; k < MAX_PERK_LEVEL; k++) applyCard(w, { kind: 'perk', id }); }), base);
  }
} else if (kind === 'duties') {
  const base = runs(diverse);
  head(base);
  for (const id of DUTY_IDS) {
    row(`${id} lv2`, runs(diverse, (w) => { applyCard(w, { kind: 'duty', id, isNew: true }); applyCard(w, { kind: 'duty', id, isNew: false }); }), base);
  }
} else {
  const only = process.argv[5] ? new Set(process.argv[5].split(',')) : null;
  const weapons = ([...new Set(MODS.map((m) => m.weapon))] as BaseWeaponId[]).filter((id) => !only || only.has(id));
  const level3 = (w: World): void => { for (let k = 0; k < 2; k++) applyCard(w, { kind: 'weapon', id: w.weapons[0]!.id, isNew: false } as Card); };
  let printed = false;
  for (const weapon of weapons) {
    const base = runs(lone, level3, weapon);
    if (!printed) { console.log(`mods: a lone level-3 weapon with and without the mod, paired by seed (${seeds} seeds, ${seconds}s)`); console.log('mod'.padEnd(22) + 'kills'.padStart(15) + 'crowd'.padStart(15) + 'damage'.padStart(15)); printed = true; }
    console.log(`${weapon} alone: kills ${mean(base.map((r) => r.kills)).toFixed(0)}  crowd ${mean(base.map((r) => r.tailEnemies)).toFixed(0)}  damage ${mean(base.map((r) => r.damageTaken)).toFixed(0)}`);
    for (const m of MODS.filter((x) => x.weapon === weapon)) {
      row(m.id, runs(lone, (w) => { level3(w); applyCard(w, { kind: 'mod', id: m.id }); }, weapon), base);
    }
  }
}
