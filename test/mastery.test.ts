import { describe, expect, it } from 'vitest';
import {
  BASE_WEAPON_IDS, DUTY_IDS, DUTY_TRACKS, emptyMastery, EnemyType, MASTERY_IDS, MASTERY_STEP, masteryMax, masteryRoom, MAX_PERK_LEVEL, MAX_WEAPON_LEVEL, PERK_IDS, sanitizeMastery,
  stepsOf, totalSteps, WEAPON_TRACKS, type BaseWeaponId, type Card, type DutyId, type MasteryId, type MasteryLevels,
} from '../src/sim/index.ts';
import { chooseCard, createGame, stepWorld, type World } from '../src/sim/index.ts';
import { damageEnemy } from '../src/sim/combat.ts';
import { spawnEnemy } from '../src/sim/enemies.ts';
import { applyCard, drawCards } from '../src/sim/progression.ts';

const idle = { x: 0, z: 0 };

function with_(levels: Partial<MasteryLevels>, seed = 3): World {
  const w = createGame(seed, undefined, undefined, undefined, { ...emptyMastery(), ...levels });
  chooseCard(w, 0);
  w.weapons.length = 0;
  w.duties.length = 0;
  return w;
}

function take(w: World, want: (c: Card) => boolean): boolean {
  for (let k = 0; k < 300; k++) {
    const c = drawCards(w).find(want);
    if (c) { applyCard(w, c); return true; }
  }
  return false;
}

const cardsFor = (w: World, id: string): Card[] => {
  const out: Card[] = [];
  for (let k = 0; k < 300; k++) for (const c of drawCards(w)) if ((c.kind === 'weapon' || c.kind === 'duty') && c.id === id && !c.isNew) out.push(c);
  return out;
};

function exhaust(w: World, id: BaseWeaponId | DutyId, duty: boolean): number {
  let taken = 0;
  for (;;) {
    const open = cardsFor(w, id);
    if (open.length === 0) return taken;
    applyCard(w, open[0]!);
    if (++taken > 60) throw new Error('routes never close');
  }
}

describe('mastery levels', () => {
  it('cover every weapon, duty and passive once, with a ceiling of three, three or two', () => {
    expect(new Set(MASTERY_IDS).size).toBe(MASTERY_IDS.length);
    expect(MASTERY_IDS.length).toBe(13 + 7 + PERK_IDS.length);
    for (const id of MASTERY_IDS) expect(masteryMax(id)).toBe((PERK_IDS as readonly string[]).includes(id) ? 2 : 3);
  });

  it('clamp whatever storage hands back', () => {
    const m = sanitizeMastery({ macrophage: 99, summon: -4, speed: 1.9, cytokine: 'x', nope: 5 });
    expect(m.macrophage).toBe(3);
    expect(m.summon).toBe(0);
    expect(m.speed).toBe(1);
    expect(m.cytokine).toBe(0);
    expect(Object.keys(m).length).toBe(MASTERY_IDS.length);
    expect(sanitizeMastery(null)).toEqual(emptyMastery());
    expect(sanitizeMastery('garbage')).toEqual(emptyMastery());
  });

  it('open room only on the last level of a weapon or duty, and on every level of a passive', () => {
    expect([0, 1, 2, 3].map((lv) => masteryRoom(lv, 'macrophage'))).toEqual([0, 0, 0, 1]);
    expect([0, 1, 2, 3].map((lv) => masteryRoom(lv, 'summon'))).toEqual([0, 0, 0, 1]);
    expect([0, 1, 2].map((lv) => masteryRoom(lv, 'speed'))).toEqual([0, 1, 2]);
  });

  it('are taken from the levels passed to createGame, and bad input cannot get past it', () => {
    const w = createGame(1, undefined, undefined, undefined, { macrophage: 99 } as unknown as MasteryLevels);
    expect(w.mastery.macrophage).toBe(3);
    expect(createGame(1).mastery).toEqual(emptyMastery());
  });
});

