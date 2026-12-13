import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findViolations } from '../tools/check-boundaries.ts';
import { BUDGET, overBudget } from '../tools/check-budget.ts';
import { SPECTACLE_FIRST_AT } from '../src/sim/spectacle.ts';
import { DT, PLAYER_SPEED } from '../src/sim/config.ts';
import { pickTerrain, TERRAIN_KINDS, updateTerrain } from '../src/sim/terrain.ts';
import { buildSummary, investigate } from '../src/ui/text.ts';
import { runBot } from '../tools/sim/bot.ts';
import {
  BILE_LIFE, BILE_TICK, CELL_RADIUS, LOAN_REFUND, LOAN_SIZES, MT_BOOST, MT_INNER, BILE_WARNING, BLAST_WARNING, DECLINE_HEAL, FLOW_SPEED, GAS_FIRST_AT, GAS_WARNING, TERRAIN_FIRST_AT, TERRAIN_GAP_MAX, TERRAIN_GAP_MIN, TERRAIN_GAP_FLOOR, TERRAIN_MAX_FREQUENCY_AT, MAX_REFORMS, BOSS_EVERY, BOSS_FIRST_AT, COLONY_CELLS, COLONY_FIRST_AT, ENEMY_SOFT_CAP, MAX_ENEMIES, REST_FIRST_AT, REST_STAND, SNEEZER_FIRST_AT, SPAWN_RING_MAX, SPAWN_RING_MIN, UPGRADES_PER_DECISION,
} from '../src/sim/config.ts';
import { damageEnemy, hurtPlayer } from '../src/sim/combat.ts';
import { backlashCount, hpMax, openLoan, repayLoan, updateLoan } from '../src/sim/loan.ts';
import { bossAttackWait, bossHpFactor, bossVolleySize, updateBoss, updateBossLaser } from '../src/sim/boss.ts';
import { CAUSE, CAUSE_COUNT, CHARACTER_DEFS, CLEAR_RADIUS, CHARACTER_IDS, cytokine, DECISION_DEF, fever, LOAN_EFFECT, LOAN_EXTEND, DUTY_IDS, DUTY_TRACKS, DECISIONS, EnemyType, MARK_WEAPONS, type DecisionId } from '../src/sim/data.ts';
import { spawnEnemy, updateSpawner } from '../src/sim/enemies.ts';
import { addXp, applyCard, drawCards, drawDecisions, updateAdaptation, xpNeeded } from '../src/sim/progression.ts';
import { createGrid, queryGrid, rebuildGrid } from '../src/sim/spatial.ts';
import { ADAPT, COUNTER } from '../src/sim/data.ts';
import {
  chooseCard, createGame, createWorld, crystalsFor, discScale, ENEMY_DEFS, emptyMeta, META_DEFS, META_IDS, META_LINES, META_STEP, metaCost, onTrack, LANES, laneAt, laneHeading, lanePoint, rerollChoices, sanitizeMeta, stepWorld,
} from '../src/sim/index.ts';

function started(seed: number) {
  const w = createGame(seed);
  chooseCard(w, 0);
  return w;
}

describe('determinism', () => {
  it('replays the same seed to the same result', () => {
    const a = runBot(11, 90);
    const b = runBot(11, 90);
    expect(a).toEqual(b);
    expect(a.kills).toBeGreaterThan(0);
  }, 30000);

  it('differs between seeds', () => {
    expect(runBot(11, 90)).not.toEqual(runBot(12, 90));
  }, 30000);
});

describe('spatial grid', () => {
  it('matches a brute-force radius query', () => {
    const n = 400;
    const xs = new Float32Array(n), zs = new Float32Array(n);
    let s = 12345;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 100 - 50;
    for (let i = 0; i < n; i++) { xs[i] = rnd(); zs[i] = rnd(); }
    const grid = createGrid(n);
    rebuildGrid(grid, xs, zs, n);
    const out = new Int32Array(n);
    for (const [x, z, r] of [[0, 0, 5], [20, -30, 9], [-45, 45, 12]] as const) {
      const got = [...out.subarray(0, queryGrid(grid, xs, zs, x, z, r, out))].sort((p, q) => p - q);
      const want: number[] = [];
      for (let i = 0; i < n; i++) if ((xs[i]! - x) ** 2 + (zs[i]! - z) ** 2 <= r * r) want.push(i);
      expect(got).toEqual(want);
    }
  });
});

describe('combat rules', () => {
  it('makes the virus immune until it is marked', () => {
    const w = createWorld(1);
    spawnEnemy(w, EnemyType.Virus, 5, 0);
    const hp0 = w.enemies.hp[0]!;
    damageEnemy(w, 0, 50, {});
    expect(w.enemies.hp[0]).toBe(hp0);
    damageEnemy(w, 0, 1, { mark: 3 });
    expect(w.enemies.hp[0]).toBeLessThan(hp0);
    damageEnemy(w, 0, 500, {});
    expect(w.enemies.alive[0]).toBe(0);
  });

  it('lets area damage stop opportunist bacteria from reforming', () => {
    const w = createWorld(1);
    spawnEnemy(w, EnemyType.Opportunist, 5, 0);
    spawnEnemy(w, EnemyType.Opportunist, -5, 0);
    damageEnemy(w, 0, 999, {});
    damageEnemy(w, 1, 999, { area: true });
    expect(w.reforms.n).toBe(1);
  });
});

describe('progression', () => {
  it('opens a three-card choice on level up and resumes after picking', () => {
    const w = started(3);
    addXp(w, xpNeeded(1) + 1, true);
    expect(w.status).toBe('choosing');
    expect(w.choices).toHaveLength(3);
    expect(chooseCard(w, 0)).toBe(true);
    expect(w.status).toBe('running');
  });

  it('freezes the world while a choice is pending', () => {
    const w = started(3);
    addXp(w, xpNeeded(1) + 1, true);
    const tick = w.tick;
    stepWorld(w, { x: 1, z: 0 });
    expect(w.tick).toBe(tick);
  });

  it('guarantees a mark weapon by the second draw when none is owned', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const w = createWorld(seed);
      drawCards(w);
      const second = drawCards(w);
      expect(second.some((c) => c.kind === 'weapon' && MARK_WEAPONS.includes(c.id))).toBe(true);
    }
  });
});

describe('opening choice', () => {
  it('offers three distinct weapons, at least one of which marks enemies', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const w = createGame(seed);
      expect(w.status).toBe('choosing');
      expect(w.choiceKind).toBe('opening');
      const ids = w.choices.map((c) => (c.kind === 'weapon' ? c.id : 'x'));
      expect(new Set(ids).size).toBe(3);
      expect(ids.some((id) => (MARK_WEAPONS as readonly string[]).includes(id))).toBe(true);
    }
  });

  it('starts the run with exactly the chosen weapon', () => {
    const w = createGame(4);
    const first = w.choices[1]!;
    chooseCard(w, 1);
    expect(w.status).toBe('running');
    expect(w.weapons).toHaveLength(1);
    expect(first.kind === 'weapon' && w.weapons[0]!.id === first.id).toBe(true);
  });
});

describe('counters and adaptation', () => {
  it('applies the counter multiplier for a matching weapon', () => {
    const w = createWorld(1);
    spawnEnemy(w, EnemyType.Salesman, 5, 0);
    spawnEnemy(w, EnemyType.Salesman, -5, 0);
    const hp0 = w.enemies.hp[0]!;
    damageEnemy(w, 0, 1, { src: 'peroxisome' });
    damageEnemy(w, 1, 1, { src: 'nets' });
    const matched = hp0 - w.enemies.hp[0]!;
    const plain = hp0 - w.enemies.hp[1]!;
    expect(matched / plain).toBeCloseTo(COUNTER[EnemyType.Salesman]!.peroxisome!, 5);
  });

  it('leaves a balanced weapon mix with no resistance', () => {
    const w = createWorld(1);
    for (const id of Object.keys(w.recent) as Array<keyof typeof w.recent>) w.recent[id] = 100;
    updateAdaptation(w);
    for (const v of Object.values(w.adapt)) expect(v).toBe(0);
  });

  it('builds resistance to a weapon that supplies nearly all damage, capped at maxCut', () => {
    const w = createWorld(1);
    w.recent.macrophage = 1000;
    updateAdaptation(w);
    expect(w.adapt.macrophage).toBeGreaterThan(ADAPT.maxCut * 0.95);
    expect(w.adapt.macrophage).toBeLessThanOrEqual(ADAPT.maxCut);
    expect(w.adapt.nets).toBe(0);
  });

  it('applies that resistance to the damage dealt', () => {
    const w = createWorld(1);
    spawnEnemy(w, EnemyType.Collector, 5, 0);
    spawnEnemy(w, EnemyType.Collector, -5, 0);
    w.adapt.nets = 0;
    w.adapt.antibody = 0.4;
    const hp0 = w.enemies.hp[0]!;
    damageEnemy(w, 0, 1, { src: 'antibody' });
    damageEnemy(w, 1, 1, { src: 'inflammation' });
    expect((hp0 - w.enemies.hp[0]!) / (hp0 - w.enemies.hp[1]!)).toBeCloseTo(0.6, 5);
  });
});

describe('limits', () => {
  it('never exceeds the enemy pool', () => {
    const r = runBot(5, 400);
    expect(r.maxEnemies).toBeLessThanOrEqual(MAX_ENEMIES);
  });
});

describe('spawner at the cap', () => {
  it('keeps feeding the ring by recycling far enemies instead of going quiet', () => {
    const w = createWorld(2);
    for (let i = 0; i < ENEMY_SOFT_CAP; i++) spawnEnemy(w, EnemyType.Salesman, 40 + (i % 10) * 0.1, 0);
    expect(w.enemies.n).toBe(ENEMY_SOFT_CAP);
    updateSpawner(w, 3);
    expect(w.enemies.n).toBe(ENEMY_SOFT_CAP);
    let onRing = 0;
    for (let i = 0; i < w.enemies.n; i++) {
      const d = Math.hypot(w.enemies.x[i]! - w.player.x, w.enemies.z[i]! - w.player.z);
      if (d >= SPAWN_RING_MIN - 0.01 && d <= SPAWN_RING_MAX + 0.01) onRing++;
    }
    expect(onRing).toBeGreaterThan(0);
  });
});

describe('boundary checker', () => {
  it('flags forbidden imports and nondeterminism (positive control)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'coo-sim-'));
    writeFileSync(join(dir, 'bad.ts'), "import * as THREE from 'three';\nexport const r = Math.random();\n");
    const found = findViolations(dir);
    expect(found.length).toBeGreaterThanOrEqual(2);
  });

  it('accepts the real simulation', () => {
    expect(findViolations(join(import.meta.dirname, '..', 'src', 'sim'))).toEqual([]);
  });
});

function running(seed: number) {
  const w = started(seed);
  w.enemies.n = 0;
  return w;
}

const idle = { x: 0, z: 0 };
const collectors = (w: ReturnType<typeof running>) => {
  let n = 0;
  for (let i = 0; i < w.enemies.n; i++) if (w.enemies.alive[i] && w.enemies.type[i] === EnemyType.Collector) n++;
  return n;
};

