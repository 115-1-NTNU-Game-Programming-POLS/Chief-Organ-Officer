import { DECLINE_HEAL, LEVEL_CAP, MAX_PERK_LEVEL, MAX_WEAPON_LEVEL, MAX_WEAPONS, UPGRADES_PER_DECISION } from './config.ts';
import {
  ADAPT, ADVANCE_AT, ADVANCE_DEF, ADVANCE_DEFS, BASE_WEAPON_IDS, CHARACTER_DEFS, resolveAdvance, cortisol, DUTY_MOD_BIT, DUTY_MOD_MIN_LEVEL, DUTY_MODS, MAX_MODS_PER_DUTY, MAX_MODS_PER_WEAPON, MOD_BIT, MOD_MIN_LEVEL, modClashes, modCount, MODS, DECISION_DEF, LOAN_EXTEND, DECISION_TIER_WEIGHT, DECISIONS, DUTY_IDS, EnemyType, isCharacter, isStrong, MARK_WEAPONS,
  INFECTION_IDS, MAX_DUTIES, DUTY_TRACKS, WEAPON_TRACKS, emptySteps, openTracks, stepsOf, totalSteps, PERK_IDS, WEAPON_IDS, type BaseWeaponId, type Steps, type TrackDef, type TrackKey, type Card, type DecisionId, type InfectionId, type PerkId, type Stats, type WeaponId,
} from './data.ts';
import { damageEnemy, pushEvent, xpMul } from './combat.ts';
import { hpMax, openLoan, repayLoan } from './loan.ts';
import { masteryRoom, sanitizeMastery, type MasteryId, type MasteryLevels } from './mastery.ts';
import { META_STEP, sanitizeMeta, type MetaLevels } from './meta.ts';
import { baseStats, createWorld, type World } from './world.ts';

/** Weight of the upgrade cards of one owned weapon or duty in a draw, shared out over the routes it still has open. */
const UPGRADE_WEIGHT = { weapon: 3, duty: 2 } as const;

/** A card now moves one route rather than the whole weapon, so each is worth less and the levels come a little sooner. */
const XP_SCALE = 0.85;

export function xpNeeded(level: number): number {
  const n = level - 1;
  return Math.round((6 + 4 * n + 0.4 * n * n) * XP_SCALE);
}

export function deriveStats(w: World): Stats {
  const s = baseStats();
  const c = CHARACTER_DEFS[w.character];
  s.speed *= c.speed;
  s.magnet *= c.magnet;
  s.knock *= c.knock;
  s.maxHp = Math.round(s.maxHp * c.hp);
  const l = w.perkLevels;
  s.speed *= 1 + 0.1 * l.speed;
  s.guard += 0.15 * l.speed;
  s.magnet *= 1 + 0.3 * l.magnet;
  s.gemHeal += 0.02 * l.magnet;
  s.damage *= 1 + 0.1 * l.damage;
  s.cooldown *= Math.pow(0.93, l.cooldown);
  s.area *= 1 + 0.1 * l.area;
  s.maxHp += 15 * l.maxhp;
  s.xpGain *= 1 + 0.12 * l.xp;
  s.regen += 0.35 * l.regen;
  s.markDuration *= (1 + 0.5 * l.mark) * (w.mods.precise > 0 ? 1.5 : 1);
  s.markDamage += 0.15 * l.mark;
  s.markSlow *= 1 - 0.07 * l.mark;
  const m = w.meta;
  s.damage *= 1 + META_STEP.damage * m.damage;
  s.area *= 1 + META_STEP.area * m.area;
  s.xpGain *= 1 + META_STEP.xp * m.xp;
  s.cooldown *= Math.pow(1 - META_STEP.cooldown, m.cooldown);
  s.maxHp += META_STEP.maxhp * m.maxhp;
  s.speed *= 1 + META_STEP.speed * m.speed;
  s.knock *= 1 + META_STEP.knock * m.knock;
  s.magnet *= 1 + META_STEP.magnet * m.magnet;
  s.regen += META_STEP.regen * m.regen;
  s.gemHeal += META_STEP.gemheal * m.gemheal;
  const a = w.adv;
  s.speed *= 1 + a.speed;
  s.magnet *= 1 + a.magnet;
  s.knock *= 1 + a.knock;
  s.damage *= 1 + a.damage;
  s.area *= 1 + a.area;
  s.xpGain *= 1 + a.xp;
  s.regen += a.regen;
  s.maxHp = Math.round(s.maxHp * (1 + a.hp));
  return s;
}

