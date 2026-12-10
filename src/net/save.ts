import { emptyMastery, emptyMeta, MASTERY_IDS, masteryCost, META_IDS, metaCost, sanitizeMastery, sanitizeMeta, type MasteryLevels, type MetaLevels } from '../sim/index.ts';

/** Everything that lives between runs: the crystals and what they bought. */
export interface SaveData {
  crystals: number;
  levels: MetaLevels;
  mastery: MasteryLevels;
}

const VERSION = 'v1';
const digit = (n: number): string => Math.max(0, Math.min(35, Math.floor(n))).toString(36);

/** `v1.<crystals>.<one digit per upgrade>.<one digit per mastery>`: a few dozen characters, short enough for any form field. */
export function encodeSave(save: SaveData): string {
  const levels = META_IDS.map((id) => digit(save.levels[id])).join('');
  const mastery = MASTERY_IDS.map((id) => digit(save.mastery[id])).join('');
  return `${VERSION}.${Math.max(0, Math.floor(save.crystals))}.${levels}.${mastery}`;
}

/** The save a text holds, or null when it is not one. Digits for upgrades a later version adds are read as zero, extra ones ignored. */
export function decodeSave(text: string): SaveData | null {
  const parts = text.trim().split('.');
  if (parts.length !== 4 || parts[0] !== VERSION || !/^\d{1,9}$/.test(parts[1]!)) return null;
  const read = (digits: string, ids: readonly string[]): Record<string, number> | null => {
    if (!/^[0-9a-z]*$/.test(digits)) return null;
    const out: Record<string, number> = {};
    ids.forEach((id, k) => { out[id] = k < digits.length ? parseInt(digits[k]!, 36) : 0; });
    return out;
  };
  const levels = read(parts[2]!, META_IDS), mastery = read(parts[3]!, MASTERY_IDS);
  if (!levels || !mastery) return null;
  return { crystals: Number(parts[1]), levels: sanitizeMeta(levels), mastery: sanitizeMastery(mastery) };
}

export const emptySave = (): SaveData => ({ crystals: 0, levels: emptyMeta(), mastery: emptyMastery() });

/** Crystals held plus what the levels bought cost, so a save that spent its crystals is not mistaken for a poorer one. */
export function worthOf(save: SaveData): number {
  let total = Math.max(0, save.crystals);
  for (const id of META_IDS) for (let k = 0; k < save.levels[id]; k++) total += metaCost(k);
  for (const id of MASTERY_IDS) for (let k = 0; k < save.mastery[id]; k++) total += masteryCost(k);
  return total;
}
