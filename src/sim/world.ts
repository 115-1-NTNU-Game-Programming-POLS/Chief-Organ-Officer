import {
  BOSS_FIRST_AT, DT, MAX_BLASTS, MAX_ENEMIES, MAX_GEMS, MAX_PROJECTILES, MAX_SHOTS, MAX_ZONES, REFORM_CAPACITY, TRAIL_CAP, TERRAIN_FIRST_AT, PLAYER_MAGNET, PLAYER_MAX_HP, PLAYER_SPEED,
  REST_FIRST_AT, LANDMARK_FIRST_AT,
} from './config.ts';
import { CAUSE_COUNT, NO_ADVANCE, PERK_IDS, WEAPON_IDS, type AdvanceId, type BossKind, type Card, type CharacterId, type DecisionId, type DutyId, type InfectionId, type PerkId, type ResolvedAdvance, type Stats, type Steps, type WeaponId } from './data.ts';
import { emptyMastery, type MasteryLevels } from './mastery.ts';
import { emptyMeta, type MetaLevels } from './meta.ts';
import { emptySpectacle } from './spectacle.ts';
import { createRng, type Rng } from './rng.ts';
import { createGrid, type Grid } from './spatial.ts';

/** The most ATP the walker can hold right now: a loan keeps part of the pool out of reach until it is closed. */
export function hpMax(w: Pick<World, 'stats' | 'loan'>): number {
  return Math.max(1, w.stats.maxHp - (w.loan ? w.loan.held : 0));
}

export type Status = 'running' | 'choosing' | 'dead';
export type ChoiceKind = 'opening' | 'level' | 'decision' | 'advance';

export type SimEvent =
  | { t: 'swing'; x: number; z: number; dir: number; range: number; half: number; skin: number }
  | { t: 'beam'; x: number; z: number; dir: number; range: number; half: number; skin: number }
  | { t: 'ring'; x: number; z: number; radius: number; skin: number; source: 'inflammation' | 'protonpump' }
  | { t: 'netThrow'; x: number; z: number; tx: number; tz: number; radius: number; skin: number }
  | { t: 'land'; x: number; z: number; radius: number; kind: number }
  | { t: 'shot'; x: number; z: number; skin: number }
  | { t: 'hit'; x: number; z: number; marked: boolean; immune: boolean }
  | { t: 'kill'; x: number; z: number; type: number }
  | { t: 'pickup'; x: number; z: number }
  | { t: 'hurt'; x: number; z: number }
  | { t: 'boss'; variant: number; kind: BossKind }
  | { t: 'bossMove'; x: number; z: number; kind: 'aim' | 'dash' | 'impact' | 'lash' | 'split' | 'misfold'; radius: number; dir: number; half: number }
  | { t: 'bossDown'; x: number; z: number; summoned?: boolean; kind?: BossKind }
  | { t: 'blast'; x: number; z: number; radius: number }
  | { t: 'bossLaser'; x: number; z: number; stage: 'charge' | 'fire' }
  | { t: 'plugBreak'; x: number; z: number; radius: number }
  | { t: 'synergy'; id: number; x: number; z: number; radius: number }
  | { t: 'pulse'; x: number; z: number; radius: number; tone: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7; skin?: number }
  | { t: 'advance'; x: number; z: number; skin: number }
  | { t: 'summon'; x: number; z: number }
  | { t: 'landmark'; x: number; z: number; kind: number }
  | { t: 'terrain'; kind: number; x: number; z: number; gems?: readonly { x: number; z: number }[] }
  | { t: 'viralWave'; x: number; z: number }
  | { t: 'chromosomeBoost'; x: number; z: number }
  /** A large event's turning points: 0 starts, 1 is its strike, thrust or anaphase, 2 ends. */
  | { t: 'spec'; kind: number; phase: 0 | 1 | 2 | 3; x: number; z: number }
  | { t: 'spit'; x: number; z: number }
  | { t: 'backlash'; n: number }
  | { t: 'loan'; phase: 'open' | 'pulse' | 'repaid' | 'due' }
  | { t: 'levelup' }
  | { t: 'reform'; x: number; z: number };

/** The one large event that may be running; see spectacle.ts for what each field means for each kind. */
export interface Spectacle {
  kind: number;
  t: number;
  x: number;
  z: number;
  a: number;
  struck: boolean;
  tick: number;
  rx: number;
  rz: number;
  len: number;
  pressFlanks: PressArm[];
  pressPlayerDrag: PressDrag | null;
  pressDraggedEnemies: Map<number, PressDrag>;
  cx: Float32Array;
  cz: Float32Array;
  calive: Uint8Array;
}