describe('life decisions', () => {
  it('replaces every fifth upgrade with a decision that can be declined', () => {
    const w = started(3);
    const kinds: string[] = [];
    for (let k = 0; k < UPGRADES_PER_DECISION * 2; k++) {
      addXp(w, xpNeeded(w.level) + 1, true);
      expect(w.status).toBe('choosing');
      kinds.push(w.choiceKind);
      if (w.choiceKind === 'decision') {
        expect(w.choices.at(-1)).toEqual({ kind: 'decline' });
        expect(w.choices.filter((c) => c.kind === 'decision').length).toBeGreaterThan(0);
      }
      chooseCard(w, w.choices.length - 1);
      while (w.status === 'choosing' && w.choiceKind === 'advance') chooseCard(w, 0);
    }
    expect(kinds.filter((k) => k === 'decision')).toHaveLength(2);
    expect(kinds[UPGRADES_PER_DECISION - 1]).toBe('decision');
    expect(kinds[UPGRADES_PER_DECISION * 2 - 1]).toBe('decision');
  });

  it('always offers one decision that borrows nothing, and unlocks higher tiers gradually', () => {
    const tierSeen: number[][] = [[], [], []];
    for (let seed = 1; seed <= 200; seed++) {
      const w = started(seed);
      if (seed % 2 === 0) openLoan(w, 'coffee');
      for (let n = 1; n <= 3; n++) {
        const cards = drawDecisions(w);
        const picks = cards.filter((c) => c.kind === 'decision');
        expect(picks.some((c) => DECISION_DEF[c.id].loan === undefined)).toBe(true);
        for (const c of picks) tierSeen[n - 1]!.push(DECISION_DEF[c.id].tier);
        expect(new Set(picks.map((c) => c.id)).size).toBe(picks.length);
      }
    }
    expect(Math.max(...tierSeen[0]!)).toBe(0);
    expect(Math.max(...tierSeen[1]!)).toBe(1);
    expect(Math.max(...tierSeen[2]!)).toBe(2);
  });

  it('never offers a way to end a loan when there is none, or a second loan while one is open, or a strong weapon already owned', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const w = started(seed);
      w.lifeChoices = 2;
      const ids = drawDecisions(w).flatMap((c) => (c.kind === 'decision' ? [c.id] : []));
      for (const id of ids) expect(['walk', 'friend', 'rollover']).not.toContain(id);
      openLoan(w, 'coffee');
      w.lifeChoices = 2;
      const during = drawDecisions(w).flatMap((c) => (c.kind === 'decision' ? [c.id] : []));
      for (const id of during) expect(DECISION_DEF[id].loan).toBeUndefined();
    }
    const w = started(1);
    applyCard(w, { kind: 'decision', id: 'cytokine' });
    repayLoan(w);
    w.lifeChoices = 2;
    for (let k = 0; k < 40; k++) {
      const ids = drawDecisions(w).flatMap((c) => (c.kind === 'decision' ? [c.id] : []));
      expect(ids).not.toContain('cytokine');
    }
  });

  it('keeps every decision defined with text-ready data', () => {
    const ids: DecisionId[] = DECISIONS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('loans', () => {
  it('holds a share of the pool out of reach, takes it from the current ATP, and lets nothing refill it', () => {
    for (const [id, size] of [['coffee', 0], ['pushthrough', 1], ['triple', 2]] as const) {
      const w = running(5);
      const max = w.stats.maxHp;
      applyCard(w, { kind: 'decision', id });
      const held = Math.round(max * LOAN_SIZES[size].held);
      expect(w.loan!.held).toBe(held);
      expect(w.player.hp).toBe(max - held);
      expect(hpMax(w)).toBe(max - held);
      applyCard(w, { kind: 'decision', id: 'electrolyte' });
      expect(w.player.hp).toBe(max - held);
      w.stats.regen = 50;
      for (let k = 0; k < 120; k++) { w.player.invuln = 1; stepWorld(w, idle); w.enemies.n = 0; }
      expect(w.player.hp).toBeLessThanOrEqual(max - held);
    }
  });

  it('cannot kill the walker by being taken, even when it is nearly out of ATP', () => {
    const w = running(5);
    w.player.hp = 3;
    applyCard(w, { kind: 'decision', id: 'triple' });
    // The first periodic effect fires at once and pays back its share, on top of the single point the floor leaves.
    expect(w.player.hp).toBeCloseTo(1 + w.stats.maxHp * LOAN_SIZES[2].pulse, 5);
    expect(w.status).toBe('running');
  });

  it('pays back a share of maximum ATP with every periodic effect, never past what the loan leaves open', () => {
    const w = running(5);
    w.stats.maxHp = 100; w.player.hp = 100;
    applyCard(w, { kind: 'decision', id: 'coffee' });
    const after = w.player.hp;
    expect(after).toBeCloseTo(Math.min(hpMax(w), 100 - w.loan!.held + 100 * LOAN_SIZES[0].pulse), 5);
    w.player.hp = 40;
    const every = w.loan!.every;
    for (let k = 0; k < Math.round(every * 60) + 2; k++) { w.player.invuln = 1; w.weapons.length = 0; w.enemies.n = 0; stepWorld(w, idle); }
    expect(w.player.hp).toBeCloseTo(40 + 100 * LOAN_SIZES[0].pulse, 3);
    w.player.hp = hpMax(w);
    for (let k = 0; k < Math.round(every * 60) + 2; k++) { w.player.invuln = 1; w.enemies.n = 0; stepWorld(w, idle); }
    expect(w.player.hp).toBeLessThanOrEqual(hpMax(w));
  });

  it('multiplies the damage taken by the size of the loan, and a hit that reaches zero is the end', () => {
    const base = running(5);
    base.player.hp = 50; base.stats.maxHp = 100;
    hurtPlayer(base, 10, 0);
    const w = running(5);
    w.stats.maxHp = 100; w.player.hp = 100;
    applyCard(w, { kind: 'decision', id: 'pushthrough' });
    const hp0 = w.player.hp;
    hurtPlayer(w, 10, 0);
    expect(hp0 - w.player.hp).toBeCloseTo(10 * LOAN_SIZES[1].amp, 5);
    w.player.invuln = 0;
    hurtPlayer(w, 1e6, 0);
    expect(w.status).toBe('dead');
  });

  it('fires the card effect at once and then on its own clock, while the loan lasts', () => {
    const w = running(5);
    w.timers.cloak = 0;
    applyCard(w, { kind: 'decision', id: 'coffee' });
    expect(w.timers.cloak).toBeCloseTo(LOAN_EFFECT.coffee, 5);
    w.timers.cloak = 0;
    let fired = 0, last = 0;
    const every = DECISION_DEF.coffee.every!;
    for (let k = 0; k < (every * 3 + 1) * 60; k++) {
      w.player.invuln = 1; stepWorld(w, idle); w.enemies.n = 0;
      if (w.timers.cloak > last) fired++;
      last = w.timers.cloak;
    }
    expect(fired).toBe(3);
  });

  it('returns most of what it held when it falls due, and calls in the aggregates', () => {
    const w = running(5);
    applyCard(w, { kind: 'decision', id: 'pushthrough' });
    w.weapons.length = 0;
    const l = w.loan!;
    const held = l.held, size = l.size;
    const secs = LOAN_SIZES[size].secs;
    const hpBefore = w.player.hp;
    let wave = 0;
    while (w.loan && w.time < secs + 5) {
      w.player.invuln = 1;
      stepWorld(w, idle);
      for (const e of w.events) if (e.t === 'backlash') wave = e.n;
      w.events.length = 0;
      for (let i = 0; i < w.enemies.n; i++) if (w.enemies.type[i] !== EnemyType.Collector) w.enemies.alive[i] = 0;
    }
    expect(w.loan).toBeNull();
    expect(w.player.hp).toBeCloseTo(hpBefore + held * LOAN_REFUND, 3);
    expect(wave).toBe(LOAN_SIZES[size].wave);
    expect(collectors(w)).toBeGreaterThan(0);
  });

  it('returns all of it and sends nothing when it is paid early', () => {
    for (const id of ['walk', 'friend'] as const) {
      const w = running(5);
      applyCard(w, { kind: 'decision', id: 'pushthrough' });
      const held = w.loan!.held;
      const hp = w.player.hp;
      w.events.length = 0;
      const before = collectors(w);
      applyCard(w, { kind: 'decision', id });
      expect(w.loan).toBeNull();
      expect(w.player.hp).toBeGreaterThanOrEqual(hp + held);
      expect(collectors(w)).toBe(before);
      expect(w.events.some((e) => e.t === 'backlash')).toBe(false);
      for (let k = 0; k < 120 * 60; k++) { w.player.invuln = 1; stepWorld(w, idle); w.enemies.n = 0; }
      expect(collectors(w)).toBe(0);
    }
  });

  it('can be rolled over once, which adds time and keeps the effect coming', () => {
    const w = running(5);
    applyCard(w, { kind: 'decision', id: 'coffee' });
    const left = w.loan!.left;
    applyCard(w, { kind: 'decision', id: 'rollover' });
    expect(w.loan!.left).toBeCloseTo(left + LOAN_EXTEND, 5);
    const ids = (): string[] => { w.lifeChoices = 2; return drawDecisions(w).flatMap((c) => (c.kind === 'decision' ? [c.id] : [])); };
    let offered = false;
    for (let k = 0; k < 60; k++) if (ids().includes('rollover')) offered = true;
    expect(offered).toBe(false);
  });

  it('offers a roll-over only while a loan is open and not yet extended', () => {
    let seenOpen = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const none = started(seed);
      none.lifeChoices = 2;
      expect(drawDecisions(none).some((c) => c.kind === 'decision' && c.id === 'rollover')).toBe(false);
      const open = started(seed);
      openLoan(open, 'coffee');
      open.lifeChoices = 2;
      if (drawDecisions(open).some((c) => c.kind === 'decision' && c.id === 'rollover')) seenOpen++;
    }
    expect(seenOpen).toBeGreaterThan(0);
  });

  it('counts the aggregates down with the advancement that shrinks them', () => {
    const w = running(5);
    applyCard(w, { kind: 'decision', id: 'pushthrough' });
    expect(backlashCount(w)).toBe(LOAN_SIZES[1].wave);
    w.adv.backlash = 0.25;
    expect(backlashCount(w)).toBe(Math.round(LOAN_SIZES[1].wave * 0.75));
    repayLoan(w);
    expect(backlashCount(w)).toBe(0);
  });

  it('updates cleanly with no loan', () => {
    const w = running(5);
    updateLoan(w, 1);
    expect(w.loan).toBeNull();
  });
});

describe('rest point', () => {
  it('appears only while a loan is open and pays it back in full after standing still', () => {
    const none = running(2);
    while (none.time < REST_FIRST_AT + 1) { none.player.invuln = 1; stepWorld(none, idle); none.enemies.n = 0; }
    expect(none.rest.active).toBe(false);

    const w = running(2);
    applyCard(w, { kind: 'decision', id: 'pushthrough' });
    w.loan!.left = 1e6;
    const held = w.loan!.held;
    while (!w.rest.active && w.time < REST_FIRST_AT + 2) { w.player.invuln = 1; stepWorld(w, idle); w.enemies.n = 0; }
    expect(w.rest.active).toBe(true);
    w.player.x = w.rest.x; w.player.z = w.rest.z;
    const hp = w.player.hp;
    for (let k = 0; k < (REST_STAND + 0.5) * 60; k++) { w.player.invuln = 1; stepWorld(w, idle); w.enemies.n = 0; }
    expect(w.loan).toBeNull();
    expect(w.player.hp).toBeGreaterThanOrEqual(Math.min(w.stats.maxHp, hp + held) - 1e-6);
  });
});

describe('cytokine storm', () => {
  it('hits everything in range, halves the damage on an unmarked virus, then slows and drains the captain', () => {
    const w = running(4);
    w.weapons.length = 0;
    applyCard(w, { kind: 'decision', id: 'cytokine' });
    spawnEnemy(w, EnemyType.Salesman, 9, 0);
    spawnEnemy(w, EnemyType.Virus, -9, 0);
    spawnEnemy(w, EnemyType.Salesman, 40, 0);
    w.enemies.hp[0] = w.enemies.hp[1] = w.enemies.hp[2] = 1000;
    const hp = Array.from(w.enemies.hp.slice(0, 3));
    for (let k = 0; k < 40; k++) { w.player.invuln = 1; stepWorld(w, idle); w.events.length = 0; }
    expect(w.enemies.hp[0]!).toBeLessThan(hp[0]!);
    expect(w.enemies.hp[1]!).toBeLessThan(hp[1]!);
    expect(w.enemies.hp[2]!).toBe(hp[2]!);
    const c = cytokine(1);
    expect(w.timers.sick).toBe(0);
    for (let k = 0; k < (c.storm + 0.2) * 60 && w.timers.sick === 0; k++) { w.player.invuln = 1; stepWorld(w, idle); w.enemies.n = 0; }
    expect(w.timers.sick).toBeGreaterThan(0);
    expect(w.timers.sickSlow).toBeLessThan(1);
    const hp0 = w.player.hp;
    for (let k = 0; k < 120; k++) { w.player.invuln = 1; stepWorld(w, idle); w.enemies.n = 0; }
    expect(w.player.hp).toBeLessThan(hp0);
  });

  it('never drains the captain to death, and gets heavier with level', () => {
    const lo = cytokine(1), hi = cytokine(5);
    expect(hi.drain).toBeGreaterThan(lo.drain);
    expect(hi.slow).toBeLessThan(lo.slow);
    expect(hi.dmg).toBeGreaterThan(lo.dmg);
    const w = running(4);
    w.weapons.length = 0;
    applyCard(w, { kind: 'decision', id: 'cytokine' });
    w.weapons[0]!.level = 5;
    w.player.hp = 3;
    for (let k = 0; k < 40 * 60 && w.status === 'running'; k++) { w.player.invuln = 1; stepWorld(w, idle); w.enemies.n = 0; }
    expect(w.status).toBe('running');
    expect(w.player.hp).toBeGreaterThanOrEqual(1);
  });
});

describe('cortisol', () => {
  it('bursts across the screen, then suppresses marks and slows the other weapons', () => {
    const w = running(6);
    w.weapons.length = 0;
    w.weapons.push({ id: 'complement', level: 1, cd: 0, aux: 0, mods: 0, skin: 0 });
    applyCard(w, { kind: 'decision', id: 'cortisol' });
    spawnEnemy(w, EnemyType.Salesman, 9, 0);
    w.enemies.hp[0] = 1000;
    const hp = w.enemies.hp[0]!;
    for (let k = 0; k < 3 * 60 && w.timers.suppress === 0; k++) { w.player.invuln = 1; stepWorld(w, idle); w.events.length = 0; }
    expect(w.timers.suppress).toBeGreaterThan(0);
    expect(w.timers.stress).toBeGreaterThan(0);
    expect(w.enemies.hp[0]!).toBeLessThan(hp);

    spawnEnemy(w, EnemyType.Virus, 2, 0);
    const virus = w.enemies.n - 1;
    const vhp = w.enemies.hp[virus]!;
    damageEnemy(w, virus, 5, { src: 'complement', mark: 4 });
    expect(w.enemies.mark[virus]!).toBe(0);
    expect(w.enemies.hp[virus]!).toBe(vhp);
  });
});

describe('forced autophagy decision', () => {
  it('clears every bacterium within reach at once and again on its clock, and leaves everything else alone', () => {
    const w = running(9);
    w.weapons.length = 0;
    w.spawnAcc = -1e9; w.burstAcc = 1e9;
    for (let k = 0; k < 4; k++) spawnEnemy(w, EnemyType.Opportunist, 5 + k, 0);
    spawnEnemy(w, EnemyType.Opportunist, CLEAR_RADIUS + 6, 0);
    spawnEnemy(w, EnemyType.Salesman, -5, 0);
    const plain = w.enemies.hp[0]!;
    applyCard(w, { kind: 'decision', id: 'leftover' });
    const alive = (): number => { let n = 0; for (let i = 0; i < w.enemies.n; i++) if (w.enemies.alive[i] && w.enemies.type[i] === EnemyType.Opportunist) n++; return n; };
    expect(alive()).toBe(1);
    expect(w.enemies.alive[5]).toBe(1);
    expect(w.reforms.n).toBe(0);
    spawnEnemy(w, EnemyType.Opportunist, 5, 0);
    expect(w.enemies.hp[w.enemies.n - 1]!).toBeCloseTo(plain, 4);
    expect(alive()).toBe(2);
    for (let k = 0; k < (DECISION_DEF.leftover.every! + 1) * 60; k++) { w.player.invuln = 1; stepWorld(w, idle); for (let i = 0; i < w.enemies.n; i++) { w.enemies.vx[i] = 0; w.enemies.vz[i] = 0; } }
    expect(alive()).toBeLessThanOrEqual(1);
  });

  it('cancels the queued comebacks of bacteria as well', () => {
    const w = running(9);
    const r = w.reforms;
    for (let k = 0; k < 6; k++) { r.time[k] = 50; r.x[k] = 0; r.z[k] = 0; r.type[k] = EnemyType.Opportunist; }
    r.n = 6;
    applyCard(w, { kind: 'decision', id: 'leftover' });
    expect(r.n).toBe(0);
  });
});

describe('iron lock decision', () => {
  it('slows invading bacteria and nothing else', () => {
    const travel = (locked: boolean): [number, number] => {
      const w = running(9);
      w.weapons.length = 0;
      w.spawnAcc = -1e9; w.burstAcc = 1e9;
      spawnEnemy(w, EnemyType.Opportunist, 20, 0);
      spawnEnemy(w, EnemyType.Salesman, -20, 0);
      const x0 = [w.enemies.x[0]!, w.enemies.x[1]!];
      for (let k = 0; k < 60; k++) { w.player.invuln = 1; if (locked) w.timers.cloak = 30; stepWorld(w, idle); }
      return [Math.abs(w.enemies.x[0]! - x0[0]!), Math.abs(w.enemies.x[1]! - x0[1]!)];
    };
    const free = travel(false), locked = travel(true);
    expect(free[0]).toBeGreaterThan(1);
    expect(locked[0]).toBeLessThan(free[0] * 0.35);
    expect(locked[1]).toBeCloseTo(free[1], 3);
  });
});

describe('long runs with decisions', () => {
  it('stays deterministic and in bounds with every kind of card in play', () => {
    const a = runBot(21, 400);
    const b = runBot(21, 400);
    expect(a).toEqual(b);
    expect(a.maxEnemies).toBeLessThanOrEqual(MAX_ENEMIES);
  }, 30000);
});

describe('boss', () => {
  const bossIndex = (w: ReturnType<typeof running>) => {
    for (let i = 0; i < w.enemies.n; i++) if (w.enemies.alive[i] && w.enemies.type[i] === EnemyType.Boss) return i;
    return -1;
  };
  const skipTo = (w: ReturnType<typeof running>, seconds: number) => { w.tick = Math.round(seconds * 60); w.time = seconds; };

  it('arrives once at the milestone and stays however far away the player runs', () => {
    const w = running(12);
    skipTo(w, BOSS_FIRST_AT - 0.5);
    for (let k = 0; k < 90; k++) { w.player.invuln = 1; stepWorld(w, idle); }
    expect(w.boss.active).toBe(true);
    const i = bossIndex(w);
    expect(i).toBeGreaterThanOrEqual(0);
    w.enemies.x[i] = 55; w.enemies.z[i] = 0;
    w.player.x = -55;
    for (let k = 0; k < 120; k++) { w.player.invuln = 1; stepWorld(w, idle); }
    expect(bossIndex(w)).toBeGreaterThanOrEqual(0);
    expect(w.enemies.x[bossIndex(w)]!).toBeGreaterThan(40);
    let bosses = 0;
    for (let j = 0; j < w.enemies.n; j++) if (w.enemies.alive[j] && w.enemies.type[j] === EnemyType.Boss) bosses++;
    expect(bosses).toBe(1);
  });

  it('moves through three phases as it loses hit points, calling in help from the second', () => {
    const w = running(12);
    skipTo(w, BOSS_FIRST_AT - 0.1);
    for (let k = 0; k < 30; k++) { w.player.invuln = 1; stepWorld(w, idle); }
    const i = bossIndex(w);
    w.enemies.hp[i] = w.boss.maxHp * 0.5;
    w.boss.summonClock = 0.01;
    const before = w.enemies.n;
    for (let k = 0; k < 10; k++) { w.player.invuln = 1; stepWorld(w, idle); }
    expect(w.boss.phase).toBe(1);
    let viruses = 0;
    for (let k = 0; k < w.enemies.n; k++) if (w.enemies.type[k] === EnemyType.Virus) viruses++;
    expect(viruses).toBeGreaterThan(0);
    w.enemies.hp[bossIndex(w)] = w.boss.maxHp * 0.2;
    for (let k = 0; k < 5; k++) { w.player.invuln = 1; stepWorld(w, idle); }
    expect(w.boss.phase).toBe(2);
    expect(before).toBeGreaterThan(0);
  });

  it('only hurts the player inside a warning circle when it goes off', () => {
    const w = running(12);
    w.blasts.n = 2;
    w.blasts.x[0] = 0; w.blasts.z[0] = 0; w.blasts.r[0] = 3; w.blasts.time[0] = BLAST_WARNING; w.blasts.dmg[0] = 20;
    w.blasts.x[1] = 20; w.blasts.z[1] = 0; w.blasts.r[1] = 3; w.blasts.time[1] = BLAST_WARNING; w.blasts.dmg[1] = 20;
    const hp = w.player.hp;
    for (let k = 0; k < (BLAST_WARNING - 0.2) * 60; k++) stepWorld(w, idle);
    expect(w.player.hp).toBe(hp);
    for (let k = 0; k < 30; k++) { stepWorld(w, idle); w.enemies.n = 0; }
    expect(w.blasts.n).toBe(0);
    expect(hp - w.player.hp).toBe(20);
  });

  it('locks the laser at the start of the warning and pushes only enemies in its path', () => {
    const w = running(12);
    w.time = BOSS_FIRST_AT;
    updateBoss(w, DT);
    const i = bossIndex(w);
    w.enemies.x[i] = -10; w.enemies.z[i] = 0;
    w.player.x = 0; w.player.z = 0;
    w.boss.attack = 2; w.boss.blastClock = 0;
    updateBoss(w, DT);
    const beam = w.boss.laser!;
    expect(beam.dx).toBeCloseTo(1);
    expect(beam.dz).toBeCloseTo(0);
    expect(spawnEnemy(w, EnemyType.Salesman, 4, 0.2)).toBe(true);
    const hits = w.enemies.n - 1;
    expect(spawnEnemy(w, EnemyType.Salesman, 4, 4)).toBe(true);
    const outside = w.enemies.n - 1, hp = w.player.hp;
    w.player.z = 5;
    updateBossLaser(w, beam.time - DT / 2);
    expect(w.enemies.x[hits]).toBe(4);
    updateBossLaser(w, DT);
    expect(w.player.hp).toBe(hp);
    expect(w.enemies.x[hits]).toBeGreaterThan(4);
    expect(w.enemies.z[hits]).toBeGreaterThan(0.2);
    expect(w.enemies.x[outside]).toBe(4);
    const sweptX = w.enemies.x[hits];
    w.player.z = 0;
    updateBossLaser(w, DT);
    expect(w.enemies.x[hits]).toBe(sweptX);
    expect(w.player.hp).toBeLessThan(hp);
  });

  it('can place a spaced row across the escape route with rods launched from the boss', () => {
    const w = running(12);
    w.time = BOSS_FIRST_AT;
    updateBoss(w, DT);
    const i = bossIndex(w);
    w.enemies.x[i] = -10; w.enemies.z[i] = 0;
    w.player.x = 0; w.player.px = -0.1;
    w.player.z = w.player.pz = 0;
    w.boss.attack = 1; w.boss.blastClock = 0;
    updateBoss(w, DT);
    const b = w.blasts;
    expect(b.n).toBeGreaterThanOrEqual(5);
    expect(b.z[b.n - 1]! - b.z[0]!).toBeGreaterThan(15);
    for (let k = 0; k < b.n; k++) {
      expect(b.x[k]).toBeCloseTo(b.x[0]!);
      expect(b.fromX[k]).toBe(-10);
      expect(b.time[k]).toBeCloseTo(BLAST_WARNING);
    }
  });

  it('keeps the first phase as the baseline and presses harder in each later one', () => {
    expect(bossVolleySize(0, 0)).toBe(5);
    expect(bossAttackWait(0)).toBeCloseTo(3.85);
    for (const variant of [0, 1, 2]) {
      expect(bossVolleySize(variant, 1)).toBeGreaterThan(bossVolleySize(variant, 0));
      expect(bossVolleySize(variant, 2)).toBeGreaterThan(bossVolleySize(variant, 1));
    }
    for (const variant of [3, 5, 9]) {
      expect(bossVolleySize(variant, 1)).toBeGreaterThanOrEqual(bossVolleySize(variant, 0));
      expect(bossVolleySize(variant, 2)).toBeGreaterThanOrEqual(bossVolleySize(variant, 1));
    }
    expect(bossAttackWait(1)).toBeLessThan(bossAttackWait(0));
    expect(bossAttackWait(2)).toBeLessThan(bossAttackWait(1));
    expect(bossVolleySize(20, 2, 4)).toBe(10);
    expect(bossAttackWait(2, 10)).toBeCloseTo(1.95);
    for (const phase of [0, 1, 2]) {
      const w = running(12);
      w.time = BOSS_FIRST_AT;
      updateBoss(w, DT);
      const i = bossIndex(w);
      w.enemies.hp[i] = w.boss.maxHp * [1, 0.5, 0.2][phase]!;
      w.boss.attack = 0; w.boss.blastClock = 0;
      updateBoss(w, DT);
      expect(w.boss.phase).toBe(phase);
      expect(w.blasts.n).toBe(bossVolleySize(0, phase));
      expect(w.boss.blastClock).toBeCloseTo(bossAttackWait(phase));
    }
  });

  it('leaves every scattered volley a spot the walker can reach in time, whatever the boss has grown into', () => {
    const w = running(12);
    w.time = BOSS_FIRST_AT;
    updateBoss(w, DT);
    const i = bossIndex(w);
    const reach = PLAYER_SPEED * (BLAST_WARNING - 0.3);
    const uncovered = (x: number, z: number): boolean => {
      if (Math.hypot(x, z) > CELL_RADIUS) return false;
      for (let k = 0; k < w.blasts.n; k++) if ((x - w.blasts.x[k]!) ** 2 + (z - w.blasts.z[k]!) ** 2 <= w.blasts.r[k]! ** 2) return false;
      return true;
    };
    const reachable = (px: number, pz: number): boolean => {
      for (let d = 0; d <= reach; d += 0.2) {
        const steps = Math.max(1, Math.round(d * 16));
        for (let s = 0; s < steps; s++) if (uncovered(px + Math.cos(s / steps * Math.PI * 2) * d, pz + Math.sin(s / steps * Math.PI * 2) * d)) return true;
      }
      return false;
    };
    let volleys = 0;
    for (const variant of [0, 1, 2, 4, 8, 12]) for (const chromosomes of [0, 1, 2, 3, 4]) for (const phase of [0, 1, 2]) {
      w.boss.variant = variant;
      w.enemies.power[i] = 1.5 ** chromosomes;
      w.enemies.hp[i] = w.boss.maxHp * [1, 0.5, 0.2][phase]!;
      for (let n = 0; n < 10; n++) {
        const angle = n * 2.399, rim = n % 5 === 4 ? CELL_RADIUS - 1 : (n % 5) * 0.2 * CELL_RADIUS;
        w.player.x = Math.cos(angle) * rim; w.player.z = Math.sin(angle) * rim;
        w.player.px = w.player.x - Math.cos(n) * 0.1; w.player.pz = w.player.z - Math.sin(n) * 0.1;
        w.enemies.x[i] = -20; w.enemies.z[i] = 5;
        w.blasts.n = 0; w.boss.laser = null;
        w.boss.attack = 0; w.boss.blastClock = 0;
        updateBoss(w, DT);
        expect(w.blasts.n, `v${variant} c${chromosomes} p${phase}`).toBeGreaterThan(0);
        expect(reachable(w.player.x, w.player.z), `v${variant} c${chromosomes} p${phase} at ${n}`).toBe(true);
        volleys++;
      }
    }
    expect(volleys).toBe(900);
  });

  it('never draws a circle wider than the cap, however strong the boss has grown', () => {
    const w = running(12);
    w.time = BOSS_FIRST_AT;
    updateBoss(w, DT);
    w.boss.variant = 12;
    w.enemies.power[bossIndex(w)] = 1.5 ** 4;
    w.boss.attack = 0; w.boss.blastClock = 0;
    updateBoss(w, DT);
    expect(w.blasts.n).toBeGreaterThan(0);
    for (let k = 0; k < w.blasts.n; k++) expect(w.blasts.r[k]).toBeLessThanOrEqual(4);
  });

  it('is replaced by a tougher one five minutes later, after healing the player when it falls', () => {
    const w = running(12);
    skipTo(w, BOSS_FIRST_AT - 0.1);
    for (let k = 0; k < 30; k++) { w.player.invuln = 1; stepWorld(w, idle); }
    const firstHp = w.boss.maxHp;
    w.player.hp = 10;
    damageEnemy(w, bossIndex(w), 1e9, {});
    stepWorld(w, idle);
    expect(w.boss.active).toBe(false);
    expect(w.boss.defeated).toBe(1);
    expect(w.player.hp).toBeGreaterThan(10);
    skipTo(w, BOSS_FIRST_AT + BOSS_EVERY - 0.2);
    for (let k = 0; k < 60; k++) { w.player.invuln = 1; stepWorld(w, idle); }
    expect(w.boss.active).toBe(true);
    expect(w.boss.maxHp).toBeGreaterThan(firstHp * (bossHpFactor(1) / bossHpFactor(0)));
  });
});

describe('duties', () => {
  const give = (w: ReturnType<typeof running>, id: (typeof DUTY_IDS)[number], level = 1) => {
    w.weapons.length = 0;
    applyCard(w, { kind: 'duty', id, isNew: true });
    w.duties[0]!.level = level;
    w.duties[0]!.cd = 0;
  };

  it('offers each duty as a new card, then as upgrades up to the cap', () => {
    const w = started(2);
    const seen = new Set<string>();
    for (let k = 0; k < 80; k++) for (const c of drawCards(w)) if (c.kind === 'duty') seen.add(c.id);
    expect([...seen].sort()).toEqual([...DUTY_IDS].sort());
    for (let k = 0; k < 20; k++) applyCard(w, { kind: 'duty', id: 'plug', isNew: k === 0 });
    expect(w.duties[0]!.level).toBe(1 + DUTY_TRACKS.plug.reduce((n, t) => n + t.max, 0));
    for (let k = 0; k < 80; k++) {
      expect(drawCards(w).some((c) => c.kind === 'duty' && c.id === 'plug' && !c.isNew)).toBe(false);
    }
  });

  it('antigen presentation marks every enemy near, which lets a virus take damage', () => {
    const w = running(3);
    give(w, 'present');
    spawnEnemy(w, EnemyType.Virus, 6, 0);
    spawnEnemy(w, EnemyType.Salesman, -6, 3);
    spawnEnemy(w, EnemyType.Salesman, 40, 0);
    w.enemies.hp[0] = w.enemies.hp[1] = w.enemies.hp[2] = 1000;
    for (let k = 0; k < 3; k++) { w.player.invuln = 1; stepWorld(w, idle); }
    expect(w.enemies.mark[0]!).toBeGreaterThan(0);
    expect(w.enemies.mark[1]!).toBeGreaterThan(0);
    expect(w.enemies.mark[2]!).toBe(0);
    const hp = w.enemies.hp[0]!;
    damageEnemy(w, 0, 5, {});
    expect(w.enemies.hp[0]!).toBeLessThan(hp);
  });

  it('the platelet plug keeps enemies out of its circle', () => {
    const w = running(3);
    give(w, 'plug', 3);
    w.player.dirX = 1; w.player.dirZ = 0;
    spawnEnemy(w, EnemyType.Salesman, 9, 0);
    w.enemies.hp[0] = 1e6;
    w.enemies.n = 1;
    for (let k = 0; k < 5; k++) { w.player.invuln = 1; stepWorld(w, idle); }
    expect(w.zones.n).toBe(1);
    const z = w.zones;
    let inside = 0, closest = 99;
    for (let k = 0; k < 200; k++) {
      w.player.invuln = 1;
      stepWorld(w, idle);
      for (let i = 0; i < w.enemies.n; i++) {
        if (!w.enemies.alive[i] || w.zones.n === 0 || z.delay[0]! > 0) continue;
        const d = Math.hypot(w.enemies.x[i]! - z.x[0]!, w.enemies.z[i]! - z.z[0]!);
        closest = Math.min(closest, d);
        if (d < z.r[0]! - 0.05) inside++;
      }
    }
    expect(closest).toBeLessThan(z.r[0]! + 1);
    expect(inside).toBe(0);
  });

  it('the platelet plug also tangles the enemies that press against it, and only those', () => {
    const slowed = (x: number): number => {
      const w = running(3);
      give(w, 'plug', 3);
      w.player.dirX = 1; w.player.dirZ = 0;
      spawnEnemy(w, EnemyType.Salesman, x, 0);
      w.enemies.hp[0] = 1e6;
      let most = 0;
      for (let k = 0; k < 200; k++) {
        w.player.invuln = 1;
        stepWorld(w, idle);
        if (w.zones.n > 0) most = Math.max(most, w.enemies.slow[0]!);
      }
      return most;
    };
    expect(slowed(9)).toBeGreaterThan(0.3);
    expect(slowed(60)).toBe(0);
  });

  it('white-cell allies hurt enemies without feeding the adaptation counter', () => {
    const w = running(3);
    give(w, 'summon');
    spawnEnemy(w, EnemyType.Salesman, 5, 0);
    w.enemies.hp[0] = 400;
    w.timers.disarm = 0;
    for (let k = 0; k < 180; k++) { w.player.invuln = 1; stepWorld(w, idle); w.enemies.n = Math.min(w.enemies.n, 1); }
    expect(w.projectiles.n).toBeGreaterThan(0);
    expect(w.enemies.hp[0]!).toBeLessThan(400);
    for (const id of ['macrophage', 'complement', 'inflammation', 'nets', 'antibody'] as const) expect(w.recent[id]).toBe(0);
  });
});

describe('permanent upgrades', () => {
  it('start a run stronger, without touching overdraft or timers', () => {
    const base = createGame(5);
    const meta = { ...emptyMeta(), damage: 5, maxhp: 5, speed: 5, cooldown: 5, xp: 5, area: 5 };
    const boosted = createGame(5, meta);
    expect(boosted.stats.damage).toBeGreaterThan(base.stats.damage);
    expect(boosted.stats.maxHp).toBe(base.stats.maxHp + 40);
    expect(boosted.player.hp).toBe(boosted.stats.maxHp);
    expect(boosted.stats.speed).toBeGreaterThan(base.stats.speed);
    expect(boosted.stats.area).toBeGreaterThan(base.stats.area);
    expect(boosted.stats.xpGain).toBeGreaterThan(base.stats.xpGain);
    expect(boosted.rerolls).toBe(0);
    expect(boosted.stats.cooldown).toBeLessThan(base.stats.cooldown);
    expect(boosted.loan).toBeNull();
    expect(boosted.timers).toEqual(base.timers);
  });

  it('keep their strength after a perk card recalculates the stats', () => {
    const w = createGame(5, { ...emptyMeta(), maxhp: 5 });
    chooseCard(w, 0);
    applyCard(w, { kind: 'perk', id: 'damage' });
    expect(w.stats.maxHp).toBe(Math.round(100 * CHARACTER_DEFS.kinesin.hp) + 40);
  });

  it('cost more at each level, pay out more for longer and braver runs, and ignore corrupt storage', () => {
    expect(metaCost(1)).toBeGreaterThan(metaCost(0));
    expect(crystalsFor({ time: 600, kills: 3000, boss: { defeated: 1 } })).toBeGreaterThan(crystalsFor({ time: 300, kills: 1000, boss: { defeated: 0 } }));
    const clean = sanitizeMeta({ damage: 99, area: -3, xp: 'x', reroll: 2.7, bogus: 4 });
    expect(clean.damage).toBe(META_DEFS.find((d) => d.id === 'damage')!.max);
    expect(clean.area).toBe(0);
    expect(clean.xp).toBe(0);
    expect(clean.reroll).toBe(2);
    expect(sanitizeMeta(null)).toEqual(emptyMeta());
  });

  it('let a player redraw the cards a limited number of times', () => {
    const w = createGame(8, { ...emptyMeta(), reroll: 2 });
    chooseCard(w, 0);
    addXp(w, xpNeeded(w.level) + 1, true);
    expect(w.status).toBe('choosing');
    const first = JSON.stringify(w.choices);
    expect(rerollChoices(w)).toBe(true);
    expect(w.rerolls).toBe(1);
    expect(w.choices).toHaveLength(3);
    expect(rerollChoices(w)).toBe(true);
    expect(rerollChoices(w)).toBe(false);
    expect(w.rerolls).toBe(0);
    expect(JSON.stringify(w.choices)).not.toBe(first);
    const opening = createGame(8, { ...emptyMeta(), reroll: 3 });
    expect(rerollChoices(opening)).toBe(false);
  });

  it('keep life decisions on the same tier when redrawn', () => {
    const w = createGame(8, { ...emptyMeta(), reroll: 3 });
    chooseCard(w, 0);
    w.upgrades = 4;
    addXp(w, xpNeeded(w.level) + 1, true);
    expect(w.choiceKind).toBe('decision');
    const lifeBefore = w.lifeChoices;
    rerollChoices(w);
    expect(w.lifeChoices).toBe(lifeBefore);
    expect(w.choices.at(-1)).toEqual({ kind: 'decline' });
  });
});

describe('sound', () => {
  class FakeNode {
    gain = { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} };
    frequency = { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} };
    detune = { value: 0 };
    onended: (() => void) | null = null;
    buffer: unknown;
    type = '';
    connect(next: unknown) { return next; }
    start() {}
    stop() { /* a real node would fire onended later */ }
  }
  const fakeContext = () => {
    const made = { nodes: 0, resumed: 0 };
    const ctx = {
      currentTime: 0, sampleRate: 100, state: 'running', destination: {},
      resume: async () => { made.resumed++; },
      suspend: async () => {},
      createGain: () => { made.nodes++; return new FakeNode(); },
      createOscillator: () => { made.nodes++; return new FakeNode(); },
      createBiquadFilter: () => { made.nodes++; return new FakeNode(); },
      createBufferSource: () => { made.nodes++; return new FakeNode(); },
      createDynamicsCompressor: () => Object.assign(new FakeNode(), { threshold: { value: 0 }, knee: { value: 0 }, ratio: { value: 0 }, attack: { value: 0 }, release: { value: 0 } }),
      createBuffer: () => ({ getChannelData: () => new Float32Array(100) }),
    };
    return { ctx, made };
  };

  it('makes nothing before a gesture, nothing while muted, and caps a flood of hits', async () => {
    const { Sound } = await import('../src/audio/sound.ts');
    const { ctx, made } = fakeContext();
    let clock = 0;
    const s = new Sound(() => ctx as never, false, () => clock);
    const hits = Array.from({ length: 200 }, () => ({ t: 'hit', x: 0, z: 0, marked: false, immune: false }) as const);
    s.handle(hits);
    expect(made.nodes).toBe(0);
    s.unlock();
    expect(made.resumed).toBe(1);
    const before = made.nodes;
    s.handle(hits);
    const perFlood = made.nodes - before;
    expect(perFlood).toBeGreaterThan(0);
    expect(perFlood).toBeLessThan(10);
    s.setMuted(true);
    const muted = made.nodes;
    s.handle([{ t: 'hurt', x: 0, z: 0 }, { t: 'boss', variant: 0, kind: 'virus' }]);
    expect(made.nodes).toBe(muted);
  });
});

