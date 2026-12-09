import { DUTY_TRACKS, emptySteps, MOD_BIT, totalSteps, WEAPON_TRACKS, type BaseWeaponId, type DutyId, type ModId } from '../src/sim/data.ts';
import type { DutyState, WeaponState } from '../src/sim/world.ts';

/**
 * Steps on every route that stand where the old whole-level scheme put `level`: a step is about twice as big as a level used to
 * be on its own stat, so half as many steps give the same numbers. Tests written against those numbers build their states here.
 */
function stepsFor(tracks: ReadonlyArray<{ key: keyof ReturnType<typeof emptySteps>; max: number }>, level: number): ReturnType<typeof emptySteps> {
  const n = Math.ceil((level - 1) / 2), st = emptySteps();
  for (const t of tracks) st[t.key] = Math.min(t.max, n);
  return st;
}

export function weaponAt(id: BaseWeaponId, level: number, mods: readonly ModId[] = []): WeaponState {
  const steps = stepsFor(WEAPON_TRACKS[id], level);
  const wp: WeaponState = { id, level: 1 + totalSteps(steps), steps, cd: 0, aux: 0, mods: 0, skin: 0 };
  for (const m of mods) wp.mods |= MOD_BIT[m];
  return wp;
}

export function dutyAt(id: DutyId, level: number): DutyState {
  const steps = stepsFor(DUTY_TRACKS[id], level);
  return { id, level: 1 + totalSteps(steps), steps, cd: 0, mods: 0, skin: 0 };
}
