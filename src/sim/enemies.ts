import {
  DESPAWN_DIST, ENEMY_DAMP, ENEMY_SOFT_CAP, HELPER_BOOST, HELPER_MAX, HELPER_RADIUS, HELPER_RANGE_MAX, HELPER_RANGE_MIN, LISTERIA_EVERY,
  LISTERIA_LUNGE, LISTERIA_WIND, MAX_ENEMIES, PLAYER_RADIUS, SALMONELLA_COPY_HP, SALMONELLA_EVERY, SALMONELLA_MAX, SNEEZER_EVERY,
  SNEEZER_RANGE_MAX, SNEEZER_RANGE_MIN, SPAWN_RING_MAX, SPAWN_RING_MIN, CELL_RADIUS, REFORM_SPAWN_HP_FACTOR, FISSION,
} from './config.ts';
import { ENEMY_DEFS, EnemyType, isBossType, type EnemyTypeId } from './data.ts';
import { burstSize, contactScale, hpScale, spawnRate, speedScale } from './difficulty.ts';
import { hurtPlayer } from './combat.ts';
import { fightOf } from './fights.ts';
import { discScale } from './geometry.ts';
import { infectionHp, infectionRate, pickFromWeights, spawnWeights } from './spawnmix.ts';
import { spawnShot } from './shots.ts';
import { queryGrid } from './spatial.ts';
import type { World } from './world.ts';

/** Puts enemy `i` at (x, z), pulled back inside the membrane. */
function place(e: World['enemies'], i: number, x: number, z: number, snap: boolean): void {
  const s = discScale(x, z, CELL_RADIUS);
  e.x[i] = x * s;
  e.z[i] = z * s;
  if (snap) { e.px[i] = e.x[i]!; e.pz[i] = e.z[i]!; }
}

export function spawnEnemy(w: World, type: number, x: number, z: number, hpFactor = 1, reformed = false): boolean {
  const e = w.enemies;
  if (e.n >= MAX_ENEMIES) return false;
  const i = e.n++;
  const def = ENEMY_DEFS[type]!;
  place(e, i, x, z, true);
  e.vx[i] = 0; e.vz[i] = 0;
  // A boss's toughness is set by its own schedule, whatever the infection.
  e.maxHp[i] = e.hp[i] = def.hp * hpScale(w.time) * hpFactor * (isBossType(type) ? 1 : infectionHp(w.infection, def.group));
  e.power[i] = 1;
  e.chromosomes[i] = 0;
  e.type[i] = type;
  e.uid[i] = w.nextUid++;
  e.alive[i] = 1;
  e.mark[i] = 0; e.slow[i] = 0; e.flash[i] = 0; e.pin[i] = 0; e.acid[i] = 0; e.stun[i] = 0;
  e.reformed[i] = reformed ? 1 : 0;
  e.cd[i] = type === EnemyType.Sneezer ? w.rng.range(1, SNEEZER_EVERY) : type === EnemyType.Listeria ? w.rng.range(1, LISTERIA_EVERY) : type === EnemyType.Salmonella ? w.rng.range(1, SALMONELLA_EVERY) : 0;
  return true;
}

function pickType(w: World): EnemyTypeId {
  const weights = spawnWeights(w.time, w.infection, helpersAlive(w) < HELPER_MAX);
  return pickFromWeights(weights, w.rng.next()) as EnemyTypeId;
}

function helpersAlive(w: World): number {
  const e = w.enemies;
  let n = 0;
  for (let i = 0; i < e.n; i++) if (e.alive[i] && e.type[i] === EnemyType.Helper) n++;
  return n;
}

/** Slots of the helper viruses alive this tick; the aura only needs their positions, and nothing moves in or out of the arrays mid-tick. */
const HELPERS: number[] = [];

function ringPoint(w: World, angle: number): [number, number] {
  const r = w.rng.range(SPAWN_RING_MIN, SPAWN_RING_MAX);
  return [w.player.x + Math.cos(angle) * r, w.player.z + Math.sin(angle) * r];
}

