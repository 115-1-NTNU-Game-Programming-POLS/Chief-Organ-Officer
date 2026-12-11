import * as THREE from 'three';
import type { SimEvent } from '../sim/index.ts';

const MAX_PARTICLES = 2400;
const MAX_TRANSIENT = 48;
const LIGHT_SLOTS = 6;

export type Rgb = readonly [number, number, number];

/** Ring colours by pulse tone: inflammasome, stress response, antigen presentation, interferon, exocytosis, mitochondrial sprint, kinesin-5 slide, cortical dynein pull. */
const PULSE_COLORS: readonly Rgb[] = [
  [1.0, 0.2, 0.65], [0.75, 0.85, 1.0], [1.0, 0.9, 0.45], [1.0, 0.45, 0.2], [0.9, 1.0, 0.9], [0.5, 1.0, 0.5], [0.4, 0.8, 1.0], [1.0, 0.7, 0.3],
];

/** Colour skins a weapon takes on from its latest mod; 0 keeps the weapon's own colour. */
const SKIN_COLORS: readonly Rgb[] = [
  [1, 1, 1], [0.3, 1.0, 0.6], [1.0, 0.8, 0.3], [1.0, 0.35, 0.8], [0.4, 0.75, 1.0], [0.7, 0.5, 1.0], [1.0, 0.3, 0.3], [0.7, 1.0, 0.3], [1.0, 1.0, 1.0],
];
/** Landmark colours in the order of LANDMARK_KINDS: Golgi, lysosome, ER chaperone. */
/** How each weapon combination looks, in the order of SYNERGY_IDS: the colour and petal count of its rosette. */
export const SYNERGY_LOOK: ReadonlyArray<{ color: Rgb; petals: number }> = [
  { color: [0.85, 1.0, 0.25], petals: 6 },
  { color: [0.7, 0.45, 1.0], petals: 5 },
  { color: [0.3, 1.0, 0.65], petals: 8 },
  { color: [1.0, 0.55, 0.85], petals: 7 },
  { color: [1.0, 0.7, 0.2], petals: 6 },
  { color: [0.35, 0.85, 1.0], petals: 9 },
  { color: [1.0, 0.85, 0.35], petals: 5 },
  { color: [1.0, 0.45, 0.4], petals: 7 },
];

export const LANDMARK_COLORS: readonly Rgb[] = [[1.0, 0.4, 0.8], [1.0, 0.8, 0.3], [0.4, 0.75, 1.0]];
export const skinColor = (skin: number, fallback: Rgb): Rgb => (skin > 0 ? SKIN_COLORS[skin] ?? fallback : fallback);

export const ENEMY_COLORS: readonly Rgb[] = [
  [1.0, 0.28, 0.52],
  [1.0, 0.72, 0.2],
  [0.68, 0.36, 1.0],
  [1.0, 0.18, 0.2],
  [1.0, 0.8, 0.25],
  [1.0, 0.5, 0.15],
  [0.5, 1.0, 0.2],
  [0.45, 0.72, 1.0],
  [1.0, 0.5, 0.85],
  [0.7, 0.55, 1.0],
  [0.92, 0.32, 0.55],
  [0.25, 0.85, 0.8],
  [0.96, 0.36, 0.78],
  [0.66, 0.93, 0.32],
];
const BOSS_DOWN_COLOR = { virus: [1.0, 0.76, 0.39], prion: [1.0, 0.45, 0.85], fission: [0.72, 1.0, 0.4] } as const;

interface Transient {
  kind: number; // matches the effect IDs in createGroundFxMaterial
  x: number;
  z: number;
  radius: number;
  dir: number;
  half: number;
  t: number;
  dur: number;
  follow: boolean;
  color: Rgb;
  reflect?: boolean;
}

export class Fx {
  readonly lights: THREE.PointLight[] = [];
  private readonly lightLife = new Float32Array(LIGHT_SLOTS);
  private readonly lightPeak = new Float32Array(LIGHT_SLOTS);
  private readonly lightMax = new Float32Array(LIGHT_SLOTS);

