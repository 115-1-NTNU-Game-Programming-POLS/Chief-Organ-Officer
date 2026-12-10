import { DUTY_IDS, PERK_IDS, WEAPON_IDS, type DutyId, type PerkId, type WeaponId } from './data.ts';
import { metaCost } from './meta.ts';

/**
 * Permanent mastery of one weapon, duty or passive, bought with the same crystals as the other upgrades and shown in the
 * skill tree. A weapon or duty takes three levels: each adds a little power (damage for a weapon, a shorter cooldown for a
 * duty) and the third also opens one more step on every route, or one more level for a strong weapon, which is room a run
 * cannot reach otherwise. A passive takes two levels, each raising its in-run cap by one. Like every permanent upgrade it
 * never touches what an overdraft costs or any side effect.
 */
export type MasteryId = WeaponId | DutyId | PerkId;
export type MasteryLevels = Record<MasteryId, number>;
export type MasteryKind = 'weapon' | 'duty' | 'perk';

export const MASTERY_IDS: readonly MasteryId[] = [...WEAPON_IDS, ...DUTY_IDS, ...PERK_IDS];

/** Per level: the share of damage a weapon gains and the share of cooldown a duty loses. */
export const MASTERY_STEP = { weapon: 0.04, duty: 0.04 } as const;

export function masteryKind(id: MasteryId): MasteryKind {
  if ((PERK_IDS as readonly string[]).includes(id)) return 'perk';
  if ((DUTY_IDS as readonly string[]).includes(id)) return 'duty';
  return 'weapon';
}

export function masteryMax(id: MasteryId): number {
  return masteryKind(id) === 'perk' ? 2 : 3;
}

export const masteryCost = metaCost;

/** What the third level of a weapon or duty opens, and what each level of a passive opens. */
export function masteryRoom(level: number, id: MasteryId): number {
  return masteryKind(id) === 'perk' ? level : level >= masteryMax(id) ? 1 : 0;
}

export function emptyMastery(): MasteryLevels {
  const m = {} as MasteryLevels;
  for (const id of MASTERY_IDS) m[id] = 0;
  return m;
}

/** Clamps whatever came out of storage into valid levels. */
export function sanitizeMastery(raw: unknown): MasteryLevels {
  const m = emptyMastery();
  if (typeof raw !== 'object' || raw === null) return m;
  for (const id of MASTERY_IDS) {
    const v = Number((raw as Record<string, unknown>)[id]);
    if (Number.isFinite(v)) m[id] = Math.max(0, Math.min(masteryMax(id), Math.floor(v)));
  }
  return m;
}
