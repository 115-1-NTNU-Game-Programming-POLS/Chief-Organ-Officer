import { describe, expect, it } from 'vitest';
import { hurtPlayer } from '../src/sim/combat.ts';
import { applyCard, drawCards } from '../src/sim/progression.ts';
import { spawnEnemy } from '../src/sim/enemies.ts';
import {
  chaperone, CHAPERONE_REFOLD, DUTY_IDS, DUTY_MOD_BIT, DUTY_MOD_MIN_LEVEL, DUTY_MODS, EnemyType, hasDutyMod, MAX_MODS_PER_DUTY, modCount, type DutyId, type DutyModId,
} from '../src/sim/data.ts';
import { chooseCard, createGame, stepWorld } from '../src/sim/index.ts';
import { buildSummary, describeCard } from '../src/ui/text.ts';
import type { World } from '../src/sim/world.ts';

const idle = { x: 0, z: 0 };

function armed(id: DutyId, mods: readonly DutyModId[], level: number): World {
  const w = createGame(31);
  chooseCard(w, 0);
  w.enemies.n = 0;
  w.weapons.length = 0;
  w.spawnAcc = -1e9;
  w.burstAcc = 1e9;
  w.player.hp = w.stats.maxHp = 1e6;
  w.player.dirX = 1; w.player.dirZ = 0;
  const d = { id, level, cd: 0, mods: 0, skin: 0 };
  for (const m of mods) d.mods |= DUTY_MOD_BIT[m];
  w.duties.push(d);
  return w;
}

function put(w: World, x: number, z: number): number {
  spawnEnemy(w, EnemyType.Collector, x, z);
  return w.enemies.n - 1;
}

function tick(w: World, n = 1): void {
  for (let k = 0; k < n; k++) { w.player.invuln = 1; stepWorld(w, idle); }
}

type Probe = Record<string, number>;

/** Fires one duty once against a fixed arrangement and reads what it did. */
function probe(id: DutyId, mods: readonly DutyModId[]): Probe {
  const w = armed(id, mods, 2);
  const d = w.duties[0]!;
  switch (id) {
    case 'summon': {
      put(w, 9, 0);
      tick(w);
      const pr = w.projectiles;
      return { count: pr.n, life: pr.life[0]!, dmg: pr.dmg[0]!, cd: d.cd };
    }
    case 'plug': {
      put(w, 9, 0);
      tick(w);
      const z = w.zones;
      const xs = Array.from({ length: z.n }, (_, i) => z.x[i]!);
      return { zones: z.n, radius: z.r[0]!, life: z.life[0]!, ahead: Math.max(...xs) - w.player.x, behind: w.player.x - Math.min(...xs), cd: d.cd };
    }
    case 'present': {
      const a = put(w, 10, 0), b = put(w, 18, 0);
      tick(w);
      return { near: w.enemies.mark[a]!, far: w.enemies.mark[b]!, cd: d.cd };
    }
    case 'fever': {
      const a = put(w, 8, 0), b = put(w, 15, 0);
      tick(w);
      return { near: w.enemies.slow[a]!, far: w.enemies.slow[b]!, cd: d.cd };
    }
    case 'cough': {
      const a = put(w, 4, 0), b = put(w, 8, 0);
      const hp0 = [w.enemies.hp[a]!, w.enemies.hp[b]!];
      tick(w);
      return { near: hp0[0]! - w.enemies.hp[a]!, far: hp0[1]! - w.enemies.hp[b]!, shove: w.enemies.vx[a]!, cd: d.cd };
    }
    case 'chaperone': {
      tick(w);
      const first = w.ward;
      w.duties[0]!.cd = 0;
      tick(w);
      const second = w.ward;
      w.player.hp = 100; w.player.invuln = 0;
      hurtPlayer(w, 40, 0);
      return { first, second, kept: w.player.hp, left: w.ward, cd: w.duties[0]!.cd };
    }
    case 'adrenaline': {
      put(w, 2, 0); put(w, -2, 0);
      tick(w);
      const two = w.timers.rush;
      const w3 = armed(id, mods, 2);
      put(w3, 2, 0); put(w3, -2, 0); put(w3, 0, 2);
      tick(w3);
      return { two, three: w3.timers.rush, cd: w3.duties[0]!.cd };
    }
  }
}

const base = Object.fromEntries(DUTY_IDS.map((id) => [id, probe(id, [])])) as Record<DutyId, Probe>;