describe('droplet spitters', () => {
  const quiet = () => {
    const w = running(21);
    w.weapons.length = 0;
    w.spawnAcc = -1e9;
    w.burstAcc = 1e9;
    w.tick = Math.round(300 * 60); w.time = 300;
    w.rest.active = false; w.nextRestAt = 1e9;
    w.terrain.nextAt = 1e9;
    return w;
  };
  const alive = (w: ReturnType<typeof quiet>, type: number) => {
    let n = 0;
    for (let i = 0; i < w.enemies.n; i++) if (w.enemies.alive[i] && w.enemies.type[i] === type) n++;
    return n;
  };

  it('stay out of the mix before the first spitter time, then join it', () => {
    const early = quiet();
    early.time = SNEEZER_FIRST_AT - 1;
    early.spawnAcc = 0; early.burstAcc = 1e9;
    for (let k = 0; k < 4000; k++) { early.time = SNEEZER_FIRST_AT - 1; early.player.invuln = 1; early.player.hp = 100; early.weapons.length = 0; updateSpawner(early, 1 / 60); early.spawnAcc += 0.5; }
    expect(alive(early, EnemyType.Sneezer)).toBe(0);
    expect(early.enemies.n).toBeGreaterThan(50);
    const late = quiet();
    late.spawnAcc = 0;
    for (let k = 0; k < 4000; k++) { late.time = 400; late.enemies.n = Math.min(late.enemies.n, 200); updateSpawner(late, 1 / 60); late.spawnAcc += 0.5; }
    expect(alive(late, EnemyType.Sneezer)).toBeGreaterThan(0);
  });

  it('hold their distance and spit at the player on a cooldown', () => {
    const w = quiet();
    spawnEnemy(w, EnemyType.Sneezer, 14, 0);
    let spat = 0, minD = 99, maxD = 0;
    for (let k = 0; k < 60 * 14; k++) {
      w.player.invuln = 1;
      stepWorld(w, idle);
      for (const e of w.events) if (e.t === 'spit') spat++;
      w.events.length = 0;
      if (k > 60 * 5) {
        const d = Math.hypot(w.enemies.x[0]! - w.player.x, w.enemies.z[0]! - w.player.z);
        minD = Math.min(minD, d); maxD = Math.max(maxD, d);
      }
    }
    expect(spat).toBeGreaterThanOrEqual(3);
    expect(minD).toBeGreaterThan(5);
    expect(maxD).toBeLessThan(10.5);
  });

  it('back away from a player who closes in on them', () => {
    const w = quiet();
    spawnEnemy(w, EnemyType.Sneezer, 3, 0);
    for (let k = 0; k < 60 * 5; k++) { w.player.invuln = 1; stepWorld(w, idle); }
    const d = Math.hypot(w.enemies.x[0]! - w.player.x, w.enemies.z[0]! - w.player.z);
    expect(d).toBeGreaterThan(6);
  });

  it('hurt a player who stands still but miss one who steps aside', () => {
    const still = quiet();
    spawnEnemy(still, EnemyType.Sneezer, 8, 0);
    still.enemies.cd[0] = 0;
    stepWorld(still, idle);
    expect(still.shots.n).toBe(1);
    const hp = still.player.hp;
    for (let k = 0; k < 120; k++) stepWorld(still, idle);
    expect(still.player.hp).toBeLessThan(hp);

    const mover = quiet();
    spawnEnemy(mover, EnemyType.Sneezer, 8, 0);
    mover.enemies.cd[0] = 0;
    stepWorld(mover, idle);
    const before = mover.player.hp;
    for (let k = 0; k < 120; k++) stepWorld(mover, { x: 0, z: 1 });
    expect(mover.player.hp).toBe(before);
  });

  it('keep spitting under the iron lock, and droplets never outlive their life or the pool', () => {
    const w = quiet();
    spawnEnemy(w, EnemyType.Sneezer, 8, 0);
    w.enemies.cd[0] = 0;
    let spat = 0;
    for (let k = 0; k < 600; k++) {
      w.player.invuln = 1;
      stepWorld(w, idle);
      w.timers.cloak = 30;
      for (const e of w.events) if (e.t === 'spit') spat++;
      w.events.length = 0;
    }
    expect(spat).toBeGreaterThan(0);
    w.timers.cloak = 0;
    for (let k = 0; k < 60 * 30; k++) {
      w.player.invuln = 1;
      stepWorld(w, idle);
      expect(w.shots.n).toBeLessThanOrEqual(w.shots.x.length);
    }
    damageEnemy(w, 0, 1e9, {});
    for (let k = 0; k < 60 * 3; k++) { w.player.invuln = 1; stepWorld(w, idle); }
    expect(w.shots.n).toBe(0);
  });
});

