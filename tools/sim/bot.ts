import { chooseCard, createGame, createRng, stepWorld, type Input, type Rng, type World } from '../../src/sim/index.ts';

/** Steering bot: keep weapons in range of the horde while stepping away from close contact, and collect gems. */
export function botInput(w: World): Input {
  const p = w.player, e = w.enemies;
  let fx = 0, fz = 0;
  let nearest = -1, nearestD = Infinity;
  for (let i = 0; i < e.n; i++) {
    const dx = p.x - e.x[i]!, dz = p.z - e.z[i]!;
    const d2 = dx * dx + dz * dz;
    if (d2 < nearestD) { nearestD = d2; nearest = i; }
    if (d2 > 6 || d2 < 1e-4) continue;
    const k = 1 / d2;
    fx += dx * k * 1.5; fz += dz * k * 1.5;
  }
  if (nearest >= 0 && nearestD > 12) {
    const d = Math.sqrt(nearestD);
    fx += ((e.x[nearest]! - p.x) / d) * 0.5;
    fz += ((e.z[nearest]! - p.z) / d) * 0.5;
  }
  const g = w.gems;
  let best = -1, bestD = 100;
  for (let k = 0; k < g.n; k++) {
    const dx = g.x[k]! - p.x, dz = g.z[k]! - p.z, d2 = dx * dx + dz * dz;
    if (d2 < bestD) { bestD = d2; best = k; }
  }
  if (best >= 0) {
    const d = Math.sqrt(bestD) || 1;
    fx += ((g.x[best]! - p.x) / d) * 0.8;
    fz += ((g.z[best]! - p.z) / d) * 0.8;
  }
  const edge = 50;
  if (Math.abs(p.x) > edge) fx -= Math.sign(p.x) * 2;
  if (Math.abs(p.z) > edge) fz -= Math.sign(p.z) * 2;
  return { x: fx, z: fz };
}

export interface RunResult {
  seed: number;
  seconds: number;
  level: number;
  kills: number;
  weapons: string;
  maxEnemies: number;
  tailEnemies: number;
  died: boolean;
}

export interface BotOptions {
  /** Keeps the player alive so kills and crowd size measure build strength rather than kiting. */
  immortal?: boolean;
  tailSeconds?: number;
}

export function runBot(seed: number, maxSeconds: number, pick?: (w: World, rng: Rng) => number, opts: BotOptions = {}): RunResult {
  const w = createGame(seed);
  const rng = createRng(seed ^ 0x9e3779b9);
  let maxEnemies = 0;
  let tailSum = 0, tailTicks = 0;
  const tailFrom = maxSeconds - (opts.tailSeconds ?? 60);
  while (w.status !== 'dead' && w.time < maxSeconds) {
    if (w.status === 'choosing') {
      chooseCard(w, pick ? pick(w, rng) : rng.int(w.choices.length));
      continue;
    }
    if (opts.immortal) w.player.invuln = 1;
    stepWorld(w, botInput(w));
    w.events.length = 0;
    if (w.enemies.n > maxEnemies) maxEnemies = w.enemies.n;
    if (w.time >= tailFrom) { tailSum += w.enemies.n; tailTicks++; }
  }
  return {
    seed,
    seconds: Math.round(w.time * 10) / 10,
    level: w.level,
    kills: w.kills,
    weapons: w.weapons.map((x) => `${x.id}${x.level}`).join(','),
    maxEnemies,
    tailEnemies: tailTicks > 0 ? Math.round(tailSum / tailTicks) : 0,
    died: w.status === 'dead',
  };
}
