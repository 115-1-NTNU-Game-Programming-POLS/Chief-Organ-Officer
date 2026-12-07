export const OVERTIME_AT = 720;

export function hpScale(t: number): number {
  const base = 1 + t / 200;
  const overtime = t > OVERTIME_AT ? 1 + ((t - OVERTIME_AT) / 90) * 0.35 : 1;
  return base * overtime;
}

export function contactScale(t: number): number {
  return 1 + t / 600;
}

export function speedScale(t: number): number {
  return Math.min(1.4, 1 + t / 1500);
}

export function spawnRate(t: number): number {
  return 1.6 + t * 0.02;
}

export function burstSize(t: number): number {
  return Math.min(40, 12 + Math.floor(t / 25));
}
