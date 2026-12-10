import type { BossFight, World } from './world.ts';

/** The fight an enemy belongs to, whether it is the scheduled boss or one called from the forge. */
export function fightOf(w: World, uid: number): BossFight | null {
  if (w.boss.active && w.boss.uid === uid) return w.boss;
  for (const f of w.summoned) if (f.uid === uid) return f;
  return null;
}

/** Every fight under way, the scheduled boss first. */
export function activeFights(w: World): BossFight[] {
  return w.boss.active ? [w.boss, ...w.summoned] : w.summoned;
}
