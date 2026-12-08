import { describe, expect, it } from 'vitest';
import { hurtPlayer } from '../src/sim/combat.ts';
import { spawnEnemy } from '../src/sim/enemies.ts';
import { applyCard } from '../src/sim/progression.ts';
import { ADVANCE_DEF, ADVANCE_DEFS, CHARACTER_DEFS, CHARACTER_IDS, EnemyType, FAMILY_IDS, resolveAdvance, type AdvanceId, type CharacterId } from '../src/sim/data.ts';
import { RUN_FALL, TRAIL_CAP, TRAIL_SLOW } from '../src/sim/config.ts';
import { chooseCard, createGame, stepWorld } from '../src/sim/index.ts';
import type { World } from '../src/sim/world.ts';
import { characterView, familyView, trackLine, ADVANCE_TEXT } from '../src/ui/text.ts';

const right = { x: 1, z: 0 };
const idle = { x: 0, z: 0 };

function walker(character: CharacterId, branch?: AdvanceId, rank: 1 | 2 = 1, tough = true): World {
  const w = createGame(7, undefined, character);
  chooseCard(w, 0);
  w.enemies.n = 0;
  w.weapons.length = 0;
  w.spawnAcc = -1e9;
  w.burstAcc = 1e9;
  w.nextRestAt = 1e9;
  w.player.x = -60; w.player.z = 0;
  w.trail.lastX = w.player.x; w.trail.lastZ = w.player.z;
  if (branch) {
    applyCard(w, { kind: 'advance', id: branch, tier: 1 });
    if (rank === 2) applyCard(w, { kind: 'advance', id: branch, tier: 2 });
  }
  if (tough) w.player.hp = w.stats.maxHp = 1e6;
  return w;
}

function walk(w: World, seconds: number, input = right): void {
  for (let k = 0; k < Math.round(seconds * 60); k++) { w.player.invuln = 1; stepWorld(w, input); }
}

/** Distance covered by one tick of walking right from the walker's current build-up. */
function stepLength(w: World): number {
  const x0 = w.player.x;
  w.player.invuln = 1;
  stepWorld(w, right);
  return w.player.x - x0;
}

describe('the character families', () => {
  it('give every character exactly one family, and every family at least two members', () => {
    for (const id of CHARACTER_IDS) expect(FAMILY_IDS).toContain(CHARACTER_DEFS[id].family);
    for (const f of FAMILY_IDS) expect(CHARACTER_IDS.filter((id) => CHARACTER_DEFS[id].family === f).length).toBe(2);
  });

  it('give polymerases a run and a trail and no microtubule direction, and motor proteins the opposite', () => {
    for (const id of CHARACTER_IDS) {
      const d = CHARACTER_DEFS[id];
      if (d.family === 'polymerase') {
        expect(d.track).toBe(0);
        expect(d.run).not.toBeNull();
        expect(d.trail).not.toBeNull();
      } else {
        expect(d.track === 1 || d.track === -1).toBe(true);
        expect(d.run).toBeNull();
        expect(d.trail).toBeNull();
      }
    }
  });

  it('write the same numbers on the cards that the simulation uses', () => {
    for (const id of ['rnap', 'dnap'] as const) {
      const d = CHARACTER_DEFS[id], v = characterView(id);
      expect(v.family).toBe('polymerase');
      expect(v.traits.join('')).toContain(`${d.run!.ramp} 秒達 +${Math.round(d.run!.boost * 100)}%`);
      expect(trackLine(id)).toContain(`${d.run!.ramp} 秒後多出 +${Math.round(d.run!.boost * 100)}%`);
    }
    expect(trackLine('rnap')).toContain('受傷會中斷累積');
    expect(trackLine('dnap')).toContain('受傷不會中斷累積');
    expect(familyView('motor').name).not.toBe(familyView('polymerase').name);
  });
});

describe('processivity', () => {
  it('builds speed over the ramp time to the top bonus and no further', () => {
    for (const id of ['rnap', 'dnap'] as const) {
      const run = CHARACTER_DEFS[id].run!;
      const w = walker(id);
      const first = stepLength(w);
      walk(w, run.ramp + 0.5);
      expect(w.player.run).toBe(1);
      const top = stepLength(w);
      expect(top / first).toBeGreaterThan(1 + run.boost * 0.9);
      expect(top / first).toBeLessThan(1 + run.boost * 1.02 + 0.03);
      walk(w, 3);
      expect(stepLength(w)).toBeCloseTo(top, 6);
    }
  });

  it('drains while standing still and starts again from what is left', () => {
    const w = walker('rnap');
    walk(w, 3);
    expect(w.player.run).toBe(1);
    walk(w, (0.5 / RUN_FALL), idle);
    expect(w.player.run).toBeCloseTo(0.5, 1);
    walk(w, 1 / RUN_FALL + 0.1, idle);
    expect(w.player.run).toBe(0);
  });

  it('is lost on a hit for RNA polymerase and kept for DNA polymerase', () => {
    const rna = walker('rnap'), dna = walker('dnap');
    for (const w of [rna, dna]) { walk(w, 4); expect(w.player.run).toBe(1); w.player.invuln = 0; hurtPlayer(w, 10, 0); }
    expect(rna.player.run).toBe(0);
    expect(dna.player.run).toBe(1);
  });

  it('is kept in part by the small-RNA branch, and fully at its second tier', () => {
    const run = (rank: 1 | 2): number => {
      const w = walker('rnap', 'r.pol3', rank);
      walk(w, 4);
      w.player.invuln = 0;
      hurtPlayer(w, 10, 0);
      return w.player.run;
    };
    expect(run(1)).toBeCloseTo(0.5, 6);
    expect(run(2)).toBe(1);
  });

  it('is not touched by a hit that a chaperone ward absorbs', () => {
    const w = walker('rnap');
    walk(w, 4);
    w.ward = 1;
    w.player.invuln = 0;
    hurtPlayer(w, 10, 0);
    expect(w.player.run).toBe(1);
    expect(w.ward).toBe(0);
  });

  it('never touches the motor proteins, which keep their lane boost', () => {
    for (const id of ['kinesin', 'dynein'] as const) {
      const w = walker(id);
      walk(w, 3);
      expect(w.player.run).toBe(0);
      expect(w.trail.n).toBe(0);
    }
  });

  it('lets the speed branches raise the top bonus', () => {
    const top = (branch?: AdvanceId, rank: 1 | 2 = 1): number => {
      const id: CharacterId = branch?.startsWith('p.') ? 'dnap' : 'rnap';
      const w = walker(id, branch, rank);
      walk(w, 5);
      return stepLength(w);
    };
    expect(top('r.pol2')).toBeGreaterThan(top() * 1.12);
    expect(top('r.pol2', 2)).toBeGreaterThan(top('r.pol2') * 1.03);
  });
});