export interface PressDrag { x: number; z: number; left: number }

export interface PressArm {
  rx: number;
  rz: number;
  a: number;
  len: number;
  radius: number;
  delay: number;
  bend: number;
}

export interface Player {
  x: number;
  z: number;
  px: number;
  pz: number;
  dirX: number;
  dirZ: number;
  hp: number;
  invuln: number;
  /** Walking along a microtubule in the character's own direction, or for a polymerase at full speed, which speeds it up. */
  track: boolean;
  /** A polymerase's built-up speed, from 0 to 1; motor proteins leave it at 0. */
  run: number;
}

export interface Trail {
  n: number;
  x: Float32Array; z: Float32Array; r: Float32Array; life: Float32Array;
  lastX: number; lastZ: number;
}

export interface Shots {
  n: number;
  x: Float32Array; z: Float32Array; px: Float32Array; pz: Float32Array;
  vx: Float32Array; vz: Float32Array; life: Float32Array;
  power: Float32Array;
}

export interface Enemies {
  n: number;
  boostedRadius: number;
  x: Float32Array;
  z: Float32Array;
  px: Float32Array;
  pz: Float32Array;
  vx: Float32Array;
  vz: Float32Array;
  hp: Float32Array;
  maxHp: Float32Array;
  power: Float32Array;
  chromosomes: Uint16Array;
  type: Uint8Array;
  uid: Uint32Array;
  alive: Uint8Array;
  mark: Float32Array;
  slow: Float32Array;
  flash: Float32Array;
  reformed: Uint8Array;
  cd: Float32Array;
  /** Seconds a leash still holds the enemy where it is. */
  pin: Float32Array;
  /** Seconds the enemy stays acidified after a cage closed on it (only with the matching weapon combination). */
  acid: Float32Array;
  /** Seconds the enemy stays stunned: it neither moves, acts nor hurts the walker on contact. */
  stun: Float32Array;
}

export interface Gems {
  n: number;
  x: Float32Array;
  z: Float32Array;
  value: Float32Array;
  pull: Uint8Array;
}

export interface Projectiles {
  n: number;
  /** 0 antibody, 1 white-cell ally, 2 antibody that splashes on impact, 3 GBP coat, 4 GBP coat that splashes on impact. */
  kind: Uint8Array;
  x: Float32Array;
  z: Float32Array;
  vx: Float32Array;
  vz: Float32Array;
  life: Float32Array;
  dmg: Float32Array;
  pierce: Uint8Array;
  mark: Float32Array;
  targetUid: Uint32Array;
  lastUid: Uint32Array;
}

export interface Zones {
  n: number;
  /** 0 net, 1 plug, 2 bile pool, 3 net with a stronger tick, 4 leash. */
  kind: Uint8Array;
  x: Float32Array;
  z: Float32Array;
  r: Float32Array;
  life: Float32Array;
  delay: Float32Array;
  tick: Float32Array;
  /** Strength left in a plug, and what it started with; every other kind leaves both at 0. */
  hp: Float32Array;
  hpMax: Float32Array;
  /** Where a thrown zone left the walker, and how long its flight lasts; it lands, and starts working, when `delay` runs out. `fly` is 0 for a zone nobody threw. */
  ox: Float32Array;
  oz: Float32Array;
  fly: Float32Array;
}

export interface Reforms {
  n: number;
  time: Float32Array;
  x: Float32Array;
  z: Float32Array;
  type: Uint8Array;
}

/** Warning circles that explode when their timer runs out. */
export interface Blasts {
  n: number;
  x: Float32Array;
  z: Float32Array;
  r: Float32Array;
  time: Float32Array;
  dmg: Float32Array;
  fromX: Float32Array;
  fromZ: Float32Array;
}

export interface BossLaser {
  x: number; z: number; dx: number; dz: number; length: number; radius: number;
  time: number; damage: number; hitPlayer: boolean; swept: Set<number>;
}

/**
 * What a prion or a giant bacterium is doing besides walking. A charge aims down a lane, runs it, then rests; a lash aims a fan of
 * flagella (a full circle for a spin), then strikes. `time` is the seconds left in the stage and `full` the stage's length.
 */
