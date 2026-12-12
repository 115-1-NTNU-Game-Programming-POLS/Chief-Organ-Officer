export const EnemyType = { Salesman: 0, Flyer: 1, Opportunist: 2, Virus: 3, Collector: 4, Boss: 5, Sneezer: 6, Colony: 7, Listeria: 8, Helper: 9, Mycobacterium: 10, Salmonella: 11, Prion: 12, Fission: 13 } as const;
export type EnemyTypeId = (typeof EnemyType)[keyof typeof EnemyType];

/** Which kind of infection an enemy belongs to: a run's infection makes its own group more common. Neutral enemies come with any. */
export type EnemyGroup = 'bacterial' | 'viral' | 'neutral';

export interface EnemyDef {
  key: string;
  group: EnemyGroup;
  hp: number;
  speed: number;
  radius: number;
  contact: number;
  xp: number;
  immune: boolean;
  reforms: boolean;
}

/**
 * The keys come from the predecessor's names; the cell version calls them: salesman = reactive oxygen,
 * flyer = virion, opportunist = invading bacterium, virus = latent virus, collector = protein aggregate (once the
 * overdraft backlash), boss = giant virus, sneezer = budding virus, colony = virus factory. The two added in the cell phase are named for
 * what they are: listeria rides an actin tail and lunges, helper is a helper virus that speeds up the enemies around it,
 * mycobacterium is the tuberculosis bacillus and salmonella splits in two while the field has room. The two later bosses are a prion
 * that charges and a giant rod bacterium that divides in two, then in two again (see src/sim/boss-kinds.ts).
 */
export const ENEMY_DEFS: readonly EnemyDef[] = [
  { key: 'salesman', group: 'neutral', hp: 5, speed: 2.2, radius: 0.45, contact: 4, xp: 1, immune: false, reforms: false },
  { key: 'flyer', group: 'viral', hp: 3, speed: 3.3, radius: 0.35, contact: 3, xp: 1, immune: false, reforms: false },
  { key: 'opportunist', group: 'bacterial', hp: 8, speed: 2.6, radius: 0.42, contact: 5, xp: 2, immune: false, reforms: true },
  { key: 'virus', group: 'viral', hp: 24, speed: 1.7, radius: 0.55, contact: 7, xp: 5, immune: true, reforms: false },
  { key: 'collector', group: 'neutral', hp: 60, speed: 2.4, radius: 0.6, contact: 14, xp: 10, immune: false, reforms: false },
  { key: 'boss', group: 'viral', hp: 1500, speed: 1.5, radius: 1.5, contact: 18, xp: 60, immune: false, reforms: false },
  { key: 'sneezer', group: 'viral', hp: 14, speed: 2.4, radius: 0.4, contact: 3, xp: 3, immune: false, reforms: false },
  { key: 'colony', group: 'viral', hp: 40, speed: 1.6, radius: 0.62, contact: 6, xp: 4, immune: false, reforms: false },
  { key: 'listeria', group: 'bacterial', hp: 14, speed: 1.9, radius: 0.42, contact: 6, xp: 3, immune: false, reforms: false },
  { key: 'helper', group: 'viral', hp: 30, speed: 1.8, radius: 0.5, contact: 4, xp: 6, immune: false, reforms: false },
  { key: 'mycobacterium', group: 'bacterial', hp: 48, speed: 1.3, radius: 0.52, contact: 9, xp: 8, immune: false, reforms: false },
  { key: 'salmonella', group: 'bacterial', hp: 12, speed: 2.1, radius: 0.4, contact: 5, xp: 3, immune: false, reforms: false },
  { key: 'prion', group: 'neutral', hp: 1300, speed: 1.9, radius: 1.25, contact: 18, xp: 60, immune: false, reforms: false },
  // Only the last pieces of a division ever die, four of them and each smaller, so a piece is worth a quarter of a boss.
  { key: 'fission', group: 'bacterial', hp: 780, speed: 1.7, radius: 1.4, contact: 16, xp: 25, immune: false, reforms: false },
];

/** The bosses there are: the giant virus first, then from the second boss on any of the three except the one just before. */
export const BOSS_KINDS = ['virus', 'prion', 'fission'] as const;
export type BossKind = (typeof BOSS_KINDS)[number];
export const BOSS_TYPE: Record<BossKind, EnemyTypeId> = { virus: EnemyType.Boss, prion: EnemyType.Prion, fission: EnemyType.Fission };
export const isBossType = (type: number): boolean => type === EnemyType.Boss || type === EnemyType.Prion || type === EnemyType.Fission;

/** What a run's infection is: bacteria, viruses or both. `mixed` leaves the spawn mix as it was before infections existed. */
export const INFECTION_IDS = ['bacterial', 'viral', 'mixed'] as const;
export type InfectionId = (typeof INFECTION_IDS)[number];
export const isInfection = (x: unknown): x is InfectionId => (INFECTION_IDS as readonly string[]).includes(x as string);

/**
 * How an infection reshapes the spawn mix. The group it names is `own` times as common and its enemies arrive `shift` seconds
 * earlier, the other group is `other` times as common; neutral enemies and the boss clock are untouched. The spawn rate is
 * then scaled to hold the hit points arriving per second at the mixed infection's level, within `rateMin` and `rateMax`.
 * Bacteria in a bacterial infection also carry `bacterialHp` times their hit points: most weapons have a counter for bacteria
 * and the bot clears them faster, and more spawns only fed it more experience, so the toughness is what keeps the three
 * infections of a similar length (measured with the bots, see docs/balance.md).
 */
export const INFECTION_MIX = { own: 2.6, other: 0.25, shift: 60, rateMin: 0.6, rateMax: 1.3, bacterialHp: 1.5 } as const;

/** What can hurt the captain: an enemy type touching them (its EnemyType id), a droplet, or a boss bomb. */
export const CAUSE = { Droplet: ENEMY_DEFS.length, Bomb: ENEMY_DEFS.length + 1, Bile: ENEMY_DEFS.length + 2, Spectacle: ENEMY_DEFS.length + 3 } as const;
export const CAUSE_COUNT = ENEMY_DEFS.length + 4;