describe('build budget', () => {
  it('flags a kind over its limit, an unbudgeted kind, and stays quiet within budget', () => {
    const ok = [{ file: 'a.js', kind: '.js', gzip: BUDGET['.js']! - 1 }, { file: 'b.css', kind: '.css', gzip: 1000 }];
    expect(overBudget(ok)).toEqual([]);
    expect(overBudget([...ok, { file: 'c.js', kind: '.js', gzip: 2 }])).toHaveLength(1);
    expect(overBudget([...ok, { file: 'logo.png', kind: '.png', gzip: 10 }])).toHaveLength(1);
  });
});

describe('fall report', () => {
  it('adds up exactly the hit points the captain lost, split by cause', () => {
    const w = running(31);
    w.weapons.length = 0;
    w.spawnAcc = -1e9; w.burstAcc = 1e9;
    const hp0 = w.player.hp = w.stats.maxHp = 100000;
    spawnEnemy(w, EnemyType.Collector, 0.2, 0);
    spawnEnemy(w, EnemyType.Sneezer, 8, 0);
    w.enemies.cd[1] = 0;
    for (let k = 0; k < 60 * 6; k++) stepWorld(w, idle);
    const lost = hp0 - w.player.hp;
    const sum = Array.from(w.hurtBy).reduce((a, b) => a + b, 0);
    expect(lost).toBeGreaterThan(0);
    expect(sum).toBeCloseTo(lost, 1);
    expect(w.hurtBy[EnemyType.Collector]).toBeGreaterThan(0);
  });

  it('names the biggest source, the last hit, and a tip that follows from the counters', () => {
    const w = running(32);
    w.hurtBy[EnemyType.Opportunist] = 60;
    w.hurtBy[CAUSE.Droplet] = 20;
    w.hurtBy[EnemyType.Salesman] = 20;
    w.lastCause = CAUSE.Droplet;
    const r = investigate(w);
    expect(r.main).toContain('入侵細菌');
    expect(r.main).toContain('60%');
    expect(r.last).toContain('出芽顆粒');
    expect(r.tip).toContain('質子幫浦');
    w.hurtBy.fill(0);
    expect(investigate(w).main).toContain('沒有');
  });

  it('has a readable name for every cause', () => {
    const w = running(34);
    for (let c = 0; c < CAUSE_COUNT; c++) {
      w.hurtBy.fill(0);
      w.hurtBy[c] = 5;
      w.lastCause = c;
      const r = investigate(w);
      expect(r.main).not.toContain('undefined');
      expect(r.last).not.toContain('undefined');
      expect(r.last.length).toBeGreaterThan(5);
    }
  });

  it('records a boss bomb as its own cause', () => {
    const w = running(33);
    w.weapons.length = 0;
    w.player.hp = w.stats.maxHp = 1000;
    w.blasts.n = 1; w.blasts.x[0] = w.player.x; w.blasts.z[0] = w.player.z; w.blasts.r[0] = 3; w.blasts.time[0] = 0.01; w.blasts.dmg[0] = 25;
    stepWorld(w, idle);
    expect(w.hurtBy[CAUSE.Bomb]).toBeGreaterThan(0);
    expect(w.lastCause).toBe(CAUSE.Bomb);
  });
});

