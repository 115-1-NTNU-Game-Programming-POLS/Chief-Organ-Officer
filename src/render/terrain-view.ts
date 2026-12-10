import * as THREE from 'three';
import { CELL_RADIUS, FLOW_DURATION, GAS_WARNING, MAX_ZONES, type SimEvent, type World } from '../sim/index.ts';
import type { Fx } from './fx.ts';
import { createInstancedLayer } from './instanced.ts';

const MEAL_TINT = new THREE.Color(1.0, 0.66, 0.27);
const OXIDE_TINT = new THREE.Color(0.72, 0.92, 0.34);
const VIRAL_TINT = new THREE.Color(0.85, 0.43, 1.0);
const BUBBLES_PER_ZONE = 6;
const WAVE_CUE_TIME = 2.75;
const TAU = Math.PI * 2;
const clamp = (x: number): number => Math.max(0, Math.min(1, x));
const unit = (x: number): number => x - Math.floor(x);

function terrainMarks() {
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSoft: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec4 iPose; // x, z, radius, orientation
      attribute vec4 iCue; // shape, progress, opacity, width ratio
      varying vec2 vLocal, vWorld;
      varying vec4 vCue;
      void main() {
        vLocal = position.xy * 2.0;
        vCue = iCue;
        float c = cos(iPose.w), s = sin(iPose.w);
        vWorld = iPose.xy + mat2(c, s, -s, c) * (vLocal * vec2(1.0, iCue.w) * iPose.z);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(vWorld.x, 0.068, vWorld.y, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uSoft;
      varying vec2 vLocal, vWorld;
      varying vec4 vCue;
      const float TAU = 6.2831853;
      float trace(float x, float freq, float width) {
        return 1.0 - smoothstep(width, width + 0.025, abs(x - freq));
      }
      void main() {
        vec2 p = vLocal;
        float r = length(p), angle = atan(p.y, p.x + 0.00001), progress = vCue.y;
        float a = 0.0;
        vec3 color;
        if (vCue.x < 0.5) { // Glucose packets settle onto their actual crystal drops.
          vec2 q = abs(p);
          float hex = max(q.y, dot(q, vec2(0.866, 0.5)));
          float band = trace(hex, 0.55 + progress * 0.13, 0.025);
          float corners = pow(abs(cos(angle * 3.0)), 22.0) * trace(hex, 0.73, 0.07);
          float pool = exp(-r * r * 6.0);
          color = mix(vec3(0.88, 0.37, 0.12), vec3(1.0, 0.84, 0.43), max(band, corners));
          a = band * 0.53 + corners * 0.68 + pool * 0.22;
        } else if (vCue.x < 1.5) { // Layered laminar streams, each with a different curvature and pitch.
          float sheet = 0.0, glint = 0.0;
          for (int i = -3; i <= 3; i++) {
            float n = float(i);
            float bend = sin(p.x * 3.25 + n * 1.17 + uTime * 0.30) * (0.10 + abs(n) * 0.018);
            float y = p.y - n * 0.236 - bend + 0.035 * sin(p.x * 8.0 + n);
            float lane = exp(-y * y * (220.0 + abs(n) * 95.0));
            float folds = pow(0.5 + 0.5 * cos(p.x * 15.0 - uTime * 4.0 + n * 2.1 + y * 23.0), 4.0);
            float edge = exp(-pow((y - 0.025) * 82.0, 2.0));
            sheet += lane * (0.13 + folds * 0.15);
            glint += edge * (0.07 + folds * 0.36);
          }
          float clear = smoothstep(0.11, 0.39, r);
          float frame = (1.0 - smoothstep(0.47, 1.0, abs(p.x))) * (1.0 - smoothstep(0.72, 1.0, abs(p.y)));
          color = mix(vec3(0.095, 0.35, 0.84), vec3(0.37, 0.81, 1.0), clamp(glint * 2.4, 0.0, 1.0));
          a = (sheet + glint) * clear * frame;
        } else if (vCue.x < 2.5) { // Attachment signals count down in place, with no directional claim.
          float sector = fract(angle / TAU + 0.25);
          float seams = 0.23 + 0.77 * smoothstep(-0.68, -0.12, cos(angle * 5.0));
          float braid = trace(r, 0.74 + sin(angle * 5.0) * 0.041, 0.008) * seams;
          float beads = trace(r, 0.84, 0.048) * pow(max(cos(angle * 5.0), 0.0), 26.0);
          float rim = trace(r, 0.93, 0.009) * seams;
          float charge = 1.0 - smoothstep(progress - 0.027, progress, sector);
          color = mix(vec3(0.53, 0.22, 0.77), vec3(1.0, 0.56, 0.93), max(charge * rim, beads));
          a = braid * 0.32 + beads * 0.69 + rim * (0.18 + 0.69 * charge);
        } else if (vCue.x < 3.5) { // The three marks point toward the arriving group.
          float sides = 1.0 - smoothstep(0.33, 0.82, abs(p.y));
          float edge = p.x + abs(p.y) * 0.77;
          float main = trace(edge, 0.58, 0.062);
          float trailing = trace(edge, 0.07, 0.051) * 0.66 + trace(edge, -0.43, 0.039) * 0.37;
          float glow = exp(-(p.x * p.x * 2.7 + p.y * p.y * 5.9));
          color = mix(vec3(0.25, 0.084, 0.37), vec3(1.0, 0.55, 0.86), max(main, min(1.0, trailing)));
          a = (main * 0.91 + trailing + glow * 0.36) * sides;
        } else if (vCue.x < 4.5) { // Localized expansion at the actual burst centroid.
          float ring = trace(r, 0.22 + progress * 0.72 + 0.026 * sin(angle * 9.0), 0.04);
          float iris = trace(r, 0.29 + progress * 0.37, 0.015) * (0.5 + 0.5 * cos(angle * 7.0 + progress * 8.0));
          color = mix(vec3(0.48, 0.19, 0.72), vec3(1.0, 0.52, 0.80), ring);
          a = ring * 0.65 + iris * 0.35;
        } else { // Small persistent XP-bonus accent at the walker.
          float ticks = pow(max(0.0, cos(angle * 4.0 - uTime * 1.65)), 15.0);
          color = vec3(0.98, 0.69, 0.28);
          a = trace(r, 0.81, 0.015) * 0.20 + trace(r, 0.84, 0.049) * ticks * 0.67;
        }
        float cell = 1.0 - smoothstep(${(CELL_RADIUS - 0.4).toFixed(1)}, ${(CELL_RADIUS + 0.2).toFixed(1)}, length(vWorld));
        gl_FragColor = vec4(color, min(1.0, a) * vCue.z * cell * uSoft);
      }
    `,
    transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
  });
  const layer = createInstancedLayer(15, { iPose: 4, iCue: 4 }, material);
  layer.mesh.renderOrder = 3.3;
  return layer;
}

function membraneDroplets() {
  const material = new THREE.ShaderMaterial({
    uniforms: { uSoft: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec3 vN, vV, vTint, vP;
      void main() {
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        vV = normalize(-mv.xyz);
        vTint = instanceColor;
        vP = position;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uSoft;
      varying vec3 vN, vV, vTint, vP;
      void main() {
        vec3 n = normalize(vN), v = normalize(vV);
        float lip = pow(1.0 - max(0.0, dot(n, v)), 2.6);
        float highlight = pow(max(0.0, dot(n, normalize(v + vec3(-0.48, 0.62, 0.52)))), 16.0);
        float vein = pow(0.5 + 0.5 * cos(vP.y * 14.0 + vP.x * 4.0), 8.0);
        vec3 dye = vTint * (0.28 + lip * 0.37 + vein * 0.12);
        gl_FragColor = vec4(dye + vec3(1.0, 0.89, 0.71) * highlight * 0.66 * uSoft, (0.32 + lip * 0.40 + highlight * 0.24) * uSoft);
      }
    `,
    transparent: true, depthWrite: false,
  });
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), material, MAX_ZONES * BUBBLES_PER_ZONE + 16);
  mesh.setColorAt(0, MEAL_TINT);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}

