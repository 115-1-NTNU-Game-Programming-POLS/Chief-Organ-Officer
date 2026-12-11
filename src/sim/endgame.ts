import { FORGE, LEVEL_CAP } from './config.ts';
import { summonBosses } from './boss.ts';
import { hpMax } from './loan.ts';
import { drawCards, xpNeeded } from './progression.ts';
import type { WeaponId } from './data.ts';
import type { World } from './world.ts';

/**
 * What the experience bank buys once the level cap is reached. Five actions: refine a weapon's damage, dismantle a weapon
 * for most of its experience back, summon several bosses at once, restore ATP, and redraw a normal card choice (the way to
 * pick a new weapon after dismantling one). Every price is a multiple of one level's worth of experience at the cap.
 */
export type ForgeAction =
  | { kind: 'refine'; weapon: WeaponId }
  | { kind: 'dismantle'; weapon: WeaponId }
  | { kind: 'summon' }
  | { kind: 'heal' }
  | { kind: 'redraw' };

/** The price unit: what the last level before the cap cost. */
export function forgeUnit(): number {
  return xpNeeded(LEVEL_CAP - 1);
}

/** Kill value each summoned boss adds when it goes down. */
export function bountyFor(): number {
  return Math.round(forgeUnit() * FORGE.bounty);
}

export function forgeReady(w: World): boolean {
  return w.level >= LEVEL_CAP;
}

function owned(w: World, id: WeaponId) {
  return w.weapons.find((x) => x.id === id);
}

/** Experience dismantling a weapon returns: most of what its cards cost, so the slot can be spent again. */
export function refundFor(w: World, id: WeaponId): number {
  return Math.round((owned(w, id)?.spent ?? 0) * FORGE.refund);
}

/** What an action costs from the bank; dismantling costs nothing and pays out instead. */
export function forgeCost(w: World, a: ForgeAction): number {
  const unit = forgeUnit();
  switch (a.kind) {
    case 'refine': return Math.round(unit * (1 + FORGE.refineGrowth * w.refine[a.weapon]));
    case 'summon': return Math.round(unit * FORGE.summonCost);
    case 'heal': return Math.round(unit * FORGE.healCost);
    case 'redraw': return Math.round(unit * FORGE.redrawCost);
    case 'dismantle': return 0;
  }
}

/** Why an action cannot be taken right now, or null when it can. */
export function forgeBlock(w: World, a: ForgeAction): 'locked' | 'busy' | 'poor' | 'maxed' | 'missing' | 'full' | 'ongoing' | null {
  if (!forgeReady(w)) return 'locked';
  if (w.status !== 'running') return 'busy';
  if ((a.kind === 'refine' || a.kind === 'dismantle') && !owned(w, a.weapon)) return 'missing';
  if (a.kind === 'refine' && w.refine[a.weapon] >= FORGE.refineMax) return 'maxed';
  if (a.kind === 'heal' && w.player.hp >= hpMax(w) - 0.5) return 'full';
  if (a.kind === 'summon' && w.summoned.some((f) => !f.brood)) return 'ongoing';
  if (w.bank < forgeCost(w, a)) return 'poor';
  return null;
}

export function applyForge(w: World, a: ForgeAction): boolean {
  if (forgeBlock(w, a) !== null) return false;
  const cost = forgeCost(w, a);
  switch (a.kind) {
    case 'refine': {
      const wp = owned(w, a.weapon)!;
      wp.spent = (wp.spent ?? 0) + cost;
      w.refine[a.weapon]++;
      break;
    }
    case 'dismantle': {
      w.bank += refundFor(w, a.weapon);
      w.weapons = w.weapons.filter((x) => x.id !== a.weapon);
      w.refine[a.weapon] = 0;
      return true;
    }
    case 'summon':
      if (summonBosses(w, bountyFor()) === 0) return false;
      break;
    case 'heal':
      w.player.hp = Math.min(hpMax(w), w.player.hp + w.stats.maxHp * FORGE.healShare);
      break;
    case 'redraw':
      w.choices = drawCards(w);
      w.choiceKind = 'level';
      w.status = 'choosing';
      break;
  }
  w.bank -= cost;
  return true;
}