/** What each mod must change, read against the same fight without it. */
const EXPECT: Record<DutyModId, (m: Probe, b: Probe) => boolean> = {
  'summon.swarm': (m, b) => m.count === b.count + 3,
  'summon.durable': (m, b) => m.life > b.life * 1.4,
  'summon.heavy': (m, b) => m.dmg > b.dmg * 1.4,
  'plug.twin': (m, b) => m.zones === 2 && b.zones === 1 && m.behind > 0 && b.behind <= 0,
  'plug.broad': (m, b) => m.radius > b.radius * 1.4,
  'plug.lasting': (m, b) => m.life > b.life * 1.5,
  'present.wide': (m, b) => m.far > 0 && b.far === 0,
  'present.long': (m, b) => m.near > b.near * 1.6,
  'present.rapid': (m, b) => m.cd < b.cd * 0.8,
  'fever.wide': (m, b) => m.far > 0 && b.far === 0,
  'fever.deep': (m, b) => m.near > b.near * 1.4,
  'fever.rapid': (m, b) => m.cd < b.cd * 0.8,
  'cough.wide': (m, b) => m.far > 0 && b.far === 0,
  'cough.heavy': (m, b) => m.near > b.near * 1.4,
  'cough.surge': (m, b) => m.shove > b.shove * 1.5 && m.near === b.near,
  'adrenaline.long': (m, b) => m.three > b.three * 1.4,
  'adrenaline.eager': (m, b) => m.two > 0 && b.two === 0 && m.three > 0,
  'adrenaline.rapid': (m, b) => m.cd < b.cd * 0.8,
  'chaperone.double': (m, b) => m.second === 2 && b.second === 1,
  'chaperone.refold': (m, b) => m.kept > b.kept + 1000,
  'chaperone.rapid': (m, b) => m.cd < b.cd * 0.8,
};

describe('duty mods', () => {
  it('has a distinct bit for every mod of a duty, at most three per duty, and an expectation for every mod', () => {
    for (const id of DUTY_IDS) {
      const own = DUTY_MODS.filter((m) => m.duty === id);
      expect(own.length).toBeGreaterThanOrEqual(2);
      expect(own.length).toBeLessThanOrEqual(3);
      expect(new Set(own.map((m) => DUTY_MOD_BIT[m.id])).size).toBe(own.length);
    }
    expect(Object.keys(EXPECT).sort()).toEqual(DUTY_MODS.map((m) => m.id).sort());
  });

  it('leaves the baseline fights doing something, so the comparisons mean anything', () => {
    expect(base.summon.count).toBeGreaterThan(0);
    expect(base.plug.zones).toBe(1);
    expect(base.present.near).toBeGreaterThan(0);
    expect(base.fever.near).toBeGreaterThan(0);
    expect(base.cough.near).toBeGreaterThan(0);
    expect(base.cough.shove).toBeGreaterThan(0);
    expect(base.adrenaline.two).toBe(0);
    expect(base.adrenaline.three).toBeGreaterThan(0);
    expect(base.chaperone.first).toBe(1);
    expect(base.chaperone.kept).toBe(100);
    expect(base.chaperone.left).toBe(0);
  });

  for (const def of DUTY_MODS) {
    it(`${def.id} changes the fight the way it says`, () => {
      const m = probe(def.duty, [def.id]);
      expect(EXPECT[def.id](m, base[def.duty])).toBe(true);
    });
  }

  it('applies a duty mod card, remembers its skin and shows the mod on the pause screen', () => {
    const w = armed('cough', [], 2);
    applyCard(w, { kind: 'dutymod', id: 'cough.heavy' });
    const d = w.duties[0]!;
    expect(hasDutyMod(d, 'cough.heavy')).toBe(true);
    expect(hasDutyMod(d, 'cough.wide')).toBe(false);
    expect(d.skin).toBe(DUTY_MODS.find((m) => m.id === 'cough.heavy')!.skin);
    expect(modCount(d)).toBe(1);
    const item = buildSummary(w).find((x) => x.kind === 'duty')!;
    expect(item.body).toContain('濃縮內容物');
    const card = describeCard({ kind: 'dutymod', id: 'cough.wide' }, w);
    expect(card.level).toBe(`改造 1 → 2 / ${MAX_MODS_PER_DUTY}`);
  });

  it('tints the duty pulse with the mod skin and leaves it alone without one', () => {
    const plain = armed('present', [], 2);
    put(plain, 6, 0);
    tick(plain);
    expect(plain.events.find((e) => e.t === 'pulse' && e.tone === 2)).toMatchObject({ skin: 0 });
    const skinned = armed('present', [], 2);
    applyCard(skinned, { kind: 'dutymod', id: 'present.wide' });
    put(skinned, 6, 0);
    tick(skinned);
    const expected = DUTY_MODS.find((m) => m.id === 'present.wide')!.skin;
    expect(skinned.events.find((e) => e.t === 'pulse' && e.tone === 2)).toMatchObject({ skin: expected });
  });

  it('offers a duty mod only for a carried duty at the minimum level, never one already taken, never past the cap', () => {
    const seen = new Set<string>();
    const low = armed('fever', [], DUTY_MOD_MIN_LEVEL - 1);
    for (let k = 0; k < 80; k++) for (const c of drawCards(low)) if (c.kind === 'dutymod') seen.add(c.id);
    expect(seen.size).toBe(0);

    const mid = armed('fever', ['fever.wide'], DUTY_MOD_MIN_LEVEL);
    for (let k = 0; k < 160; k++) for (const c of drawCards(mid)) if (c.kind === 'dutymod') seen.add(c.id);
    expect(seen.size).toBeGreaterThan(0);
    expect(seen.has('fever.wide')).toBe(false);
    for (const id of seen) expect(DUTY_MODS.find((m) => m.id === id)!.duty).toBe('fever');

    const full = armed('fever', ['fever.wide', 'fever.deep'], 3);
    expect(modCount(full.duties[0]!)).toBe(MAX_MODS_PER_DUTY);
    for (let k = 0; k < 80; k++) for (const c of drawCards(full)) expect(c.kind).not.toBe('dutymod');
  });

  it('never offers a mod for a duty the walker does not carry', () => {
    const w = armed('fever', [], 3);
    for (let k = 0; k < 200; k++) {
      for (const c of drawCards(w)) if (c.kind === 'dutymod') expect(DUTY_MODS.find((m) => m.id === c.id)!.duty).toBe('fever');
    }
  });
});

