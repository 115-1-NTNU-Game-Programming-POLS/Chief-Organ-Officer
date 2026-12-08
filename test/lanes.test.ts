import { describe, expect, it } from 'vitest';
import { CELL_RADIUS, MT_INNER, MT_LANES } from '../src/sim/config.ts';
import { LANES, LANE_WINDOW, laneAngle, laneAt, laneHeading, lanePoint, onLane, onTrack } from '../src/sim/lanes.ts';
import { createRng } from '../src/sim/rng.ts';

const TAU = Math.PI * 2;
const STEP = TAU / MT_LANES;

/** The search the shader makes: only the lanes around the point's sector are looked at. */
function windowAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  if (r < MT_INNER || r > CELL_RADIUS) return -1;
  const ang = Math.atan2(z, x);
  const n0 = Math.floor((ang < 0 ? ang + TAU : ang) / STEP);
  for (let k = -LANE_WINDOW.before; k <= LANE_WINDOW.after; k++) {
    const j = (((n0 + k) % MT_LANES) + MT_LANES) % MT_LANES;
    if (onLane(LANES[j]!, r, ang)) return j;
  }
  return -1;
}

function coverage(from: number, to: number, cell = 0.6): number {
  let hit = 0, total = 0;
  for (let x = -CELL_RADIUS; x <= CELL_RADIUS; x += cell) {
    for (let z = -CELL_RADIUS; z <= CELL_RADIUS; z += cell) {
      const r = Math.hypot(x, z);
      if (r < from || r >= to) continue;
      total++;
      if (laneAt(x, z) >= 0) hit++;
    }
  }
  return hit / total;
}

