export const META_IDS = ['damage', 'area', 'cooldown', 'knock', 'maxhp', 'speed', 'regen', 'levelheal', 'xp', 'magnet', 'gemheal', 'reroll', 'warning'] as const;
export type MetaId = (typeof META_IDS)[number];
export type MetaLevels = Record<MetaId, number>;

export const META_LINES = ['function', 'metabolism', 'uptake', 'quality'] as const;
export type MetaLine = (typeof META_LINES)[number];

export interface MetaDef {
  id: MetaId;
  line: MetaLine;
  max: number;
}

/**
 * Permanent upgrades bought with crystals between runs. None of them may lower what an overdraft costs or switch off a
 * side effect: the quality line only buys information and choices, never a discount.
 */
export const META_DEFS: readonly MetaDef[] = [
  { id: 'damage', line: 'function', max: 8 },
  { id: 'area', line: 'function', max: 8 },
  { id: 'cooldown', line: 'function', max: 8 },
  { id: 'knock', line: 'function', max: 8 },
  { id: 'maxhp', line: 'metabolism', max: 8 },
  { id: 'speed', line: 'metabolism', max: 8 },
  { id: 'regen', line: 'metabolism', max: 8 },
  { id: 'levelheal', line: 'metabolism', max: 8 },
  { id: 'xp', line: 'uptake', max: 8 },
  { id: 'magnet', line: 'uptake', max: 8 },
  { id: 'gemheal', line: 'uptake', max: 8 },
  { id: 'reroll', line: 'quality', max: 5 },
  { id: 'warning', line: 'quality', max: 5 },
];

/**
 * What one level of an upgrade is worth, read by `deriveStats` and by the card text alike so the two cannot drift apart.
 * Fractions are per level, `cooldown` is the share each level cuts, `maxhp` is ATP, `regen` is ATP per second, `levelheal`
 * is ATP restored on each level-up, `gemheal` is ATP per crystal and `warning` is seconds of earlier alert. Nothing here
 * touches the post-hit protection window, because a longer one would swallow every other tick of a periodic hazard.
 */
export const META_STEP = {
  damage: 0.03, area: 0.03, cooldown: 0.02, knock: 0.04, maxhp: 8, speed: 0.02, regen: 0.08, levelheal: 2, xp: 0.04, magnet: 0.04, gemheal: 0.01, warning: 3,
} as const;

export function emptyMeta(): MetaLevels {
  const m = {} as MetaLevels;
  for (const id of META_IDS) m[id] = 0;
  return m;
}

export function metaCost(level: number): number {
  return 25 + 15 * level;
}

/** Crystals for a finished run: staying alive counts most, then kills, then each boss. */
export function crystalsFor(run: { time: number; kills: number; boss: { defeated: number } }): number {
  return Math.round(run.time / 12 + run.kills / 60 + 60 * run.boss.defeated);
}

/** Clamps whatever came out of storage into valid levels. */
export function sanitizeMeta(raw: unknown): MetaLevels {
  const m = emptyMeta();
  if (typeof raw !== 'object' || raw === null) return m;
  for (const def of META_DEFS) {
    const v = Number((raw as Record<string, unknown>)[def.id]);
    if (Number.isFinite(v)) m[def.id] = Math.max(0, Math.min(def.max, Math.floor(v)));
  }
  return m;
}