describe('kill value', () => {
  const quiet = () => {
    const w = running(43);
    w.weapons.length = 0;
    w.spawnAcc = -1e9; w.burstAcc = 1e9;
    w.player.x = -40;
    return w;
  };

  it('adds the base experience times the power of each enemy killed, and nothing for a hit that does not kill', () => {
    const w = quiet();
    spawnEnemy(w, EnemyType.Collector, 10, 10);
    spawnEnemy(w, EnemyType.Salesman, 12, 10);
    w.enemies.power[0] = 1.5;
    damageEnemy(w, 0, 1, {});
    expect(w.killValue).toBe(0);
    damageEnemy(w, 0, 1e6, {});
    expect(w.killValue).toBeCloseTo(ENEMY_DEFS[EnemyType.Collector]!.xp * 1.5, 6);
    damageEnemy(w, 1, 1e6, { area: true });
    expect(w.killValue).toBeCloseTo(ENEMY_DEFS[EnemyType.Collector]!.xp * 1.5 + ENEMY_DEFS[EnemyType.Salesman]!.xp, 6);
    expect(w.kills).toBe(2);
  });

  it('does not move with the experience bonuses, so a build cannot buy score', () => {
    const plain = quiet(), boosted = quiet();
    boosted.stats.xpGain = 3;
    boosted.player.x = plain.player.x;
    for (const w of [plain, boosted]) {
      spawnEnemy(w, EnemyType.Collector, 10, 10);
      damageEnemy(w, 0, 1e6, {});
    }
    expect(boosted.killValue).toBe(plain.killValue);
    expect(plain.killValue).toBe(ENEMY_DEFS[EnemyType.Collector]!.xp);
  });

  it('weighs a boss far above the small enemies around it', () => {
    expect(ENEMY_DEFS[EnemyType.Boss]!.xp).toBeGreaterThan(10 * ENEMY_DEFS[EnemyType.Salesman]!.xp);
  });
});

