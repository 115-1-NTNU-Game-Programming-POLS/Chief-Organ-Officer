export const TICK_HZ = 60;
export const DT = 1 / TICK_HZ;

export const MAX_ENEMIES = 320;
export const ENEMY_SOFT_CAP = 250;
export const MAX_GEMS = 700;
export const MAX_PROJECTILES = 96;
export const MAX_ZONES = 18;
export const MAX_REFORMS = 64;
/** Colony cells may use slots beyond `MAX_REFORMS`, so a long reform queue cannot swallow them. */
export const REFORM_CAPACITY = MAX_REFORMS + 24;
export const MAX_EVENTS_PER_TICK = 256;

/** The cell is a disc; nothing walks or spawns outside the membrane. */
export const CELL_RADIUS = 120;
/** Microtubules leave the centre region, each with its own start, length, width and bend; walking along one in your own direction is faster. */
export const MT_LANES = 24;
export const MT_SEED = 4417;
export const MT_INNER = 16;
export const MT_BOOST = 1.18;
/** How fast a polymerase's built-up speed drains while it stands still, in full ramps per second. */
export const RUN_FALL = 2.5;
/** Beads of the polymerase trail alive at once, and the slow they leave on an enemy for as long as it stands in one. */
export const TRAIL_CAP = 64;
export const TRAIL_SLOW = 0.2;
export const GRID_CELL = 2;
export const GRID_DIM = 64;
export const GRID_ORIGIN = -(GRID_DIM * GRID_CELL) / 2;

export const PLAYER_RADIUS = 0.5;
export const PLAYER_SPEED = 5.2;
export const PLAYER_MAX_HP = 100;
export const PLAYER_HURT_INVULN = 0.5;
export const PLAYER_MAGNET = 2.6;

/** Per second: how fast a push on an enemy dies away. A push of d units on a unit-mass enemy moves it d units in all. */
export const ENEMY_DAMP = 9;
/** Bosses are too heavy to be pushed by weapons, like the pulses of the advanced forms. */
export const BOSS_KNOCK = 0;

export const SPAWN_RING_MIN = 28;
export const SPAWN_RING_MAX = 33;
export const DESPAWN_DIST = 52;
export const VIRION_FIRST_AT = 40;
export const INVADER_FIRST_AT = 100;
export const LATENT_FIRST_AT = 180;
export const BACTERIA_REFORM_DELAY = 6;
export const REFORM_SPAWN_HP_FACTOR = 0.5;

/** Weapon slots: the strong weapons from life decisions sit outside it, so a full set of base weapons never shuts them out. */
export const MAX_WEAPONS = 5;
export const MAX_WEAPON_LEVEL = 5;
export const MAX_PERK_LEVEL = 3;

export const UPGRADES_PER_DECISION = 5;
/** Seconds before a loan falls due at which the countdown becomes a warning. */
export const BACKLASH_WARNING = 8;
/** Share of the held ATP that comes back when a loan runs to term; paying early returns all of it. */
export const LOAN_REFUND = 0.6;
/**
 * Loan size classes: share of maximum ATP held out of reach, damage taken multiplier, seconds to term, the aggregates
 * that arrive when it falls due, and the share of maximum ATP each periodic effect pays back while the loan runs.
 */
export const LOAN_SIZES = [
  { held: 0.05, amp: 1.05, secs: 60, wave: 1, pulse: 0.03 },
  { held: 0.1, amp: 1.08, secs: 80, wave: 2, pulse: 0.04 },
  { held: 0.18, amp: 1.15, secs: 100, wave: 4, pulse: 0.05 },
] as const;
export const REST_FIRST_AT = 120;
export const REST_EVERY = 180;
export const REST_LIFE = 30;
export const REST_RADIUS = 2.4;
export const REST_STAND = 4;

