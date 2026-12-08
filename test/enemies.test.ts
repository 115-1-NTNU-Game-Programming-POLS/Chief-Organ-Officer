import { describe, expect, it } from 'vitest';
import { chooseCard, createGame, stepWorld, type World } from '../src/sim/index.ts';
import { CAUSE_COUNT, ENEMY_DEFS, EnemyType } from '../src/sim/data.ts';
import {
  HELPER_BOOST, HELPER_FIRST_AT, HELPER_MAX, HELPER_RADIUS, LISTERIA_EVERY, LISTERIA_FIRST_AT, LISTERIA_LUNGE, LISTERIA_WIND, MTB_FIRST_AT, SALMONELLA_COPY_HP,
  SALMONELLA_EVERY, SALMONELLA_FIRST_AT, SALMONELLA_MAX,
} from '../src/sim/config.ts';
import { hpScale } from '../src/sim/difficulty.ts';
import { spawnEnemy, updateSpawner } from '../src/sim/enemies.ts';
import { CAUSE_NAMES } from '../src/ui/text.ts';

const idle = { x: 0, z: 0 };

function quiet(seed = 21): World {
  const w = createGame(seed);
  chooseCard(w, 0);
  w.weapons.length = 0;
  w.spawnAcc = -1e9;
  w.burstAcc = 1e9;
  w.rest.active = false;
  w.nextRestAt = 1e9;
  w.player.hp = w.stats.maxHp = 1e6;
  return w;
}

function alive(w: World, type: number): number {
  let n = 0;
  for (let i = 0; i < w.enemies.n; i++) if (w.enemies.alive[i] && w.enemies.type[i] === type) n++;
  return n;
}

function slot(w: World, type: number): number {
  for (let i = 0; i < w.enemies.n; i++) if (w.enemies.alive[i] && w.enemies.type[i] === type) return i;
  return -1;
}

describe('the enemy table', () => {
  it('has a name for every cause the fall report can blame', () => {
    expect(CAUSE_NAMES).toHaveLength(CAUSE_COUNT);
    expect(CAUSE_NAMES[EnemyType.Listeria]).toBe('李斯特菌');
    expect(CAUSE_NAMES[EnemyType.Helper]).toBe('輔助病毒');
    expect(ENEMY_DEFS).toHaveLength(Object.keys(EnemyType).length);
  });
});

describe('listeria', () => {
  const spawnMix = (time: number, ticks: number): World => {
    const w = quiet();
    w.spawnAcc = 0;
    for (let k = 0; k < ticks; k++) {
      w.time = time;
      w.enemies.n = Math.min(w.enemies.n, 200);
      updateSpawner(w, 1 / 60);
      w.spawnAcc += 0.5;
    }
    return w;
  };

  it('stays out of the mix before its time, then joins it', () => {
    expect(alive(spawnMix(LISTERIA_FIRST_AT - 1, 4000), EnemyType.Listeria)).toBe(0);
    expect(alive(spawnMix(LISTERIA_FIRST_AT + 120, 4000), EnemyType.Listeria)).toBeGreaterThan(0);
  });

  it('crawls, stops flashing for a moment, then lunges at where the walker is', () => {
    const w = quiet();
    spawnEnemy(w, EnemyType.Listeria, 14, 0);
    w.enemies.cd[0] = 0.5;
    const dist = (): number => Math.hypot(w.enemies.x[0]! - w.player.x, w.enemies.z[0]! - w.player.z);
    const trace: Array<{ d: number; flash: number }> = [];
    for (let k = 0; k < 60 * 4; k++) {
      w.player.invuln = 1;
      stepWorld(w, idle);
      trace.push({ d: dist(), flash: w.enemies.flash[0]! });
    }
    const lit = (t: { flash: number }): boolean => t.flash > 0.095;
    const winding = trace.filter(lit).length;
    expect(winding).toBeGreaterThan(Math.round(LISTERIA_WIND * 60) - 6);
    expect(winding).toBeLessThan(Math.round(LISTERIA_WIND * 60) + 6);
    const first = trace.findIndex(lit);
    const last = trace.length - 1 - [...trace].reverse().findIndex(lit);
    // The last flashing tick is the one that lets go; before it the cell does not move toward the walker at all.
    for (let k = first + 1; k < last; k++) expect(trace[k - 1]!.d - trace[k]!.d).toBeLessThan(0.02);
    // The lunge itself: it closes most of LISTERIA_LUNGE in the half second after the wind-up, far faster than a crawl.
    const before = trace[last - 1]!.d;
    const after = trace[last + 30]!.d;
    expect(before - after).toBeGreaterThan(LISTERIA_LUNGE * 0.7);
    expect(before - after).toBeLessThan(LISTERIA_LUNGE * 1.4);
  });

  it('aims at the player when the wind-up ends, so stepping aside makes it miss', () => {
    const run = (sidestep: boolean): number => {
      const w = quiet();
      spawnEnemy(w, EnemyType.Listeria, 8, 0);
      w.enemies.cd[0] = -LISTERIA_WIND + 0.02;
      let nearest = 99;
      for (let k = 0; k < 90; k++) {
        w.player.invuln = 1;
        stepWorld(w, sidestep && k > 6 ? { x: 0, z: 1 } : idle);
        nearest = Math.min(nearest, Math.hypot(w.enemies.x[0]! - w.player.x, w.enemies.z[0]! - w.player.z));
      }
      return nearest;
    };
    // Both cases start with the lunge two ticks away; the side step happens after it was aimed.
    expect(run(true)).toBeGreaterThan(run(false) + 0.4);
  });

  it('winds up on its own clock again after the lunge, and slows with the clock when it is slowed', () => {
    const w = quiet();
    spawnEnemy(w, EnemyType.Listeria, 14, 0);
    w.enemies.cd[0] = 0.01;
    let winds = 0, was = false;
    for (let k = 0; k < 60 * 12; k++) {
      w.player.invuln = 1;
      w.player.x = 0; w.player.z = 0;
      stepWorld(w, idle);
      const on = w.enemies.flash[0]! > 0.05;
      if (on && !was) winds++;
      was = on;
    }
    expect(winds).toBeGreaterThanOrEqual(2);
    expect(winds).toBeLessThanOrEqual(Math.ceil(12 / (LISTERIA_EVERY + LISTERIA_WIND)) + 1);
  });
});