/**
 * The ids are the predecessor's names and are never shown. In the cell: macrophage = lysosome, complement = ubiquitin tag,
 * inflammation = calcium wave, nets = autophagosome, antibody = ubiquitin ligase, cytokine = inflammasome,
 * cortisol = integrated stress response. Duties: summon = vesicle reinforcement, plug = actin meshwork, present = antigen
 * presentation, fever = interferon, cough = exocytosis, adrenaline = mitochondrial sprint, chaperone = molecular chaperone.
 * The weapons added in the cell phase have no predecessor and are named for what they are: proteasome orbits the walker,
 * protonpump is an acid field under its feet, peroxisome is a ring of shields that stops droplets and clathrin is a wide cage
 * of triskelions that throws enemies back. tetherin leashes the nearest enemies in place and gbp is a heavy homing hit on the
 * toughest enemy in reach.
 */
export const BASE_WEAPON_IDS = ['macrophage', 'complement', 'inflammation', 'nets', 'antibody', 'proteasome', 'protonpump', 'peroxisome', 'clathrin', 'tetherin', 'gbp'] as const;
export const STRONG_WEAPON_IDS = ['cytokine', 'cortisol'] as const;
export const WEAPON_IDS = [...BASE_WEAPON_IDS, ...STRONG_WEAPON_IDS] as const;
export type WeaponId = (typeof WEAPON_IDS)[number];
export type StrongWeaponId = (typeof STRONG_WEAPON_IDS)[number];
export type BaseWeaponId = (typeof BASE_WEAPON_IDS)[number];
export const isStrong = (id: WeaponId): id is StrongWeaponId => (STRONG_WEAPON_IDS as readonly string[]).includes(id);
export const MARK_WEAPONS: readonly WeaponId[] = ['complement', 'antibody'];

/**
 * Damage multiplier by enemy type, then weapon. Missing entries mean 1. A pairing is listed only when real cell biology backs it
 * (the component acts on that invader, or the invader is known to get around it) and every entry has its sentence in
 * `COUNTER_FACT`; `docs/factcheck.md` records the sources and their limits.
 */
export const COUNTER: ReadonlyArray<Partial<Record<WeaponId, number>>> = [
  { peroxisome: 1.5 },
  { antibody: 2.2, proteasome: 2.0, cortisol: 1.8 },
  { macrophage: 1.7, protonpump: 1.8, nets: 1.8, complement: 1.6 },
  {},
  { nets: 1.4, complement: 1.3, proteasome: 0.7 },
  {},
  { cortisol: 1.8, tetherin: 2.0 },
  { cortisol: 1.8 },
  { macrophage: 0.65, complement: 0.65 },
  {},
  { macrophage: 0.7, protonpump: 0.7, complement: 1.3, nets: 1.3 },
  { complement: 1.6, nets: 1.6, gbp: 1.5 },
  {},
  {},
];

export const ADAPT = {
  decay: 0.9995,
  minTotal: 40,
  freeShare: 0.45,
  maxCut: 0.45,
} as const;

/** Skills the captain casts by himself on a cooldown, drawn from the same upgrade cards as weapons. */
/** Landmark kinds: Golgi packing station (experience ring), lysosome (heals), ER chaperone station (reduces debt). */
export const LANDMARK_KINDS = ['golgi', 'lysosome', 'chaperone'] as const;
export type LandmarkKind = (typeof LANDMARK_KINDS)[number];

export const DUTY_IDS = ['summon', 'plug', 'present', 'fever', 'cough', 'adrenaline', 'chaperone'] as const;
export type DutyId = (typeof DUTY_IDS)[number];
export const MAX_DUTIES = 3;
export const MAX_DUTY_LEVEL = 4;

export interface SummonStats { cd: number; count: number; life: number; dmg: number; speed: number }
export interface PlugStats { cd: number; radius: number; life: number; ahead: number; hp: number }
export interface PresentStats { cd: number; radius: number; mark: number }
export interface FeverStats { cd: number; radius: number; slow: number }
export interface CoughStats { cd: number; radius: number; dmg: number; knock: number }
export interface AdrenalineStats { cd: number; dur: number; guard: number }
export interface ChaperoneStats { cd: number }

/**
 * Upgrades are taken one route at a time. A route is a short ladder of steps (`TrackDef.max`) that improves one family of
 * numbers: its power, how often it fires, how far it reaches, how many it makes or how long it lasts. A base weapon or a duty
 * holds its steps in `steps`, and every stat function below takes them. Passing a plain level instead is the same as taking
 * `level - 1` steps on every route, which is how hand-built states in tests and tools raise a whole item at once.
 */
export const TRACK_KEYS = ['dmg', 'rate', 'reach', 'count', 'span', 'tough'] as const;
export type TrackKey = (typeof TRACK_KEYS)[number];
export type Steps = Record<TrackKey, number>;
export const emptySteps = (): Steps => ({ dmg: 0, rate: 0, reach: 0, count: 0, span: 0, tough: 0 });
export const uniformSteps = (n: number): Steps => ({ dmg: n, rate: n, reach: n, count: n, span: n, tough: n });
const asSteps = (x: number | Steps): Steps => (typeof x === 'number' ? uniformSteps(x - 1) : x);
export const totalSteps = (s: Steps): number => s.dmg + s.rate + s.reach + s.count + s.span + s.tough;
/**
 * The steps an item stands on. The game keeps `level` equal to one more than the steps taken, so its own steps are used while
 * the two agree; a state whose level was set by hand (tests and tools do) disagrees and takes every route at `level - 1`.
 */
export const stepsOf = (x: { level: number; steps?: Steps }): Steps => (x.steps && 1 + totalSteps(x.steps) === x.level ? x.steps : uniformSteps(x.level - 1));
/** The routes an item can still take a step on, in the order the item lists them. `room` is how many steps past the usual end each route allows. */
export const openTracks = (item: { level: number; steps?: Steps }, tracks: readonly TrackDef[], room = 0): TrackDef[] => {
  const st = stepsOf(item);
  return tracks.filter((t) => st[t.key] < t.max + room);
};

