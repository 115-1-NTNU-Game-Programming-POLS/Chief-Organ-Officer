import { emptyMastery, emptyMeta, MASTERY_IDS, masteryCost, META_IDS, metaCost, sanitizeMastery, sanitizeMeta, type MasteryLevels, type MetaLevels } from '../sim/index.ts';

/** Everything that lives between runs: the crystals, what they bought, the longest run survived and how many runs were played. */
export interface SaveData {
  crystals: number;
  levels: MetaLevels;
  mastery: MasteryLevels;
  /** Whole seconds of the longest run. */
  best: number;
  /** Runs finished, counted from the version that began keeping the count; the leaderboard shows it as the number of attempts. */
  runs: number;
}

const VERSION = 'v3';
const digit = (n: number): string => Math.max(0, Math.min(35, Math.floor(n))).toString(36);

const whole = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);

/** Parts after the version for each format: `v1` has no best time, `v2` no run count. */
const PARTS: Record<string, number> = { v1: 3, v2: 4, [VERSION]: 5 };

/** `v3.<crystals>.<one digit per upgrade>.<one digit per mastery>.<best seconds>.<runs>`: a few dozen characters, short enough for any form field. */
export function encodeSave(save: SaveData): string {
  const levels = META_IDS.map((id) => digit(save.levels[id])).join('');
  const mastery = MASTERY_IDS.map((id) => digit(save.mastery[id])).join('');
  return `${VERSION}.${whole(save.crystals)}.${levels}.${mastery}.${whole(save.best)}.${whole(save.runs)}`;
}

/**
 * The save a text holds, or null when it is not one. Digits for upgrades a later version adds are read as zero, extra ones ignored.
 * Older formats still read: `v1` with a best of zero, `v1` and `v2` with zero runs.
 */
export function decodeSave(text: string): SaveData | null {
  const parts = text.trim().split('.');
  if (PARTS[parts[0]!] !== parts.length - 1) return null;
  const numbers = [parts[1]!, ...parts.slice(4)];
  if (!numbers.every((n) => /^\d{1,9}$/.test(n))) return null;
  const read = (digits: string, ids: readonly string[]): Record<string, number> | null => {
    if (!/^[0-9a-z]*$/.test(digits)) return null;
    const out: Record<string, number> = {};
    ids.forEach((id, k) => { out[id] = k < digits.length ? parseInt(digits[k]!, 36) : 0; });
    return out;
  };
  const levels = read(parts[2]!, META_IDS), mastery = read(parts[3]!, MASTERY_IDS);
  if (!levels || !mastery) return null;
  return {
    crystals: Number(parts[1]), levels: sanitizeMeta(levels), mastery: sanitizeMastery(mastery),
    best: parts.length > 4 ? Number(parts[4]) : 0, runs: parts.length > 5 ? Number(parts[5]) : 0,
  };
}

export const emptySave = (): SaveData => ({ crystals: 0, levels: emptyMeta(), mastery: emptyMastery(), best: 0, runs: 0 });

/** Crystals held plus what the levels bought cost, so a save that spent its crystals is not mistaken for a poorer one. */
export function worthOf(save: SaveData): number {
  let total = Math.max(0, save.crystals);
  for (const id of META_IDS) for (let k = 0; k < save.levels[id]; k++) total += metaCost(k);
  for (const id of MASTERY_IDS) for (let k = 0; k < save.mastery[id]; k++) total += masteryCost(k);
  return total;
}
