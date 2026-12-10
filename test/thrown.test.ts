import { describe, expect, it } from 'vitest';
import { chooseCard, createGame, stepWorld, type World } from '../src/sim/index.ts';
import { EnemyType } from '../src/sim/data.ts';
import { spawnEnemy } from '../src/sim/enemies.ts';
import { applyCard } from '../src/sim/progression.ts';
import { acidPool, wrapNet } from '../src/sim/synergy.ts';

const idle = { x: 0, z: 0 };

function quiet(): World {
  const w = createGame(7);
  chooseCard(w, 0);
  w.enemies.n = 0;
  w.weapons.length = 0;
  w.spawnAcc = -1e9;
  w.burstAcc = 1e9;
  w.rest.active = false;
  w.nextRestAt = 1e9;
  w.player.hp = w.stats.maxHp = 1e6;
  w.player.x = 3; w.player.z = -2;
  return w;
}

/** Steps until the first zone exists, keeping the events of that tick. */
function untilThrown(w: World): number {
  for (let k = 0; k < 120; k++) {
    w.events.length = 0;
    w.player.invuln = 1;
    stepWorld(w, idle);
    if (w.zones.n > 0) return 0;
  }
  return -1;
}

/** A tough enemy standing where the zone will land, so that the test can see when the zone starts working. */
function target(w: World, x: number, z: number): number {
  spawnEnemy(w, EnemyType.Salesman, x, z, 1e4);
  return w.enemies.n - 1;
}

const makers: Record<string, (w: World) => void> = {
  autophagosome: (w) => { target(w, 9, -2); w.weapons.push({ id: 'nets', level: 3, cd: 0, aux: 0, mods: 0, skin: 0 }); expect(untilThrown(w)).toBe(0); },
  tetherin: (w) => { spawnEnemy(w, EnemyType.Colony, 9, -2, 1e4); w.weapons.push({ id: 'tetherin', level: 3, cd: 0, aux: 0, mods: 0, skin: 0 }); expect(untilThrown(w)).toBe(0); },
  plug: (w) => {
    target(w, 12, -2);
    applyCard(w, { kind: 'duty', id: 'plug', isNew: true });
    w.duties[0]!.level = 3; w.duties[0]!.cd = 0;
    w.player.dirX = 1; w.player.dirZ = 0;
    expect(untilThrown(w)).toBe(0);
  },
  'acid pool': (w) => {
    // The pool hits with the pump's own numbers; this pump never fires by itself.
    w.weapons.push({ id: 'protonpump', level: 3, cd: 1e9, aux: 0, mods: 0, skin: 0 });
    target(w, 8, -2); acidPool(w, 8, -2);
  },
  'combo autophagosome': (w) => { target(w, 8, -2); wrapNet(w, 8, -2); },
};

describe('zones the walker places are thrown', () => {
  for (const [name, make] of Object.entries(makers)) {
    it(`${name}: leaves from the walker, does nothing in flight, lands once and then works`, () => {
      const w = quiet();
      make(w);
      const z = w.zones, e = w.enemies;
      expect(z.n).toBe(1);
      expect(z.fly[0]).toBeGreaterThan(0.15);
      expect(z.delay[0]).toBeLessThanOrEqual(z.fly[0]!);
      expect(z.ox[0]).toBeCloseTo(w.player.x, 1);
      expect(z.oz[0]).toBeCloseTo(w.player.z, 1);
      const hp0 = e.hp[0]!;
      let lands = 0, worked = false;
      for (let k = 0; k < 90 && z.n > 0; k++) {
        const flying = z.delay[0]! > 0;
        w.events.length = 0;
        w.player.invuln = 1;
        w.player.x = 3; w.player.z = -2;
        stepWorld(w, idle);
        lands += w.events.filter((ev) => ev.t === 'land').length;
        if (flying && z.delay[0]! > 0) expect(e.hp[0]).toBe(hp0);
        if (e.hp[0]! < hp0 || e.slow[0]! > 0 || e.pin[0]! > 0) worked = true;
      }
      expect(lands).toBe(1);
      expect(worked).toBe(true);
    });
  }
});