export interface TrackDef { key: TrackKey; max: number }
const track = (key: TrackKey, max = 4): TrackDef => ({ key, max });

export const WEAPON_TRACKS: Record<BaseWeaponId, readonly TrackDef[]> = {
  macrophage: [track('dmg'), track('rate'), track('reach')],
  complement: [track('dmg'), track('rate'), track('reach'), track('span')],
  inflammation: [track('dmg'), track('rate'), track('reach')],
  nets: [track('dmg'), track('rate'), track('reach'), track('span')],
  antibody: [track('dmg'), track('rate'), track('count', 3), track('reach', 2)],
  proteasome: [track('dmg'), track('count', 3), track('reach')],
  protonpump: [track('dmg'), track('rate'), track('reach')],
  peroxisome: [track('dmg'), track('count', 3), track('reach')],
  clathrin: [track('dmg'), track('count', 3), track('reach')],
  tetherin: [track('dmg'), track('rate'), track('reach'), track('count', 3)],
  gbp: [track('dmg'), track('rate'), track('count', 3)],
};

export const DUTY_TRACKS: Record<DutyId, readonly TrackDef[]> = {
  summon: [track('dmg', 3), track('rate', 3), track('count', 3)],
  plug: [track('rate', 3), track('reach', 3), track('span', 3), track('tough', 3)],
  present: [track('rate', 3), track('reach', 3), track('span', 3)],
  fever: [track('rate', 3), track('reach', 3), track('span', 3)],
  cough: [track('dmg', 3), track('rate', 3), track('reach', 3)],
  adrenaline: [track('rate', 3), track('span', 3)],
  chaperone: [track('rate', 3)],
};

/** Cytokines call white cells over to help for a while. */
export const summon = (x: number | Steps): SummonStats => { const s = asSteps(x); return { cd: 22 * 0.88 ** s.rate, count: 3 + s.count, life: 10, dmg: 4 + 3 * s.dmg, speed: 7 }; };
/**
 * A meshwork of actin ahead of the captain that enemies cannot walk through, until they wear it down. `hp` is its strength per
 * unit of radius: every enemy pressed against it gnaws `PLUG_WALL.gnaw` of its contact damage per second, so a crowd breaks it
 * early and a few stragglers do not.
 */
export const plug = (x: number | Steps): PlugStats => { const s = asSteps(x); return { cd: 9.5 * 0.88 ** s.rate, radius: 3 + 0.8 * s.reach, life: 7 + 1.8 * s.span, ahead: 3.8, hp: 20 + 6 * s.tough }; };
export const PLUG_WALL = { gnaw: 0.5, touch: 0.3 } as const;
/** A dendritic cell shows the pathogen to the others, so every enemy near is marked. */
export const present = (x: number | Steps): PresentStats => { const s = asSteps(x); return { cd: 12 * 0.9 ** s.rate, radius: 14 + 2 * s.reach, mark: 5 + 1.6 * s.span }; };

/** A fever slows the growth of many germs, so everything near the captain crawls for a few seconds. */
export const fever = (x: number | Steps): FeverStats => { const s = asSteps(x); return { cd: 18 * 0.88 ** s.rate, radius: 12 + 2 * s.reach, slow: 5 + 1.2 * s.span }; };
/** The cough reflex clears the airway: a short burst that shoves everything nearby outward. */
export const cough = (x: number | Steps): CoughStats => { const s = asSteps(x); return { cd: 10 * 0.9 ** s.rate, radius: 6.5 + 1.2 * s.reach, dmg: 12 + 8 * s.dmg, knock: 6 }; };
/** Adrenaline speeds the captain up and gives a moment of grace, but only fires when enemies crowd in. */
export const adrenaline = (x: number | Steps): AdrenalineStats => { const s = asSteps(x); return { cd: 20 * 0.88 ** s.rate, dur: 3.5 + 1.0 * s.span, guard: 1.2 + 0.6 * s.span }; };
/** A chaperone ward absorbs the next hit whole; the cooldown only runs while no ward is held, so it measures the time since the last one broke. */
export const chaperone = (x: number | Steps): ChaperoneStats => ({ cd: 26 * 0.85 ** asSteps(x).rate });
/** Share of max ATP the refold mod returns when a ward breaks. */
export const CHAPERONE_REFOLD = 0.05;
/** Enemies this close, and at least this many of them, trigger adrenaline. */
export const ADRENALINE_TRIGGER = { radius: 4.5, count: 3 } as const;

export const PERK_IDS = ['speed', 'magnet', 'damage', 'cooldown', 'area', 'maxhp', 'xp', 'regen', 'mark'] as const;
export type PerkId = (typeof PERK_IDS)[number];

export const CHARACTER_IDS = ['kinesin', 'dynein', 'rnap', 'dnap'] as const;
export type CharacterId = (typeof CHARACTER_IDS)[number];

/** A family groups the characters that share one way of getting about: motor proteins ride the microtubule lanes, polymerases build up speed by walking without a pause. */
export const FAMILY_IDS = ['motor', 'polymerase'] as const;
export type FamilyId = (typeof FAMILY_IDS)[number];

/**
 * Processivity of a polymerase: `ramp` seconds of unbroken walking bring the speed bonus from nothing to `boost`; a hit keeps the
 * fraction `keep` of what was built (proofreading), the rest is lost.
 */
export interface RunSpec { ramp: number; boost: number; keep: number }

/** Beads of newly made strand left behind while walking: every `spacing` units a bead of `radius` lasts `life` seconds and slows the enemies inside it. */
export interface TrailSpec { life: number; radius: number; spacing: number }

export interface CharacterDef {
  family: FamilyId;
  speed: number; hp: number; magnet: number; knock: number;
  /** The microtubule direction that speeds the walker up: +1 outward, -1 inward, 0 for walkers that ignore the lanes. */
  track: 1 | -1 | 0;
  run: RunSpec | null;
  trail: TrailSpec | null;
}

