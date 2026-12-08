import {
  CELL_RADIUS, DT, LANDMARK_EVERY, LANDMARK_FALLBACK_HEAL, LANDMARK_FAR, LANDMARK_HEAL, LANDMARK_LIFE, LANDMARK_MAX, LANDMARK_NEAR, LANDMARK_NUCLEUS_CLEAR,
  LANDMARK_RADIUS, LANDMARK_RING, LANDMARK_RING_SHARE, LANDMARK_RING_VALUE, MAX_GEMS,
} from './config.ts';
import { pushEvent } from './combat.ts';
import { discScale } from './geometry.ts';
import { hpMax, repayLoan } from './loan.ts';
import { xpNeeded } from './progression.ts';
import type { World } from './world.ts';

const EDGE_MARGIN = 6;

/** Picks a kind; the chaperone station only comes up while the walker carries a loan, since that is all it is good for. */
function pickKind(w: World): number {
  const weights = [1, 1, w.loan ? 1.4 : 0];
  let r = w.rng.next() * weights.reduce((a, b) => a + b, 0);
  for (let k = 0; k < weights.length; k++) if ((r -= weights[k]!) < 0) return k;
  return 0;
}

/** Adds one landmark if a legal spot turns up within a few tries; exported so tests can drive placement directly. */
export function placeLandmark(w: World): void {
  const p = w.player;
  for (let attempt = 0; attempt < 12; attempt++) {
    const a = w.rng.next() * Math.PI * 2, d = w.rng.range(LANDMARK_NEAR, LANDMARK_FAR);
    let x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
    const s = discScale(x, z, CELL_RADIUS - EDGE_MARGIN);
    x *= s; z *= s;
    const r = Math.hypot(x, z);
    if (r < LANDMARK_NUCLEUS_CLEAR) continue;
    if (Math.hypot(x - p.x, z - p.z) < LANDMARK_NEAR * 0.6) continue;
    if (w.landmarks.some((m) => Math.hypot(m.x - x, m.z - z) < 20)) continue;
    w.landmarks.push({ x, z, kind: pickKind(w), life: LANDMARK_LIFE });
    return;
  }
}

function collect(w: World, kind: number): void {
  const p = w.player;
  switch (kind) {
    case 0: {
      const g = w.gems;
      const value = Math.max(LANDMARK_RING_VALUE, (LANDMARK_RING_SHARE * xpNeeded(w.level)) / LANDMARK_RING);
      for (let k = 0; k < LANDMARK_RING && g.n < MAX_GEMS; k++) {
        const a = (k / LANDMARK_RING) * Math.PI * 2;
        const s = discScale(p.x + Math.cos(a) * 4, p.z + Math.sin(a) * 4, CELL_RADIUS - 1);
        g.x[g.n] = (p.x + Math.cos(a) * 4) * s; g.z[g.n] = (p.z + Math.sin(a) * 4) * s;
        g.value[g.n] = value; g.pull[g.n] = 0;
        g.n++;
      }
      break;
    }
    case 1:
      p.hp = Math.min(hpMax(w), p.hp + w.stats.maxHp * LANDMARK_HEAL);
      break;
    default:
      if (w.loan) repayLoan(w);
      else p.hp = Math.min(hpMax(w), p.hp + w.stats.maxHp * LANDMARK_FALLBACK_HEAL);
      break;
  }
}

export function updateLandmarks(w: World): void {
  const p = w.player;
  for (let i = w.landmarks.length - 1; i >= 0; i--) {
    const m = w.landmarks[i]!;
    m.life -= DT;
    if (m.life <= 0) { w.landmarks.splice(i, 1); continue; }
    const dx = p.x - m.x, dz = p.z - m.z;
    if (dx * dx + dz * dz > LANDMARK_RADIUS * LANDMARK_RADIUS) continue;
    collect(w, m.kind);
    pushEvent(w, { t: 'landmark', x: m.x, z: m.z, kind: m.kind });
    w.landmarks.splice(i, 1);
  }
  if (w.time >= w.nextLandmarkAt) {
    w.nextLandmarkAt = w.time + LANDMARK_EVERY;
    if (w.landmarks.length < LANDMARK_MAX) placeLandmark(w);
  }
}