export interface BossMove {
  kind: 'charge' | 'lash';
  stage: 'aim' | 'go' | 'rest';
  time: number;
  full: number;
  x: number; z: number; dx: number; dz: number;
  /** A charge's lane length or a lash's reach. */
  length: number;
  /** A charge's lane half width or a lash's half angle. */
  half: number;
  /** Charges still to run in this chain, this one included. */
  left: number;
  hit: boolean;
}

/** One boss fight: the scheduled boss and every boss summoned from the forge each carry their own. */
export interface BossFight {
  uid: number;
  kind: BossKind;
  /** How strong this boss is; for the scheduled boss it is also the count of bosses that came before it. */
  variant: number;
  maxHp: number;
  hp: number;
  /** 0 vesicle bombardment, 1 latent-virus bodyguards, 2 virus army; each presses harder than the one before (see `bossVolleySize`). */
  phase: number;
  blastClock: number;
  attack: number;
  laser: BossLaser | null;
  summonClock: number;
  move: BossMove | null;
  /** Seconds left before a prion's misfolding pulse goes off; 0 when none is coming. */
  misfold: number;
  /** How many times a giant bacterium has divided to make this piece. */
  gen: number;
  /** The uid of the giant bacterium every piece of a division came from, so the pieces can be shown as one boss. */
  root?: number;
  /** A piece of the scheduled boss that divided: the scheduled fight is over only when every such piece is down. */
  brood?: boolean;
  /** Kill value added when a boss called from the forge goes down; the scheduled boss has none. */
  bounty?: number;
}

/** The scheduled boss: a fight plus the clock that brings the next one. */
export interface BossState extends BossFight {
  active: boolean;
  defeated: number;
  nextAt: number;
}

export interface DutyState {
  id: DutyId;
  /** One more than the steps taken along every route; hand-built states may raise this alone, see `stepsOf`. */
  level: number;
  /** Steps taken along each upgrade route. */
  steps?: Steps;
  cd: number;
  /** Bit set of the mods taken, see DUTY_MOD_BIT. */
  mods: number;
  /** Colour skin of the latest mod; 0 keeps the duty's own colour. */
  skin: number;
}

export interface WeaponState {
  id: WeaponId;
  /** One more than the steps taken along every route for a base weapon; the whole level of a strong weapon. */
  level: number;
  /** Steps taken along each upgrade route; strong weapons have none. */
  steps?: Steps;
  /** Cooldown left for a normal weapon; the position inside its cycle for a strong weapon. */
  cd: number;
  /** Strong weapons: seconds until the next strike inside a phase. Proteasome: the turn of its rings in radians. Proton pump: beats so far. */
  aux: number;
  /** Bit set of the mods taken, see MOD_BIT. */
  mods: number;
  /** Colour skin of the latest mod taken, 0 for the default look. */
  skin: number;
  /** Experience the cards behind this weapon cost, the base of what dismantling it returns. Hand-built states may omit it. */
  spent?: number;
}

/** Seconds left on each temporary effect; the magnitude of an effect lives next to its timer. */
export interface Timers {
  disarm: number;
  shield: number;
  cloak: number;
  overdrive: number;
  xpBoost: number;
  /** Experience tripled by a skipped checkpoint. */
  surge: number;
  triple: number;
  sick: number;
  sickSlow: number;
  sickDrain: number;
  stress: number;
  stressMul: number;
  suppress: number;
  suppressCd: number;
  rush: number;
  flow: number;
}

export interface Landmark {
  x: number;
  z: number;
  /** Index into LANDMARK_KINDS. */
  kind: number;
  life: number;
}

export interface RestPoint {
  active: boolean;
  x: number;
  z: number;
  life: number;
  progress: number;
}

export interface Mods {
  precise: number;
}

/** The one loan the walker can carry: ATP held out of the pool, a damage multiplier, and a clock for the card's periodic effect. */
export interface Loan {
  id: DecisionId;
  size: 0 | 1 | 2;
  held: number;
  amp: number;
  left: number;
  clock: number;
  every: number;
  extended: boolean;
}