/** Multipliers on the base stats, plus how the family gets about. */
export const CHARACTER_DEFS: Record<CharacterId, CharacterDef> = {
  kinesin: { family: 'motor', speed: 1.08, hp: 0.9, magnet: 1, knock: 1.35, track: 1, run: null, trail: null },
  dynein: { family: 'motor', speed: 0.94, hp: 1.2, magnet: 1.4, knock: 1, track: -1, run: null, trail: null },
  rnap: { family: 'polymerase', speed: 1, hp: 0.9, magnet: 1.2, knock: 1, track: 0, run: { ramp: 1.2, boost: 0.3, keep: 0 }, trail: { life: 2.4, radius: 0.85, spacing: 2 } },
  dnap: { family: 'polymerase', speed: 0.92, hp: 1.2, magnet: 1, knock: 1.15, track: 0, run: { ramp: 2.4, boost: 0.26, keep: 1 }, trail: { life: 3.6, radius: 1.25, spacing: 1.3 } },
};

export function isCharacter(id: unknown): id is CharacterId {
  return typeof id === 'string' && (CHARACTER_IDS as readonly string[]).includes(id);
}

/** Player levels at which the walker may advance into a family member (first choice) and then mature (second). */
export const ADVANCE_AT = [8, 20] as const;

export const ADVANCE_IDS = ['k1', 'k3', 'k5', 'k14', 'd.bicd2', 'd.hook3', 'd.aggresome', 'd.cortex', 'r.pol1', 'r.pol2', 'r.pol3', 'r.mito', 'p.alpha', 'p.delta', 'p.eps', 'p.beta'] as const;
export type AdvanceId = (typeof ADVANCE_IDS)[number];

/** An enemy-moving pulse: every `every` seconds, enemies within `radius` are moved `dist` units and stunned for `stun` seconds. */
export interface PulseSpec { every: number; radius: number; dist: number; stun?: number }

/** Fractions are added on top of 1; `boost` is added to the microtubule boost or the polymerase's top speed bonus; `trail` stretches the bead trail and `keep` is added to the share of the run kept after a hit; pulses of the second tier replace the first. */
export interface AdvanceEffect {
  speed?: number; hp?: number; magnet?: number; knock?: number; damage?: number; area?: number; xp?: number;
  regen?: number; boost?: number; both?: boolean; aggDamage?: number; backlash?: number;
  slide?: PulseSpec; pull?: PulseSpec; trail?: number; keep?: number;
}

export interface AdvanceDef { id: AdvanceId; character: CharacterId; skin: number; t1: AdvanceEffect; t2: AdvanceEffect }

export const ADVANCE_DEFS: readonly AdvanceDef[] = [
  { id: 'k1', character: 'kinesin', skin: 1, t1: { hp: 0.15, magnet: 0.5 }, t2: { hp: 0.1, magnet: 0.5, xp: 0.1 } },
  { id: 'k3', character: 'kinesin', skin: 2, t1: { speed: 0.1, boost: 0.15 }, t2: { speed: 0.06, boost: 0.1 } },
  { id: 'k5', character: 'kinesin', skin: 3, t1: { slide: { every: 6, radius: 7, dist: 3.5 } }, t2: { slide: { every: 4.5, radius: 9, dist: 4.5 }, knock: 0.15 } },
  { id: 'k14', character: 'kinesin', skin: 5, t1: { both: true, speed: 0.04 }, t2: { boost: 0.1 } },
  { id: 'd.bicd2', character: 'dynein', skin: 4, t1: { hp: 0.2, regen: 0.6 }, t2: { hp: 0.15, regen: 0.6 } },
  { id: 'd.hook3', character: 'dynein', skin: 7, t1: { speed: 0.08, boost: 0.12, knock: 0.25 }, t2: { speed: 0.04, boost: 0.08 } },
  { id: 'd.aggresome', character: 'dynein', skin: 6, t1: { aggDamage: 0.4, backlash: 0.25 }, t2: { aggDamage: 0.3, backlash: 0.15 } },
  { id: 'd.cortex', character: 'dynein', skin: 8, t1: { pull: { every: 7, radius: 9, dist: 3, stun: 1.5 } }, t2: { pull: { every: 5, radius: 11, dist: 4.5, stun: 2.5 }, area: 0.1 } },
  { id: 'r.pol1', character: 'rnap', skin: 1, t1: { xp: 0.12, magnet: 0.4 }, t2: { xp: 0.1, magnet: 0.4, hp: 0.08 } },
  { id: 'r.pol2', character: 'rnap', skin: 2, t1: { speed: 0.08, boost: 0.1 }, t2: { speed: 0.04, boost: 0.08 } },
  { id: 'r.pol3', character: 'rnap', skin: 3, t1: { trail: 0.4, keep: 0.5 }, t2: { trail: 0.4, keep: 0.5 } },
  { id: 'r.mito', character: 'rnap', skin: 4, t1: { regen: 0.8, hp: 0.08 }, t2: { regen: 0.6, hp: 0.08 } },
  { id: 'p.alpha', character: 'dnap', skin: 5, t1: { damage: 0.1, area: 0.08 }, t2: { damage: 0.06, area: 0.06 } },
  { id: 'p.delta', character: 'dnap', skin: 6, t1: { hp: 0.18, regen: 0.4 }, t2: { hp: 0.12, regen: 0.4 } },
  { id: 'p.eps', character: 'dnap', skin: 7, t1: { boost: 0.1, trail: 0.4 }, t2: { boost: 0.08, trail: 0.4 } },
  { id: 'p.beta', character: 'dnap', skin: 8, t1: { aggDamage: 0.4, backlash: 0.25 }, t2: { aggDamage: 0.3, backlash: 0.15 } },
];
export const ADVANCE_DEF = Object.fromEntries(ADVANCE_DEFS.map((d) => [d.id, d])) as Record<AdvanceId, AdvanceDef>;

