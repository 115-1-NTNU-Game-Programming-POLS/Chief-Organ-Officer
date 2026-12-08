import * as THREE from 'three';
import { BILE_WARNING, BLAST_WARNING, MAX_BLASTS, MAX_ZONES, type World } from '../sim/index.ts';
import { createInstancedLayer } from './instanced.ts';

type HazardColor = readonly [number, number, number];
const BLAST_COLOR: HazardColor = [0.98, 0.33, 0.21];
const OXIDATIVE_COLOR: HazardColor = [0.84, 0.74, 0.22];

/** Accurate hit boundaries with a dark keyline to stay readable over additive effects. */
export function createHazardLayer(): { mesh: THREE.Mesh<THREE.InstancedBufferGeometry>; update(w: World): void } {
  const material = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute vec4 iPos; // x, z, hit radius, normalized countdown
      attribute vec4 iStyle; // rgb, 1 for active oxidative stress
      varying vec2 vLocal;
      varying vec4 vStyle;
      varying float vProgress;
      void main() {
        vLocal = position.xy * 2.24;
        vStyle = iStyle;
        vProgress = iPos.w;
        vec3 world = vec3(iPos.x + vLocal.x * iPos.z, 0.075, iPos.y + vLocal.y * iPos.z);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vLocal;
      varying vec4 vStyle;
      varying float vProgress;
      void main() {
        float r = length(vLocal);
        float edge = abs(r - 1.0);
        float aa = max(0.004, fwidth(r));
        float rim = 1.0 - smoothstep(0.010, 0.010 + aa, edge);
        float key = 1.0 - smoothstep(0.034, 0.034 + aa, edge);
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
  const layer = createInstancedLayer(MAX_BLASTS + MAX_ZONES, { iPos: 4, iStyle: 4 }, material);
  layer.mesh.renderOrder = 8;
  const position = layer.arrays.iPos!;
  const style = layer.arrays.iStyle!;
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
    update(w) {
      count = 0;
      const z = w.zones;
      for (let i = 0; i < z.n; i++) {
        if (z.kind[i] === 2) put(z.x[i]!, z.z[i]!, z.r[i]!, 1 - z.delay[i]! / BILE_WARNING, OXIDATIVE_COLOR, z.delay[i]! <= 0 ? 1 : 0);
      }
      const b = w.blasts;
      for (let i = 0; i < b.n; i++) put(b.x[i]!, b.z[i]!, b.r[i]!, 1 - b.time[i]! / BLAST_WARNING, BLAST_COLOR, 0);
      layer.setCount(count);
      layer.commit();
    },
  };
}