export interface World {
  seed: number;
  rng: Rng;
  tick: number;
  time: number;
  status: Status;
  player: Player;
  enemies: Enemies;
  shots: Shots;
  gems: Gems;
  projectiles: Projectiles;
  zones: Zones;
  trail: Trail;
  reforms: Reforms;
  blasts: Blasts;
  boss: BossState;
  /** Bosses called from the forge, fighting at the same time as each other and as the scheduled boss. */
  summoned: BossFight[];
  grid: Grid;
  weapons: WeaponState[];
  duties: DutyState[];
  perkLevels: Record<PerkId, number>;
  stats: Stats;
  xp: number;
  level: number;
  pendingLevels: number;
  draws: number;
  upgrades: number;
  lifeChoices: number;
  loan: Loan | null;
  /** Hit points lost per cause, indexed as in `CAUSE_COUNT`, and the cause of the latest hit (-1 before any). */
  hurtBy: Float32Array;
  lastCause: number;
  character: CharacterId;
  /** The run's infection, announced at the start; it only tilts which enemies spawn. */
  infection: InfectionId;
  /** Completed advancement tiers (0 to 2), the branch taken at the first, and what the branch is worth now. */
  rank: number;
  branch: AdvanceId | '';
  adv: ResolvedAdvance;
  /** Seconds until the branch's next pulse. */
  advCd: number;
  meta: MetaLevels;
  rerolls: number;
  timers: Timers;
  /** Hits the chaperone wards currently hold off; the walker takes nothing from the next hit while this is above zero. */
  ward: number;
  mods: Mods;
  rest: RestPoint;
  landmarks: Landmark[];
  nextLandmarkAt: number;
  nextRestAt: number;
  /** Next gut event time, and when a pending gas surge arrives (-1 for none). */
  terrain: { nextAt: number; gasAt: number };
  spec: Spectacle;
  choices: Card[];
  choiceKind: ChoiceKind;
  /** Permanent masteries the run started with, see `mastery.ts`. */
  mastery: MasteryLevels;
  /** Experience gathered past the level cap, spent in the forge. */
  bank: number;
  /** Forge refinements bought per weapon; each adds a share of damage in `damageEnemy`. */
  refine: Record<WeaponId, number>;
  recent: Record<WeaponId, number>;
  adapt: Record<WeaponId, number>;
  kills: number;
  /** What the run's kills were worth: each enemy's base experience times its power, before any bonus the walker earns on it. The leaderboard ranks on this. */
  killValue: number;
  spawnAcc: number;
  burstAcc: number;
  nextUid: number;
  /** Bits of the weapon combinations that are complete right now, refreshed at the start of every tick; see synergy.ts. */
  syn: number;
  /** Combination bits held off, so a balance run or a test can set a build against itself without the combination. */
  synOff: number;
  /** Seconds before each combination may show or trigger its burst again, by combination index. */
  synCd: Float32Array;
  events: SimEvent[];
  scratch: Int32Array;
}

function createShots(): Shots {
  const n = MAX_SHOTS;
  return {
    n: 0, x: new Float32Array(n), z: new Float32Array(n), px: new Float32Array(n), pz: new Float32Array(n),
    vx: new Float32Array(n), vz: new Float32Array(n), life: new Float32Array(n), power: new Float32Array(n).fill(1),
  };
}

function createEnemies(): Enemies {
  const n = MAX_ENEMIES;
  return {
    n: 0, boostedRadius: 0, x: new Float32Array(n), z: new Float32Array(n), px: new Float32Array(n), pz: new Float32Array(n),
    vx: new Float32Array(n), vz: new Float32Array(n), hp: new Float32Array(n), type: new Uint8Array(n),
    maxHp: new Float32Array(n), power: new Float32Array(n).fill(1), chromosomes: new Uint16Array(n),
    uid: new Uint32Array(n), alive: new Uint8Array(n), mark: new Float32Array(n), slow: new Float32Array(n),
    flash: new Float32Array(n), reformed: new Uint8Array(n), cd: new Float32Array(n), pin: new Float32Array(n), acid: new Float32Array(n), stun: new Float32Array(n),
  };
}

function zeroByWeapon(): Record<WeaponId, number> {
  const r = {} as Record<WeaponId, number>;
  for (const id of WEAPON_IDS) r[id] = 0;
  return r;
}

export function baseStats(): Stats {
  return {
    speed: PLAYER_SPEED, magnet: PLAYER_MAGNET, knock: 1, damage: 1, cooldown: 1, area: 1, xpGain: 1, regen: 0,
    markDuration: 1, markDamage: 1.15, maxHp: PLAYER_MAX_HP, gemHeal: 0, guard: 0, markSlow: 1,
  };
}