/** At the cap, pressure must not vanish: move the enemy farthest from the player onto the ring. */
function recycleFarthest(w: World, x: number, z: number): void {
  const e = w.enemies, p = w.player;
  let best = -1, bestD = 14 * 14;
  for (let i = 0; i < e.n; i++) {
    if (!e.alive[i] || isBossType(e.type[i]!)) continue;
    const dx = e.x[i]! - p.x, dz = e.z[i]! - p.z, d = dx * dx + dz * dz;
    if (d > bestD) { bestD = d; best = i; }
  }
  if (best < 0) return;
  place(e, best, x, z, true);
  e.vx[best] = 0; e.vz[best] = 0;
}

export function updateSpawner(w: World, dt: number): void {
  const e = w.enemies;
  w.spawnAcc += spawnRate(w.time) * infectionRate(w.time, w.infection) * dt;
  while (w.spawnAcc >= 1) {
    w.spawnAcc -= 1;
    const [x, z] = ringPoint(w, w.rng.next() * Math.PI * 2);
    if (e.n >= ENEMY_SOFT_CAP) recycleFarthest(w, x, z);
    else spawnEnemy(w, pickType(w), x, z);
  }
  w.burstAcc -= dt;
  if (w.burstAcc <= 0) {
    w.burstAcc = 28;
    spawnBurst(w, 0);
  }
}

/** A tight group of one enemy type arriving from one side; `extra` adds to the usual size. */
export function spawnBurst(w: World, extra: number): void {
  const e = w.enemies;
  const center = w.rng.next() * Math.PI * 2;
  const type = pickType(w);
  const n = burstSize(w.time) + extra;
  for (let k = 0; k < n && e.n < ENEMY_SOFT_CAP + 40; k++) {
    const [x, z] = ringPoint(w, center + w.rng.range(-0.35, 0.35));
    spawnEnemy(w, type, x, z);
  }
}

export function updateReforms(w: World, dt: number): void {
  const r = w.reforms;
  for (let k = r.n - 1; k >= 0; k--) {
    r.time[k] = r.time[k]! - dt;
    if (r.time[k]! > 0) continue;
    if (spawnEnemy(w, r.type[k]!, r.x[k]!, r.z[k]!, REFORM_SPAWN_HP_FACTOR, true)) w.events.push({ t: 'reform', x: r.x[k]!, z: r.z[k]! });
    const last = --r.n;
    r.time[k] = r.time[last]!; r.x[k] = r.x[last]!; r.z[k] = r.z[last]!; r.type[k] = r.type[last]!;
  }
}