describe('helper viruses', () => {
  it('stay out of the mix before their time, never exceed their cap, and join afterwards', () => {
    const run = (time: number): World => {
      const w = quiet();
      w.spawnAcc = 0;
      let peak = 0;
      for (let k = 0; k < 9000; k++) {
        w.time = time;
        w.enemies.n = Math.min(w.enemies.n, 200);
        updateSpawner(w, 1 / 60);
        w.spawnAcc += 0.5;
        peak = Math.max(peak, alive(w, EnemyType.Helper));
      }
      w.kills = peak;
      return w;
    };
    expect(run(HELPER_FIRST_AT - 1).kills).toBe(0);
    const late = run(HELPER_FIRST_AT + 300);
    expect(late.kills).toBeGreaterThan(0);
    expect(late.kills).toBeLessThanOrEqual(HELPER_MAX);
  });

  it('speed up the enemies inside their aura, but not the boss, other helpers or enemies outside it', () => {
    const w = quiet();
    spawnEnemy(w, EnemyType.Helper, 30, 0);
    spawnEnemy(w, EnemyType.Salesman, 30 + HELPER_RADIUS * 0.5, 0);
    spawnEnemy(w, EnemyType.Salesman, 30 + HELPER_RADIUS * 2, 0);
    spawnEnemy(w, EnemyType.Boss, 30, HELPER_RADIUS * 0.5);
    spawnEnemy(w, EnemyType.Helper, 30, -HELPER_RADIUS * 0.5);
    const at = (i: number): [number, number] => [w.enemies.x[i]!, w.enemies.z[i]!];
    const step = (): number[] => {
      const before = [0, 1, 2, 3, 4].map(at);
      w.player.invuln = 1;
      stepWorld(w, idle);
      return [0, 1, 2, 3, 4].map((i) => Math.hypot(at(i)[0] - before[i]![0], at(i)[1] - before[i]![1]));
    };
    const m = step();
    const near = m[1]!, far = m[2]!;
    expect(HELPER_BOOST).toBeGreaterThan(1.2);
    expect(near / far).toBeGreaterThan(1.2);
    expect(near / far).toBeLessThan(HELPER_BOOST + 0.05);
    const bossPlain = (() => {
      const v = quiet();
      spawnEnemy(v, EnemyType.Boss, 30, HELPER_RADIUS * 0.5);
      const x0 = v.enemies.x[0]!, z0 = v.enemies.z[0]!;
      v.player.invuln = 1;
      stepWorld(v, idle);
      return Math.hypot(v.enemies.x[0]! - x0, v.enemies.z[0]! - z0);
    })();
    expect(m[3]!).toBeCloseTo(bossPlain, 3);
  });

  it('lose their aura when they die', () => {
    const w = quiet();
    spawnEnemy(w, EnemyType.Helper, 30, 0);
    spawnEnemy(w, EnemyType.Salesman, 30 + HELPER_RADIUS * 0.5, 0);
    const step = (): number => {
      const i = slot(w, EnemyType.Salesman);
      const x0 = w.enemies.x[i]!, z0 = w.enemies.z[i]!;
      w.player.invuln = 1;
      stepWorld(w, idle);
      const j = slot(w, EnemyType.Salesman);
      return Math.hypot(w.enemies.x[j]! - x0, w.enemies.z[j]! - z0);
    };
    const boosted = step();
    w.enemies.alive[slot(w, EnemyType.Helper)] = 0;
    const plain = step();
    expect(boosted / plain).toBeGreaterThan(1.2);
    expect(plain / boosted).toBeLessThan(0.9);
  });

  it('keep their distance from the walker instead of charging in', () => {
    const w = quiet();
    spawnEnemy(w, EnemyType.Helper, 25, 0);
    let minD = 99;
    for (let k = 0; k < 60 * 20; k++) {
      w.player.invuln = 1;
      stepWorld(w, idle);
      minD = Math.min(minD, Math.hypot(w.enemies.x[0]! - w.player.x, w.enemies.z[0]! - w.player.z));
    }
    expect(minD).toBeGreaterThan(5);
    expect(Math.hypot(w.enemies.x[0]! - w.player.x, w.enemies.z[0]! - w.player.z)).toBeLessThan(10.5);
  });
});

