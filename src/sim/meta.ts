export const META_IDS = ['damage', 'area', 'xp', 'cooldown', 'maxhp', 'speed', 'reroll', 'warning'] as const;
export type MetaId = (typeof META_IDS)[number];
export type MetaLevels = Record<MetaId, number>;

export interface MetaDef {
  id: MetaId;
  line: 'immune' | 'fitness' | 'alert';
  max: number;
}

/**
 * Permanent upgrades bought with crystals between runs. None of them may lower what an overdraft costs or switch off a
 * side effect: the alert line only buys information and choices, never a discount.
 */
export const META_DEFS: readonly MetaDef[] = [
  { id: 'damage', line: 'immune', max: 5 },
  { id: 'area', line: 'immune', max: 5 },
  { id: 'xp', line: 'immune', max: 5 },
  { id: 'cooldown', line: 'fitness', max: 5 },
  { id: 'maxhp', line: 'fitness', max: 5 },
  { id: 'speed', line: 'fitness', max: 5 },
  { id: 'reroll', line: 'alert', max: 3 },
  { id: 'warning', line: 'alert', max: 3 },
];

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