export interface ResolvedAdvance {
  speed: number; hp: number; magnet: number; knock: number; damage: number; area: number; xp: number;
  regen: number; boost: number; both: boolean; aggDamage: number; backlash: number;
  slide: PulseSpec | null; pull: PulseSpec | null; trail: number; keep: number;
}

export const NO_ADVANCE: ResolvedAdvance = {
  speed: 0, hp: 0, magnet: 0, knock: 0, damage: 0, area: 0, xp: 0, regen: 0, boost: 0, both: false, aggDamage: 0, backlash: 0, slide: null, pull: null, trail: 0, keep: 0,
};

/** The sum of a branch's effects up to the given rank (1 or 2); no branch gives no effects. */
export function resolveAdvance(branch: AdvanceId | '', rank: number): ResolvedAdvance {
  const out: ResolvedAdvance = { ...NO_ADVANCE };
  if (branch === '' || rank < 1) return out;
  const def = ADVANCE_DEF[branch];
  for (const fx of rank >= 2 ? [def.t1, def.t2] : [def.t1]) {
    out.speed += fx.speed ?? 0; out.hp += fx.hp ?? 0; out.magnet += fx.magnet ?? 0; out.knock += fx.knock ?? 0;
    out.damage += fx.damage ?? 0; out.area += fx.area ?? 0; out.xp += fx.xp ?? 0; out.regen += fx.regen ?? 0;
    out.boost += fx.boost ?? 0; out.aggDamage += fx.aggDamage ?? 0; out.backlash += fx.backlash ?? 0;
    out.trail += fx.trail ?? 0; out.keep += fx.keep ?? 0;
    if (fx.both) out.both = true;
    if (fx.slide) out.slide = fx.slide;
    if (fx.pull) out.pull = fx.pull;
  }
  return out;
}

export interface Stats {
  speed: number;
  magnet: number;
  /** Scales every knockback a weapon or duty applies. */
  knock: number;
  damage: number;
  cooldown: number;
  area: number;
  xpGain: number;
  regen: number;
  markDuration: number;
  markDamage: number;
  maxHp: number;
  /** ATP restored for every experience crystal picked up. */
  gemHeal: number;
  /** Seconds of protection added after a hit. */
  guard: number;
  /** Speed multiplier of a marked enemy. */
  markSlow: number;
}

/**
 * Modifications a base weapon can take on top of its levels. Each changes one axis (damage, range, count, pierce, speed,
 * shape or a special effect) and gives the weapon a colour skin; a weapon takes at most MAX_MODS_PER_WEAPON of them.
 */
export const MODS = [
  { id: 'macrophage.acid', weapon: 'macrophage', axis: 'damage', skin: 6 },
  { id: 'macrophage.reach', weapon: 'macrophage', axis: 'range', skin: 4 },
  { id: 'macrophage.ring', weapon: 'macrophage', axis: 'shape', skin: 7 },
  { id: 'macrophage.twin', weapon: 'macrophage', axis: 'count', skin: 2 },
  { id: 'macrophage.rapid', weapon: 'macrophage', axis: 'speed', skin: 8 },
  { id: 'complement.fan', weapon: 'complement', axis: 'count', skin: 3 },
  { id: 'complement.long', weapon: 'complement', axis: 'range', skin: 4 },
  { id: 'complement.wide', weapon: 'complement', axis: 'shape', skin: 5 },
  { id: 'complement.deep', weapon: 'complement', axis: 'effect', skin: 2 },
  { id: 'complement.rapid', weapon: 'complement', axis: 'speed', skin: 8 },
  { id: 'inflammation.echo', weapon: 'inflammation', axis: 'count', skin: 4 },
  { id: 'inflammation.broad', weapon: 'inflammation', axis: 'range', skin: 1 },
  { id: 'inflammation.surge', weapon: 'inflammation', axis: 'damage', skin: 6 },
  { id: 'inflammation.lull', weapon: 'inflammation', axis: 'effect', skin: 5 },
  { id: 'inflammation.rapid', weapon: 'inflammation', axis: 'speed', skin: 8 },
  { id: 'nets.twin', weapon: 'nets', axis: 'count', skin: 3 },
  { id: 'nets.big', weapon: 'nets', axis: 'range', skin: 1 },
  { id: 'nets.lasting', weapon: 'nets', axis: 'effect', skin: 5 },
  { id: 'nets.digest', weapon: 'nets', axis: 'damage', skin: 6 },
  { id: 'nets.rapid', weapon: 'nets', axis: 'speed', skin: 8 },
  { id: 'antibody.volley', weapon: 'antibody', axis: 'count', skin: 3 },
  { id: 'antibody.pierce', weapon: 'antibody', axis: 'pierce', skin: 7 },
  { id: 'antibody.heavy', weapon: 'antibody', axis: 'damage', skin: 6 },
  { id: 'antibody.swift', weapon: 'antibody', axis: 'speed', skin: 4 },
  { id: 'antibody.burst', weapon: 'antibody', axis: 'effect', skin: 2 },
  { id: 'macrophage.shove', weapon: 'macrophage', axis: 'effect', skin: 5 },
  { id: 'proteasome.heavy', weapon: 'proteasome', axis: 'damage', skin: 6 },
  { id: 'proteasome.wide', weapon: 'proteasome', axis: 'range', skin: 4 },
  { id: 'proteasome.swarm', weapon: 'proteasome', axis: 'count', skin: 3 },
  { id: 'proteasome.swift', weapon: 'proteasome', axis: 'speed', skin: 8 },
  { id: 'proteasome.counter', weapon: 'proteasome', axis: 'shape', skin: 7 },
  { id: 'proteasome.recoil', weapon: 'proteasome', axis: 'knock', skin: 5 },
  { id: 'peroxisome.heavy', weapon: 'peroxisome', axis: 'damage', skin: 6 },
  { id: 'peroxisome.wide', weapon: 'peroxisome', axis: 'range', skin: 4 },
  { id: 'peroxisome.swarm', weapon: 'peroxisome', axis: 'count', skin: 3 },
  { id: 'peroxisome.swift', weapon: 'peroxisome', axis: 'speed', skin: 8 },
  { id: 'peroxisome.catalase', weapon: 'peroxisome', axis: 'effect', skin: 5 },
  { id: 'peroxisome.bash', weapon: 'peroxisome', axis: 'knock', skin: 5 },
  { id: 'clathrin.heavy', weapon: 'clathrin', axis: 'damage', skin: 6 },
  { id: 'clathrin.wide', weapon: 'clathrin', axis: 'range', skin: 4 },
  { id: 'clathrin.swarm', weapon: 'clathrin', axis: 'count', skin: 3 },
  { id: 'clathrin.swift', weapon: 'clathrin', axis: 'speed', skin: 8 },
  { id: 'clathrin.coat', weapon: 'clathrin', axis: 'effect', skin: 5 },
  { id: 'protonpump.strong', weapon: 'protonpump', axis: 'damage', skin: 6 },
  { id: 'protonpump.wide', weapon: 'protonpump', axis: 'range', skin: 1 },
  { id: 'protonpump.rapid', weapon: 'protonpump', axis: 'speed', skin: 8 },
  { id: 'protonpump.sticky', weapon: 'protonpump', axis: 'effect', skin: 5 },
  { id: 'protonpump.burst', weapon: 'protonpump', axis: 'count', skin: 4 },
  { id: 'tetherin.heavy', weapon: 'tetherin', axis: 'damage', skin: 6 },
  { id: 'tetherin.wide', weapon: 'tetherin', axis: 'range', skin: 4 },
  { id: 'tetherin.twin', weapon: 'tetherin', axis: 'count', skin: 3 },
  { id: 'tetherin.rapid', weapon: 'tetherin', axis: 'speed', skin: 8 },
  { id: 'tetherin.long', weapon: 'tetherin', axis: 'effect', skin: 5 },
  { id: 'gbp.heavy', weapon: 'gbp', axis: 'damage', skin: 6 },
  { id: 'gbp.volley', weapon: 'gbp', axis: 'count', skin: 3 },
  { id: 'gbp.swift', weapon: 'gbp', axis: 'speed', skin: 8 },
  { id: 'gbp.rupture', weapon: 'gbp', axis: 'effect', skin: 2 },
  { id: 'gbp.pierce', weapon: 'gbp', axis: 'pierce', skin: 7 },
] as const;
export type ModId = (typeof MODS)[number]['id'];
export type ModDef = (typeof MODS)[number];
export const MAX_MODS_PER_WEAPON = 3;
export const MOD_MIN_LEVEL = 2;

