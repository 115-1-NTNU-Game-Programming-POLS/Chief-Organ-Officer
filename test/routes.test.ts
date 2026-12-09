import { describe, expect, it } from 'vitest';
import {
  BASE_WEAPON_IDS, DUTY_IDS, DUTY_TRACKS, emptySteps, EnemyType, gbp, plug, stepsOf, totalSteps, TRACK_KEYS, WEAPON_TRACKS, type BaseWeaponId, type Card, type DutyId, type TrackKey,
} from '../src/sim/data.ts';
import { chooseCard, createGame, stepWorld, type World } from '../src/sim/index.ts';
import { applyCard, drawCards } from '../src/sim/progression.ts';
import { spawnEnemy } from '../src/sim/enemies.ts';
import { orbitRings } from '../src/sim/orbit.ts';
import { describeCard, stepChange, trackName, TRACK_SHOW } from '../src/ui/text.ts';

const idle = { x: 0, z: 0 };

function started(seed = 5): World {
  const w = createGame(seed);
  chooseCard(w, 0);
  w.enemies.n = 0;
  w.spawnAcc = -1e9;
  w.burstAcc = 1e9;
  w.player.hp = w.stats.maxHp = 1e6;
  return w;
}

function give(w: World, id: BaseWeaponId): void {
  w.weapons.length = 0;
  applyCard(w, { kind: 'weapon', id, isNew: true });
}

const routeCards = (w: World, id: string): Card[] => {
  const out: Card[] = [];
  for (let k = 0; k < 200; k++) for (const c of drawCards(w)) if ((c.kind === 'weapon' || c.kind === 'duty') && c.id === id && !c.isNew) out.push(c);
  return out;
};

