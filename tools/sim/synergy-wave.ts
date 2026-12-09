/**
 * A steadier measure of a weapon combination than a whole run: a fixed horde appears around a walker that stands still and cannot
 * die, with and without the combination, and the time to clear most of it is compared. A whole run adds so much chaos that a
 * difference under about ten percent cannot be told from noise; this one can.
 *
 *   node tools/sim/synergy-wave.ts [seeds=40] [level=4] [horde=90] [only=<combination id>]
 */
import { applyCard } from '../../src/sim/progression.ts';
import { chooseCard, createGame, DT, EnemyType, stepWorld, SYNERGY_BIT, SYNERGY_IDS, type BaseWeaponId, type SynergyId, type World } from '../../src/sim/index.ts';
import { spawnEnemy } from '../../src/sim/enemies.ts';
import { SYNERGY_MEMBERS } from '../../src/sim/synergy.ts';

const seeds = Number(process.argv[2] ?? 40), level = Number(process.argv[3] ?? 4), horde = Number(process.argv[4] ?? 90), only = process.argv[5];
/** No latent virus: it takes no damage without a mark, so it would measure marking and never clear. */
const TYPES = [EnemyType.Salesman, EnemyType.Collector, EnemyType.Sneezer, EnemyType.Mycobacterium, EnemyType.Salmonella, EnemyType.Flyer, EnemyType.Listeria, EnemyType.Opportunist, EnemyType.Colony];
/** VIRAL=1 sends only viruses, for the combinations that act on them. */
const HORDE = process.env.VIRAL ? [EnemyType.Sneezer, EnemyType.Flyer, EnemyType.Colony, EnemyType.Helper] : TYPES;
const CAP = 60 * 60;

function clearTime(seed: number, members: readonly BaseWeaponId[], off: number): { t80: number; left20: number } {
  const w: World = createGame(seed);
  chooseCard(w, 0);
  w.weapons.length = 0;
  for (const id of members) applyCard(w, { kind: 'weapon', id, isNew: true });
  for (let l = 1; l < level; l++) for (const wp of w.weapons) applyCard(w, { kind: 'weapon', id: wp.id as BaseWeaponId, isNew: false });
  w.synOff = off;
  w.spawnAcc = -1e9;
  w.burstAcc = 1e9;
  w.tick = Number(process.env.START ?? 120) * 60;
  w.level = 200;
  w.player.hp = w.stats.maxHp = 1e9;
  for (let k = 0; k < horde; k++) {
    const a = ((k * 2.399963) % (Math.PI * 2)), r = 8 + (k % 7);
    spawnEnemy(w, HORDE[k % HORDE.length]!, Math.cos(a) * r, Math.sin(a) * r);
  }
  let t80 = CAP, left20 = horde;
  for (let tick = 0; tick < CAP; tick++) {
    w.player.invuln = 1;
    w.events.length = 0;
    stepWorld(w, { x: 0, z: 0 });
    let alive = 0;
    for (let i = 0; i < w.enemies.n; i++) if (w.enemies.alive[i]) alive++;
    if (tick === Math.round(20 / DT)) left20 = alive;
    if (alive <= horde * 0.2) { t80 = tick; if (tick < Math.round(20 / DT)) left20 = alive; break; }
  }
  return { t80: t80 * DT, left20 };
}

const avg = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
console.log(`${horde} enemies at 8 to 14 m around a standing walker, level ${level}, ${seeds} seeds; seconds to clear 80 percent, and how many are left after 20 s\n`);
for (const id of SYNERGY_IDS as readonly SynergyId[]) {
  if (only && id !== only) continue;
  const members = SYNERGY_MEMBERS[id];
  const on = [], off = [];
  for (let s = 1; s <= seeds; s++) { on.push(clearTime(s, members, 0)); off.push(clearTime(s, members, SYNERGY_BIT[id])); }
  const tOn = avg(on.map((r) => r.t80)), tOff = avg(off.map((r) => r.t80));
  const lOn = avg(on.map((r) => r.left20)), lOff = avg(off.map((r) => r.left20));
  const gain = Math.round((1 - tOn / tOff) * 100);
  console.log(id.padEnd(9), members.join('+').padEnd(36), 'clear off', tOff.toFixed(1).padStart(5), 'on', tOn.toFixed(1).padStart(5), `(${gain >= 0 ? '-' : '+'}${Math.abs(gain)}% time)`, ' left@20s off', lOff.toFixed(1).padStart(5), 'on', lOn.toFixed(1).padStart(5));
}