/** One bit per mod, numbered inside its own weapon, so a weapon's mods fit in a single integer. */
export const MOD_BIT: Record<ModId, number> = (() => {
  const seen: Partial<Record<BaseWeaponId, number>> = {};
  const out = {} as Record<ModId, number>;
  for (const m of MODS) {
    const n = seen[m.weapon] ?? 0;
    seen[m.weapon] = n + 1;
    out[m.id] = 1 << n;
  }
  return out;
})();

export const hasMod = (wp: { mods: number }, id: ModId): boolean => (wp.mods & MOD_BIT[id]) !== 0;

/** Pairs where one mod makes the other do nothing (a ring swing has no second direction), so a weapon is never offered both. */
export const MOD_CLASH: readonly (readonly [ModId, ModId])[] = [['macrophage.ring', 'macrophage.twin']];
export const modClashes = (wp: { mods: number }, id: ModId): boolean =>
  MOD_CLASH.some(([a, b]) => (a === id && hasMod(wp, b)) || (b === id && hasMod(wp, a)));
export const modCount = (wp: { mods: number }): number => {
  let n = 0;
  for (let b = wp.mods; b > 0; b >>= 1) n += b & 1;
  return n;
};

/**
 * Modifications a duty can take, drawn like weapon mods but capped at MAX_MODS_PER_DUTY because each duty has only three.
 * `skin` recolours the duty's pulse ring; 0 keeps its own colour.
 */
export const DUTY_MODS = [
  { id: 'summon.swarm', duty: 'summon', axis: 'count', skin: 3 },
  { id: 'summon.durable', duty: 'summon', axis: 'effect', skin: 4 },
  { id: 'summon.heavy', duty: 'summon', axis: 'damage', skin: 6 },
  { id: 'plug.twin', duty: 'plug', axis: 'count', skin: 3 },
  { id: 'plug.broad', duty: 'plug', axis: 'range', skin: 1 },
  { id: 'plug.lasting', duty: 'plug', axis: 'effect', skin: 5 },
  { id: 'present.wide', duty: 'present', axis: 'range', skin: 4 },
  { id: 'present.long', duty: 'present', axis: 'effect', skin: 2 },
  { id: 'present.rapid', duty: 'present', axis: 'speed', skin: 8 },
  { id: 'fever.wide', duty: 'fever', axis: 'range', skin: 1 },
  { id: 'fever.deep', duty: 'fever', axis: 'effect', skin: 5 },
  { id: 'fever.rapid', duty: 'fever', axis: 'speed', skin: 8 },
  { id: 'cough.wide', duty: 'cough', axis: 'range', skin: 4 },
  { id: 'cough.heavy', duty: 'cough', axis: 'damage', skin: 6 },
  { id: 'cough.surge', duty: 'cough', axis: 'effect', skin: 2 },
  { id: 'adrenaline.long', duty: 'adrenaline', axis: 'effect', skin: 5 },
  { id: 'adrenaline.eager', duty: 'adrenaline', axis: 'shape', skin: 7 },
  { id: 'adrenaline.rapid', duty: 'adrenaline', axis: 'speed', skin: 8 },
  { id: 'chaperone.double', duty: 'chaperone', axis: 'count', skin: 3 },
  { id: 'chaperone.refold', duty: 'chaperone', axis: 'effect', skin: 5 },
  { id: 'chaperone.rapid', duty: 'chaperone', axis: 'speed', skin: 8 },
] as const;
export type DutyModId = (typeof DUTY_MODS)[number]['id'];
export type DutyModDef = (typeof DUTY_MODS)[number];
export const MAX_MODS_PER_DUTY = 2;
export const DUTY_MOD_MIN_LEVEL = 2;