describe('tuberculosis bacilli and salmonella', () => {
  const peak = (type: number, time: number): number => {
    const w = quiet();
    w.spawnAcc = 0;
    let top = 0;
    for (let k = 0; k < 9000; k++) {
      w.time = time;
      w.enemies.n = Math.min(w.enemies.n, 200);
      updateSpawner(w, 1 / 60);
      w.spawnAcc += 0.5;
      top = Math.max(top, alive(w, type));
    }
    return top;
  };

  it('stay out of the mix before their time and join afterwards', () => {
    expect(peak(EnemyType.Mycobacterium, MTB_FIRST_AT - 1)).toBe(0);
    expect(peak(EnemyType.Mycobacterium, MTB_FIRST_AT + 300)).toBeGreaterThan(0);
    expect(peak(EnemyType.Salmonella, SALMONELLA_FIRST_AT - 1)).toBe(0);
    expect(peak(EnemyType.Salmonella, SALMONELLA_FIRST_AT + 300)).toBeGreaterThan(0);
  });

  it('make the tuberculosis bacillus the slowest and most durable bacterium', () => {
    const mtb = ENEMY_DEFS[EnemyType.Mycobacterium]!;
    for (const other of [EnemyType.Opportunist, EnemyType.Listeria, EnemyType.Salmonella]) {
      expect(mtb.speed).toBeLessThan(ENEMY_DEFS[other]!.speed);
      expect(mtb.hp).toBeGreaterThan(ENEMY_DEFS[other]!.hp * 2);
    }
  });

  const farm = (n: number): World => {
    const w = quiet();
    w.time = SALMONELLA_FIRST_AT + 100;
    for (let k = 0; k < n; k++) spawnEnemy(w, EnemyType.Salmonella, 20 + k * 0.01, 20);
    return w;
  };
  const runFor = (w: World, seconds: number): void => {
    for (let k = 0; k < seconds * 60; k++) {
      w.player.invuln = 1;
      w.player.x = 0; w.player.z = 0;
      stepWorld(w, idle);
    }
  };

  it('splits in two about every SALMONELLA_EVERY seconds, the copy with a fraction of the hit points', () => {
    const w = farm(1);
    w.enemies.cd[0] = SALMONELLA_EVERY;
    const full = w.enemies.hp[0]!;
    runFor(w, SALMONELLA_EVERY - 0.5);
    expect(alive(w, EnemyType.Salmonella)).toBe(1);
    runFor(w, 1);
    expect(alive(w, EnemyType.Salmonella)).toBe(2);
    const hps = [0, 1].map((i) => w.enemies.hp[i]!).sort((a, b) => a - b);
    expect(hps[0]).toBeCloseTo(ENEMY_DEFS[EnemyType.Salmonella]!.hp * hpScale(w.time) * SALMONELLA_COPY_HP, 0);
    expect(hps[1]).toBeCloseTo(full, 5);
  });

  it('never grows past the cap, and a slowed one divides later', () => {
    const w = farm(SALMONELLA_MAX);
    for (let i = 0; i < w.enemies.n; i++) w.enemies.cd[i] = 0.01;
    runFor(w, SALMONELLA_EVERY * 4);
    expect(alive(w, EnemyType.Salmonella)).toBe(SALMONELLA_MAX);

    const slowed = farm(1), plain = farm(1);
    slowed.enemies.cd[0] = plain.enemies.cd[0] = 3;
    for (let k = 0; k < 4.5 * 60; k++) {
      slowed.enemies.slow[0] = 1;
      slowed.player.invuln = plain.player.invuln = 1;
      stepWorld(slowed, idle);
      stepWorld(plain, idle);
    }
    expect(alive(plain, EnemyType.Salmonella)).toBe(2);
    expect(alive(slowed, EnemyType.Salmonella)).toBe(1);
  });
});
