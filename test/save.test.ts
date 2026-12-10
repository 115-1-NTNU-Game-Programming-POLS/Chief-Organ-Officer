import { describe, expect, it } from 'vitest';
import { emptyMastery, emptyMeta, MASTERY_IDS, META_DEFS, masteryMax } from '../src/sim/index.ts';
import { decodeSave, emptySave, encodeSave, worthOf, type SaveData } from '../src/net/save.ts';

function full(): SaveData {
  const s = emptySave();
  s.crystals = 123456;
  for (const d of META_DEFS) s.levels[d.id] = d.max;
  for (const id of MASTERY_IDS) s.mastery[id] = masteryMax(id);
  return s;
}

describe('save text', () => {
  it('round-trips an empty save and a full one', () => {
    expect(decodeSave(encodeSave(emptySave()))).toEqual(emptySave());
    expect(decodeSave(encodeSave(full()))).toEqual(full());
  });

  it('is short enough for a form field and holds only digits and letters', () => {
    const text = encodeSave(full());
    expect(text.length).toBeLessThan(120);
    expect(text).toMatch(/^v1\.\d+\.[0-9a-z]+\.[0-9a-z]+$/);
  });

  it('reads upgrades a newer version added as zero, and ignores levels past the ceiling', () => {
    const short = decodeSave('v1.50.12.1');
    expect(short!.crystals).toBe(50);
    expect(short!.levels.damage).toBe(1);
    expect(short!.levels.area).toBe(2);
    expect(short!.levels.cooldown).toBe(0);
    expect(short!.mastery.macrophage).toBe(1);
    const huge = decodeSave('v1.5.' + 'z'.repeat(40) + '.' + 'z'.repeat(80))!;
    for (const d of META_DEFS) expect(huge.levels[d.id]).toBe(d.max);
    for (const id of MASTERY_IDS) expect(huge.mastery[id]).toBe(masteryMax(id));
  });

  it('refuses text that is not a save', () => {
    for (const bad of ['', 'hello', 'v2.5.00.00', 'v1.-5.00.00', 'v1.5.00', 'v1.5.0!.00', 'v1.abc.00.00', 'v1.99999999999.00.00', '=1+1']) expect(decodeSave(bad), bad).toBeNull();
  });

  it('writes what is stored, never more: negative or fractional values cannot get through', () => {
    const s = emptySave();
    s.crystals = -5;
    expect(decodeSave(encodeSave(s))!.crystals).toBe(0);
    s.crystals = 7.9;
    expect(decodeSave(encodeSave(s))!.crystals).toBe(7);
  });

  it('counts what the levels cost as well as the crystals left, so spending does not make a save look poorer', () => {
    expect(worthOf(emptySave())).toBe(0);
    const spent = emptySave();
    spent.crystals = 100;
    const bought = { ...emptySave(), crystals: 75, levels: { ...emptyMeta(), damage: 1 } };
    expect(worthOf(bought)).toBe(worthOf(spent));
    expect(worthOf(full())).toBeGreaterThan(worthOf(bought));
    expect(emptyMeta().damage + emptyMastery().macrophage).toBe(0);
  });
});
