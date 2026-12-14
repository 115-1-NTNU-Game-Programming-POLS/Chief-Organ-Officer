import { describe, expect, it } from 'vitest';
import { emptyMastery, emptyMeta, MASTERY_IDS, META_DEFS, masteryMax } from '../src/sim/index.ts';
import { decodeSave, emptySave, encodeSave, worthOf, type SaveData } from '../src/net/save.ts';

function full(): SaveData {
  const s = emptySave();
  s.crystals = 123456;
  s.best = 1883;
  s.runs = 4321;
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
    expect(text).toMatch(/^v3\.\d+\.[0-9a-z]+\.[0-9a-z]+\.\d+\.\d+$/);
  });

  it('reads upgrades a newer version added as zero, and ignores levels past the ceiling', () => {
    const short = decodeSave('v2.50.12.1.0');
    expect(short!.crystals).toBe(50);
    expect(short!.levels.damage).toBe(1);
    expect(short!.levels.area).toBe(2);
    expect(short!.levels.cooldown).toBe(0);
    expect(short!.mastery.macrophage).toBe(1);
    const huge = decodeSave('v2.5.' + 'z'.repeat(40) + '.' + 'z'.repeat(80) + '.0')!;
    for (const d of META_DEFS) expect(huge.levels[d.id]).toBe(d.max);
    for (const id of MASTERY_IDS) expect(huge.mastery[id]).toBe(masteryMax(id));
  });

  it('refuses text that is not a save', () => {
    for (const bad of ['', 'hello', 'v2.5.00.00', 'v1.5.00.00.7', 'v2.5.00.00.-1', 'v2.5.00.00.x', 'v2.5.00.00.99999999999', 'v1.-5.00.00', 'v1.5.00', 'v1.5.0!.00', 'v1.abc.00.00', 'v1.99999999999.00.00', 'v3.5.00.00.0', 'v2.5.00.00.0.3', 'v3.5.00.00.0.-1', 'v3.5.00.00.0.x', 'v3.5.00.00.0.1.2', 'v4.5.00.00.0.1', 'constructor.5.00.00', '=1+1']) expect(decodeSave(bad), bad).toBeNull();
  });

  it('writes what is stored, never more: negative or fractional values cannot get through', () => {
    const s = emptySave();
    s.crystals = -5;
    s.best = -3;
    expect(decodeSave(encodeSave(s))!.crystals).toBe(0);
    expect(decodeSave(encodeSave(s))!.best).toBe(0);
    s.crystals = 7.9;
    s.best = 1883.9;
    expect(decodeSave(encodeSave(s))!.crystals).toBe(7);
    expect(decodeSave(encodeSave(s))!.best).toBe(1883);
  });

  it('keeps the longest run in the save, and still reads a save from before it was kept', () => {
    expect(decodeSave(encodeSave({ ...emptySave(), best: 1883 }))!.best).toBe(1883);
    const old = decodeSave('v1.303.5555555551033.00000000000000000000000000000')!;
    expect(old.crystals).toBe(303);
    expect(old.levels.damage).toBe(5);
    expect(old.best).toBe(0);
    expect(old.runs).toBe(0);
  });

  it('keeps the number of runs, and reads a save from before it was kept as zero runs', () => {
    expect(decodeSave(encodeSave({ ...emptySave(), runs: 42 }))!.runs).toBe(42);
    const v2 = decodeSave('v2.303.5555555551033.00000000000000000000000000000.1883')!;
    expect(v2.best).toBe(1883);
    expect(v2.runs).toBe(0);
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