describe('colonies', () => {
  const quiet = () => {
    const w = running(41);
    w.weapons.length = 0;
    w.spawnAcc = -1e9; w.burstAcc = 1e9;
    w.player.hp = w.stats.maxHp = 1e6;
    return w;
  };
  const count = (w: ReturnType<typeof quiet>, type: number) => {
    let n = 0;
    for (let i = 0; i < w.enemies.n; i++) if (w.enemies.alive[i] && w.enemies.type[i] === type) n++;
    return n;
  };

  it('burst into small cells a moment after they die, whichever way they were killed', () => {
    for (const area of [false, true]) {
      const w = quiet();
      w.player.x = -40;
      spawnEnemy(w, EnemyType.Colony, 10, 10);
      expect(count(w, EnemyType.Flyer)).toBe(0);
      damageEnemy(w, 0, 1e6, { area });
      expect(count(w, EnemyType.Colony)).toBe(0);
      stepWorld(w, idle);
      expect(count(w, EnemyType.Flyer)).toBe(0);
      for (let k = 0; k < 30; k++) stepWorld(w, idle);
      expect(count(w, EnemyType.Flyer)).toBe(COLONY_CELLS);
      expect(w.kills).toBe(1);
    }
  });

  it('join the mix only after the first colony time', () => {
    const colonies = (time: number): number => {
      const w = quiet();
      let seen = 0;
      for (let k = 0; k < 3000; k++) {
        w.time = time; w.enemies.n = 0; w.spawnAcc = 1;
        updateSpawner(w, 0);
        seen += count(w, EnemyType.Colony);
      }
      return seen;
    };
    expect(colonies(COLONY_FIRST_AT - 1)).toBe(0);
    expect(colonies(600)).toBeGreaterThan(100);
  });
});

describe('pause summary', () => {
  it('lists weapons, duties and perks with their levels, and nothing the captain lacks', () => {
    const w = started(51);
    applyCard(w, { kind: 'duty', id: 'plug', isNew: true } as never);
    applyCard(w, { kind: 'perk', id: 'speed' } as never);
    const items = buildSummary(w);
    expect(items.map((i) => i.kind)).toEqual(['weapon', 'duty', 'perk']);
    expect(items.every((i) => i.name.length > 0 && i.body.length > 0 && i.level >= 1)).toBe(true);
    expect(items.some((i) => i.name === '肌動蛋白網')).toBe(true);
  });
});

describe('declining a decision', () => {
  it('restores a share of maximum hit points, never past the maximum', () => {
    const w = started(61);
    w.player.hp = w.stats.maxHp * 0.5;
    applyCard(w, { kind: 'decline' });
    expect(w.player.hp).toBeCloseTo(w.stats.maxHp * (0.5 + DECLINE_HEAL), 3);
    w.player.hp = w.stats.maxHp - 1;
    applyCard(w, { kind: 'decline' });
    expect(w.player.hp).toBe(w.stats.maxHp);
    expect(w.loan).toBeNull();
  });
});

describe('fever, cough and adrenaline', () => {
  const setup = (id: (typeof DUTY_IDS)[number], level = 1) => {
    const w = running(71);
    w.spawnAcc = -1e9; w.burstAcc = 1e9;
    w.weapons.length = 0;
    w.player.hp = w.stats.maxHp = 1e6;
    applyCard(w, { kind: 'duty', id, isNew: true });
    w.duties[0]!.level = level;
    w.duties[0]!.cd = 0;
    return w;
  };
  const dist = (w: ReturnType<typeof running>, i: number) => Math.hypot(w.enemies.x[i]! - w.player.x, w.enemies.z[i]! - w.player.z);

  it('fever slows every enemy in range and leaves the far ones alone', () => {
    const w = setup('fever');
    spawnEnemy(w, EnemyType.Salesman, 5, 0);
    spawnEnemy(w, EnemyType.Virus, -4, 4);
    spawnEnemy(w, EnemyType.Salesman, 30, 0);
    for (let k = 0; k < 3; k++) stepWorld(w, idle);
    expect(w.enemies.slow[0]!).toBeGreaterThan(1);
    expect(w.enemies.slow[1]!).toBeGreaterThan(1);
    expect(w.enemies.slow[2]!).toBe(0);
    expect(w.duties[0]!.cd).toBeGreaterThan(fever(1).cd - 1);
  });

  it('fever waits for something to slow instead of wasting its cooldown', () => {
    const w = setup('fever');
    for (let k = 0; k < 5; k++) stepWorld(w, idle);
    expect(w.duties[0]!.cd).toBeLessThan(1);
  });

  it('cough shoves enemies outward and hurts them, only inside its radius', () => {
    const w = setup('cough');
    spawnEnemy(w, EnemyType.Collector, 2.5, 0);
    spawnEnemy(w, EnemyType.Collector, 40, 0);
    w.enemies.hp[0] = w.enemies.hp[1] = 5000;
    const before = dist(w, 0);
    for (let k = 0; k < 30; k++) { w.player.invuln = 1; stepWorld(w, idle); }
    expect(dist(w, 0)).toBeGreaterThan(before + 1.2);
    expect(w.enemies.hp[0]!).toBeLessThan(5000);
    expect(w.enemies.hp[1]!).toBe(5000);
  });

  it('adrenaline fires only when three enemies are close, then speeds the captain and shields them briefly', () => {
    const few = setup('adrenaline');
    spawnEnemy(few, EnemyType.Salesman, 2, 0);
    spawnEnemy(few, EnemyType.Salesman, -2, 0);
    for (let k = 0; k < 5; k++) stepWorld(few, idle);
    expect(few.timers.rush).toBe(0);

    const w = setup('adrenaline');
    for (const [x, z] of [[2, 0], [-2, 0], [0, 2]] as const) spawnEnemy(w, EnemyType.Salesman, x, z);
    stepWorld(w, idle);
    expect(w.timers.rush).toBeGreaterThan(2);
    expect(w.player.invuln).toBeGreaterThan(0.5);
    const x0 = w.player.x;
    for (let k = 0; k < 30; k++) stepWorld(w, { x: 1, z: 0 });
    const boosted = w.player.x - x0;
    const base = setup('adrenaline');
    base.duties.length = 0;
    const b0 = base.player.x;
    for (let k = 0; k < 30; k++) stepWorld(base, { x: 1, z: 0 });
    expect(boosted).toBeGreaterThan((base.player.x - b0) * 1.3);
  });

  it('all three show up on pause summaries and card text', () => {
    const w = started(72);
    for (const id of ['fever', 'cough', 'adrenaline'] as const) applyCard(w, { kind: 'duty', id, isNew: true });
    const names = buildSummary(w).map((i) => i.name);
    expect(names).toEqual(expect.arrayContaining(['干擾素', '胞吐', '粒線體衝刺']));
    expect(buildSummary(w).every((i) => i.icon.startsWith('<svg'))).toBe(true);
  });
});