export const MAX_BLASTS = 24;
/**
 * The level at which experience stops buying levels. What is gathered after it goes into the bank instead and is spent in
 * the forge (see `endgame.ts`), so a long run keeps a use for every crystal.
 */
export const LEVEL_CAP = 75;

/**
 * Forge tuning. Prices are multiples of one level's experience at the cap. A refinement adds `refineStep` of damage to one
 * weapon, costs `refineGrowth` more each time, and stops at `refineMax`. Dismantling returns `refund` of what a weapon's cards cost.
 * Each summoned boss carries a `bounty` that is added to the kill value, never to the bank, so calling bosses pays in score and not in power.
 */
export const FORGE = { refineStep: 0.08, refineMax: 8, refineGrowth: 0.25, summonCost: 1.5, healCost: 0.6, healShare: 0.5, redrawCost: 1, refund: 0.8, bounty: 1.5 } as const;
export const BOSS_FIRST_AT = 600;
export const BOSS_EVERY = 300;
export const BOSS_PHASE_HP = [0.66, 0.33] as const;
export const BOSS_VICTORY_HEAL = 0.3;
export const BLAST_WARNING = 1.4;
export const BOSS_LASER_WARNING = 1.16;
export const BOSS_LASER_LIFE = 0.38;

/**
 * The prion boss walks at the walker for `chase` seconds (by phase, shortened by its power), then aims a charge for `aim` seconds
 * down a lane locked on where the walker stood, running `overshoot` past that point at `dashSpeed`. Its later phases chain `chain`
 * charges with `reaim` seconds between them, and it rests `rest` seconds after the last. Each charge's end leaves `aggregates`
 * misfolded clumps (an aggregate at `aggregateHp` of its hit points). From its last phase on, every `pulseEvery` seconds a ring of
 * `pulseRadius` warns for `pulseWarn` seconds and then misfolds up to `pulseMax` enemies inside: their power and hit points grow
 * by `pulseBoost` and their hit points refill.
 */
export const PRION = {
  chase: [2.6, 2.0, 1.6], chaseFloor: 1.2, aim: 1.15, reaim: 0.6, rest: 1.1, dashSpeed: 30, overshoot: 9, chain: [1, 2, 3],
  damage: 30, damageStep: 5, aggregates: [1, 1, 2], aggregateHp: 0.35,
  pulseEvery: 9, pulseWarn: 1.3, pulseRadius: 9, pulseMax: 10, pulseBoost: 1.3,
} as const;
/**
 * The giant bacterium divides when a piece falls to `split` of its hit points, until a piece has divided twice: each half has
 * `scale` of the parent's power (size, reach and damage) and `childHp` of its full hit points. Pieces walk `pace` times the base
 * speed by generation, whatever their power. A lash aims for `aim` seconds at a fan `reach` long (times power) and `half` wide on
 * each side, and is tried whenever the walker is within `reach` plus `slack`; every `spinEvery`th lash of an undivided bacterium is
 * a full circle `spinReach` long. Lashes come `wait` seconds apart by generation.
 */
export const FISSION = {
  split: 0.5, scale: 0.78, childHp: 0.5, pace: [1, 1.3, 1.65], wait: [3.0, 2.6, 2.3], aim: 0.95,
  reach: 7.2, half: 0.95, slack: 2.5, spinEvery: 3, spinReach: 6.2, damage: 22, damageStep: 4,
} as const;

/** Colonies join the mix at this time and burst into small fast cells when killed. */
export const COLONY_FIRST_AT = 450;
export const COLONY_CELLS = 3;
/** Share of maximum hit points restored by turning a life decision down. */
export const DECLINE_HEAL = 0.15;
export const MAX_SHOTS = 96;
/** Droplet spitters join the mix at this time, then hold their distance and spit on a cooldown. */
export const SNEEZER_FIRST_AT = 270;
export const SNEEZER_RANGE_MIN = 6.5;
export const SNEEZER_RANGE_MAX = 9;
export const SNEEZER_EVERY = 3.2;
export const SHOT_SPEED = 6;
export const SHOT_LIFE = 2.6;
export const SHOT_RADIUS = 0.32;
export const SHOT_DAMAGE = 6;