  n = 0;
  readonly px = new Float32Array(MAX_PARTICLES);
  readonly py = new Float32Array(MAX_PARTICLES);
  readonly pz = new Float32Array(MAX_PARTICLES);
  private readonly vx = new Float32Array(MAX_PARTICLES);
  private readonly vy = new Float32Array(MAX_PARTICLES);
  private readonly vz = new Float32Array(MAX_PARTICLES);
  readonly life = new Float32Array(MAX_PARTICLES);
  private readonly maxLife = new Float32Array(MAX_PARTICLES);
  readonly size = new Float32Array(MAX_PARTICLES);
  readonly cr = new Float32Array(MAX_PARTICLES);
  readonly cg = new Float32Array(MAX_PARTICLES);
  readonly cb = new Float32Array(MAX_PARTICLES);
  private readonly drag = new Float32Array(MAX_PARTICLES);
  private readonly grav = new Float32Array(MAX_PARTICLES);

  readonly transients: Transient[] = [];
  shake = 0;
  reduceFlash = false;
  playerX = 0;
  playerZ = 0;
  readonly bossPosition = new THREE.Vector2(NaN, NaN);

  constructor(scene: THREE.Scene) {
    for (let i = 0; i < LIGHT_SLOTS; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 9, 1.6);
      l.position.set(0, 1.2, 0);
      scene.add(l);
      this.lights.push(l);
    }
  }

  flashLight(x: number, z: number, color: Rgb, peak: number, dur: number): void {
    const k = this.reduceFlash ? 0.35 : 1;
    let slot = -1, lowest = Infinity;
    for (let i = 0; i < LIGHT_SLOTS; i++) {
      if (this.lightLife[i]! <= 0) { slot = i; break; }
      if (this.lightLife[i]! < lowest) { lowest = this.lightLife[i]!; slot = i; }
    }
    const l = this.lights[slot]!;
    l.position.set(x, 1.1, z);
    l.color.setRGB(color[0], color[1], color[2]);
    this.lightPeak[slot] = peak * k * 0.72;
    this.lightLife[slot] = dur;
    this.lightMax[slot] = dur;
  }

  emit(x: number, y: number, z: number, count: number, speed: number, life: number, size: number, c: Rgb, up = 0.6, grav = 0, driftX = 0, driftZ = 0): void {
    const brightness = this.reduceFlash ? 0.50 : 0.78;
    for (let k = 0; k < count && this.n < MAX_PARTICLES; k++) {
      const i = this.n++;
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.65);
      this.px[i] = x; this.py[i] = y; this.pz[i] = z;
      this.vx[i] = driftX + Math.cos(a) * s; this.vz[i] = driftZ + Math.sin(a) * s;
      this.vy[i] = (Math.random() * up) * speed * 0.6;
      const l = life * (0.6 + Math.random() * 0.4);
      this.life[i] = l; this.maxLife[i] = l;
      this.size[i] = size * (0.6 + Math.random() * 0.7);
      this.cr[i] = c[0] * brightness; this.cg[i] = c[1] * brightness; this.cb[i] = c[2] * brightness;
      this.drag[i] = 2.2; this.grav[i] = grav;
    }
  }

  /** An expanding ground ring that stays where it was made. */
  ring(x: number, z: number, radius: number, dur: number, color: Rgb): void {
    this.addTransient({ kind: 0, x, z, radius, dir: 0, half: 0, t: 0, dur, follow: false, color });
  }

  private addTransient(t: Transient): void {
    if (this.transients.length < MAX_TRANSIENT) this.transients.push(t);
  }

  handle(events: readonly SimEvent[]): void {
    const rf = this.reduceFlash ? 0.4 : 1;
    for (const e of events) {
      switch (e.t) {
        case 'hit':
          if (e.immune) this.emit(e.x, 0.6, e.z, 2, 3, 0.25, 0.22, [0.6, 0.7, 0.8]);
          else this.emit(e.x, 0.6, e.z, 2, 4, 0.28, 0.2, e.marked ? [1.0, 0.85, 0.45] : [1.0, 0.95, 0.85]);
          break;
        case 'kill': {
          const c = ENEMY_COLORS[e.type] ?? ENEMY_COLORS[0]!;
          this.emit(e.x, 0.5, e.z, 7, 5.5, 0.55, 0.3, c, 1.2, 4);
          if (Math.random() < 0.12) this.flashLight(e.x, e.z, c, 6, 0.18);
          break;
        }
        case 'spit':
          this.emit(e.x, 0.7, e.z, 3, 2.5, 0.3, 0.2, [0.5, 1.0, 0.2]);
          break;
        case 'chromosomeBoost':
          this.emit(e.x, 0.8, e.z, this.reduceFlash ? 12 : 32, 6.8, 0.72, 0.33, [0.90, 0.51, 1.0], 1.75, 1.5);
          this.flashLight(e.x, e.z, [0.86, 0.35, 1.0], 18, 0.42);
          this.ring(e.x, e.z, 4.0, 0.58, [0.88, 0.39, 1.0]);
          break;
        case 'pickup':
          this.emit(e.x, 0.4, e.z, 2, 2.2, 0.3, 0.16, [0.3, 1.0, 0.95], 1.2);
          break;
        case 'hurt':
          this.emit(e.x, 0.7, e.z, 14, 6, 0.5, 0.3, [1.0, 0.2, 0.25], 1.0, 3);
          this.flashLight(e.x, e.z, [1.0, 0.15, 0.2], 14, 0.25);
          this.shake = Math.max(this.shake, 0.35 * rf);
          break;
        case 'swing':
          this.addTransient({ kind: 1, x: e.x, z: e.z, radius: e.range + 0.3, dir: e.dir, half: e.half, t: 0, dur: 0.2, follow: true, color: skinColor(e.skin, [0.6, 1.0, 0.95]) });
          break;
        case 'beam':
          this.addTransient({ kind: 2, x: e.x, z: e.z, radius: e.range, dir: e.dir, half: e.half, t: 0, dur: 0.25, follow: true, color: skinColor(e.skin, [1.0, 0.95, 0.7]) });
          this.flashLight(e.x + Math.cos(e.dir) * 3, e.z + Math.sin(e.dir) * 3, skinColor(e.skin, [1.0, 0.95, 0.7]), 5, 0.2);
          break;
        case 'ring': {
          const calcium = e.source === 'inflammation';
          const color = skinColor(e.skin, calcium ? [0.35, 0.82, 1.0] : [1.0, 0.55, 0.25]);
          this.addTransient({ kind: 0, x: e.x, z: e.z, radius: e.radius, dir: 0, half: 0, t: 0, dur: 0.55, follow: true, color, reflect: calcium });
          this.flashLight(e.x, e.z, color, 3, 0.2);
          break;
        }
        case 'pulse': {
          const c: Rgb = skinColor(e.skin ?? 0, PULSE_COLORS[e.tone] ?? PULSE_COLORS[2]!);
          const kind = e.tone === 0 ? 15 : e.tone === 1 ? 16 : 0;
          this.addTransient({ kind, x: e.x, z: e.z, radius: e.radius, dir: 0, half: 0, t: 0, dur: e.tone === 0 ? 0.54 : 0.9, follow: true, color: c });
          this.flashLight(e.x, e.z, c, kind === 0 ? 8 : 14, 0.35);
          this.shake = Math.max(this.shake, (e.tone === 0 ? 0.1 : e.tone === 1 ? 0.4 : 0) * rf);
          break;
        }
        case 'landmark': {
          const c = LANDMARK_COLORS[e.kind] ?? LANDMARK_COLORS[0]!;
          this.emit(e.x, 1.0, e.z, 50, 9, 1.0, 0.4, c, 1.2, -1);
          this.addTransient({ kind: 14, x: e.x, z: e.z, radius: 3.7, dir: e.kind, half: 0, t: 0, dur: 0.85, follow: false, color: c });
          this.flashLight(e.x, e.z, c, 16, 0.5);
          break;
        }
        case 'advance': {
          const c = skinColor(e.skin, [0.5, 1.0, 0.9]);
          this.emit(e.x, 1.0, e.z, 70, 10, 1.2, 0.45, c, 1.3, -1);
          this.addTransient({ kind: 0, x: e.x, z: e.z, radius: 12, dir: 0, half: 0, t: 0, dur: 1.2, follow: true, color: c });
          this.flashLight(e.x, e.z, c, 22, 0.8);
          this.shake = Math.max(this.shake, 0.3 * rf);
          break;
        }
        case 'summon':
          this.emit(e.x, 0.7, e.z, 16, 5, 0.6, 0.25, [0.9, 0.95, 1.0], 1.2, -1);
          this.flashLight(e.x, e.z, [0.9, 0.95, 1.0], 10, 0.3);
          break;
        case 'boss':
          this.bossPosition.set(NaN, NaN);
          this.shake = Math.max(this.shake, 0.7 * rf);
          break;
        case 'bossDown': {
          const x = Number.isFinite(this.bossPosition.x) ? this.bossPosition.x : e.x;
          const z = Number.isFinite(this.bossPosition.y) ? this.bossPosition.y : e.z;
          const color = BOSS_DOWN_COLOR[e.kind ?? 'virus'];
          if (!this.reduceFlash && (e.kind ?? 'virus') === 'virus') this.addTransient({ kind: 13, x, z, radius: 7.6, dir: 0, half: 0, t: 0, dur: 1.15, follow: false, color });
          this.emit(x, 0.8, z, this.reduceFlash ? 38 : 90, 9, 1.4, 0.38, color, 1.2, 2);
          this.flashLight(x, z, color, 25, 0.75);
          this.shake = Math.max(this.shake, 0.6 * rf);
          break;
        }
        case 'bossLaser':
          if (e.stage === 'fire') {
            this.emit(e.x, 0.85, e.z, this.reduceFlash ? 14 : 34, 8.0, 0.54, 0.31, [1.0, 0.47, 0.34], 1.45, 1.2);
            this.flashLight(e.x, e.z, [1.0, 0.34, 0.22], 31, 0.36);
            this.shake = Math.max(this.shake, 0.8 * rf);
          }
          break;
        case 'bossMove':
          if (e.kind === 'aim') this.flashLight(e.x, e.z, e.half > 0 ? [0.7, 1.0, 0.35] : [1.0, 0.4, 0.85], 8, 0.3);
          else if (e.kind === 'dash') {
            this.emit(e.x, 0.6, e.z, this.reduceFlash ? 10 : 26, 7, 0.45, 0.25, [1.0, 0.45, 0.85], 1.3, 1);
            this.shake = Math.max(this.shake, 0.3 * rf);
          } else if (e.kind === 'impact') {
            this.addTransient({ kind: 12, x: e.x, z: e.z, radius: e.radius * 1.6, dir: 0, half: 0, t: 0, dur: 0.45, follow: false, color: [1.0, 0.4, 0.8] });
            this.emit(e.x, 0.6, e.z, this.reduceFlash ? 14 : 34, 8, 0.6, 0.3, [1.0, 0.5, 0.85], 1.2, 2);
            this.flashLight(e.x, e.z, [1.0, 0.35, 0.8], 16, 0.35);
            this.shake = Math.max(this.shake, 0.45 * rf);
          } else if (e.kind === 'lash') {
            this.addTransient({ kind: 1, x: e.x, z: e.z, radius: e.radius, dir: e.dir, half: Math.min(Math.PI, e.half), t: 0, dur: 0.3, follow: false, color: [0.72, 1.0, 0.38] });
            this.emit(e.x, 0.5, e.z, this.reduceFlash ? 8 : 20, 6, 0.4, 0.22, [0.7, 1.0, 0.4], 1.1, 1);
            this.shake = Math.max(this.shake, 0.2 * rf);
          } else if (e.kind === 'split') {
            this.emit(e.x, 0.8, e.z, this.reduceFlash ? 20 : 54, 8, 0.8, 0.32, [0.7, 1.0, 0.4], 1.3, 2);
            this.ring(e.x, e.z, e.radius, 0.6, [0.72, 1.0, 0.4]);
            this.flashLight(e.x, e.z, [0.6, 1.0, 0.35], 20, 0.5);
            this.shake = Math.max(this.shake, 0.4 * rf);
          } else {
            this.addTransient({ kind: 0, x: e.x, z: e.z, radius: e.radius, dir: 0, half: 0, t: 0, dur: 0.6, follow: false, color: [0.8, 0.4, 1.0] });
            this.flashLight(e.x, e.z, [0.75, 0.35, 1.0], 18, 0.45);
          }
          break;
        case 'blast':
          this.addTransient({ kind: 12, x: e.x, z: e.z, radius: e.radius * 1.2, dir: 0, half: 0, t: 0, dur: 0.4, follow: false, color: [1.0, 0.3, 0.15] });
          this.emit(e.x, 0.5, e.z, 10, 6, 0.5, 0.3, [1.0, 0.45, 0.2], 1.0, 2);
          this.flashLight(e.x, e.z, [1.0, 0.35, 0.15], 12, 0.3);
          this.shake = Math.max(this.shake, 0.25 * rf);
          break;
        case 'backlash':
          this.shake = Math.max(this.shake, 0.5 * rf);
          this.flashLight(this.playerX, this.playerZ, [1.0, 0.8, 0.25], 20, 0.6);
          break;
        case 'loan':
          this.flashLight(this.playerX, this.playerZ, e.phase === 'pulse' ? [0.35, 1.0, 0.8] : [1.0, 0.8, 0.3], e.phase === 'pulse' ? 14 : 10, 0.4);
          break;
        case 'synergy': {
          const look = SYNERGY_LOOK[e.id];
          if (!look) break;
          this.emit(e.x, 0.5, e.z, Math.round(18 * rf), 5, 0.6, 0.25, look.color, 1.1, 1);
          this.addTransient({ kind: 18, x: e.x, z: e.z, radius: Math.max(1.2, e.radius), dir: e.id * 0.8, half: look.petals, t: 0, dur: 0.75, follow: false, color: look.color });
          this.flashLight(e.x, e.z, look.color, 8, 0.25);
          break;
        }
        case 'plugBreak': {
          const c: Rgb = [1.0, 0.36, 0.45];
          this.emit(e.x, 0.6, e.z, 34, 6, 0.7, 0.3, c, 1.2, 2);
          this.addTransient({ kind: 12, x: e.x, z: e.z, radius: e.radius * 1.15, dir: 0, half: 0, t: 0, dur: 0.35, follow: false, color: c });
          this.flashLight(e.x, e.z, c, 10, 0.3);
          this.shake = Math.max(this.shake, 0.12 * rf);
          break;
        }
        case 'netThrow':
          this.emit(e.x, 0.9, e.z, 4, 2.2, 0.25, 0.2, skinColor(e.skin, [0.4, 0.8, 1.0]), 0.6);
          break;
        case 'shot':
          this.emit(e.x, 0.8, e.z, 3, 3, 0.2, 0.18, skinColor(e.skin, [0.5, 1.0, 0.8]));
          break;
        case 'levelup':
          this.emit(this.playerX, 0.8, this.playerZ, 40, 9, 0.9, 0.4, [0.5, 1.0, 0.9], 1.4, -1);
          this.flashLight(this.playerX, this.playerZ, [0.4, 1.0, 0.9], 18, 0.5);
          break;
        case 'reform':
          this.emit(e.x, 0.5, e.z, 8, 3, 0.5, 0.25, [0.68, 0.36, 1.0], 1.0);
          break;
      }
    }
  }

  update(dt: number): void {
    for (let i = this.n - 1; i >= 0; i--) {
      this.life[i] = this.life[i]! - dt;
      if (this.life[i]! <= 0) {
        const last = --this.n;
        if (i !== last) this.copy(i, last);
        continue;
      }
      const damp = Math.max(0, 1 - this.drag[i]! * dt);
      this.vx[i] = this.vx[i]! * damp; this.vz[i] = this.vz[i]! * damp;
      this.vy[i] = (this.vy[i]! - this.grav[i]! * dt) * damp;
      this.px[i] = this.px[i]! + this.vx[i]! * dt;
      this.py[i] = Math.max(0.05, this.py[i]! + this.vy[i]! * dt);
      this.pz[i] = this.pz[i]! + this.vz[i]! * dt;
    }
    for (let i = this.transients.length - 1; i >= 0; i--) {
      const t = this.transients[i]!;
      t.t += dt;
      if (t.follow) { t.x = this.playerX; t.z = this.playerZ; }
      if (t.t >= t.dur) this.transients.splice(i, 1);
    }
    for (let i = 0; i < LIGHT_SLOTS; i++) {
      if (this.lightLife[i]! > 0) this.lightLife[i] = this.lightLife[i]! - dt;
      const f = Math.max(0, this.lightLife[i]! / (this.lightMax[i]! || 1));
      this.lights[i]!.intensity = this.lightPeak[i]! * f * f;
    }
    this.shake = Math.max(0, this.shake - dt * 1.6);
  }

  private copy(to: number, from: number): void {
    this.px[to] = this.px[from]!; this.py[to] = this.py[from]!; this.pz[to] = this.pz[from]!;
    this.vx[to] = this.vx[from]!; this.vy[to] = this.vy[from]!; this.vz[to] = this.vz[from]!;
    this.life[to] = this.life[from]!; this.maxLife[to] = this.maxLife[from]!; this.size[to] = this.size[from]!;
    this.cr[to] = this.cr[from]!; this.cg[to] = this.cg[from]!; this.cb[to] = this.cb[from]!;
    this.drag[to] = this.drag[from]!; this.grav[to] = this.grav[from]!;
  }

  fade(i: number): number {
    return this.life[i]! / this.maxLife[i]!;
  }
}