describe('terrain events', () => {
  const calm = () => {
    const w = running(81);
    w.weapons.length = 0;
    w.spawnAcc = -1e9; w.burstAcc = 1e9;
    w.player.hp = w.stats.maxHp = 1e6;
    w.rest.active = false; w.nextRestAt = 1e9;
    return w;
  };
  const skipTo = (w: ReturnType<typeof calm>, seconds: number) => { w.tick = Math.round(seconds * 60); w.time = seconds; };
  const events = (w: ReturnType<typeof calm>, seconds: number) => {
    const seen: Array<{ kind: number; at: number }> = [];
    for (let k = 0; k < seconds * 60; k++) {
      w.player.invuln = 1;
      stepWorld(w, idle);
      for (const e of w.events) if (e.t === 'terrain') seen.push({ kind: e.kind, at: w.time });
      w.events.length = 0;
    }
    return seen;
  };

  it('starts at the first event time, then repeats within the gap range', () => {
    const w = calm();
    const seen = events(w, TERRAIN_FIRST_AT + 3 * TERRAIN_GAP_MAX);
    expect(seen.length).toBeGreaterThanOrEqual(3);
    expect(seen[0]!.at).toBeGreaterThanOrEqual(TERRAIN_FIRST_AT);
    expect(seen[0]!.at).toBeLessThan(TERRAIN_FIRST_AT + 1);
    for (let i = 1; i < seen.length; i++) {
      const gap = seen[i]!.at - seen[i - 1]!.at;
      const progress = (seen[i - 1]!.at - TERRAIN_FIRST_AT) / (TERRAIN_MAX_FREQUENCY_AT - TERRAIN_FIRST_AT);
      expect(gap).toBeGreaterThanOrEqual(TERRAIN_GAP_FLOOR + (TERRAIN_GAP_MIN - TERRAIN_GAP_FLOOR) * (1 - progress) - 0.1);
      expect(gap).toBeLessThanOrEqual(TERRAIN_GAP_MAX + 0.1);
    }
  });

  it('shortens gaps at the same random roll and floors the interval at 13 seconds', () => {
    const gap = (time: number): number => {
      const w = calm();
      w.time = w.terrain.nextAt = time;
      w.rng.range = (min, max) => (min + max) / 2;
      w.rng.next = () => 0;
      updateTerrain(w);
      return w.terrain.nextAt - time;
    };
    expect(gap(TERRAIN_FIRST_AT)).toBe(85);
    expect(gap(600)).toBeLessThan(85);
    expect(gap(TERRAIN_MAX_FREQUENCY_AT)).toBe(13);
    expect(gap(TERRAIN_MAX_FREQUENCY_AT + 600)).toBe(13);
  });

  it('offers every kind over a long run, and gas surges only after the settling time', () => {
    const early = calm();
    early.time = GAS_FIRST_AT - 5;
    const earlyKinds = new Set<string>();
    for (let k = 0; k < 400; k++) earlyKinds.add(pickTerrain(early));
    expect(earlyKinds.has('gas')).toBe(false);
    expect(earlyKinds.size).toBe(3);
    const late = calm();
    late.time = GAS_FIRST_AT + 5;
    const lateKinds = new Set<string>();
    for (let k = 0; k < 400; k++) lateKinds.add(pickTerrain(late));
    expect([...lateKinds].sort()).toEqual(['bile', 'flow', 'gas', 'meal']);
    late.time = SPECTACLE_FIRST_AT + 5;
    const lastKinds = new Set<string>();
    for (let k = 0; k < 800; k++) lastKinds.add(pickTerrain(late));
    expect([...lastKinds].sort()).toEqual([...TERRAIN_KINDS].sort());
  });

  it('a meal doubles experience for a while and drops a ring of crystals', () => {
    const w = calm();
    w.terrain.nextAt = 1;
    skipTo(w, 1);
    const orig = w.rng.next;
    w.rng.next = () => 0.01;
    stepWorld(w, idle);
    w.rng.next = orig;
    expect(w.timers.xpBoost).toBeGreaterThan(15);
    expect(w.gems.n).toBe(10);
    const cue = w.events.find((e) => e.t === 'terrain' && e.kind === 0);
    expect(cue?.t === 'terrain' && cue.gems).toEqual(Array.from({ length: w.gems.n }, (_, i) => ({ x: w.gems.x[i], z: w.gems.z[i] })));
  });

  it('fluid flow makes the captain faster', () => {
    const a = calm();
    const b = calm();
    b.timers.flow = 30;
    for (let k = 0; k < 30; k++) { stepWorld(a, { x: 1, z: 0 }); stepWorld(b, { x: 1, z: 0 }); }
    expect(b.player.x - 0).toBeGreaterThan(a.player.x * (FLOW_SPEED - 0.1));
  });

  it('bile pools warn first, then hurt the captain and the enemies standing in them, never those outside', () => {
    const w = calm();
    w.zones.n = 0;
    w.zones.kind[0] = 2; w.zones.x[0] = 0; w.zones.z[0] = 0; w.zones.r[0] = 3.2;
    w.zones.delay[0] = BILE_WARNING; w.zones.life[0] = BILE_LIFE; w.zones.tick[0] = 0; w.zones.n = 1;
    spawnEnemy(w, EnemyType.Salesman, 1, 1);
    spawnEnemy(w, EnemyType.Salesman, 30, 30);
    w.player.x = 0; w.player.z = 0;
    const hp = w.player.hp;
    for (let k = 0; k < 60 * 1.5; k++) { w.enemies.x[0] = 1; w.enemies.z[0] = 1; stepWorld(w, idle); }
    expect(w.player.hp).toBe(hp);
    expect(w.enemies.alive[0]).toBe(1);
    for (let k = 0; k < 60 * 3; k++) { w.enemies.x[0] = 1; w.enemies.z[0] = 1; w.enemies.x[1] = 30; w.enemies.z[1] = 30; stepWorld(w, idle); }
    expect(w.player.hp).toBeLessThan(hp);
    expect(w.hurtBy[CAUSE.Bile]).toBeGreaterThan(0);
    expect(w.enemies.alive[0] === 0 || w.enemies.hp[0]! < 5).toBe(true);
    expect(w.enemies.hp[1]!).toBeGreaterThan(4);
  });

  it('a captain who steps out of the pool stops taking damage', () => {
    const w = calm();
    w.zones.kind[0] = 2; w.zones.x[0] = 0; w.zones.z[0] = 0; w.zones.r[0] = 3.2;
    w.zones.delay[0] = 0; w.zones.life[0] = BILE_LIFE; w.zones.tick[0] = 0; w.zones.n = 1;
    w.player.x = 10; w.player.z = 0;
    for (let k = 0; k < 120; k++) stepWorld(w, idle);
    expect(w.hurtBy[CAUSE.Bile]).toBe(0);
  });

  it('a gas surge adds enemies only after its warning', () => {
    const w = calm();
    skipTo(w, 200);
    w.terrain.nextAt = 1e9;
    w.terrain.gasAt = w.time + GAS_WARNING;
    const before = w.enemies.n;
    for (let k = 0; k < 60 * (GAS_WARNING - 0.5); k++) { w.player.invuln = 1; stepWorld(w, idle); }
    expect(w.enemies.n).toBe(before);
    for (let k = 0; k < 60; k++) { w.player.invuln = 1; stepWorld(w, idle); }
    expect(w.enemies.n).toBeGreaterThan(before + 10);
    expect(w.terrain.gasAt).toBe(-1);
    expect(w.events.filter((e) => e.t === 'viralWave')).toHaveLength(1);
  });

  it('points to the real arriving group when a viral wave is clipped by the membrane', () => {
    const w = calm();
    w.player.x = 114;
    w.terrain.nextAt = Infinity;
    w.terrain.gasAt = w.time = 200;
    w.rng.next = () => 0.01;
    updateTerrain(w);
    const e = w.enemies, cue = w.events.find((event) => event.t === 'viralWave');
    expect(cue?.x).toBeCloseTo(e.x.subarray(0, e.n).reduce((sum, x) => sum + x, 0) / e.n);
    expect(cue?.z).toBeCloseTo(e.z.subarray(0, e.n).reduce((sum, z) => sum + z, 0) / e.n);
    expect(Math.hypot(cue!.x, cue!.z)).toBeLessThanOrEqual(CELL_RADIUS + 0.001);
  });
});

describe('fixes from the adversarial review', () => {
  const calm = (seed: number) => {
    const w = running(seed);
    w.spawnAcc = -1e9; w.burstAcc = 1e9;
    w.weapons.length = 0;
    w.player.hp = w.stats.maxHp = 1e6;
    w.rest.active = false; w.nextRestAt = 1e9;
    w.terrain.nextAt = 1e9;
    return w;
  };
  const hurtEvents = (w: ReturnType<typeof calm>, ticks: number) => {
    let hurt = 0;
    for (let k = 0; k < ticks; k++) {
      stepWorld(w, idle);
      for (const e of w.events) if (e.t === 'hurt') hurt++;
      w.events.length = 0;
    }
    return hurt;
  };

  it('a captain standing in bile is hurt on every tick of the pool, not on every other one', () => {
    const w = calm(91);
    const z = w.zones, k = z.n++;
    z.kind[k] = 2; z.x[k] = w.player.x; z.z[k] = w.player.z; z.r[k] = 3.2; z.delay[k] = 0; z.life[k] = BILE_LIFE; z.tick[k] = 0;
    const hits = hurtEvents(w, Math.floor(BILE_LIFE * 60) - 2);
    expect(hits).toBeGreaterThanOrEqual(Math.floor(BILE_LIFE / BILE_TICK) - 1);
    expect(hits).toBeLessThanOrEqual(Math.ceil(BILE_LIFE / BILE_TICK));
  });

  it('a platelet plug never forms around the captain, however large the weapon area grows', () => {
    const w = calm(92);
    w.stats.area = 1.6;
    applyCard(w, { kind: 'duty', id: 'plug', isNew: true });
    w.duties[0]!.level = 4;
    w.duties[0]!.cd = 0;
    spawnEnemy(w, EnemyType.Salesman, 20, 0);
    w.player.dirX = 1; w.player.dirZ = 0;
    stepWorld(w, idle);
    const plugs: number[] = [];
    for (let k = 0; k < w.zones.n; k++) if (w.zones.kind[k] === 1) plugs.push(k);
    expect(plugs.length).toBe(1);
    const k = plugs[0]!;
    const gap = Math.hypot(w.zones.x[k]! - w.player.x, w.zones.z[k]! - w.player.z) - w.zones.r[k]!;
    expect(gap).toBeGreaterThan(0.3);
  });

  it('a net does not cut short a slowdown from a fever', () => {
    const w = calm(93);
    spawnEnemy(w, EnemyType.Salesman, 10, 0);
    w.enemies.slow[0] = 4;
    const z = w.zones, k = z.n++;
    z.kind[k] = 0; z.x[k] = w.enemies.x[0]!; z.z[k] = w.enemies.z[0]!; z.r[k] = 4; z.delay[k] = 0; z.life[k] = 5; z.tick[k] = 1;
    stepWorld(w, idle);
    expect(w.enemies.slow[0]!).toBeGreaterThan(3);
  });

  it('spitters with staggered reloads do not all spit on the same tick', () => {
    const w = calm(94);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      spawnEnemy(w, EnemyType.Sneezer, w.player.x + Math.cos(a) * 8, w.player.z + Math.sin(a) * 8);
      w.enemies.cd[i] = 1 + i * 0.4;
    }
    let worst = 0, total = 0;
    for (let k = 0; k < 60 * 12; k++) {
      for (let i = 0; i < w.enemies.n; i++) { const a = (i / 12) * Math.PI * 2; w.enemies.x[i] = w.player.x + Math.cos(a) * 8; w.enemies.z[i] = w.player.z + Math.sin(a) * 8; }
      w.player.invuln = 1;
      stepWorld(w, idle);
      let spits = 0;
      for (const e of w.events) if (e.t === 'spit') spits++;
      w.events.length = 0;
      worst = Math.max(worst, spits);
      total += spits;
    }
    expect(total).toBeGreaterThan(12);
    expect(worst).toBeLessThanOrEqual(3);
  });

  it('records only the hit points a blow actually removed, shield and overkill included', () => {
    const w = calm(95);
    w.player.hp = 5;
    hurtPlayer(w, 14, CAUSE.Bile);
    expect(w.hurtBy[CAUSE.Bile]).toBe(5);
    const s = calm(96);
    s.timers.shield = 30;
    hurtPlayer(s, 10, EnemyType.Salesman);
    expect(s.hurtBy[EnemyType.Salesman]).toBeCloseTo(8, 5);
    expect(s.player.hp).toBeCloseTo(s.stats.maxHp - 8, 3);
  });

  it('a meal near the edge of the map keeps its crystals inside the map', () => {
    const w = calm(97);
    w.player.x = (CELL_RADIUS - 1) * Math.SQRT1_2; w.player.z = (CELL_RADIUS - 1) * Math.SQRT1_2;
    w.terrain.nextAt = 0;
    const orig = w.rng.next;
    w.rng.next = () => 0.01;
    stepWorld(w, idle);
    w.rng.next = orig;
    w.stats.magnet = 0;
    expect(w.gems.n).toBeGreaterThan(0);
    for (let g = 0; g < w.gems.n; g++) {
      expect(Math.hypot(w.gems.x[g]!, w.gems.z[g]!)).toBeLessThanOrEqual(CELL_RADIUS);
    }
  });

  it('colony cells are queued even when the reform queue is nearly full, and survive the forced autophagy', () => {
    const w = calm(98);
    const r = w.reforms;
    for (let k = 0; k < MAX_REFORMS - 1; k++) { r.time[k] = 50; r.x[k] = 0; r.z[k] = 0; r.type[k] = EnemyType.Opportunist; }
    r.n = MAX_REFORMS - 1;
    spawnEnemy(w, EnemyType.Colony, 15, 0);
    damageEnemy(w, 0, 1e9, {});
    const cells = () => { let n = 0; for (let k = 0; k < r.n; k++) if (r.type[k] === EnemyType.Flyer) n++; return n; };
    expect(cells()).toBe(COLONY_CELLS);
    applyCard(w, { kind: 'decision', id: 'leftover' });
    expect(cells()).toBe(COLONY_CELLS);
    expect(r.n).toBe(COLONY_CELLS);
  });

  it('define every upgrade once, on a known line, with a worthwhile step', () => {
    expect(META_DEFS.map((d) => d.id).sort()).toEqual([...META_IDS].sort());
    for (const d of META_DEFS) {
      expect(META_LINES).toContain(d.line);
      expect(d.max).toBeGreaterThan(0);
      expect(META_STEP[d.id as keyof typeof META_STEP] ?? 1).toBeGreaterThan(0);
    }
    for (const line of META_LINES) expect(META_DEFS.some((d) => d.line === line)).toBe(true);
  });
  it('raise the pickup, regeneration and knockback stats and leave overdraft and timers alone at full level', () => {
    const base = createGame(5);
    const full = emptyMeta();
    for (const d of META_DEFS) full[d.id] = d.max;
    const maxed = createGame(5, full);
    expect(maxed.stats.magnet).toBeCloseTo(base.stats.magnet * (1 + META_STEP.magnet * full.magnet), 6);
    expect(maxed.stats.knock).toBeCloseTo(base.stats.knock * (1 + META_STEP.knock * full.knock), 6);
    expect(maxed.stats.regen).toBeCloseTo(META_STEP.regen * full.regen, 6);
    expect(maxed.stats.gemHeal).toBeCloseTo(META_STEP.gemheal * full.gemheal, 6);
    expect(maxed.stats.guard).toBe(base.stats.guard);
    expect(maxed.rerolls).toBe(full.reroll);
    expect(maxed.loan).toBeNull();
    expect(maxed.timers).toEqual(base.timers);
  });
  it('restore ATP on a level-up, never past the maximum and never without the upgrade', () => {
    const plain = createGame(5);
    chooseCard(plain, 0);
    plain.player.hp = 10;
    addXp(plain, xpNeeded(plain.level) + 1, true);
    expect(plain.player.hp).toBe(10);

    const w = createGame(5, { ...emptyMeta(), levelheal: 3 });
    chooseCard(w, 0);
    w.player.hp = 10;
    addXp(w, xpNeeded(w.level) + 1, true);
    expect(w.player.hp).toBe(10 + META_STEP.levelheal * 3);

    const near = createGame(5, { ...emptyMeta(), levelheal: 5 });
    chooseCard(near, 0);
    near.player.hp = hpMax(near) - 1;
    addXp(near, xpNeeded(near.level) + 1, true);
    expect(near.player.hp).toBe(hpMax(near));
  });
  it('keeps a run sane when handed incomplete or hostile upgrade levels', () => {
    const odd = createGame(3, { damage: 2 } as never);
    expect(Number.isFinite(odd.stats.maxHp)).toBe(true);
    expect(odd.rerolls).toBe(0);
    const wild = createGame(3, { ...emptyMeta(), cooldown: 500, reroll: 999 });
    expect(wild.stats.cooldown).toBeGreaterThan(0.5);
    expect(wild.rerolls).toBeLessThanOrEqual(META_DEFS.find((d) => d.id === 'reroll')!.max);
  });

});

