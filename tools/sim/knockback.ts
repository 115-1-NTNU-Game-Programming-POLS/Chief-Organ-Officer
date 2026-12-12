/**
 * How far one hit really pushes an enemy: the same enemy is run for half a second (30 ticks) with and without the hit, and the
 * difference in distance from the walker is the push. Shows which weapons move enemies by an amount a player can see.
 *
 *   node tools/sim/knockback.ts
 */
import { ENEMY_DEFS, EnemyType, chooseCard, cough, createGame, inflammation, macrophage } from '../../src/sim/index.ts';
import { damageEnemy } from '../../src/sim/combat.ts';
import { spawnEnemy } from '../../src/sim/enemies.ts';
import { stepWorld } from '../../src/sim/step.ts';

const HITS: Array<[string, number]> = [['macrophage', macrophage(1).knock], ['inflammation', inflammation(1).knock], ['antibody', 0.15], ['summon vesicle', 0.1], ['cough', cough(1).knock]];

function push(type: number, knock: number, mult: number): number {
  const out: number[] = [];
  for (const hit of [false, true]) {
    const w = createGame(3);
    chooseCard(w, 0);
    w.weapons.length = 0;
    w.enemies.n = 0;
    w.spawnAcc = -1e9; w.burstAcc = 1e9;
    w.player.hp = w.stats.maxHp = 1e6;
    w.stats.knock = mult;
    spawnEnemy(w, type, 12, 0);
    if (hit) damageEnemy(w, 0, 0.001, { knock, kx: 1, kz: 0 });
    for (let k = 0; k < 30; k++) stepWorld(w, { x: 0, z: 0 });
    out.push(w.enemies.x[0]!);
  }
  return out[1]! - out[0]!;
}

const types = [EnemyType.Flyer, EnemyType.Opportunist, EnemyType.Collector, EnemyType.Colony].filter((t) => ENEMY_DEFS[t] !== undefined);
console.log('push in world units after 0.5s (walker moves 5.2/s; enemies move 1.5 to 4/s)');
console.log('enemy'.padEnd(14) + 'radius'.padStart(7) + 'speed'.padStart(7) + HITS.map(([n]) => n.padStart(16)).join(''));
for (const t of types) {
  const d = ENEMY_DEFS[t]!;
  console.log((Object.keys(EnemyType).find((k) => EnemyType[k as keyof typeof EnemyType] === t) ?? '?').padEnd(14) + d.radius.toFixed(2).padStart(7) + d.speed.toFixed(1).padStart(7) + HITS.map(([, k]) => push(t, k, 1).toFixed(2).padStart(16)).join(''));
}