export function createWorld(seed: number): World {
  const perkLevels = {} as Record<PerkId, number>;
  for (const id of PERK_IDS) perkLevels[id] = 0;
  const p = MAX_PROJECTILES, g = MAX_GEMS, z = MAX_ZONES, r = REFORM_CAPACITY;
  return {
    seed,
    rng: createRng(seed),
    tick: 0,
    time: 0,
    status: 'choosing',
    player: { x: 0, z: 0, px: 0, pz: 0, dirX: 0, dirZ: 1, hp: PLAYER_MAX_HP, invuln: 0, track: false, run: 0 },
    enemies: createEnemies(),
    shots: createShots(),
    gems: { n: 0, x: new Float32Array(g), z: new Float32Array(g), value: new Float32Array(g), pull: new Uint8Array(g) },
    projectiles: {
      n: 0, kind: new Uint8Array(p), x: new Float32Array(p), z: new Float32Array(p), vx: new Float32Array(p), vz: new Float32Array(p),
      life: new Float32Array(p), dmg: new Float32Array(p), pierce: new Uint8Array(p), mark: new Float32Array(p),
      targetUid: new Uint32Array(p), lastUid: new Uint32Array(p),
    },
    trail: { n: 0, x: new Float32Array(TRAIL_CAP), z: new Float32Array(TRAIL_CAP), r: new Float32Array(TRAIL_CAP), life: new Float32Array(TRAIL_CAP), lastX: 0, lastZ: 0 },
    zones: { n: 0, kind: new Uint8Array(z), x: new Float32Array(z), z: new Float32Array(z), r: new Float32Array(z), life: new Float32Array(z), delay: new Float32Array(z), tick: new Float32Array(z), hp: new Float32Array(z), hpMax: new Float32Array(z), ox: new Float32Array(z), oz: new Float32Array(z), fly: new Float32Array(z) },
    reforms: { n: 0, time: new Float32Array(r), x: new Float32Array(r), z: new Float32Array(r), type: new Uint8Array(r) },
    blasts: { n: 0, x: new Float32Array(MAX_BLASTS), z: new Float32Array(MAX_BLASTS), r: new Float32Array(MAX_BLASTS), time: new Float32Array(MAX_BLASTS), dmg: new Float32Array(MAX_BLASTS), fromX: new Float32Array(MAX_BLASTS), fromZ: new Float32Array(MAX_BLASTS) },
    boss: { active: false, uid: 0, kind: 'virus', variant: 0, defeated: 0, maxHp: 1, hp: 1, phase: 0, blastClock: 0, attack: 0, laser: null, summonClock: 0, move: null, misfold: 0, gen: 0, nextAt: BOSS_FIRST_AT },
    grid: createGrid(MAX_ENEMIES),
    weapons: [],
    duties: [],
    perkLevels,
    stats: baseStats(),
    xp: 0,
    level: 1,
    pendingLevels: 0,
    draws: 0,
    upgrades: 0,
    lifeChoices: 0,
    loan: null,
    hurtBy: new Float32Array(CAUSE_COUNT),
    lastCause: -1,
    character: 'kinesin',
    infection: 'mixed',
    rank: 0,
    branch: '',
    adv: { ...NO_ADVANCE },
    advCd: 0,
    meta: emptyMeta(),
    rerolls: 0,
    ward: 0,
    timers: {
      disarm: 0, shield: 0, cloak: 0, overdrive: 0, xpBoost: 0, surge: 0, triple: 0, sick: 0, sickSlow: 1, sickDrain: 0,
      stress: 0, stressMul: 1, suppress: 0, suppressCd: 1, rush: 0, flow: 0,
    },
    mods: { precise: 0 },
    rest: { active: false, x: 0, z: 0, life: 0, progress: 0 },
    landmarks: [],
    nextLandmarkAt: LANDMARK_FIRST_AT,
    nextRestAt: REST_FIRST_AT,
    terrain: { nextAt: TERRAIN_FIRST_AT, gasAt: -1 },
    spec: emptySpectacle(),
    choices: [],
    choiceKind: 'opening',
    mastery: emptyMastery(),
    bank: 0,
    refine: zeroByWeapon(),
    summoned: [],
    recent: zeroByWeapon(),
    adapt: zeroByWeapon(),
    kills: 0,
    killValue: 0,
    spawnAcc: 0,
    burstAcc: 20,
    nextUid: 1,
    syn: 0,
    synOff: 0,
    synCd: new Float32Array(16),
    events: [],
    scratch: new Int32Array(160),
  };
}

export const TICK_SECONDS = DT;