describe('characters', () => {
  const stand = (id: (typeof CHARACTER_IDS)[number]) => {
    const w = createGame(7, emptyMeta(), id);
    chooseCard(w, 0);
    return w;
  };

  it('start with their own speed, hit points, pickup range and knockback', () => {
    const k = stand('kinesin'), d = stand('dynein');
    expect(k.character).toBe('kinesin');
    expect(d.character).toBe('dynein');
    expect(k.stats.speed).toBeGreaterThan(d.stats.speed);
    expect(d.stats.maxHp).toBeGreaterThan(k.stats.maxHp);
    expect(d.stats.magnet).toBeGreaterThan(k.stats.magnet);
    expect(k.stats.knock).toBeGreaterThan(d.stats.knock);
    for (const id of CHARACTER_IDS) {
      const w = stand(id);
      expect(w.player.hp).toBe(w.stats.maxHp);
      expect(w.stats.maxHp).toBe(Math.round(100 * CHARACTER_DEFS[id].hp));
    }
  });

  it('keep the difference after a perk card recalculates the stats', () => {
    const d = stand('dynein');
    applyCard(d, { kind: 'perk', id: 'maxhp' });
    expect(d.stats.maxHp).toBe(Math.round(100 * CHARACTER_DEFS.dynein.hp) + 15);
    expect(d.stats.magnet).toBeCloseTo(2.6 * 1.4, 5);
  });

  it('fall back to kinesin when the stored choice is not a character', () => {
    for (const bad of [undefined, null, 'macrophage', 3, {}, '__proto__']) {
      expect(createGame(3, emptyMeta(), bad).character).toBe('kinesin');
    }
  });

  it('push a hit enemy back further as kinesin than as dynein', () => {
    const speedAfterHit = (id: 'kinesin' | 'dynein') => {
      const w = stand(id);
      expect(spawnEnemy(w, EnemyType.Salesman, 6, 0)).toBe(true);
      expect(w.enemies.n).toBe(1);
      w.enemies.vx[0] = 0; w.enemies.vz[0] = 0;
      damageEnemy(w, 0, 1, { knock: 10, kx: 1, kz: 0 });
      return w.enemies.vx[0]!;
    };
    expect(speedAfterHit('kinesin')).toBeGreaterThan(speedAfterHit('dynein') * 1.2);
  });

  it('give the same run twice for the same character and a different one for the other', () => {
    const run = (id: 'kinesin' | 'dynein') => runBot(21, 60, undefined, { character: id });
    expect(run('dynein')).toEqual(run('dynein'));
    expect(run('dynein')).not.toEqual(run('kinesin'));
  });
});

describe('the cell', () => {
  const quiet = (id: 'kinesin' | 'dynein') => {
    const w = createGame(5, emptyMeta(), id);
    chooseCard(w, 0);
    w.weapons.length = 0;
    w.spawnAcc = -1e9; w.burstAcc = 1e9;
    w.player.hp = w.stats.maxHp = 1e6;
    w.rest.active = false; w.nextRestAt = 1e9;
    w.terrain.nextAt = 1e9;
    return w;
  };
  const lane = LANES.find((l) => l.r0 < 24 && l.r1 > 95)!;
  const onLane = (r: number) => ({ p: lanePoint(lane, r), h: laneHeading(lane, r) });
  const place = (w: ReturnType<typeof quiet>, p: { x: number; z: number }) => { w.player.x = p.x; w.player.z = p.z; };
  /** A spot at radius r with no lane within a few units of it, and the way straight out from there. */
  const gapAt = (r: number) => {
    const start = Math.atan2(onLane(r).p.z, onLane(r).p.x);
    for (let k = 1; k < 300; k++) {
      const a = start + k * 0.01, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if ([[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]].every(([dx, dz]) => laneAt(x + dx!, z + dz!) < 0)) return { x, z, ox: Math.cos(a), oz: Math.sin(a) };
    }
    throw new Error('no gap between lanes found');
  };
  const stepped = (w: ReturnType<typeof quiet>, dx: number, dz: number): number => {
    const x = w.player.x, z = w.player.z;
    stepWorld(w, { x: dx, z: dz });
    return Math.hypot(w.player.x - x, w.player.z - z);
  };

  it('keeps the walker inside the membrane however long it pushes outward', () => {
    const w = quiet('kinesin');
    for (let i = 0; i < 60 * 25; i++) stepWorld(w, { x: 1, z: 1 });
    expect(Math.hypot(w.player.x, w.player.z)).toBeLessThanOrEqual(CELL_RADIUS + 1e-3);
    expect(Math.hypot(w.player.x, w.player.z)).toBeGreaterThan(CELL_RADIUS - 1);
  });

  it('pulls any point back to the edge along its own direction and leaves inside points alone', () => {
    expect(discScale(3, 4, 10)).toBe(1);
    expect(discScale(30, 40, 10)).toBeCloseTo(0.2, 6);
    expect(discScale(0, 0, 10)).toBe(1);
  });

  it('places spawned enemies inside the membrane even when asked for a point outside it', () => {
    const w = quiet('kinesin');
    for (const [x, z] of [[200, 0], [-150, -150], [0, 999]] as const) {
      w.enemies.n = 0;
      expect(spawnEnemy(w, EnemyType.Salesman, x, z)).toBe(true);
      expect(Math.hypot(w.enemies.x[0]!, w.enemies.z[0]!)).toBeLessThanOrEqual(CELL_RADIUS + 1e-3);
    }
  });

  it('speeds kinesin up outward along a lane, and not inward, across a lane, or off it', () => {
    const { p, h } = onLane(30), g = gapAt(30);
    const run = (from: { x: number; z: number }, dx: number, dz: number) => { const w = quiet('kinesin'); place(w, from); return stepped(w, dx, dz); };
    const base = run(g, g.ox, g.oz);
    const out = run(p, h.x, h.z);
    const inward = run(p, -h.x, -h.z);
    const across = run(p, -h.z, h.x);
    expect(out / base).toBeCloseTo(MT_BOOST, 3);
    expect(inward / base).toBeCloseTo(1, 3);
    expect(across / base).toBeCloseTo(1, 3);
  });

  it('speeds dynein up inward along a lane and not outward', () => {
    const { p, h } = onLane(30), g = gapAt(30);
    const run = (from: { x: number; z: number }, dx: number, dz: number) => { const w = quiet('dynein'); place(w, from); return stepped(w, dx, dz); };
    const base = run(g, -g.ox, -g.oz);
    const inward = run(p, -h.x, -h.z);
    const outward = run(p, h.x, h.z);
    expect(inward / base).toBeCloseTo(MT_BOOST, 3);
    expect(outward / base).toBeCloseTo(1, 3);
  });

  it('gives no boost near the nucleus, where the lanes have not started, and reports it on the player', () => {
    const w = quiet('kinesin');
    const near = onLane(MT_INNER - 3);
    place(w, near.p);
    stepWorld(w, { x: near.h.x, z: near.h.z });
    expect(w.player.track).toBe(false);
    const { p, h } = onLane(30);
    place(w, p);
    stepWorld(w, { x: h.x, z: h.z });
    expect(w.player.track).toBe(true);
    stepWorld(w, { x: 0, z: 0 });
    expect(w.player.track).toBe(false);
    expect(onTrack(p.x, p.z, h.x, h.z, 1)).toBe(true);
    expect(onTrack(p.x, p.z, -h.x, -h.z, 1)).toBe(false);
  });

  it('stays deterministic with the boost in play', () => {
    const run = () => {
      const w = quiet('kinesin');
      const { p, h } = onLane(20);
      place(w, p);
      for (let i = 0; i < 300; i++) stepWorld(w, { x: h.x, z: h.z });
      return [w.player.x, w.player.z];
    };
    expect(run()).toEqual(run());
  });
});
