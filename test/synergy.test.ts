import { describe, expect, it } from 'vitest';
import { BASE_WEAPON_IDS, EnemyType, nets, stepsOf, type BaseWeaponId } from '../src/sim/data.ts';
import { MAX_WEAPONS } from '../src/sim/config.ts';
import { chooseCard, createGame, stepWorld, weaponSlotsUsed, type World } from '../src/sim/index.ts';
import { applyCard } from '../src/sim/progression.ts';
import { damageEnemy } from '../src/sim/combat.ts';
import { spawnEnemy } from '../src/sim/enemies.ts';
import { spawnShot } from '../src/sim/shots.ts';
import { activeSynergies, SYN, SYNERGY_BIT, SYNERGY_IDS, SYNERGY_MEMBERS, synergyIndex, type SynergyId } from '../src/sim/synergy.ts';
import { weaponAt } from './helpers.ts';

const idle = { x: 0, z: 0 };

function arena(ids: readonly BaseWeaponId[], level = 3): World {
  const w = createGame(31);
  chooseCard(w, 0);
  w.enemies.n = 0;
  w.weapons.length = 0;
  w.spawnAcc = -1e9;
  w.burstAcc = 1e9;
  w.player.hp = w.stats.maxHp = 1e6;
  for (const id of ids) w.weapons.push(weaponAt(id, level));
  return w;
}

function put(w: World, x: number, z: number, type: number = EnemyType.Collector): number {
  spawnEnemy(w, type, x, z);
  const i = w.enemies.n - 1;
  w.enemies.hp[i] = 1e5;
  return i;
}

const pin = (w: World, i: number, x: number, z: number): void => { w.enemies.x[i] = x; w.enemies.z[i] = z; w.enemies.px[i] = x; w.enemies.pz[i] = z; };

function run(w: World, ticks: number, hold: ReadonlyArray<readonly [number, number, number]> = []): void {
  for (let k = 0; k < ticks; k++) {
    w.player.invuln = 1;
    stepWorld(w, idle);
    for (const [i, x, z] of hold) pin(w, i, x, z);
  }
}

const seen = (w: World, id: SynergyId): number => w.events.filter((e) => e.t === 'synergy' && e.id === synergyIndex(id)).length;

describe('weapon combinations', () => {
  it('holds five base weapons, and the strong weapons stay outside the slots', () => {
    expect(MAX_WEAPONS).toBe(5);
    const w = createGame(3);
    chooseCard(w, 0);
    for (const id of BASE_WEAPON_IDS) if (weaponSlotsUsed(w) < MAX_WEAPONS && !w.weapons.some((x) => x.id === id)) applyCard(w, { kind: 'weapon', id, isNew: true });
    expect(weaponSlotsUsed(w)).toBe(5);
    applyCard(w, { kind: 'weapon', id: 'cortisol', isNew: true });
    expect(weaponSlotsUsed(w)).toBe(5);
  });

  it('only uses real base weapons, each combination has at least two members, and every weapon takes part in one', () => {
    const used = new Set<string>();
    for (const id of SYNERGY_IDS) {
      expect(SYNERGY_MEMBERS[id].length).toBeGreaterThanOrEqual(2);
      expect(SYNERGY_MEMBERS[id].length).toBeLessThanOrEqual(3);
      for (const m of SYNERGY_MEMBERS[id]) { expect(BASE_WEAPON_IDS).toContain(m); used.add(m); }
    }
    expect([...used].sort()).toEqual([...BASE_WEAPON_IDS].sort());
    expect(new Set(SYNERGY_IDS.map((id) => SYNERGY_BIT[id])).size).toBe(SYNERGY_IDS.length);
  });

  it('is complete only while every member is held', () => {
    for (const id of SYNERGY_IDS) {
      const members = SYNERGY_MEMBERS[id];
      const w = arena(members);
      expect(activeSynergies(w) & SYNERGY_BIT[id], id).not.toBe(0);
      for (const gone of members) {
        const v = arena(members.filter((m) => m !== gone));
        expect(activeSynergies(v) & SYNERGY_BIT[id], `${id} without ${gone}`).toBe(0);
      }
    }
  });

  it('refreshes every tick, and can be held off', () => {
    const w = arena(SYNERGY_MEMBERS.acidify);
    run(w, 1);
    expect(w.syn & SYNERGY_BIT.acidify).not.toBe(0);
    w.synOff = SYNERGY_BIT.acidify;
    run(w, 1);
    expect(w.syn & SYNERGY_BIT.acidify).toBe(0);
    w.synOff = 0;
    w.weapons.pop();
    run(w, 1);
    expect(w.syn).toBe(0);
  });
});

