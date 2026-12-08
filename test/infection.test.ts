import { describe, expect, it } from 'vitest';
import { spawnEnemy } from '../src/sim/enemies.ts';
import { ENEMY_DEFS, EnemyType, INFECTION_IDS, INFECTION_MIX, chooseCard, createGame, infectionFor, infectionRate, spawnWeights, stepWorld, type InfectionId, type World } from '../src/sim/index.ts';

/** The spawn mix as it was before infections existed (the ten enemies of that time), kept here so the neutral infection can be checked against it. */
function legacy(t: number, helperRoom: boolean): number[] {
  const out = new Array<number>(EnemyType.Helper + 1).fill(0);
  out[EnemyType.Salesman] = 1;
  out[EnemyType.Flyer] = t > 40 ? 0.45 : 0;
  out[EnemyType.Opportunist] = t > 100 ? 0.4 + Math.min(0.4, (t - 100) / 600) : 0;
  out[EnemyType.Virus] = t > 180 ? 0.1 + Math.min(0.15, (t - 180) / 1200) : 0;
  out[EnemyType.Sneezer] = t > 270 ? 0.08 + Math.min(0.12, (t - 270) / 1500) : 0;
  out[EnemyType.Colony] = t > 450 ? 0.07 + Math.min(0.1, (t - 450) / 2000) : 0;
  out[EnemyType.Listeria] = t > 330 ? 0.07 + Math.min(0.1, (t - 330) / 1800) : 0;
  out[EnemyType.Helper] = helperRoom && t > 400 ? 0.04 + Math.min(0.06, (t - 400) / 3000) : 0;
  return out;
}

function groupShare(weights: number[], group: 'bacterial' | 'viral'): number {
  let own = 0, all = 0;
  weights.forEach((x, i) => { all += x; if (ENEMY_DEFS[i]!.group === group) own += x; });
  return own / all;
}