export const DUTY_MOD_BIT: Record<DutyModId, number> = (() => {
  const seen: Partial<Record<DutyId, number>> = {};
  const out = {} as Record<DutyModId, number>;
  for (const m of DUTY_MODS) {
    const n = seen[m.duty] ?? 0;
    seen[m.duty] = n + 1;
    out[m.id] = 1 << n;
  }
  return out;
})();

export const hasDutyMod = (d: { mods: number }, id: DutyModId): boolean => (d.mods & DUTY_MOD_BIT[id]) !== 0;

export type Card =
  | { kind: 'weapon'; id: WeaponId; isNew: boolean; track?: TrackKey }
  | { kind: 'mod'; id: ModId }
  | { kind: 'dutymod'; id: DutyModId }
  | { kind: 'advance'; id: AdvanceId; tier: 1 | 2 }
  | { kind: 'perk'; id: PerkId }
  | { kind: 'heal' }
  | { kind: 'bonus' }
  | { kind: 'duty'; id: DutyId; isNew: boolean; track?: TrackKey }
  | { kind: 'decision'; id: DecisionId }
  | { kind: 'decline' };

export const DECISION_IDS = [
  'electrolyte', 'walk', 'sickleave', 'doctor', 'friend',
  'coffee', 'pushthrough', 'leftover', 'allnighter', 'cytokine', 'cortisol',
  'triple', 'rollover',
] as const;
export type DecisionId = (typeof DECISION_IDS)[number];

export interface DecisionDef {
  id: DecisionId;
  /** 0 common, 1 major, 2 extreme. A higher tier unlocks with later life decisions. */
  tier: 0 | 1 | 2;
  /** Belongs to the walker's specialty (protein quality control and stress responses): drawn twice as often. */
  field: boolean;
  /** Size class of the loan the card opens (an index into `LOAN_SIZES`); absent when it borrows nothing. */
  loan?: 0 | 1 | 2;
  /** Seconds between the card's effect while the loan is open; the first one comes the moment the card is taken. */
  every?: number;
  /** Strong weapon this card grants, if any. */
  weapon?: StrongWeaponId;
}

export const DECISIONS: readonly DecisionDef[] = [
  { id: 'electrolyte', tier: 0, field: false },
  { id: 'walk', tier: 0, field: false },
  { id: 'sickleave', tier: 0, field: true },
  { id: 'doctor', tier: 0, field: true },
  { id: 'friend', tier: 0, field: true },
  { id: 'coffee', tier: 1, field: false, loan: 0, every: 7 },
  { id: 'pushthrough', tier: 1, field: true, loan: 1, every: 10 },
  { id: 'leftover', tier: 1, field: false, loan: 1, every: 9 },
  { id: 'allnighter', tier: 1, field: false, loan: 0, every: 15 },
  { id: 'cytokine', tier: 1, field: false, weapon: 'cytokine' },
  { id: 'cortisol', tier: 1, field: true, weapon: 'cortisol' },
  { id: 'triple', tier: 2, field: false, loan: 2, every: 12 },
  { id: 'rollover', tier: 2, field: false },
];

/** Seconds each periodic loan effect lasts every time it fires. */
export const LOAN_EFFECT = { coffee: 6, pushthrough: 6, allnighter: 8, triple: 8 } as const;
/** Damage multiplier while the faster synthesis runs, experience multiplier of the skipped checkpoint, and the extra damage bacteria take while iron is locked. */
export const OVERDRIVE_DAMAGE = 2;
export const SURGE_XP = 3;
export const IRON_LOCK_DAMAGE = 2;
/** Distance within which a forced autophagy clears bacteria. */
export const CLEAR_RADIUS = 16;
/** Seconds a roll-over adds to the loan it extends. */
export const LOAN_EXTEND = 60;

export const DECISION_TIER_WEIGHT = [3, 2, 1] as const;
export const DECISION_DEF: Record<DecisionId, DecisionDef> = Object.fromEntries(DECISIONS.map((d) => [d.id, d])) as Record<DecisionId, DecisionDef>;

export interface MacrophageStats { cd: number; dmg: number; range: number; half: number; knock: number }
export interface ComplementStats { cd: number; dmg: number; range: number; half: number; mark: number }
export interface InflammationStats { cd: number; dmg: number; radius: number; knock: number }
export interface NetsStats { cd: number; dmg: number; radius: number; life: number }
export interface CytokineStats { dmg: number; radius: number; tick: number; storm: number; side: number; rest: number; slow: number; drain: number }
export interface CortisolStats { dmg: number; radius: number; cycle: number; buff: number; buffMul: number; suppress: number; cdMul: number }
export interface AntibodyStats { cd: number; dmg: number; count: number; speed: number; pierce: number; mark: number }

const deg = (d: number): number => (d * Math.PI) / 180;

