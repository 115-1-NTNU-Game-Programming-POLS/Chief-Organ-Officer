import { MAX_PERK_LEVEL, MAX_WEAPON_LEVEL, MAX_WEAPONS } from './config.ts';
import { ADAPT, MARK_WEAPONS, PERK_IDS, WEAPON_IDS, type Card, type PerkId, type Stats, type WeaponId } from './data.ts';
import { pushEvent } from './combat.ts';
import { baseStats, createWorld, type World } from './world.ts';

export function xpNeeded(level: number): number {
  const n = level - 1;
  return Math.round(6 + 4 * n + 0.4 * n * n);
}

export function deriveStats(w: World): Stats {
  const s = baseStats();
  const l = w.perkLevels;
  s.speed *= 1 + 0.08 * l.speed;
  s.magnet *= 1 + 0.3 * l.magnet;
  s.damage *= 1 + 0.1 * l.damage;
  s.cooldown *= Math.pow(0.93, l.cooldown);
  s.area *= 1 + 0.1 * l.area;
  s.maxHp += 15 * l.maxhp;
  s.xpGain *= 1 + 0.12 * l.xp;
  s.regen += 0.35 * l.regen;
  s.markDuration *= 1 + 0.3 * l.mark;
  s.markDamage += 0.05 * l.mark;
  return s;
}

function hasMarkWeapon(w: World): boolean {
  return w.weapons.some((x) => MARK_WEAPONS.includes(x.id));
}

function weightedPick(w: World, pool: Array<{ card: Card; weight: number }>): Card {
  let total = 0;
  for (const p of pool) total += p.weight;
  let r = w.rng.next() * total;
  for (let i = 0; i < pool.length; i++) {
    r -= pool[i]!.weight;
    if (r <= 0 || i === pool.length - 1) return pool.splice(i, 1)[0]!.card;
  }
  throw new Error('empty card pool');
}

export function drawCards(w: World): Card[] {
  const pool: Array<{ card: Card; weight: number }> = [];
  for (const id of WEAPON_IDS) {
    const owned = w.weapons.find((x) => x.id === id);
    if (owned && owned.level < MAX_WEAPON_LEVEL) pool.push({ card: { kind: 'weapon', id, isNew: false }, weight: 3 });
    if (!owned && w.weapons.length < MAX_WEAPONS) pool.push({ card: { kind: 'weapon', id, isNew: true }, weight: 2.5 });
  }
  for (const id of PERK_IDS) if (w.perkLevels[id] < MAX_PERK_LEVEL) pool.push({ card: { kind: 'perk', id }, weight: 1.5 });
  if (pool.length < 3) {
    pool.push({ card: { kind: 'heal' }, weight: 1 });
    pool.push({ card: { kind: 'bonus' }, weight: 1 });
  }
  const picks: Card[] = [];
  while (picks.length < 3 && pool.length > 0) picks.push(weightedPick(w, pool));
  if (!hasMarkWeapon(w) && w.draws >= 1 && !picks.some((c) => c.kind === 'weapon' && MARK_WEAPONS.includes(c.id))) {
    const id: WeaponId = w.rng.pick(MARK_WEAPONS);
    picks[w.rng.int(picks.length)] = { kind: 'weapon', id, isNew: true };
  }
  w.draws++;
  return picks;
}

/** Three distinct starter weapons, at least one of which can mark enemies. */
export function drawOpening(w: World): Card[] {
  const pool: WeaponId[] = [...WEAPON_IDS];
  const picks: WeaponId[] = [];
  while (picks.length < 3) picks.push(pool.splice(w.rng.int(pool.length), 1)[0]!);
  if (!picks.some((id) => MARK_WEAPONS.includes(id))) picks[w.rng.int(picks.length)] = w.rng.pick(MARK_WEAPONS);
  return picks.map((id) => ({ kind: 'weapon', id, isNew: true }));
}

export function createGame(seed: number): World {
  const w = createWorld(seed);
  w.choices = drawOpening(w);
  w.choiceKind = 'opening';
  return w;
}

export function updateAdaptation(w: World): void {
  let total = 0;
  for (const id of WEAPON_IDS) {
    w.recent[id] *= ADAPT.decay;
    total += w.recent[id];
  }
  for (const id of WEAPON_IDS) {
    const share = total >= ADAPT.minTotal ? w.recent[id] / total : 0;
    w.adapt[id] = Math.max(0, Math.min(1, (share - ADAPT.freeShare) / (1 - ADAPT.freeShare))) * ADAPT.maxCut;
  }
}

export function applyCard(w: World, card: Card): void {
  switch (card.kind) {
    case 'weapon': {
      if (card.isNew) w.weapons.push({ id: card.id, level: 1, cd: 0.2 });
      else {
        const wp = w.weapons.find((x) => x.id === card.id);
        if (wp) wp.level = Math.min(MAX_WEAPON_LEVEL, wp.level + 1);
      }
      break;
    }
    case 'perk': {
      const before = w.stats.maxHp;
      w.perkLevels[card.id as PerkId]++;
      w.stats = deriveStats(w);
      if (card.id === 'maxhp') w.player.hp = Math.min(w.stats.maxHp, w.player.hp + (w.stats.maxHp - before));
      break;
    }
    case 'heal':
      w.player.hp = Math.min(w.stats.maxHp, w.player.hp + 40);
      break;
    case 'bonus':
      addXp(w, xpNeeded(w.level) * 0.3, true);
      break;
  }
}

function beginChoice(w: World): void {
  w.choices = drawCards(w);
  w.choiceKind = 'level';
  w.status = 'choosing';
  pushEvent(w, { t: 'levelup' });
}

export function addXp(w: World, amount: number, raw = false): void {
  w.xp += raw ? amount : amount * w.stats.xpGain;
  while (w.xp >= xpNeeded(w.level)) {
    w.xp -= xpNeeded(w.level);
    w.level++;
    w.pendingLevels++;
  }
  if (w.status === 'running' && w.pendingLevels > 0) {
    w.pendingLevels--;
    beginChoice(w);
  }
}

export function chooseCard(w: World, index: number): boolean {
  if (w.status !== 'choosing') return false;
  const card = w.choices[index];
  if (!card) return false;
  applyCard(w, card);
  w.choices = [];
  w.status = 'running';
  if (w.pendingLevels > 0) {
    w.pendingLevels--;
    beginChoice(w);
  }
  return true;
}

export function updateGems(w: World, dt: number): void {
  const g = w.gems, p = w.player;
  const magnet2 = w.stats.magnet * w.stats.magnet;
  const pickup2 = 0.8 * 0.8;
  for (let k = g.n - 1; k >= 0; k--) {
    const dx = p.x - g.x[k]!, dz = p.z - g.z[k]!, d2 = dx * dx + dz * dz;
    if (d2 < magnet2) g.pull[k] = 1;
    if (g.pull[k]) {
      const d = Math.sqrt(d2) || 1;
      const sp = 14 * dt;
      g.x[k] = g.x[k]! + (dx / d) * sp;
      g.z[k] = g.z[k]! + (dz / d) * sp;
    }
    if (d2 < pickup2) {
      pushEvent(w, { t: 'pickup', x: g.x[k]!, z: g.z[k]! });
      const v = g.value[k]!;
      const last = --g.n;
      g.x[k] = g.x[last]!; g.z[k] = g.z[last]!; g.value[k] = g.value[last]!; g.pull[k] = g.pull[last]!;
      addXp(w, v);
    }
  }
}