describe('infection', () => {
  it('leaves the spawn mix as it was before infections existed when the infection is mixed', () => {
    for (const t of [0, 39, 41, 120, 200, 300, 449, 451, 700, 1500]) {
      for (const room of [true, false]) expect(spawnWeights(t, 'mixed', room).slice(0, EnemyType.Helper + 1)).toEqual(legacy(t, room));
    }
  });

  it('gives every enemy a group, and the groups follow what the enemy is', () => {
    const group = (type: number): string => ENEMY_DEFS[type]!.group;
    expect(group(EnemyType.Opportunist)).toBe('bacterial');
    for (const b of [EnemyType.Listeria, EnemyType.Mycobacterium, EnemyType.Salmonella]) expect(group(b)).toBe('bacterial');
    for (const v of [EnemyType.Flyer, EnemyType.Virus, EnemyType.Sneezer, EnemyType.Colony, EnemyType.Helper]) expect(group(v)).toBe('viral');
  });

  it('makes its own group a bigger share and the other group a smaller one than the mixed mix does', () => {
    for (const t of [200, 360, 600, 900]) {
      const mixed = spawnWeights(t, 'mixed', true);
      for (const inf of ['bacterial', 'viral'] as const) {
        const other = inf === 'bacterial' ? 'viral' : 'bacterial';
        const w = spawnWeights(t, inf, true);
        expect(groupShare(w, inf)).toBeGreaterThan(groupShare(mixed, inf) + 0.05);
        expect(groupShare(w, other)).toBeLessThan(groupShare(mixed, other) - 0.03);
      }
    }
  });

  it('brings the named group in earlier and never changes the neutral weight', () => {
    expect(spawnWeights(INFECTION_MIX.shift + 101 - 5, 'bacterial', true)[EnemyType.Opportunist]).toBeGreaterThan(0);
    expect(spawnWeights(101 - 5, 'mixed', true)[EnemyType.Opportunist]).toBe(0);
    for (const inf of INFECTION_IDS) expect(spawnWeights(300, inf, true)[EnemyType.Salesman]).toBe(1);
  });

  it('holds the hit points arriving per second at the mixed level, within its bounds', () => {
    const hpPer = (w: number[]): number => w.reduce((a, x, i) => a + x * ENEMY_DEFS[i]!.hp, 0) / w.reduce((a, x) => a + x, 0);
    for (const t of [100, 200, 300, 450, 600, 900]) {
      expect(infectionRate(t, 'mixed')).toBe(1);
      const base = hpPer(spawnWeights(t, 'mixed', true));
      for (const inf of ['bacterial', 'viral'] as const) {
        const k = infectionRate(t, inf);
        expect(k).toBeGreaterThanOrEqual(INFECTION_MIX.rateMin);
        expect(k).toBeLessThanOrEqual(INFECTION_MIX.rateMax);
        if (k > INFECTION_MIX.rateMin && k < INFECTION_MIX.rateMax) expect(k * hpPer(spawnWeights(t, inf, true))).toBeCloseTo(base, 6);
      }
    }
    expect(infectionRate(600, 'viral')).toBeLessThan(0.9);
  });

  it('makes bacteria tougher in a bacterial infection only', () => {
    const hp = (infection: InfectionId, type: number): number => {
      const w = createGame(5, undefined, undefined, infection);
      spawnEnemy(w, type, 20, 0);
      return w.enemies.hp[0]!;
    };
    for (const type of [EnemyType.Opportunist, EnemyType.Mycobacterium, EnemyType.Salmonella]) {
      expect(hp('bacterial', type) / hp('mixed', type)).toBeCloseTo(INFECTION_MIX.bacterialHp, 6);
      expect(hp('viral', type)).toBe(hp('mixed', type));
    }
    for (const type of [EnemyType.Salesman, EnemyType.Flyer, EnemyType.Virus, EnemyType.Collector]) {
      for (const infection of INFECTION_IDS) expect(hp(infection, type)).toBe(hp('mixed', type));
    }
  });

  it('is picked from the seed alone, evenly, and without touching the run stream', () => {
    const tally: Record<InfectionId, number> = { bacterial: 0, viral: 0, mixed: 0 };
    for (let s = 0; s < 3000; s++) {
      const a = infectionFor(s);
      expect(infectionFor(s)).toBe(a);
      tally[a]++;
    }
    for (const id of INFECTION_IDS) expect(tally[id]).toBeGreaterThan(1000 * 0.85);
    const a = createGame(7, undefined, undefined, 'viral'), b = createGame(7, undefined, undefined, 'bacterial');
    expect(a.rng.next()).toBe(b.rng.next());
  });

  it('starts a plain game as mixed and takes the infection it is given', () => {
    expect(createGame(5).infection).toBe('mixed');
    expect(createGame(5, undefined, undefined, 'bacterial').infection).toBe('bacterial');
  });

  it('shows in the enemies that actually arrive', () => {
    const arrived = (inf: InfectionId): Record<string, number> => {
      const w: World = createGame(11, undefined, undefined, inf);
      while (w.status === 'choosing') chooseCard(w, 0);
      w.weapons.length = 0;
      w.time = 240;
      const seen: Record<string, number> = { bacterial: 0, viral: 0, neutral: 0 };
      const counted = new Set<number>();
      for (let k = 0; k < 60 * 45; k++) {
        w.player.invuln = 1;
        stepWorld(w, { x: 0, z: 0 });
        w.events.length = 0;
        if (k % 30 === 0) {
          const e = w.enemies;
          for (let i = 0; i < e.n; i++) {
            if (!e.alive[i] || counted.has(e.uid[i]!)) continue;
            counted.add(e.uid[i]!);
            seen[ENEMY_DEFS[e.type[i]!]!.group]!++;
          }
        }
        if ((w.status as string) === 'choosing') chooseCard(w, 0);
      }
      return seen;
    };
    const bac = arrived('bacterial'), vir = arrived('viral');
    expect(bac.bacterial! / (bac.bacterial! + bac.viral!)).toBeGreaterThan(vir.bacterial! / (vir.bacterial! + vir.viral!) + 0.2);
  }, 30000);
});