describe('the new strand trail', () => {
  it('drops a bead every spacing units walked, up to the cap, and none while standing still', () => {
    const spec = CHARACTER_DEFS.rnap.trail!;
    const w = walker('rnap');
    walk(w, 0.5, idle);
    expect(w.trail.n).toBe(0);
    const x0 = w.player.x;
    walk(w, 2);
    const walked = w.player.x - x0;
    expect(w.trail.n).toBeGreaterThanOrEqual(Math.floor(walked / spec.spacing) - 1);
    expect(w.trail.n).toBeLessThanOrEqual(Math.ceil(walked / spec.spacing) + 1);
    walk(w, 30);
    expect(w.trail.n).toBeLessThanOrEqual(TRAIL_CAP);
  });

  it('lets the beads age away after the walker stops', () => {
    const spec = CHARACTER_DEFS.dnap.trail!;
    const w = walker('dnap');
    walk(w, 2);
    expect(w.trail.n).toBeGreaterThan(0);
    walk(w, spec.life + 0.5, idle);
    expect(w.trail.n).toBe(0);
  });

  it('slows an enemy standing in a bead and leaves one outside alone', () => {
    const w = walker('dnap');
    walk(w, 1);
    const bead = { x: w.trail.x[0]!, z: w.trail.z[0]! };
    spawnEnemy(w, EnemyType.Salesman, bead.x, bead.z);
    const inside = w.enemies.n - 1;
    spawnEnemy(w, EnemyType.Salesman, bead.x, bead.z + 15);
    const outside = w.enemies.n - 1;
    w.player.invuln = 1;
    stepWorld(w, idle);
    expect(w.enemies.slow[inside]!).toBeGreaterThanOrEqual(TRAIL_SLOW - 0.02);
    expect(w.enemies.slow[outside]!).toBe(0);
  });

  it('is longer and wider with the trail branches', () => {
    const base = walker('rnap'), grown = walker('rnap', 'r.pol3', 2);
    walk(base, 1); walk(grown, 1);
    expect(grown.trail.life[0]!).toBeGreaterThan(base.trail.life[0]! * 1.5);
    expect(grown.trail.r[0]!).toBeGreaterThan(base.trail.r[0]! * 1.2);
  });
});

describe('the polymerase branches', () => {
  it('give each polymerase four branches of its own, with a fact, and sum their effects by tier', () => {
    for (const id of ['rnap', 'dnap'] as const) {
      const own = ADVANCE_DEFS.filter((d) => d.character === id);
      expect(own).toHaveLength(4);
      expect(new Set(own.map((d) => d.skin)).size).toBe(4);
      for (const d of own) {
        expect(ADVANCE_TEXT[d.id].fact.length).toBeGreaterThan(10);
        expect(ADVANCE_TEXT[d.id].second.length).toBeGreaterThan(4);
      }
    }
    expect(resolveAdvance('p.eps', 2).boost).toBeCloseTo(0.18, 6);
    expect(resolveAdvance('p.eps', 2).trail).toBeCloseTo(0.8, 6);
    expect(resolveAdvance('r.pol3', 1).keep).toBeCloseTo(0.5, 6);
    expect(ADVANCE_DEF['p.beta'].t1.aggDamage).toBe(0.4);
  });

  it('apply the stat branches to the polymerase that owns them', () => {
    const base = walker('dnap', undefined, 1, false), delta = walker('dnap', 'p.delta', 1, false);
    expect(delta.stats.maxHp).toBeGreaterThan(base.stats.maxHp * 1.15);
    expect(delta.stats.regen).toBeGreaterThan(base.stats.regen);
    const xp0 = walker('rnap', undefined, 1, false).stats.xpGain, xp1 = walker('rnap', 'r.pol1', 1, false).stats.xpGain;
    expect(xp1).toBeGreaterThan(xp0 * 1.1);
    const dmg0 = walker('dnap', undefined, 1, false).stats.damage, dmg1 = walker('dnap', 'p.alpha', 1, false).stats.damage;
    expect(dmg1).toBeGreaterThan(dmg0 * 1.08);
  });
});
