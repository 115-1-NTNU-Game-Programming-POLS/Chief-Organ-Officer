import { GRID_CELL, GRID_DIM, GRID_ORIGIN } from './config.ts';

export interface Grid {
  head: Int32Array;
  next: Int32Array;
}

export function createGrid(capacity: number): Grid {
  return { head: new Int32Array(GRID_DIM * GRID_DIM).fill(-1), next: new Int32Array(capacity) };
}

function cellCoord(v: number): number {
  const c = Math.floor((v - GRID_ORIGIN) / GRID_CELL);
  return c < 0 ? 0 : c >= GRID_DIM ? GRID_DIM - 1 : c;
}

export function rebuildGrid(grid: Grid, xs: Float32Array, zs: Float32Array, n: number): void {
  grid.head.fill(-1);
  for (let i = 0; i < n; i++) {
    const c = cellCoord(xs[i]!) + GRID_DIM * cellCoord(zs[i]!);
    grid.next[i] = grid.head[c]!;
    grid.head[c] = i;
  }
}

/** Writes indices of points within radius r of (x, z) into out and returns how many fit. */
export function queryGrid(grid: Grid, xs: Float32Array, zs: Float32Array, x: number, z: number, r: number, out: Int32Array): number {
  const x0 = cellCoord(x - r), x1 = cellCoord(x + r);
  const z0 = cellCoord(z - r), z1 = cellCoord(z + r);
  const r2 = r * r;
  let n = 0;
  for (let cz = z0; cz <= z1; cz++) {
    for (let cx = x0; cx <= x1; cx++) {
      for (let i = grid.head[cx + GRID_DIM * cz]!; i !== -1; i = grid.next[i]!) {
        const dx = xs[i]! - x, dz = zs[i]! - z;
        if (dx * dx + dz * dz <= r2) {
          if (n >= out.length) return n;
          out[n++] = i;
        }
      }
    }
  }
  return n;
}
