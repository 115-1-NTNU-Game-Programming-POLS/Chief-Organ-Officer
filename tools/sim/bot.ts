import { chooseCard, createGame, createRng, hpMax, REST_RADIUS, stepWorld, type CharacterId, type InfectionId, type Input, type MasteryLevels, type MetaLevels, type Rng, type World } from '../../src/sim/index.ts';

/** Steering bot: keep weapons in range of the horde while stepping away from close contact, and collect gems. */
export function botInput(w: World, seekRest = false): Input {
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
  const s = w.shots;
  for (let k = 0; k < s.n; k++) {
    const dx = p.x - s.x[k]!, dz = p.z - s.z[k]!, d2 = dx * dx + dz * dz;
    if (d2 > 9 || d2 < 1e-4) continue;
    const kk = 2.5 / d2;
    fx += dx * kk; fz += dz * kk;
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
  if (seekRest && w.rest.active && w.loan !== null) {
    const dx = w.rest.x - p.x, dz = w.rest.z - p.z, d = Math.hypot(dx, dz);
    if (d < REST_RADIUS * 0.7 && nearestD > 6) return { x: 0, z: 0 };
    if (d > 0.1) { fx += (dx / d) * 1.6; fz += (dz / d) * 1.6; }
  }
  const dist = Math.hypot(p.x, p.z);
  if (dist > 50) { fx -= (p.x / dist) * 2; fz -= (p.z / dist) * 2; }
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
  /** Hit points lost to enemies and side effects; only meaningful with `heal`. */
  damageTaken: number;
  /** Seconds a loan was open during the run. */
  loaned: number;
  bosses: number;
}

export interface BotOptions {
  /** Keeps the player alive so kills and crowd size measure build strength rather than kiting. */
  immortal?: boolean;
  /** Refills hit points every tick but still takes hits, so `damageTaken` measures danger without ending the run. */
  heal?: boolean;
  seekRest?: boolean;
  character?: CharacterId;
  infection?: InfectionId;
  /** Permanent upgrade levels the run starts with. */
  meta?: MetaLevels;
  mastery?: MasteryLevels;
  tailSeconds?: number;
  /** Runs once, right after the opening weapon is chosen; used to hand out builds. */
  onStart?: (w: World) => void;
  /** Runs after every step of the simulation. */
  onTick?: (w: World) => void;
}

export function runBot(seed: number, maxSeconds: number, pick?: (w: World, rng: Rng) => number, opts: BotOptions = {}): RunResult {
  const w = createGame(seed, opts.meta, opts.character, opts.infection, opts.mastery);
  const rng = createRng(seed ^ 0x9e3779b9);
  let maxEnemies = 0;
  let tailSum = 0, tailTicks = 0, damageTaken = 0, loanedTicks = 0;
  const tailFrom = maxSeconds - (opts.tailSeconds ?? 60);
  while (w.status !== 'dead' && w.time < maxSeconds) {
    if (w.status === 'choosing') {
      const opening = w.choiceKind === 'opening';
      chooseCard(w, pick ? pick(w, rng) : rng.int(w.choices.length));
      if (opening) opts.onStart?.(w);
      continue;
    }
    if (opts.immortal) w.player.invuln = 1;
    const hpBefore = w.player.hp;
    stepWorld(w, botInput(w, opts.seekRest));
    if (opts.heal) {
      if (w.player.hp < hpBefore) damageTaken += hpBefore - w.player.hp;
      w.player.hp = hpMax(w);
      if ((w.status as string) === 'dead') w.status = 'running';
    }
    w.events.length = 0;
    opts.onTick?.(w);
    if (w.loan) loanedTicks++;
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
    damageTaken: Math.round(damageTaken),
    loaned: Math.round(loanedTicks / 60),
    bosses: w.boss.defeated,
  };
}