export function moveEnemies(w: World, dt: number): void {
  const e = w.enemies;
  const p = w.player;
  const speedMul = speedScale(w.time);
  const contactMul = contactScale(w.time);
  const damp = Math.max(0, 1 - ENEMY_DAMP * dt);
  const ironLock = w.timers.cloak > 0 ? 0 : 1;
  const despawn2 = DESPAWN_DIST * DESPAWN_DIST;
  HELPERS.length = 0;
  e.boostedRadius = 0;
  let salmonellas = 0;
  for (let i = 0; i < e.n; i++) {
    if (!e.alive[i]) continue;
    if (e.power[i]! > 1) e.boostedRadius = Math.max(e.boostedRadius, ENEMY_DEFS[e.type[i]!]!.radius * e.power[i]!);
    if (e.type[i] === EnemyType.Helper) HELPERS.push(i);
    else if (e.type[i] === EnemyType.Salmonella) salmonellas++;
  }
  const aura2 = HELPER_RADIUS * HELPER_RADIUS;
  for (let i = 0; i < e.n; i++) {
    if (!e.alive[i]) continue;
    e.px[i] = e.x[i]!; e.pz[i] = e.z[i]!;
    if (e.flash[i]! > 0) e.flash[i] = e.flash[i]! - dt;
    if (e.mark[i]! > 0) e.mark[i] = e.mark[i]! - dt;
    if (e.slow[i]! > 0) e.slow[i] = e.slow[i]! - dt;
    if (e.acid[i]! > 0) e.acid[i] = e.acid[i]! - dt;
    const stunned = e.stun[i]! > 0;
    if (stunned) e.stun[i] = e.stun[i]! - dt;
    const pinned = e.pin[i]! > 0;
    if (pinned) e.pin[i] = e.pin[i]! - dt;
    const def = ENEMY_DEFS[e.type[i]!]!;
    const boss = isBossType(e.type[i]!);
    const fight = boss ? fightOf(w, e.uid[i]!) : null;
    const power = e.power[i]!, rate = dt * power * (e.slow[i]! > 0 ? 0.35 : 1);
    let dx = p.x - e.x[i]!, dz = p.z - e.z[i]!;
    const d2 = dx * dx + dz * dz;
    if (d2 > despawn2 && !boss) {
      const [x, z] = ringPoint(w, w.rng.next() * Math.PI * 2);
      place(e, i, x, z, true);
      continue;
    }
    const d = Math.sqrt(d2) || 1;
    dx /= d; dz /= d;
    let sp = def.speed * power * speedMul * (e.slow[i]! > 0 ? 0.35 : 1) * (e.type[i] === EnemyType.Opportunist ? ironLock : 1) * (e.mark[i]! > 0 && !boss ? w.stats.markSlow : 1);
    // A divided piece is smaller but no slower: its pace goes by generation, not by power.
    if (fight?.kind === 'fission') sp *= FISSION.pace[fight.gen]! / power;
    if (HELPERS.length > 0 && !boss && e.type[i] !== EnemyType.Helper) {
      for (const h of HELPERS) {
        const hx = e.x[i]! - e.x[h]!, hz = e.z[i]! - e.z[h]!;
        const helperPower = e.power[h]!;
        if (hx * hx + hz * hz < aura2 * helperPower ** 2) { sp *= 1 + (HELPER_BOOST - 1) * helperPower; break; }
      }
    }
    if (stunned) {
      // Every behaviour clock holds still, so a stunned enemy neither lunges, splits nor spits.
      sp = 0;
    } else if (e.type[i] === EnemyType.Helper) {
      // Keeps its distance like the budding virus does, so the aura sits behind the front line.
      if (d < HELPER_RANGE_MIN * power) sp = -sp * 0.7;
      else if (d < HELPER_RANGE_MAX * power) sp = 0;
    } else if (e.type[i] === EnemyType.Listeria) {
      // Crawls while the timer is positive; then stands still for LISTERIA_WIND seconds (flashing) and lunges at where the walker is now.
      if (e.cd[i]! > 0) {
        e.cd[i] = e.cd[i]! - rate;
        if (e.cd[i]! <= 0) e.cd[i] = -LISTERIA_WIND;
      } else {
        sp = 0;
        e.flash[i] = 0.1;
        e.cd[i] = e.cd[i]! + rate;
        if (e.cd[i]! >= 0) {
          e.cd[i] = LISTERIA_EVERY;
          e.vx[i] = e.vx[i]! + dx * LISTERIA_LUNGE * ENEMY_DAMP * power;
          e.vz[i] = e.vz[i]! + dz * LISTERIA_LUNGE * ENEMY_DAMP * power;
        }
      }
    }
    if (e.type[i] === EnemyType.Salmonella && !stunned) {
      // Splits in two when the timer runs out and the field has room; slowing it slows the replication too.
      e.cd[i] = e.cd[i]! - rate;
      if (e.cd[i]! <= 0) {
        e.cd[i] = SALMONELLA_EVERY;
        if (salmonellas < SALMONELLA_MAX) {
          const a = w.rng.next() * Math.PI * 2;
          if (spawnEnemy(w, EnemyType.Salmonella, e.x[i]! + Math.cos(a) * 0.7, e.z[i]! + Math.sin(a) * 0.7, SALMONELLA_COPY_HP)) {
            salmonellas++;
            w.events.push({ t: 'reform', x: e.x[i]!, z: e.z[i]! });
          }
        }
      }
    }
    if (e.type[i] === EnemyType.Sneezer && !pinned && !stunned) {
      // Keeps its distance: closes in when far, backs away when near, and spits while holding position.
      if (d < SNEEZER_RANGE_MIN * power) sp = -sp * 0.7;
      else if (d < SNEEZER_RANGE_MAX * power) sp = 0;
      e.cd[i] = e.cd[i]! - rate;
      if (e.cd[i]! <= 0 && d < (SNEEZER_RANGE_MAX + 2) * power) {
        e.cd[i] = SNEEZER_EVERY;
        spawnShot(w, e.x[i]!, e.z[i]!, power);
      }
    }
    if (pinned || fight?.laser || fight?.move) { sp = 0; e.vx[i] = 0; e.vz[i] = 0; }
    place(e, i, e.x[i]! + (dx * sp + e.vx[i]!) * dt, e.z[i]! + (dz * sp + e.vz[i]!) * dt, false);
    e.vx[i] = e.vx[i]! * damp; e.vz[i] = e.vz[i]! * damp;
    const touch = def.radius * power + PLAYER_RADIUS;
    if (d2 < touch * touch && !stunned) hurtPlayer(w, def.contact * contactMul * power, e.type[i]!);
  }
  separate(w);
}

