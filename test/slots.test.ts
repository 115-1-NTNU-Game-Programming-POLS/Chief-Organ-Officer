import { describe, expect, it } from 'vitest';
import { chooseCard, createGame, MAX_WEAPONS, weaponSlotsUsed, type World } from '../src/sim/index.ts';
import { applyCard, drawCards, drawDecisions } from '../src/sim/progression.ts';

function full(): World {
  const w = createGame(11);
  chooseCard(w, 0);
  w.weapons.length = 0;
  for (const id of ['macrophage', 'inflammation', 'nets', 'proteasome', 'gbp'] as const) applyCard(w, { kind: 'weapon', id, isNew: true });
  w.draws = 3;
  return w;
}

describe('the weapon slots', () => {
  it('hold five base weapons', () => {
    expect(MAX_WEAPONS).toBe(5);
    expect(weaponSlotsUsed(full())).toBe(5);
  });

  it('stop offering new weapons once they are full, even to find a marking weapon', () => {
    const w = full();
    for (let k = 0; k < 300; k++) {
      for (const c of drawCards(w)) expect(c.kind === 'weapon' && c.isNew).toBe(false);
    }
  });

  it('still offer a new weapon while one slot is free, and that weapon can be a marking one', () => {
    const w = full();
    w.weapons.pop();
    let fresh = 0, marking = 0;
    for (let k = 0; k < 300; k++) {
      for (const c of drawCards(w)) {
        if (c.kind === 'weapon' && c.isNew) { fresh++; if (c.id === 'complement' || c.id === 'antibody') marking++; }
      }
    }
    expect(fresh).toBeGreaterThan(0);
    expect(marking).toBeGreaterThan(0);
  });

  it('leave the strong weapons from life decisions outside the cap', () => {
    const w = full();
    w.lifeChoices = 5;
    const seen = new Set<string>();
    for (let k = 0; k < 400; k++) for (const c of drawDecisions(w)) if (c.kind === 'decision') seen.add(c.id);
    expect(seen.has('cytokine')).toBe(true);
    expect(seen.has('cortisol')).toBe(true);
    applyCard(w, { kind: 'decision', id: 'cytokine' });
    expect(w.weapons.length).toBe(6);
    expect(weaponSlotsUsed(w)).toBe(5);
  });

  it('do not let the supplement card add a sixth base weapon', () => {
    const w = full();
    applyCard(w, { kind: 'decision', id: 'doctor' });
    expect(weaponSlotsUsed(w)).toBe(5);
    expect(w.weapons.some((x) => x.id === 'antibody')).toBe(false);
  });
});