describe('upgrade routes', () => {
  it('gives every base weapon and duty at least one route, each with a name and a visible change', () => {
    for (const id of BASE_WEAPON_IDS) {
      expect(WEAPON_TRACKS[id].length, id).toBeGreaterThanOrEqual(3);
      for (const t of WEAPON_TRACKS[id]) {
        expect(TRACK_SHOW[id][t.key], `${id} ${t.key}`).toBeDefined();
        expect(trackName(id, t.key).length).toBeGreaterThan(0);
        expect(stepChange(id, t.key, emptySteps()), `${id} ${t.key}`).toMatch(/(\S+) ([\d.]+)[^→]* → ([\d.]+)/);
      }
      expect(Object.keys(TRACK_SHOW[id]).sort(), id).toEqual(WEAPON_TRACKS[id].map((t) => t.key).sort());
    }
    for (const id of DUTY_IDS) {
      expect(DUTY_TRACKS[id].length, id).toBeGreaterThanOrEqual(1);
      expect(Object.keys(TRACK_SHOW[id]).sort(), id).toEqual(DUTY_TRACKS[id].map((t) => t.key).sort());
    }
  });

  it('changes the numbers a route names on every step, and only in the direction that helps', () => {
    const better = (label: string): 'lower' | 'higher' => (/冷卻|間隔/.test(label) ? 'lower' : 'higher');
    for (const id of [...BASE_WEAPON_IDS, ...DUTY_IDS] as Array<BaseWeaponId | DutyId>) {
      const tracks = id in WEAPON_TRACKS ? WEAPON_TRACKS[id as BaseWeaponId] : DUTY_TRACKS[id as DutyId];
      for (const t of tracks) {
        for (const show of TRACK_SHOW[id][t.key]!.show) {
          let last = show.at(emptySteps());
          for (let n = 1; n <= t.max; n++) {
            const now = show.at({ ...emptySteps(), [t.key]: n });
            expect(better(show.label) === 'lower' ? now < last : now > last, `${id} ${t.key} ${show.label} step ${n}`).toBe(true);
            last = now;
          }
        }
      }
    }
  });

  it('leaves every route a route does not name untouched', () => {
    for (const id of BASE_WEAPON_IDS) {
      for (const t of WEAPON_TRACKS[id]) {
        for (const other of WEAPON_TRACKS[id]) {
          if (other.key === t.key) continue;
          for (const show of TRACK_SHOW[id][other.key]!.show) {
            if (TRACK_SHOW[id][t.key]!.show.some((s) => s.label === show.label)) continue;
            expect(show.at({ ...emptySteps(), [t.key]: 1 }), `${id}: ${t.key} moved ${show.label}`).toBeCloseTo(show.at(emptySteps()), 9);
          }
        }
      }
    }
  });

  it('offers an upgrade card for each open route, and takes exactly that route when it is chosen', () => {
    const w = started();
    give(w, 'antibody');
    const cards = routeCards(w, 'antibody');
    const seen = new Set(cards.map((c) => (c.kind === 'weapon' ? c.track : undefined)));
    expect([...seen].sort()).toEqual(WEAPON_TRACKS.antibody.map((t) => t.key).sort());
    for (const key of ['dmg', 'count', 'reach'] as TrackKey[]) {
      const v = started();
      give(v, 'antibody');
      applyCard(v, { kind: 'weapon', id: 'antibody', isNew: false, track: key });
      const wp = v.weapons[0]!;
      expect(wp.level).toBe(2);
      expect(totalSteps(wp.steps!)).toBe(1);
      expect(wp.steps![key]).toBe(1);
    }
  });

  it('stops offering a route once it is full, and the whole weapon once every route is', () => {
    const w = started();
    give(w, 'gbp');
    const max = WEAPON_TRACKS.gbp.find((t) => t.key === 'count')!.max;
    for (let k = 0; k < max + 2; k++) applyCard(w, { kind: 'weapon', id: 'gbp', isNew: false, track: 'count' });
    expect(w.weapons[0]!.steps!.count).toBe(max);
    expect(routeCards(w, 'gbp').some((c) => c.kind === 'weapon' && c.track === 'count')).toBe(false);
    for (const t of WEAPON_TRACKS.gbp) for (let k = 0; k < t.max; k++) applyCard(w, { kind: 'weapon', id: 'gbp', isNew: false, track: t.key });
    expect(w.weapons[0]!.level).toBe(1 + WEAPON_TRACKS.gbp.reduce((n, t) => n + t.max, 0));
    expect(routeCards(w, 'gbp')).toHaveLength(0);
  });

  it('keeps the level equal to one plus the steps, and reads a hand-set level as every route at that level', () => {
    const w = started();
    give(w, 'macrophage');
    applyCard(w, { kind: 'weapon', id: 'macrophage', isNew: false, track: 'rate' });
    const wp = w.weapons[0]!;
    expect(stepsOf(wp)).toBe(wp.steps);
    wp.level = 4;
    expect(stepsOf(wp)).toEqual({ dmg: 3, rate: 3, reach: 3, count: 3, span: 3, tough: 3 });
  });

  it('lets a mod card appear after the first step of any route', () => {
    const w = started();
    give(w, 'macrophage');
    const mods = (): number => { let n = 0; for (let k = 0; k < 200; k++) n += drawCards(w).filter((c) => c.kind === 'mod').length; return n; };
    expect(mods()).toBe(0);
    applyCard(w, { kind: 'weapon', id: 'macrophage', isNew: false, track: 'reach' });
    expect(mods()).toBeGreaterThan(0);
  });

  it('writes the change of the chosen route on the card, in numbers taken from the stat functions', () => {
    const w = started();
    give(w, 'gbp');
    const v = describeCard({ kind: 'weapon', id: 'gbp', isNew: false, track: 'dmg' }, w);
    expect(v.tag).toContain('威力');
    expect(v.body).toBe('傷害 13 → 20');
    expect(v.level).toContain('0 → 1 / 4');
    const d = describeCard({ kind: 'duty', id: 'plug', isNew: false, track: 'tough' }, w);
    expect(d.body).toContain('強度 20 → 26');
  });

  it('keeps the strong weapons on whole levels', () => {
    const w = started();
    applyCard(w, { kind: 'weapon', id: 'cortisol', isNew: true });
    applyCard(w, { kind: 'weapon', id: 'cortisol', isNew: false });
    const wp = w.weapons.find((x) => x.id === 'cortisol')!;
    expect(wp.level).toBe(2);
    expect(wp.steps).toBeUndefined();
    expect(drawCards(w).every((c) => !(c.kind === 'weapon' && c.id === 'cortisol' && c.track))).toBe(true);
  });
});