describe('the chaperone ward', () => {
  const warded = (mods: readonly DutyModId[] = []): World => {
    const w = armed('chaperone', mods, 1);
    tick(w);
    return w;
  };

  it('holds off one whole hit, blames nothing for it, and does not stack the grace period', () => {
    const w = warded();
    expect(w.ward).toBe(1);
    w.player.hp = 100; w.player.invuln = 0;
    hurtPlayer(w, 40, 1);
    expect(w.player.hp).toBe(100);
    expect(w.ward).toBe(0);
    expect(w.hurtBy[1]).toBe(0);
    expect(w.player.invuln).toBeGreaterThan(0);
    w.player.invuln = 0;
    hurtPlayer(w, 40, 1);
    expect(w.player.hp).toBeLessThan(100);
    expect(w.hurtBy[1]).toBeGreaterThan(0);
  });

  it('starts counting the cooldown only after the ward breaks', () => {
    const w = warded();
    for (let k = 0; k < 60 * 60; k++) tick(w);
    expect(w.ward).toBe(1);
    w.player.invuln = 0;
    hurtPlayer(w, 10, 0);
    expect(w.ward).toBe(0);
    const cd = chaperone(1).cd;
    for (let k = 0; k < Math.floor((cd - 1) * 60); k++) tick(w);
    expect(w.ward).toBe(0);
    for (let k = 0; k < 3 * 60; k++) tick(w);
    expect(w.ward).toBe(1);
  });

  it('holds two wards with the double mod and spends them one hit at a time', () => {
    const w = warded(['chaperone.double']);
    for (let k = 0; k < 60 * 30; k++) tick(w);
    expect(w.ward).toBe(2);
    w.player.hp = 100;
    for (let n = 0; n < 2; n++) { w.player.invuln = 0; hurtPlayer(w, 10, 0); }
    expect(w.player.hp).toBe(100);
    expect(w.ward).toBe(0);
  });

  it('refolds a share of max ATP when a ward breaks, never above the cap', () => {
    const w = warded(['chaperone.refold']);
    w.player.hp = 100; w.player.invuln = 0;
    hurtPlayer(w, 10, 0);
    expect(w.player.hp).toBeCloseTo(100 + w.stats.maxHp * CHAPERONE_REFOLD, 3);
    const full = warded(['chaperone.refold']);
    full.player.invuln = 0;
    hurtPlayer(full, 10, 0);
    expect(full.player.hp).toBe(full.stats.maxHp);
  });
});