function separate(w: World): void {
  const e = w.enemies;
  const out = w.scratch;
  for (let i = 0; i < e.n; i++) {
    if (!e.alive[i]) continue;
    const boosted = e.power[i]! > 1;
    const ri = ENEMY_DEFS[e.type[i]!]!.radius * e.power[i]!;
    const range = boosted ? ri + Math.max(1.5, e.boostedRadius) : 1.1;
    const cnt = queryGrid(w.grid, e.x, e.z, e.x[i]!, e.z[i]!, range, out);
    for (let k = 0; k < cnt; k++) {
      const j = out[k]!;
      if (j === i || !e.alive[j]) continue;
      const otherBoosted = e.power[j]! > 1;
      if (boosted === otherBoosted ? j < i : !boosted) continue;
      const dx = e.x[i]! - e.x[j]!, dz = e.z[i]! - e.z[j]!;
      const min = ri + ENEMY_DEFS[e.type[j]!]!.radius * e.power[j]!;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min || d2 < 1e-6) continue;
      const d = Math.sqrt(d2);
      const push = ((min - d) / d) * 0.3;
      e.x[i] = e.x[i]! + dx * push; e.z[i] = e.z[i]! + dz * push;
      e.x[j] = e.x[j]! - dx * push; e.z[j] = e.z[j]! - dz * push;
    }
  }
}

export function compactEnemies(w: World): void {
  const e = w.enemies;
  for (let i = e.n - 1; i >= 0; i--) {
    if (e.alive[i]) continue;
    const last = --e.n;
    if (i === last) continue;
    e.x[i] = e.x[last]!; e.z[i] = e.z[last]!; e.px[i] = e.px[last]!; e.pz[i] = e.pz[last]!;
    e.vx[i] = e.vx[last]!; e.vz[i] = e.vz[last]!; e.hp[i] = e.hp[last]!; e.type[i] = e.type[last]!;
    e.maxHp[i] = e.maxHp[last]!; e.power[i] = e.power[last]!;
    e.chromosomes[i] = e.chromosomes[last]!;
    e.uid[i] = e.uid[last]!; e.alive[i] = e.alive[last]!; e.mark[i] = e.mark[last]!; e.slow[i] = e.slow[last]!;
    e.flash[i] = e.flash[last]!; e.reformed[i] = e.reformed[last]!; e.cd[i] = e.cd[last]!; e.pin[i] = e.pin[last]!; e.acid[i] = e.acid[last]!; e.stun[i] = e.stun[last]!;
  }
}