export const macrophage = (x: number | Steps): MacrophageStats => { const s = asSteps(x); return { cd: 0.85 * 0.87 ** s.rate, dmg: 8 + 4 * s.dmg, range: 3.0 + 0.6 * s.reach, half: deg(80 + 12 * s.reach), knock: 2.4 }; };
export const complement = (x: number | Steps): ComplementStats => { const s = asSteps(x); return { cd: 1.1 * 0.87 ** s.rate, dmg: 3 + 1.6 * s.dmg, range: 8 + 1.0 * s.reach, half: deg(14 + 4 * s.reach), mark: 4 + 1.2 * s.span }; };
export const inflammation = (x: number | Steps): InflammationStats => { const s = asSteps(x); return { cd: 2.8 * 0.89 ** s.rate, dmg: 5 + 2.4 * s.dmg, radius: 4.0 + 1.0 * s.reach, knock: 1.6 }; };
export const nets = (x: number | Steps): NetsStats => { const s = asSteps(x); return { cd: 4.0 * 0.89 ** s.rate, dmg: 1.5 + 0.9 * s.dmg, radius: 2.0 + 0.4 * s.reach, life: 2.5 + 0.6 * s.span }; };
/** Barrels circling the walker: how many, how far out, how fast, how hard they hit and how far they throw what they touch. */
export interface ProteasomeStats { count: number; radius: number; spin: number; dmg: number; knock: number; hit: number }
export const proteasome = (x: number | Steps): ProteasomeStats => { const s = asSteps(x); return { count: 2 + s.count, radius: 2.6 + 0.3 * s.reach, spin: 2.0, dmg: 3 + 1.6 * s.dmg, knock: 1.2, hit: 0.65 }; };
/** Shields circling the walker; they stop enemy droplets, and knock back and graze what they touch. */
export interface PeroxisomeStats { count: number; radius: number; spin: number; dmg: number; knock: number; hit: number }
export const peroxisome = (x: number | Steps): PeroxisomeStats => { const s = asSteps(x); return { count: 2 + s.count, radius: 2.0 + 0.2 * s.reach, spin: 1.6, dmg: 2 + 1.2 * s.dmg, knock: 0.8, hit: 0.75 }; };
/**
 * Triskelions in a wide, slow cage: they hit lightly and throw what they touch far, so the crowd stays at arm's length.
 * `hit` is the reach of one triskelion.
 */
export const clathrin = (x: number | Steps): ProteasomeStats => { const s = asSteps(x); return { count: 3 + s.count, radius: 3.4 + 0.3 * s.reach, spin: 1.1, dmg: 1.2 + 0.8 * s.dmg, knock: 2.8, hit: 0.95 }; };
/** The recoil and bash mods throw what an orbiting weapon touches this many times as far and slow it for this many seconds. */
export const ORBIT_SHOVE = { knock: 2.2, slow: 1 } as const;
/** The coat mod of the clathrin cage slows what it throws back for this many seconds. */
export const CLATHRIN_COAT_SLOW = 1.5;
/** The catalase mod restores this much ATP for every droplet a shield stops. */
export const PEROXISOME_HEAL = 1;
/** Marked enemies are the proteasome's own target, so it hurts them more. */
export const PROTEASOME_MARKED = 1.5;
/** An acid field around the walker that hurts everything inside it on every beat. */
export interface ProtonPumpStats { cd: number; dmg: number; radius: number }
export const protonpump = (x: number | Steps): ProtonPumpStats => { const s = asSteps(x); return { cd: 0.5 * 0.9 ** s.rate, dmg: 1.5 + 1.0 * s.dmg, radius: 3 + 0.6 * s.reach }; };
/** The burst mod: every this many beats the field throws a wider, harder wave. */
export const PUMP_BURST = { every: 4, radius: 1.7, damage: 2.5 } as const;
/** The sticky mod slows what stands in the field for this long after each beat. */
export const PUMP_SLOW = 0.6;
/** The shove mod of the lysosome throws enemies this many times as far and leaves them slowed for this many seconds. */
export const MACROPHAGE_SHOVE = { knock: 2.2, slow: 1 } as const;
/** The ring mod of the lysosome is a nova hugging the cell: every direction at full damage, but this much of the reach and this much more of the knock. */
export const MACROPHAGE_NOVA = { range: 0.7, knock: 1.6 } as const;
/** The counter-rotating ring of the proteasome sits this much further out and turns this much slower. */
export const PROTEASOME_OUTER = { radius: 1.6, spin: 0.75 } as const;

/**
 * A leash set on the nearest viruses: each one holds the viruses that stand in it where they are, keeps a budding virus from
 * spitting and chips at them. `count` is how many are set per throw.
 */
export interface TetherinStats { cd: number; dmg: number; radius: number; life: number; count: number }
export const tetherin = (x: number | Steps): TetherinStats => { const s = asSteps(x); return { cd: 3.0 * 0.89 ** s.rate, dmg: 1.6 + 1.0 * s.dmg, radius: 2.0 + 0.3 * s.reach, life: 2.6 + 0.6 * s.reach, count: 1 + s.count }; };
/** A leash holds for `pin` seconds after the last beat that found the enemy inside; the choice of target counts a budding virus as `shooterFirst` times as near. */
export const TETHER = { pin: 0.3, shooterFirst: 0.5, reach: 10 } as const;
/** A heavy hit that homes on the toughest enemy within `reach`. */
export interface GbpStats { cd: number; dmg: number; speed: number; count: number }
export const gbp = (x: number | Steps): GbpStats => { const s = asSteps(x); return { cd: 1.9 * 0.89 ** s.rate, dmg: 13 + 7 * s.dmg, speed: 9, count: 1 + s.count }; };
export const GBP_REACH = 11;
/** A coat carries on through this many enemies in its way before it stops on the target. */
export const GBP_PIERCE = 1;

export const antibody = (x: number | Steps): AntibodyStats => { const s = asSteps(x); return { cd: 1.0 * 0.87 ** s.rate, dmg: 6 + 3 * s.dmg, count: 1 + s.count, speed: 10, pierce: s.reach, mark: 3 }; };

/** Storm of hits across the screen, then a stretch of inflammation that slows and drains the captain. */
export const cytokine = (lv: number): CytokineStats => ({
  dmg: 4 + 1.8 * (lv - 1), radius: 15 + 0.8 * (lv - 1), tick: 0.5, storm: 6, side: 7 + 0.5 * (lv - 1), rest: 4,
  slow: 0.7 - 0.05 * (lv - 1), drain: 1.5 + 0.7 * (lv - 1),
});

/** A stress burst with a short speed and damage surge, then an immunosuppressed stretch with no marks and slower weapons. */
export const cortisol = (lv: number): CortisolStats => ({
  dmg: 14 + 6 * (lv - 1), radius: 14 + 0.8 * (lv - 1), cycle: 20, buff: 4, buffMul: 1.2 + 0.05 * (lv - 1),
  suppress: 8 + (lv - 1), cdMul: 1.3 + 0.08 * (lv - 1),
});