export class TerrainView {
  private readonly marks = terrainMarks();
  private readonly droplets = membraneDroplets();
  readonly group = new THREE.Group();
  private readonly dummy = new THREE.Object3D();
  private readonly fx: Fx;
  private meal: { points: readonly { x: number; z: number }[]; age: number } | null = null;
  private wave: { x: number; z: number; age: number } | null = null;
  private markCount = 0;
  private dropCount = 0;
  private flowAngle = 0;
  private lastTime = 0;

  constructor(fx: Fx) {
    this.fx = fx;
    this.group.add(this.marks.mesh, this.droplets);
  }

  handle(events: readonly SimEvent[]): void {
    for (const e of events) {
      if (e.t === 'terrain' && e.kind === 0 && e.gems?.length) {
        this.meal = { points: e.gems, age: 0 };
        this.fx.flashLight(e.x, e.z, [1.0, 0.72, 0.29], 12, 0.65);
      } else if (e.t === 'viralWave') {
        this.wave = { x: e.x, z: e.z, age: 0 };
        this.fx.emit(e.x, 0.6, e.z, this.fx.reduceFlash ? 12 : 24, 6, 0.86, 0.28, [0.85, 0.39, 0.87], 1.2);
      }
    }
  }

  update(w: World, x: number, z: number, dt: number): void {
    const time = w.time, soft = this.fx.reduceFlash ? 0.64 : 1;
    if (time < this.lastTime) { this.meal = this.wave = null; this.flowAngle = 0; }
    this.lastTime = time;
    this.markCount = this.dropCount = 0;
    this.mealEffect(w.gems, dt);

    if (w.timers.xpBoost > 0) this.mark(x, z, 1.67, 0, 5, 0, Math.min(0.81, w.timers.xpBoost));
    if (w.timers.flow > 0) {
      const p = w.player;
      const target = Math.atan2(p.dirZ, p.dirX), diff = target - this.flowAngle;
      this.flowAngle += Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-dt * 4));
      const age = FLOW_DURATION - w.timers.flow;
      const swell = clamp(age / 0.34) * clamp(w.timers.flow / 1.15) * (0.56 + 0.44 * Math.exp(-age * 0.55));
      this.mark(x, z, 19, this.flowAngle, 1, 0, swell, 0.66);
    }

    const gas = w.terrain.gasAt - time;
    if (gas > 0) {
      const p = 1 - clamp(gas / GAS_WARNING);
      this.mark(x, z, 6.0, 0, 2, p, 0.68 + p * 0.32);
      for (let i = 0; i < 5; i++) {
        const a = i * TAU / 5, radius = 4.76 + p * 0.28;
        const height = 0.58 + Math.sin(time * 2.5 + i) * 0.10 * soft;
        this.drop(x + Math.cos(a) * radius, height, z + Math.sin(a) * radius, 0.23 + p * 0.11, 0.70, a, VIRAL_TINT);
      }
    }
    if (this.wave) {
      this.wave.age += dt;
      const { age, x: wx, z: wz } = this.wave;
      const turn = Math.atan2(wz - z, wx - x);
      const distance = Math.min(6.1, Math.hypot(wz - z, wx - x));
      if (age < WAVE_CUE_TIME && distance > 2.2) this.mark(x + Math.cos(turn) * distance, z + Math.sin(turn) * distance, 2.1, turn, 3, 0, clamp((WAVE_CUE_TIME - age) / 0.49));
      if (age < 0.90) this.mark(wx, wz, 7.8, 0, 4, age / 0.90, 1 - age / 0.90);
      if (age >= WAVE_CUE_TIME) this.wave = null;
    }

    const zones = w.zones;
    for (let i = 0; i < zones.n; i++) {
      if (zones.kind[i] !== 2 || zones.delay[i]! > 0) continue;
      const strength = clamp(zones.life[i]! / 0.66), seed = unit(zones.x[i]! * 0.73 + zones.z[i]! * 0.39);
      for (let j = 0; j < BUBBLES_PER_ZONE; j++) {
        const a = j * 2.40 + seed * TAU, f = unit(time * (0.61 + j * 0.023) + j * 0.414 + seed);
        const r = zones.r[i]! * (0.24 + unit(j * 0.382 + seed) * 0.57);
        const radius = (0.13 + 0.14 * unit(j * 0.62 + seed)) * (1 - f * f) * strength;
        this.drop(zones.x[i]! + Math.cos(a) * r, 0.17 + f * 1.53, zones.z[i]! + Math.sin(a) * r, radius, 0.97 + f * 0.22, a, OXIDE_TINT);
      }
    }

    this.marks.setCount(this.markCount);
    this.marks.mesh.visible = this.markCount > 0;
    const material = this.marks.mesh.material as THREE.ShaderMaterial;
    material.uniforms.uTime!.value = time;
    material.uniforms.uSoft!.value = soft;
    if (this.markCount) this.marks.commit();
    this.droplets.count = this.dropCount;
    this.droplets.visible = this.dropCount > 0;
    this.droplets.material.uniforms.uSoft!.value = soft;
    if (this.dropCount) this.droplets.instanceMatrix.needsUpdate = this.droplets.instanceColor!.needsUpdate = true;
  }

  private mealEffect(gems: World['gems'], dt: number): void {
    if (!this.meal) return;
    this.meal.age += dt;
    const { age, points } = this.meal;
    if (age > 1.65) { this.meal = null; return; }
    for (const [i, p] of points.entries()) {
      let present = false;
      for (let g = 0; g < gems.n; g++) {
        if (gems.x[g] === p.x && gems.z[g] === p.z) { present = true; break; }
      }
      if (!present) continue;
      const flight = clamp((age - i * 0.042) / 0.52);
      this.mark(p.x, p.z, 1.12 + flight * 0.40, i * 0.64, 0, flight, clamp((1.65 - age) / 0.78));
      if (flight > 0 && flight < 1) {
        const size = 0.36 * Math.min(1, flight * 8) * (1 - flight ** 4);
        this.drop(p.x, 0.45 + 5.4 * (1 - flight ** 2.3), p.z, size, 1.72, i + age, MEAL_TINT);
      }
    }
  }

  private mark(x: number, z: number, radius: number, angle: number, kind: number, progress: number, opacity: number, aspect = 1): void {
    const i = this.markCount++ * 4;
    this.marks.arrays.iPose!.set([x, z, radius, angle], i);
    this.marks.arrays.iCue!.set([kind, progress, opacity, aspect], i);
  }

  private drop(x: number, y: number, z: number, radius: number, tall: number, angle: number, tint: THREE.Color): void {
    const d = this.dummy, i = this.dropCount++;
    d.position.set(x, y, z);
    d.rotation.set(0.15 * Math.sin(angle), angle, 0.16 * Math.cos(angle));
    d.scale.set(radius, radius * tall, radius);
    d.updateMatrix();
    this.droplets.setMatrixAt(i, d.matrix);
    this.droplets.setColorAt(i, tint);
  }
}
