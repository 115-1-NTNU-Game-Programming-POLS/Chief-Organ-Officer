import { describe, expect, it } from 'vitest';
import { bossVolleySize, COUNTER, ENEMY_DEFS, EnemyType, WEAPON_IDS } from '../src/sim/index.ts';
import { BOSS_FIRST_HP, BOSS_GUIDES, ENEMY_CATALOG } from '../src/ui/enemydata.ts';
import { BOSS_KIND_PHASES, BOSS_PHASES, CAUSE_NAMES } from '../src/ui/text.ts';

describe('enemy bestiary', () => {
  it('covers each playable enemy once with the combat stats and in-game name', () => {
    expect(ENEMY_CATALOG.map(({ id }) => id).sort((a, b) => a - b)).toEqual(Object.values(EnemyType));
    expect(ENEMY_CATALOG).toHaveLength(ENEMY_DEFS.length);
    for (const entry of ENEMY_CATALOG) {
      expect(entry.name).toBe(CAUSE_NAMES[entry.id]);
      expect(entry.stats).toBe(ENEMY_DEFS[entry.id]);
      expect(entry.behavior).not.toBe('');
      expect(entry.advice).not.toBe('');
    }
  });

  it('lists bonuses and resistances from the same table as combat and includes all boss phases', () => {
    for (const entry of ENEMY_CATALOG) {
      expect(entry.matchups.map((matchup) => [matchup.weapon, matchup.multiplier]))
        .toEqual(WEAPON_IDS.filter((id) => COUNTER[entry.id]?.[id] !== undefined)
          .map((id) => [id, COUNTER[entry.id]![id]]));
    }
    expect(BOSS_FIRST_HP).toBe(2820);
    expect(BOSS_GUIDES.virus.map((phase) => phase.name)).toEqual([...BOSS_PHASES]);
    BOSS_GUIDES.virus.forEach((phase, i) => expect(phase.behavior).toContain(String(bossVolleySize(0, i))));
    for (const kind of ['prion', 'fission'] as const) expect(BOSS_GUIDES[kind].map((phase) => phase.name)).toEqual([...BOSS_KIND_PHASES[kind]]);
  });
});