/** Base weapons held; the strong ones come from life decisions and do not use a slot. */
export function weaponSlotsUsed(w: World): number {
  let n = 0;
  for (const x of w.weapons) if (!isStrong(x.id)) n++;
  return n;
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

/** Steps past the usual end of a route, or levels past the usual cap, that the run's masteries have opened for one item. */
export const roomOf = (w: World, id: MasteryId): number => masteryRoom(w.mastery[id], id);

export function drawCards(w: World): Card[] {
  const pool: Array<{ card: Card; weight: number }> = [];
  for (const id of WEAPON_IDS) {
    const owned = w.weapons.find((x) => x.id === id);
    if (owned && isStrong(id) && owned.level < MAX_WEAPON_LEVEL + roomOf(w, id)) pool.push({ card: { kind: 'weapon', id, isNew: false }, weight: 3 });
    if (owned && !isStrong(id)) {
      const open = openTracks(owned, WEAPON_TRACKS[id as BaseWeaponId], roomOf(w, id));
      for (const t of open) pool.push({ card: { kind: 'weapon', id, isNew: false, track: t.key }, weight: UPGRADE_WEIGHT.weapon / open.length });
    }
    if (!owned && !isStrong(id) && weaponSlotsUsed(w) < MAX_WEAPONS) pool.push({ card: { kind: 'weapon', id, isNew: true }, weight: 2.5 });
  }
  for (const wp of w.weapons) {
    if (isStrong(wp.id) || wp.level < MOD_MIN_LEVEL || modCount(wp) >= MAX_MODS_PER_WEAPON) continue;
    const open = MODS.filter((m) => m.weapon === wp.id && (wp.mods & MOD_BIT[m.id]) === 0 && !modClashes(wp, m.id));
    if (open.length > 0) pool.push({ card: { kind: 'mod', id: w.rng.pick(open).id }, weight: 2.2 });
  }
  for (const d of w.duties) {
    if (d.level < DUTY_MOD_MIN_LEVEL || modCount(d) >= MAX_MODS_PER_DUTY) continue;
    const open = DUTY_MODS.filter((m) => m.duty === d.id && (d.mods & DUTY_MOD_BIT[m.id]) === 0);
    if (open.length > 0) pool.push({ card: { kind: 'dutymod', id: w.rng.pick(open).id }, weight: 2 });
  }
  for (const id of DUTY_IDS) {
    const owned = w.duties.find((x) => x.id === id);
    if (owned) {
      const open = openTracks(owned, DUTY_TRACKS[id], roomOf(w, id));
      for (const t of open) pool.push({ card: { kind: 'duty', id, isNew: false, track: t.key }, weight: UPGRADE_WEIGHT.duty / open.length });
    }
    if (!owned && w.duties.length < MAX_DUTIES) pool.push({ card: { kind: 'duty', id, isNew: true }, weight: 1.6 });
  }
  for (const id of PERK_IDS) if (w.perkLevels[id] < MAX_PERK_LEVEL + roomOf(w, id)) pool.push({ card: { kind: 'perk', id }, weight: 1.5 });
  if (pool.length < 3) {
    pool.push({ card: { kind: 'heal' }, weight: 1 });
    pool.push({ card: { kind: 'bonus' }, weight: 1 });
  }
  const picks: Card[] = [];
  while (picks.length < 3 && pool.length > 0) picks.push(weightedPick(w, pool));
  if (!hasMarkWeapon(w) && w.draws >= 1 && weaponSlotsUsed(w) < MAX_WEAPONS && !picks.some((c) => c.kind === 'weapon' && MARK_WEAPONS.includes(c.id))) {
    const id: WeaponId = w.rng.pick(MARK_WEAPONS);
    picks[w.rng.int(picks.length)] = { kind: 'weapon', id, isNew: true };
  }
  w.draws++;
  return picks;
}

export function advanceDue(w: World): boolean {
  return w.rank < ADVANCE_AT.length && w.level >= ADVANCE_AT[w.rank]!;
}

/** First tier: three of the character's branches; second tier: the one branch taken, grown to its full form. */
export function drawAdvance(w: World): Card[] {
  if (w.rank >= 1 && w.branch !== '') return [{ kind: 'advance', id: w.branch, tier: 2 }];
  const pool = ADVANCE_DEFS.filter((d) => d.character === w.character);
  const picks: Card[] = [];
  while (picks.length < 3 && pool.length > 0) picks.push({ kind: 'advance', id: pool.splice(w.rng.int(pool.length), 1)[0]!.id, tier: 1 });
  return picks;
}

function openAdvance(w: World): void {
  w.choices = drawAdvance(w);
  w.choiceKind = 'advance';
  w.status = 'choosing';
  pushEvent(w, { t: 'levelup' });
}

/**
 * Three distinct starter weapons, at least one of which can mark enemies. The leash is left out unless the run is a viral
 * infection: it acts on viruses only, and a run that has none yet would have nothing to kill and so no way to level.
 */
export function drawOpening(w: World): Card[] {
  const pool: WeaponId[] = BASE_WEAPON_IDS.filter((id) => id !== 'tetherin' || w.infection === 'viral');
  const picks: WeaponId[] = [];
  while (picks.length < 3) picks.push(pool.splice(w.rng.int(pool.length), 1)[0]!);
  if (!picks.some((id) => MARK_WEAPONS.includes(id))) picks[w.rng.int(picks.length)] = w.rng.pick(MARK_WEAPONS);
  return picks.map((id) => ({ kind: 'weapon', id, isNew: true }));
}

/** The infection a seed brings: a hash of the seed, so a given seed always brings the same one and the run's random stream is left alone. */
export function infectionFor(seed: number): InfectionId {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  return INFECTION_IDS[((h ^ (h >>> 16)) >>> 0) % INFECTION_IDS.length]!;
}

export function createGame(seed: number, meta?: MetaLevels, character?: unknown, infection?: InfectionId, mastery?: MasteryLevels): World {
  const w = createWorld(seed);
  if (isCharacter(character)) w.character = character;
  if (infection) w.infection = infection;
  if (mastery) w.mastery = sanitizeMastery(mastery);
  if (meta) {
    w.meta = sanitizeMeta(meta);
    w.rerolls = w.meta.reroll;
  }
  w.stats = deriveStats(w);
  w.player.hp = w.stats.maxHp;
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

function eligible(w: World, id: DecisionId): boolean {
  const def = DECISION_DEF[id];
  if (def.loan !== undefined && w.loan) return false;
  if (def.weapon) return !w.weapons.some((x) => x.id === def.weapon);
  switch (id) {
    case 'walk':
    case 'friend':
      return w.loan !== null;
    case 'rollover':
      return w.loan !== null && !w.loan.extended;
    case 'doctor':
      return w.mods.precise === 0;
    default:
      return true;
  }
}

/** Three life decisions: higher tiers unlock with later decisions, and at least one is free of overdraft. */
export function drawDecisions(w: World): Card[] {
  w.lifeChoices++;
  const maxTier = Math.min(2, w.lifeChoices - 1);
  const pool: Array<{ card: Card; weight: number; loan: boolean }> = [];
  for (const d of DECISIONS) {
    if (d.tier > maxTier || !eligible(w, d.id)) continue;
    const weight = DECISION_TIER_WEIGHT[d.tier] * (d.field ? (d.loan === undefined ? 3 : 2) : 1);
    pool.push({ card: { kind: 'decision', id: d.id }, weight, loan: d.loan !== undefined });
  }
  const free = pool.filter((p) => !p.loan);
  const picks: Array<{ card: Card; weight: number; loan: boolean }> = [];
  while (picks.length < 3 && pool.length > 0) {
    let total = 0;
    for (const p of pool) total += p.weight;
    let r = w.rng.next() * total, at = pool.length - 1;
    for (let i = 0; i < pool.length; i++) { r -= pool[i]!.weight; if (r <= 0) { at = i; break; } }
    picks.push(pool.splice(at, 1)[0]!);
  }
  if (!picks.some((p) => !p.loan)) {
    const rescue = free[w.rng.int(free.length)];
    if (rescue) picks[picks.length - 1] = rescue;
  }
  return [...picks.map((p) => p.card), { kind: 'decline' }];
}

function heal(w: World, fraction: number): void {
  w.player.hp = Math.min(hpMax(w), w.player.hp + w.stats.maxHp * fraction);
}

/** Takes one step on a route: the named one, or the first still open when none is named. The level follows the steps. */
function takeStep(item: { level: number; steps?: Steps }, tracks: readonly TrackDef[], room: number, key?: TrackKey): void {
  const open = openTracks(item, tracks, room);
  const pick = open.find((t) => t.key === key) ?? open[0];
  if (!pick) return;
  const from = stepsOf(item), st = emptySteps();
  for (const t of tracks) st[t.key] = Math.min(t.max + room, from[t.key]);
  st[pick.key]++;
  item.steps = st;
  item.level = 1 + totalSteps(st);
}

/** What the card being applied cost in experience: the last level gained, which at the cap is a forge redraw. */
function cardCost(w: World): number {
  return w.level > 1 ? xpNeeded(Math.min(w.level, LEVEL_CAP) - 1) : 0;
}

function credit(w: World, id: WeaponId): void {
  const wp = w.weapons.find((x) => x.id === id);
  if (wp) wp.spent = (wp.spent ?? 0) + cardCost(w);
}

function addWeapon(w: World, id: WeaponId): void {
  w.weapons.push({ id, level: 1, spent: cardCost(w), ...(isStrong(id) ? {} : { steps: emptySteps() }), cd: id === 'cortisol' ? cortisol(1).cycle - 1 : id === 'cytokine' ? 0 : 0.2, aux: 0, mods: 0, skin: 0 });
}

function applyDecision(w: World, id: DecisionId): void {
  const def = DECISION_DEF[id];
  const t = w.timers;
  if (def.weapon) addWeapon(w, def.weapon);
  openLoan(w, id);
  switch (id) {
    case 'electrolyte':
      heal(w, 0.4);
      t.sick = 0;
      break;
    case 'walk':
      repayLoan(w);
      t.disarm = 3;
      break;
    case 'sickleave':
      heal(w, 0.3);
      t.shield = 60;
      break;
    case 'doctor':
      w.mods.precise = 1;
      w.stats = deriveStats(w);
      if (!w.weapons.some((x) => x.id === 'antibody') && weaponSlotsUsed(w) < MAX_WEAPONS) addWeapon(w, 'antibody');
      break;
    case 'friend':
      repayLoan(w);
      heal(w, 0.2);
      t.suppress = 0;
      t.sick = 0;
      break;
    case 'rollover':
      if (w.loan) { w.loan.left += LOAN_EXTEND; w.loan.extended = true; }
      break;
  }
}

export function applyCard(w: World, card: Card): void {
  switch (card.kind) {
    case 'decision':
      applyDecision(w, card.id);
      break;
    case 'decline':
      w.player.hp = Math.min(hpMax(w), w.player.hp + w.stats.maxHp * DECLINE_HEAL);
      break;
    case 'duty': {
      if (card.isNew) w.duties.push({ id: card.id, level: 1, steps: emptySteps(), cd: 3, mods: 0, skin: 0 });
      else {
        const d = w.duties.find((x) => x.id === card.id);
        if (d) takeStep(d, DUTY_TRACKS[card.id], roomOf(w, d.id), card.track);
      }
      break;
    }
    case 'weapon': {
      if (card.isNew) addWeapon(w, card.id);
      else {
        const wp = w.weapons.find((x) => x.id === card.id);
        if (wp && isStrong(wp.id)) wp.level = Math.min(MAX_WEAPON_LEVEL + roomOf(w, wp.id), wp.level + 1);
        else if (wp) takeStep(wp, WEAPON_TRACKS[wp.id as BaseWeaponId], roomOf(w, wp.id), card.track);
        credit(w, card.id);
      }
      break;
    }
    case 'dutymod': {
      const def = DUTY_MODS.find((m) => m.id === card.id)!;
      const d = w.duties.find((x) => x.id === def.duty);
      if (d) { d.mods |= DUTY_MOD_BIT[def.id]; d.skin = def.skin; }
      break;
    }
    case 'mod': {
      const def = MODS.find((m) => m.id === card.id)!;
      const wp = w.weapons.find((x) => x.id === def.weapon);
      if (wp) { wp.mods |= MOD_BIT[def.id]; wp.skin = def.skin; credit(w, def.weapon); }
      break;
    }
    case 'advance': {
      const before = w.stats.maxHp;
      w.branch = card.id;
      w.rank = card.tier;
      w.adv = resolveAdvance(w.branch, w.rank);
      w.stats = deriveStats(w);
      w.player.hp = Math.min(hpMax(w), w.player.hp + Math.max(0, w.stats.maxHp - before));
      w.advCd = 0;
      pushEvent(w, { t: 'advance', x: w.player.x, z: w.player.z, skin: ADVANCE_DEF[card.id].skin });
      break;
    }
    case 'perk': {
      const before = w.stats.maxHp;
      w.perkLevels[card.id as PerkId]++;
      w.stats = deriveStats(w);
      if (card.id === 'maxhp') w.player.hp = Math.min(hpMax(w), w.player.hp + (w.stats.maxHp - before));
      break;
    }
    case 'heal':
      w.player.hp = Math.min(hpMax(w), w.player.hp + 40);
      break;
    case 'bonus':
      addXp(w, xpNeeded(w.level) * 0.3, true);
      break;
  }
}

function beginChoice(w: World): void {
  w.upgrades++;
  const decision = w.upgrades % UPGRADES_PER_DECISION === 0;
  w.choices = decision ? drawDecisions(w) : drawCards(w);
  w.choiceKind = decision ? 'decision' : 'level';
  w.status = 'choosing';
  pushEvent(w, { t: 'levelup' });
}

export function addXp(w: World, amount: number, raw = false): void {
  const gained = raw ? amount : amount * xpMul(w);
  if (w.level >= LEVEL_CAP && w.pendingLevels === 0) {
    w.bank += gained;
    return;
  }
  w.xp += gained;
  while (w.level < LEVEL_CAP && w.xp >= xpNeeded(w.level)) {
    w.xp -= xpNeeded(w.level);
    w.level++;
    w.pendingLevels++;
    if (w.meta.levelheal > 0) w.player.hp = Math.min(hpMax(w), w.player.hp + META_STEP.levelheal * w.meta.levelheal);
  }
  if (w.level >= LEVEL_CAP) {
    w.bank += w.xp;
    w.xp = 0;
  }
  if (w.status === 'running' && w.pendingLevels > 0) {
    w.pendingLevels--;
    beginChoice(w);
  }
}

/** Redraws the current upgrade or decision cards, once per reroll earned in the meta upgrades. */
export function rerollChoices(w: World): boolean {
  if (w.status !== 'choosing' || w.choiceKind === 'opening' || w.choiceKind === 'advance' || w.rerolls <= 0) return false;
  w.rerolls--;
  if (w.choiceKind === 'decision') {
    w.lifeChoices--;
    w.choices = drawDecisions(w);
  } else {
    w.choices = drawCards(w);
  }
  return true;
}

export function chooseCard(w: World, index: number): boolean {
  if (w.status !== 'choosing') return false;
  const card = w.choices[index];
  if (!card) return false;
  applyCard(w, card);
  w.choices = [];
  w.status = 'running';
  if (advanceDue(w)) {
    openAdvance(w);
    return true;
  }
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
      if (w.stats.gemHeal > 0) p.hp = Math.min(hpMax(w), p.hp + w.stats.gemHeal);
      const last = --g.n;
      g.x[k] = g.x[last]!; g.z[k] = g.z[last]!; g.value[k] = g.value[last]!; g.pull[k] = g.pull[last]!;
      addXp(w, v);
    }
  }
}