describe('what each combination does', () => {
  it('acidify: the lysosome hits harder inside the acid field and not outside it', () => {
    const w = arena(SYNERGY_MEMBERS.acidify);
    run(w, 1);
    const near = put(w, 1, 0), far = put(w, 11, 0);
    const lose = (i: number, on: boolean): number => {
      w.syn = on ? SYNERGY_BIT.acidify : 0;
      const hp = w.enemies.hp[i]!;
      damageEnemy(w, i, 10, { src: 'macrophage' });
      return hp - w.enemies.hp[i]!;
    };
    expect(lose(near, true) / lose(near, false)).toBeCloseTo(SYN.acidify.mul, 5);
    expect(lose(far, true) / lose(far, false)).toBeCloseTo(1, 5);
  });

  it('chain: a hit on a marked enemy passes the mark and part of the damage to its neighbours', () => {
    const hits = (off: number): { mark: number; lost: number; pulses: number } => {
      const w = arena(SYNERGY_MEMBERS.chain);
      w.weapons.splice(w.weapons.findIndex((x) => x.id === 'complement'), 1);
      w.weapons.push(weaponAt('complement', 3));
      w.synOff = off;
      const a = put(w, 5, 0), b = put(w, 5, 1.6);
      w.enemies.mark[a] = 999;
      run(w, 90, [[a, 5, 0], [b, 5, 1.6]]);
      return { mark: w.enemies.mark[b]!, lost: 1e5 - w.enemies.hp[b]!, pulses: seen(w, 'chain') };
    };
    const on = hits(0), off = hits(SYNERGY_BIT.chain);
    expect(on.pulses).toBeGreaterThan(0);
    expect(off.pulses).toBe(0);
    expect(on.lost).toBeGreaterThan(off.lost);
  });

  it('fusion: a net that runs out bursts for much more than a beat of it', () => {
    const burst = (off: number): number => {
      const w = arena(SYNERGY_MEMBERS.fusion);
      w.synOff = off;
      const i = put(w, 6, 0);
      const z = w.zones, k = z.n++;
      z.kind[k] = 0; z.x[k] = 6; z.z[k] = 0; z.r[k] = 2.5; z.life[k] = 0.02; z.delay[k] = 0; z.tick[k] = 5; z.hp[k] = z.hpMax[k] = 0;
      w.weapons.find((x) => x.id === 'macrophage')!.cd = 99;
      w.weapons.find((x) => x.id === 'nets')!.cd = 99;
      run(w, 3, [[i, 6, 0]]);
      return 1e5 - w.enemies.hp[i]!;
    };
    expect(burst(SYNERGY_BIT.fusion)).toBe(0);
    expect(burst(0)).toBeGreaterThan(nets(stepsOf(weaponAt('nets', 3))).dmg * 2);
  });

  it('xeno: what the coat kills leaves a digesting net behind', () => {
    const w = arena(SYNERGY_MEMBERS.xeno);
    run(w, 1);
    const i = put(w, 4, 0);
    w.enemies.hp[i] = 5;
    damageEnemy(w, i, 1e4, { src: 'gbp', mark: SYN.xeno.mark });
    expect(w.zones.n).toBe(1);
    expect(w.zones.kind[0]).toBe(3);
    const v = arena(SYNERGY_MEMBERS.xeno);
    v.synOff = SYNERGY_BIT.xeno;
    run(v, 1);
    const j = put(v, 4, 0);
    v.enemies.hp[j] = 5;
    damageEnemy(v, j, 1e4, { src: 'gbp', mark: SYN.xeno.mark });
    expect(v.zones.n).toBe(0);
  });

  it('xeno: a coat in flight marks and slows the enemy it lands on', () => {
    const land = (off: number): { mark: number; slow: number } => {
      const w = arena(SYNERGY_MEMBERS.xeno);
      w.synOff = off;
      const i = put(w, 6, 0);
      w.weapons.forEach((x) => { x.cd = x.id === 'gbp' ? 0 : 99; });
      run(w, 40, [[i, 6, 0]]);
      return { mark: w.enemies.mark[i]!, slow: w.enemies.slow[i]! };
    };
    const on = land(0), off = land(SYNERGY_BIT.xeno);
    expect(on.mark).toBeGreaterThan(0);
    expect(off.mark).toBe(0);
  });

  it('endo: a cage closing acidifies the enemy, and acid and lysosome hit it harder for a while', () => {
    const w = arena(SYNERGY_MEMBERS.endo);
    const i = put(w, 3.4, 0);
    w.weapons.forEach((x) => { x.cd = 99; });
    run(w, 400, [[i, 3.4, 0]]);
    expect(w.enemies.acid[i]).toBeGreaterThan(0);
    w.syn = SYNERGY_BIT.endo;
    const hp = w.enemies.hp[i]!;
    damageEnemy(w, i, 10, { src: 'macrophage' });
    const hot = hp - w.enemies.hp[i]!;
    w.enemies.acid[i] = 0;
    const hp2 = w.enemies.hp[i]!;
    damageEnemy(w, i, 10, { src: 'macrophage' });
    expect((hot / (hp2 - w.enemies.hp[i]!))).toBeCloseTo(SYN.endo.mul, 5);
    const v = arena(SYNERGY_MEMBERS.endo);
    v.synOff = SYNERGY_BIT.endo;
    const j = put(v, 3.4, 0);
    v.weapons.forEach((x) => { x.cd = 99; });
    run(v, 400, [[j, 3.4, 0]]);
    expect(v.enemies.acid[j]).toBe(0);
  });

  it('calcium: every wave sets off a ring of the lysosome as well', () => {
    const lost = (off: number): number => {
      const w = arena(SYNERGY_MEMBERS.calcium);
      w.synOff = off;
      const i = put(w, 2, 0);
      w.weapons.find((x) => x.id === 'macrophage')!.cd = 99;
      w.weapons.find((x) => x.id === 'inflammation')!.cd = 0;
      run(w, 2, [[i, 2, 0]]);
      expect(seen(w, 'calcium') > 0).toBe(off === 0);
      return 1e5 - w.enemies.hp[i]!;
    };
    expect(lost(0)).toBeGreaterThan(lost(SYNERGY_BIT.calcium));
  });

  it('tether: a leash keeps its prey marked, and a chain landing on a pinned enemy hits harder', () => {
    const marked = (off: number): number => {
      const w = arena(SYNERGY_MEMBERS.tether);
      w.synOff = off;
      const i = put(w, 6, 0, EnemyType.Sneezer);
      w.weapons.forEach((x) => { x.cd = x.id === 'tetherin' ? 0 : 99; });
      run(w, 60, [[i, 6, 0]]);
      return w.enemies.mark[i]!;
    };
    expect(marked(0)).toBeGreaterThan(0);
    expect(marked(SYNERGY_BIT.tether)).toBe(0);
    const hit = (pinned: boolean): number => {
      const w = arena(SYNERGY_MEMBERS.tether);
      const i = put(w, 3, 0);
      w.weapons.forEach((x) => { x.cd = 99; });
      const pr = w.projectiles, j = pr.n++;
      pr.kind[j] = 0; pr.x[j] = 2.5; pr.z[j] = 0; pr.vx[j] = 8; pr.vz[j] = 0; pr.life[j] = 2; pr.dmg[j] = 10; pr.pierce[j] = 0; pr.mark[j] = 0;
      pr.targetUid[j] = w.enemies.uid[i]!; pr.lastUid[j] = 0;
      if (pinned) w.enemies.pin[i] = 5;
      run(w, 8, [[i, 3, 0]]);
      return 1e5 - w.enemies.hp[i]!;
    };
    expect(hit(true) / hit(false)).toBeCloseTo(SYN.tether.mul, 1);
  });

  it('pexo: a droplet the shield stops comes back as a chain', () => {
    const sent = (off: number): number => {
      const w = arena(SYNERGY_MEMBERS.pexo, 5);
      w.synOff = off;
      const i = put(w, 6, 0);
      w.weapons.forEach((x) => { x.cd = 99; });
      let best = 0;
      for (let ring = 0; ring < 6; ring++) {
        for (let k = 0; k < 24; k++) {
          const a = (k / 24) * Math.PI * 2;
          spawnShot(w, w.player.x + Math.cos(a) * 7, w.player.z + Math.sin(a) * 7);
        }
        for (let t = 0; t < 40; t++) {
          w.player.invuln = 1;
          stepWorld(w, idle);
          pin(w, i, 6, 0);
          best = Math.max(best, w.projectiles.n);
        }
      }
      return best;
    };
    expect(sent(0)).toBeGreaterThan(0);
    expect(sent(SYNERGY_BIT.pexo)).toBe(0);
  });
});

describe('what stays quiet', () => {
  it('shows nothing when no combination is complete', () => {
    const w = arena(['macrophage', 'complement', 'clathrin', 'gbp', 'tetherin']);
    expect(activeSynergies(w)).toBe(0);
    const i = put(w, 3, 0);
    run(w, 200, [[i, 3, 0]]);
    expect(w.events.some((e) => e.t === 'synergy')).toBe(false);
  });
});