describe('what a route does in the fight', () => {
  it('count routes add shots, barrels and leashes', () => {
    const w = started();
    give(w, 'gbp');
    applyCard(w, { kind: 'weapon', id: 'gbp', isNew: false, track: 'count' });
    for (let k = 0; k < 4; k++) spawnEnemy(w, EnemyType.Collector, 6 + k, k - 1.5, 1000);
    w.weapons[0]!.cd = 0;
    w.player.invuln = 1;
    stepWorld(w, idle);
    expect(w.projectiles.n).toBe(gbp(w.weapons[0]!.steps!).count);
    expect(w.projectiles.n).toBe(2);

    const v = started();
    give(v, 'proteasome');
    const before = orbitRings(v, v.weapons[0]!)[0]!.count;
    applyCard(v, { kind: 'weapon', id: 'proteasome', isNew: false, track: 'count' });
    expect(orbitRings(v, v.weapons[0]!)[0]!.count).toBe(before + 1);
    applyCard(v, { kind: 'weapon', id: 'proteasome', isNew: false, track: 'dmg' });
    expect(orbitRings(v, v.weapons[0]!)[0]!.count).toBe(before + 1);
  });

  it('a rate route shortens the wait between shots and nothing else', () => {
    const wait = (steps: number): number => {
      const w = started();
      give(w, 'antibody');
      for (let k = 0; k < steps; k++) applyCard(w, { kind: 'weapon', id: 'antibody', isNew: false, track: 'rate' });
      spawnEnemy(w, EnemyType.Collector, 6, 0, 1000);
      w.weapons[0]!.cd = 0;
      w.player.invuln = 1;
      stepWorld(w, idle);
      return w.weapons[0]!.cd;
    };
    expect(wait(2)).toBeLessThan(wait(0) * 0.8);
  });

  it('the damage route of the net raises what a net deals on every beat', () => {
    const dealt = (steps: number): number => {
      const w = started();
      give(w, 'nets');
      for (let k = 0; k < steps; k++) applyCard(w, { kind: 'weapon', id: 'nets', isNew: false, track: 'dmg' });
      spawnEnemy(w, EnemyType.Collector, 5, 0, 1000);
      w.enemies.vx[0] = 0;
      const hp0 = w.enemies.hp[0]!;
      for (let k = 0; k < 150; k++) {
        w.player.invuln = 1;
        stepWorld(w, idle);
        w.enemies.x[0] = 5; w.enemies.z[0] = 0; w.enemies.px[0] = 5; w.enemies.pz[0] = 0;
      }
      return hp0 - w.enemies.hp[0]!;
    };
    expect(dealt(3)).toBeGreaterThan(dealt(0) * 1.5);
  });

  it('the strength route of the barrier makes it harder to wear down', () => {
    const w = started();
    w.weapons.length = 0;
    applyCard(w, { kind: 'duty', id: 'plug', isNew: true });
    applyCard(w, { kind: 'duty', id: 'plug', isNew: false, track: 'tough' });
    applyCard(w, { kind: 'duty', id: 'plug', isNew: false, track: 'tough' });
    w.duties[0]!.cd = 0;
    w.player.dirX = 1; w.player.dirZ = 0;
    spawnEnemy(w, EnemyType.Salesman, 30, 0, 1000);
    w.player.invuln = 1;
    stepWorld(w, idle);
    const k = [...Array(w.zones.n).keys()].find((i) => w.zones.kind[i] === 1)!;
    expect(w.zones.hpMax[k]!).toBeCloseTo(plug(w.duties[0]!.steps!).hp * w.zones.r[k]!, 3);
    expect(w.zones.hpMax[k]!).toBeGreaterThan(plug(emptySteps()).hp * w.zones.r[k]!);
  });

  it('does not let a route outside the weapon be named', () => {
    const w = started();
    give(w, 'macrophage');
    applyCard(w, { kind: 'weapon', id: 'macrophage', isNew: false, track: 'count' });
    // `count` is not a route of the lysosome; the card falls back to the first open route instead of inventing one.
    expect(w.weapons[0]!.steps!.count).toBe(0);
    expect(totalSteps(w.weapons[0]!.steps!)).toBe(1);
    expect(TRACK_KEYS).toContain('count');
  });
});
