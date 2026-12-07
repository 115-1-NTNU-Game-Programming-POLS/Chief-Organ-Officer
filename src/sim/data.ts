export const EnemyType = { Salesman: 0, Flyer: 1, Opportunist: 2, Virus: 3, Collector: 4 } as const;
export type EnemyTypeId = (typeof EnemyType)[keyof typeof EnemyType];

export interface EnemyDef {
  key: string;
  hp: number;
  speed: number;
  radius: number;
  contact: number;
  xp: number;
  immune: boolean;
  reforms: boolean;
}

export const ENEMY_DEFS: readonly EnemyDef[] = [
  { key: 'salesman', hp: 5, speed: 2.2, radius: 0.45, contact: 4, xp: 1, immune: false, reforms: false },
  { key: 'flyer', hp: 3, speed: 3.3, radius: 0.35, contact: 3, xp: 1, immune: false, reforms: false },
  { key: 'opportunist', hp: 8, speed: 2.6, radius: 0.42, contact: 5, xp: 2, immune: false, reforms: true },
  { key: 'virus', hp: 24, speed: 1.7, radius: 0.55, contact: 7, xp: 5, immune: true, reforms: false },
  { key: 'collector', hp: 60, speed: 2.4, radius: 0.6, contact: 14, xp: 10, immune: false, reforms: false },
];

export const WEAPON_IDS = ['macrophage', 'complement', 'inflammation', 'nets', 'antibody'] as const;
export type WeaponId = (typeof WEAPON_IDS)[number];
export const MARK_WEAPONS: readonly WeaponId[] = ['complement', 'antibody'];

export const PERK_IDS = ['speed', 'magnet', 'damage', 'cooldown', 'area', 'maxhp', 'xp', 'regen', 'mark'] as const;
export type PerkId = (typeof PERK_IDS)[number];

export interface Stats {
  speed: number;
  magnet: number;
  damage: number;
  cooldown: number;
  area: number;
  xpGain: number;
  regen: number;
  markDuration: number;
  markDamage: number;
  maxHp: number;
}

export type Card =
  | { kind: 'weapon'; id: WeaponId; isNew: boolean }
  | { kind: 'perk'; id: PerkId }
  | { kind: 'heal' }
  | { kind: 'bonus' };

export interface MacrophageStats { cd: number; dmg: number; range: number; half: number; knock: number }
export interface ComplementStats { cd: number; dmg: number; range: number; half: number; mark: number }
export interface InflammationStats { cd: number; dmg: number; radius: number; knock: number }
export interface NetsStats { cd: number; dmg: number; radius: number; life: number }
export interface AntibodyStats { cd: number; dmg: number; count: number; speed: number; pierce: number; mark: number }

const deg = (d: number): number => (d * Math.PI) / 180;

export const macrophage = (lv: number): MacrophageStats => ({ cd: 0.85 - 0.07 * (lv - 1), dmg: 8 + 2 * (lv - 1), range: 3.0 + 0.3 * (lv - 1), half: deg(80 + 6 * (lv - 1)), knock: 4 });
export const complement = (lv: number): ComplementStats => ({ cd: 1.4 - 0.1 * (lv - 1), dmg: 1.5 + 0.5 * (lv - 1), range: 8 + 0.5 * (lv - 1), half: deg(14 + 2 * (lv - 1)), mark: 4 + 0.6 * (lv - 1) });
export const inflammation = (lv: number): InflammationStats => ({ cd: 4.5 - 0.35 * (lv - 1), dmg: 3 + (lv - 1), radius: 3.5 + 0.5 * (lv - 1), knock: 7 });
export const nets = (lv: number): NetsStats => ({ cd: 5.0 - 0.4 * (lv - 1), dmg: 1.5, radius: 2.0 + 0.2 * (lv - 1), life: 2.5 + 0.3 * (lv - 1) });
export const antibody = (lv: number): AntibodyStats => ({ cd: 1.8 - 0.12 * (lv - 1), dmg: 4 + (lv - 1), count: 1 + Math.floor(lv / 2), speed: 10, pierce: lv >= 5 ? 1 : 0, mark: 3 });
