import { describe, expect, it } from 'vitest';
import { COUNTER, ENEMY_DEFS, WEAPON_IDS, type WeaponId } from '../src/sim/index.ts';
import { COUNTER_FACT } from '../src/ui/text.ts';

describe('counter table', () => {
  it('has one row per enemy in both the table and its sentences', () => {
    expect(COUNTER.length).toBe(ENEMY_DEFS.length);
    expect(COUNTER_FACT.length).toBe(ENEMY_DEFS.length);
  });

  it('gives every pairing a sentence, and every sentence a pairing', () => {
    ENEMY_DEFS.forEach((def, i) => {
      const nums = Object.keys(COUNTER[i]!).sort(), facts = Object.keys(COUNTER_FACT[i]!).sort();
      expect(facts, def.key).toEqual(nums);
      for (const id of nums) expect(COUNTER_FACT[i]![id as WeaponId]!.length, `${def.key}.${id}`).toBeGreaterThan(8);
    });
  });

  it('lists only real weapons, with multipliers that change something', () => {
    for (const row of COUNTER) {
      for (const [id, k] of Object.entries(row)) {
        expect(WEAPON_IDS as readonly string[]).toContain(id);
        expect(k).not.toBe(1);
        expect(k!).toBeGreaterThan(0.3);
        expect(k!).toBeLessThan(2.5);
      }
    }
  });

  it('does not repeat one sentence for two different mechanisms of the same enemy', () => {
    COUNTER_FACT.forEach((row, i) => {
      const texts = Object.values(row);
      expect(new Set(texts).size, ENEMY_DEFS[i]!.key).toBe(texts.length);
    });
  });
});
