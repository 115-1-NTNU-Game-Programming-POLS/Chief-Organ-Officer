import * as THREE from 'three';
import { BILE_TICK, BILE_WARNING, BLAST_WARNING, MAX_BLASTS, MAX_ZONES, type World } from '../sim/index.ts';
import { createInstancedLayer } from './instanced.ts';

type HazardColor = readonly [number, number, number];
const BLAST_COLOR: HazardColor = [0.98, 0.33, 0.21];
const OXIDATIVE_COLOR: HazardColor = [0.91, 0.82, 0.31];

/** Accurate hit boundaries with a dark keyline to stay readable over additive effects. */
export function createHazardLayer(): { mesh: THREE.Mesh<THREE.InstancedBufferGeometry>; update(w: World, reduceFlash?: boolean): void } {
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSoft: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec4 iPos; // x, z, hit radius, normalized countdown
      attribute vec4 iStyle; // rgb, 1 for active oxidative stress
      attribute vec3 iOxide; // oxidative pool, time since damage tick, remaining-life fade
      varying vec2 vLocal;
      varying vec4 vStyle;
      varying float vProgress;
      varying vec3 vOxide;
      varying vec2 vCenter;
      void main() {
        vLocal = position.xy * 2.24;
        vStyle = iStyle;
        vProgress = iPos.w;
        vOxide = iOxide;
        vCenter = iPos.xy;
        vec3 world = vec3(iPos.x + vLocal.x * iPos.z, 0.075, iPos.y + vLocal.y * iPos.z);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uSoft;
      varying vec2 vLocal;
      varying vec4 vStyle;
      varying float vProgress;
      varying vec3 vOxide;
      varying vec2 vCenter;
      float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        float r = length(vLocal);
        float edge = abs(r - 1.0);
        float aa = max(0.004, fwidth(r));
        float rim = 1.0 - smoothstep(0.010, 0.010 + aa, edge);
        float key = 1.0 - smoothstep(0.034, 0.034 + aa, edge);
        if (vOxide.x > 0.5) {
          float phase = vStyle.w, heat = vOxide.z;
          float inner = 1.0 - smoothstep(0.96, 1.0, r);
          float a = atan(vLocal.y, vLocal.x + 0.00001);
          float angle = fract(a / 6.2831853 + 0.25);
          float charged = 1.0 - smoothstep(vProgress - 0.026, vProgress + 0.005, angle);
          float marks = pow(max(0.0, cos(a * 12.0)), 16.0) * (1.0 - smoothstep(0.018, 0.07, abs(r - 0.88)));
          vec2 q = vLocal * 6.8 + vec2(vCenter.x * 0.097, vCenter.y * 0.11);
          q += 0.23 * sin(q.yx * 1.27 + uTime * 0.85);
          vec2 cell = floor(q);
          float seed = hash21(cell);
          vec2 p = fract(q) - vec2(0.34 + seed * 0.32, 0.35 + hash21(cell.yx + 4.1) * 0.30);
          float size = fract(uTime * 0.69 + seed);
          float fleck = (1.0 - smoothstep(0.025, 0.13, length(p))) * step(0.44, seed);
          float bubble = (1.0 - smoothstep(0.016, 0.081, abs(length(p) - (0.065 + size * 0.25)))) * step(0.19, seed);
          float marbling = pow(0.5 + 0.5 * cos(r * 15.8 + 1.5 * sin(a * 4.0) + sin(a * 9.0 - uTime * 1.17)), 4.0);
          float beat = 1.0 - smoothstep(0.016, 0.17, abs(r - vOxide.y));
          float pulse = phase * beat * (1.0 - vOxide.y) * uSoft * heat;
          float liquid = inner * (0.10 + heat * (0.04 + marbling * 0.12 + fleck * 0.28 + bubble * 0.15 * size) * (0.46 + phase * 0.54) + pulse * 0.21);
          vec3 base = mix(vec3(0.47, 0.30, 0.10), vec3(0.78, 0.87, 0.31), phase * 0.65 + pulse * 0.30);
          vec3 color = mix(base, vec3(0.020, 0.023, 0.012), key);
          vec3 edgeColor = mix(vec3(0.60, 0.44, 0.20), vStyle.rgb, max(phase, charged * uSoft));
          color = mix(color, edgeColor, max(rim, marks * 0.84));
          gl_FragColor = vec4(color, max(liquid, max(key * 0.88, max(rim * 0.95, marks * 0.60))));
          return;
        }
        float hatch = smoothstep(0.2, 0.45, fract((vLocal.x + vLocal.y) * 6.0));
        float fill = (1.0 - smoothstep(vProgress - aa, vProgress + aa, r)) * (0.16 + hatch * 0.14);
        float danger = (1.0 - smoothstep(0.995, 1.002, r)) * (0.045 + hatch * 0.078 + fill + vStyle.w * 0.08);
        vec3 color = mix(vStyle.rgb * 0.45, vec3(0.009, 0.006, 0.012), key);
        color = mix(color, vStyle.rgb, rim);
        gl_FragColor = vec4(color, max(danger, max(key * 0.86, rim)));
      }
    `,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const layer = createInstancedLayer(MAX_BLASTS + MAX_ZONES, { iPos: 4, iStyle: 4, iOxide: 3 }, material);
  layer.mesh.renderOrder = 8;
  const position = layer.arrays.iPos!;
  const style = layer.arrays.iStyle!;
  const oxide = layer.arrays.iOxide!;
  let count = 0;
  function put(x: number, z: number, radius: number, progress: number, color: HazardColor, active: number): void {
    const offset = count++ * 4;
    position[offset] = x;
    position[offset + 1] = z;
    position[offset + 2] = radius;
    position[offset + 3] = THREE.MathUtils.clamp(progress, 0, 1);
    style[offset] = color[0];
    style[offset + 1] = color[1];
    style[offset + 2] = color[2];
    style[offset + 3] = active;
  }
  return {
    mesh: layer.mesh,
    update(w, reduceFlash) {
      count = 0;
      material.uniforms.uTime!.value = w.time;
      material.uniforms.uSoft!.value = reduceFlash ? 0.54 : 1;
      const z = w.zones;
      for (let i = 0; i < z.n; i++) {
        if (z.kind[i] !== 2) continue;
        const o = count * 3;
        oxide[o] = 1;
        oxide[o + 1] = THREE.MathUtils.clamp(1 - z.tick[i]! / BILE_TICK, 0, 1);
        oxide[o + 2] = THREE.MathUtils.clamp(z.life[i]! / 0.74, 0, 1);
        put(z.x[i]!, z.z[i]!, z.r[i]!, 1 - z.delay[i]! / BILE_WARNING, OXIDATIVE_COLOR, z.delay[i]! <= 0 ? 1 : 0);
      }
      const b = w.blasts;
      for (let i = 0; i < b.n; i++) {
        oxide[count * 3] = 0;
        put(b.x[i]!, b.z[i]!, b.r[i]!, 1 - b.time[i]! / BLAST_WARNING, BLAST_COLOR, 0);
      }
      layer.setCount(count);
      layer.commit();
    },
  };
}