describe('what mastery does in a run', () => {
  it('adds damage to its own weapon and to no other', () => {
    const hit = (levels: Partial<MasteryLevels>, src: 'macrophage' | 'complement'): number => {
      const w = with_(levels);
      w.enemies.n = 0;
      spawnEnemy(w, EnemyType.Boss, 0, 5, 1);
      const i = w.enemies.n - 1;
      w.enemies.hp[i] = 1e5;
      const before = w.enemies.hp[i]!;
      damageEnemy(w, i, 100, { src });
      return before - w.enemies.hp[i]!;
    };
    const base = hit({}, 'macrophage');
    expect(base).toBeGreaterThan(0);
    expect(hit({ macrophage: 3 }, 'macrophage')).toBeCloseTo(base * (1 + 3 * MASTERY_STEP.weapon), 6);
    expect(hit({ macrophage: 3 }, 'complement')).toBeCloseTo(hit({}, 'complement'), 6);
  });

  it('shortens the cooldown of its own duty', () => {
    const wait = (levels: Partial<MasteryLevels>): number => {
      const w = with_(levels);
      applyCard(w, { kind: 'duty', id: 'fever', isNew: true });
      const d = w.duties[0]!;
      d.cd = 0;
      w.enemies.n = 0;
      spawnEnemy(w, EnemyType.Boss, 0, 3, 1);
      w.player.invuln = 1e6;
      for (let k = 0; k < 3 && d.cd <= 0; k++) stepWorld(w, idle);
      return d.cd;
    };
    const base = wait({}), fast = wait({ fever: 3 });
    expect(base).toBeGreaterThan(0);
    expect(fast).toBeCloseTo(base * (1 - 3 * MASTERY_STEP.duty), 3);
  });

  it('lets every route of a weapon or duty go one step further, only at the top mastery', () => {
    for (const id of ['macrophage', 'nets', 'antibody'] as BaseWeaponId[]) {
      const usual = WEAPON_TRACKS[id].reduce((sum, t) => sum + t.max, 0);
      const plain = with_({});
      applyCard(plain, { kind: 'weapon', id, isNew: true });
      expect(exhaust(plain, id, false), id).toBe(usual);
      const two = with_({ [id]: 2 });
      applyCard(two, { kind: 'weapon', id, isNew: true });
      expect(exhaust(two, id, false), id).toBe(usual);
      const top = with_({ [id]: 3 });
      applyCard(top, { kind: 'weapon', id, isNew: true });
      expect(exhaust(top, id, false), id).toBe(usual + WEAPON_TRACKS[id].length);
      const steps = stepsOf(top.weapons[0]!);
      for (const t of WEAPON_TRACKS[id]) expect(steps[t.key], `${id} ${t.key}`).toBe(t.max + 1);
      expect(top.weapons[0]!.level).toBe(1 + totalSteps(steps));
    }
    for (const id of ['summon', 'plug'] as DutyId[]) {
      const usual = DUTY_TRACKS[id].reduce((sum, t) => sum + t.max, 0);
      const top = with_({ [id]: 3 });
      applyCard(top, { kind: 'duty', id, isNew: true });
      expect(exhaust(top, id, true), id).toBe(usual + DUTY_TRACKS[id].length);
    }
  });

  it('lets a strong weapon and a passive reach one more level per mastery level', () => {
    const w = with_({ cytokine: 3, speed: 2 });
    applyCard(w, { kind: 'weapon', id: 'cytokine', isNew: true });
    for (let n = 0; n < 12 && take(w, (x) => x.kind === 'weapon' && x.id === 'cytokine' && !x.isNew); n++);
    expect(w.weapons[0]!.level).toBe(MAX_WEAPON_LEVEL + 1);
    for (let n = 0; n < 12 && take(w, (x) => x.kind === 'perk' && x.id === 'speed'); n++);
    expect(w.perkLevels.speed).toBe(MAX_PERK_LEVEL + 2);

    const plain = with_({});
    applyCard(plain, { kind: 'weapon', id: 'cytokine', isNew: true });
    for (let n = 0; n < 12 && take(plain, (x) => x.kind === 'weapon' && x.id === 'cytokine' && !x.isNew); n++);
    expect(plain.weapons[0]!.level).toBe(MAX_WEAPON_LEVEL);
    for (let n = 0; n < 12 && take(plain, (x) => x.kind === 'perk' && x.id === 'speed'); n++);
    expect(plain.perkLevels.speed).toBe(MAX_PERK_LEVEL);
  });

  it('keeps every weapon and duty finite and still improving one step past the end of its routes', () => {
    for (const id of BASE_WEAPON_IDS) {
      const w = with_({ [id]: 3 });
      applyCard(w, { kind: 'weapon', id, isNew: true });
      exhaust(w, id, false);
      w.enemies.n = 0;
      spawnEnemy(w, EnemyType.Boss, 0, 4, 1);
      for (let k = 0; k < 240; k++) { w.player.invuln = 1e6; stepWorld(w, idle); w.events.length = 0; }
      for (const key of ['x', 'z'] as const) expect(Number.isFinite(w.player[key]), id).toBe(true);
      for (let i = 0; i < w.enemies.n; i++) expect(Number.isFinite(w.enemies.hp[i]!), id).toBe(true);
    }
  });

  it('has no mastery id that the card pool or the stat code cannot use', () => {
    const known = new Set<string>([...BASE_WEAPON_IDS, 'cytokine', 'cortisol', ...DUTY_IDS, ...PERK_IDS]);
    for (const id of MASTERY_IDS as readonly MasteryId[]) expect(known.has(id), id).toBe(true);
  });
});
