import {
  COLONY_FIRST_AT, HELPER_FIRST_AT, INVADER_FIRST_AT, LATENT_FIRST_AT, LISTERIA_FIRST_AT, MTB_FIRST_AT, SALMONELLA_FIRST_AT, SNEEZER_FIRST_AT,
  VIRION_FIRST_AT,
} from './config.ts';
import { ENEMY_DEFS, EnemyType, INFECTION_MIX, type EnemyGroup, type InfectionId } from './data.ts';

/** The weight of each enemy type in the spawn mix at time `t` of a run with this infection; zero for types that do not spawn at random. */
export function spawnWeights(t: number, infection: InfectionId, helperRoom: boolean): number[] {
  const out = new Array<number>(ENEMY_DEFS.length).fill(0);
  const at = (type: number, base: (u: number) => number): void => {
    const g = ENEMY_DEFS[type]!.group;
    const own = infection !== 'mixed' && g === infection;
    const other = infection !== 'mixed' && g !== infection && g !== 'neutral';
    out[type] = base(own ? t + INFECTION_MIX.shift : t) * (own ? INFECTION_MIX.own : other ? INFECTION_MIX.other : 1);
  };
  at(EnemyType.Salesman, () => 1);
  at(EnemyType.Flyer, (u) => (u > VIRION_FIRST_AT ? 0.45 : 0));
  at(EnemyType.Opportunist, (u) => (u > INVADER_FIRST_AT ? 0.4 + Math.min(0.4, (u - INVADER_FIRST_AT) / 600) : 0));
  at(EnemyType.Virus, (u) => (u > LATENT_FIRST_AT ? 0.1 + Math.min(0.15, (u - LATENT_FIRST_AT) / 1200) : 0));
  at(EnemyType.Sneezer, (u) => (u > SNEEZER_FIRST_AT ? 0.08 + Math.min(0.12, (u - SNEEZER_FIRST_AT) / 1500) : 0));
  at(EnemyType.Colony, (u) => (u > COLONY_FIRST_AT ? 0.07 + Math.min(0.1, (u - COLONY_FIRST_AT) / 2000) : 0));
  at(EnemyType.Listeria, (u) => (u > LISTERIA_FIRST_AT ? 0.07 + Math.min(0.1, (u - LISTERIA_FIRST_AT) / 1800) : 0));
  at(EnemyType.Helper, (u) => (helperRoom && u > HELPER_FIRST_AT ? 0.04 + Math.min(0.06, (u - HELPER_FIRST_AT) / 3000) : 0));
  at(EnemyType.Mycobacterium, (u) => (u > MTB_FIRST_AT ? 0.05 + Math.min(0.07, (u - MTB_FIRST_AT) / 2500) : 0));
  at(EnemyType.Salmonella, (u) => (u > SALMONELLA_FIRST_AT ? 0.08 + Math.min(0.1, (u - SALMONELLA_FIRST_AT) / 1800) : 0));
  return out;
}

/** Picks a type from the weights with one uniform draw `r01` in [0, 1). */
export function pickFromWeights(weights: readonly number[], r01: number): number {
  let total = 0;
  for (const x of weights) total += x;
  let r = r01 * total;
  for (let i = 0; i < weights.length; i++) {
    if ((r -= weights[i]!) < 0) return i;
  }
  return EnemyType.Salesman;
}

function hpPerSpawn(weights: readonly number[]): number {
  let total = 0, hp = 0;
  weights.forEach((x, i) => { total += x; hp += x * ENEMY_DEFS[i]!.hp; });
  return hp / total;
}

/**
 * Spawn-rate factor that keeps the hit points arriving per second equal to the mixed infection's, so a tougher mix (viruses
 * carry more hit points each) arrives more slowly and an infection changes what comes, not how much. Clamped so a gap in the
 * roster early in a run cannot swing it far.
 */
export function infectionRate(t: number, infection: InfectionId): number {
  if (infection === 'mixed') return 1;
  const k = hpPerSpawn(spawnWeights(t, 'mixed', true)) / hpPerSpawn(spawnWeights(t, infection, true));
  return Math.min(INFECTION_MIX.rateMax, Math.max(INFECTION_MIX.rateMin, k));
}

/** Hit points of an enemy of this group in a run with this infection, as a multiple of its listed hit points. */
export function infectionHp(infection: InfectionId, group: EnemyGroup): number {
  return infection === 'bacterial' && group === 'bacterial' ? INFECTION_MIX.bacterialHp : 1;
}