describe('microtubule lanes', () => {
  it('has the configured number of lanes, all inside the cell and long enough to be worth following', () => {
    expect(LANES).toHaveLength(MT_LANES);
    for (const l of LANES) {
      for (const v of Object.values(l)) expect(Number.isFinite(v)).toBe(true);
      expect(l.r0).toBeGreaterThanOrEqual(MT_INNER);
      expect(l.r1).toBeLessThan(CELL_RADIUS);
      expect(l.r1 - l.r0).toBeGreaterThanOrEqual(40);
      expect(l.half).toBeGreaterThanOrEqual(1.2);
      expect(l.half).toBeLessThanOrEqual(1.9);
    }
  });

  it('is not a wheel of equal spokes: spacing, length, width and direction all vary', () => {
    const starts = LANES.map((l) => l.a0).sort((a, b) => a - b);
    const gaps = starts.map((a, i) => (starts[(i + 1) % starts.length]! - a + TAU) % TAU);
    expect(Math.max(...gaps) / Math.min(...gaps)).toBeGreaterThan(1.5);
    const lengths = LANES.map((l) => l.r1 - l.r0);
    expect(Math.max(...lengths) - Math.min(...lengths)).toBeGreaterThan(20);
    const widths = LANES.map((l) => l.half);
    expect(Math.max(...widths) - Math.min(...widths)).toBeGreaterThan(0.4);
    for (const l of LANES) {
      let bend = 0;
      for (let r = l.r0; r <= l.r1; r += 1) bend = Math.max(bend, Math.abs(laneAngle(l, r) - l.a0));
      expect(bend).toBeGreaterThan(0.03);
    }
    const freqs = LANES.map((l) => l.freq);
    expect(Math.max(...freqs) - Math.min(...freqs)).toBeGreaterThan(0.04);
  });

  it('keeps every lane within the sectors the shader searches, along its whole length', () => {
    const limit = Math.min(LANE_WINDOW.before + 1, LANE_WINDOW.after);
    LANES.forEach((l, i) => {
      for (let r = l.r0; r <= l.r1; r += 0.5) {
        const reach = Math.abs(laneAngle(l, r) - i * STEP) + Math.asin(l.half / r);
        expect(reach / STEP).toBeLessThan(limit);
      }
    });
  });

  it('finds the same lane with the shader window as with a search of every lane, over many points', () => {
    const rng = createRng(2026);
    let onSome = 0;
    for (let k = 0; k < 250000; k++) {
      const r = Math.sqrt(rng.range(MT_INNER * MT_INNER, CELL_RADIUS * CELL_RADIUS)), a = rng.range(0, TAU);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const all = laneAt(x, z) >= 0;
      if (all) onSome++;
      expect(windowAt(x, z) >= 0).toBe(all);
    }
    expect(onSome).toBeGreaterThan(30000);
  }, 20000);

  it('finds every lane just inside its edges too, including the ones next to where the sectors wrap round', () => {
    // The band is measured sideways at the same radius, so its edge is a fixed angle either side of the centre line.
    for (let i = 0; i < LANES.length; i++) {
      const l = LANES[i]!;
      for (let r = l.r0 + 0.5; r < l.r1 - 0.5; r += 1.5) {
        for (const side of [-1, 1]) {
          const a = laneAngle(l, r) + side * Math.asin((l.half * 0.97) / r);
          const x = Math.cos(a) * r, z = Math.sin(a) * r;
          expect(laneAt(x, z)).toBeGreaterThanOrEqual(0);
          expect(windowAt(x, z)).toBeGreaterThanOrEqual(0);
          const out = laneAngle(l, r) + side * Math.asin((l.half * 1.03) / r);
          expect(onLane(l, r, out)).toBe(false);
        }
      }
    }
  });

  it('covers about as much of the cell as the twenty straight lanes it replaced, and leaves no side of the rim bare', () => {
    const all = coverage(MT_INNER, CELL_RADIUS);
    expect(all).toBeGreaterThan(0.13);
    expect(all).toBeLessThan(0.175);
    expect(coverage(100, CELL_RADIUS)).toBeGreaterThan(0.04);
    const octant = new Array<number>(8).fill(0), seen = new Array<number>(8).fill(0);
    for (let x = -CELL_RADIUS; x <= CELL_RADIUS; x += 1) {
      for (let z = -CELL_RADIUS; z <= CELL_RADIUS; z += 1) {
        const r = Math.hypot(x, z);
        if (r < 60 || r > 118) continue;
        const o = Math.floor((((Math.atan2(z, x) % TAU) + TAU) % TAU) / (TAU / 8));
        seen[o]!++;
        if (laneAt(x, z) >= 0) octant[o]!++;
      }
    }
    for (let o = 0; o < 8; o++) expect(octant[o]! / seen[o]!).toBeGreaterThan(0.04);
  });

  it('starts and ends where the lane says, with no boost beyond either end', () => {
    for (const l of LANES) {
      const at = (r: number) => { const p = lanePoint(l, r); return onLane(l, r, Math.atan2(p.z, p.x)); };
      expect(at(l.r0 + 0.5)).toBe(true);
      expect(at(l.r1 - 0.5)).toBe(true);
      expect(at(l.r0 - 0.5)).toBe(false);
      expect(at(l.r1 + 0.5)).toBe(false);
    }
  });

  it('boosts along the lane in the walker\'s own sense only, whatever the lane\'s bend there', () => {
    for (const l of LANES) {
      const r = (l.r0 + l.r1) / 2, p = lanePoint(l, r), h = laneHeading(l, r);
      expect(Math.hypot(h.x, h.z)).toBeCloseTo(1, 9);
      expect(onTrack(p.x, p.z, h.x, h.z, 1)).toBe(true);
      expect(onTrack(p.x, p.z, -h.x, -h.z, 1)).toBe(false);
      expect(onTrack(p.x, p.z, -h.x, -h.z, -1)).toBe(true);
      expect(onTrack(p.x, p.z, h.x, h.z, -1)).toBe(false);
      expect(onTrack(p.x, p.z, -h.z, h.x, 1)).toBe(false);
    }
  });

  it('accepts a heading within about forty-five degrees of the lane and refuses a wider one', () => {
    const l = LANES.find((x) => x.r0 < 24 && x.r1 > 95)!;
    const p = lanePoint(l, 50), h = laneHeading(l, 50);
    const turn = (deg: number) => { const a = (deg * Math.PI) / 180; return { x: h.x * Math.cos(a) - h.z * Math.sin(a), z: h.x * Math.sin(a) + h.z * Math.cos(a) }; };
    for (const deg of [0, 30, 40, -40]) expect(onTrack(p.x, p.z, turn(deg).x, turn(deg).z, 1)).toBe(true);
    for (const deg of [50, -50, 90, 180]) expect(onTrack(p.x, p.z, turn(deg).x, turn(deg).z, 1)).toBe(false);
  });

  it('reports the heading the lane really runs in: it matches the finite difference of the lane curve', () => {
    for (const l of LANES) {
      for (let r = l.r0 + 2; r < l.r1 - 2; r += 3) {
        const a = lanePoint(l, r - 0.01), b = lanePoint(l, r + 0.01), h = laneHeading(l, r);
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        expect(h.x).toBeCloseTo((b.x - a.x) / len, 4);
        expect(h.z).toBeCloseTo((b.z - a.z) / len, 4);
      }
    }
  });

  it('gives the heading a follower would use: stepping along it stays on the lane', () => {
    for (const l of LANES) {
      let x = lanePoint(l, l.r0 + 2).x, z = lanePoint(l, l.r0 + 2).z;
      let r = Math.hypot(x, z);
      while (r < l.r1 - 4) {
        const h = laneHeading(l, r);
        expect(onTrack(x, z, h.x, h.z, 1)).toBe(true);
        x += h.x * 0.5; z += h.z * 0.5;
        r = Math.hypot(x, z);
      }
    }
  });
});