/** Listeria join the mix at this time; each crawls, stops for a moment to build an actin tail, then lunges at where the walker stood. */
export const LISTERIA_FIRST_AT = 330;
export const LISTERIA_EVERY = 3.4;
export const LISTERIA_WIND = 0.6;
export const LISTERIA_LUNGE = 5;
/** Helper viruses join the mix at this time; at most HELPER_MAX at once, each speeding up the enemies inside HELPER_RADIUS. */
export const HELPER_FIRST_AT = 400;
export const HELPER_MAX = 4;
export const HELPER_RADIUS = 6.5;
export const HELPER_BOOST = 1.35;
export const HELPER_RANGE_MIN = 6;
export const HELPER_RANGE_MAX = 9;
/** Tuberculosis bacilli join the mix at this time; slow and thick-walled, with many hit points. */
export const MTB_FIRST_AT = 360;
/**
 * Salmonella join the mix at this time. Each one splits every SALMONELLA_EVERY seconds while fewer than SALMONELLA_MAX are
 * alive, and the copy starts with SALMONELLA_COPY_HP of the hit points, so a field left alone grows but stays bounded.
 */
export const SALMONELLA_FIRST_AT = 300;
export const SALMONELLA_EVERY = 7;
export const SALMONELLA_MAX = 14;
export const SALMONELLA_COPY_HP = 0.5;

/** Landmarks: glowing organelle sites that pay out once when the walker touches them; at most LANDMARK_MAX at a time. */
export const LANDMARK_FIRST_AT = 40;
export const LANDMARK_EVERY = 45;
export const LANDMARK_LIFE = 100;
export const LANDMARK_MAX = 2;
export const LANDMARK_RADIUS = 3;
/** A new landmark appears between these distances from the walker, never inside the nucleus. */
export const LANDMARK_NEAR = 30;
export const LANDMARK_FAR = 70;
export const LANDMARK_NUCLEUS_CLEAR = 14;
export const LANDMARK_HEAL = 0.3;
export const LANDMARK_FALLBACK_HEAL = 0.15;
export const LANDMARK_RING = 12;
/** Each crystal is worth at least this much, or its share of the experience the next level needs if that is more. */
export const LANDMARK_RING_VALUE = 3;
export const LANDMARK_RING_SHARE = 0.5;

/** Regions by distance from the centre: the perinuclear zone gives more experience, the cortex band takes less damage. */
export const REGION_ER_RADIUS = 45;
export const REGION_CORTEX_WIDTH = 15;
export const ER_XP_BONUS = 0.15;
export const CORTEX_GUARD = 0.15;

/** Random terrain events: the first one, and the gap range between events afterwards. */
export const TERRAIN_FIRST_AT = 75;
export const TERRAIN_GAP_MIN = 70;
export const TERRAIN_GAP_MAX = 100;
export const TERRAIN_GAP_FLOOR = 13;
export const TERRAIN_MAX_FREQUENCY_AT = 20 * 60;
/** Gas surges (extra enemies) only start once the run has had time to settle. */
export const GAS_FIRST_AT = 150;
export const GAS_WARNING = 3;
export const MEAL_DURATION = 20;
export const FLOW_DURATION = 20;
export const FLOW_SPEED = 1.25;
export const BILE_RADIUS = 3.2;
export const BILE_WARNING = 2;
export const BILE_LIFE = 10;
export const BILE_PLAYER_DAMAGE = 4;
/** Longer than `PLAYER_HURT_INVULN`, so every bile tick can land instead of every other one. */
export const BILE_TICK = 0.6;
/** Hit points removed from each enemy in a pool on every bile tick, scaled by the enemy hit point growth. */
export const BILE_ENEMY_DAMAGE = 2.5;
