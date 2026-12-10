import * as THREE from 'three';
import { MAX_ENEMIES, type World } from '../sim/index.ts';
import { createInstancedLayer } from './instanced.ts';

/** All stack badges share one draw call and a tiny glyph atlas. */
export function createChromosomeLabels() {
  const canvas = document.createElement('canvas');
  canvas.width = 320; canvas.height = 48;
  const ctx = canvas.getContext('2d')!;
  ctx.font = 'bold 32px system-ui'; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let i = 0; i < 10; i++) ctx.fillText(String(i), 32 * i + 16, 24);
  const atlas = new THREE.CanvasTexture(canvas);
  atlas.generateMipmaps = false;
  atlas.minFilter = THREE.LinearFilter;
  const material = new THREE.ShaderMaterial({
    uniforms: { uGlyphs: { value: atlas } },
    vertexShader: /* glsl */ `
      attribute vec4 iLabel; // world x/z, height, stacks
      attribute float iDigits;
      varying vec2 vUv;
      varying vec2 vLabel;
      void main() {
        vec4 mv = modelViewMatrix * vec4(iLabel.x, iLabel.z, iLabel.y, 1.0);
        mv.xy += position.xy * vec2(0.51 + iDigits * 0.31, 0.57);
        vUv = uv;
        vLabel = vec2(iLabel.w, iDigits);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uGlyphs;
      varying vec2 vUv, vLabel;
      void main() {
        float slots = vLabel.y + 1.0;
        vec2 q = (vUv - 0.5) * vec2(slots * 0.48, 0.5);
        vec2 edge = max(abs(q) - vec2(slots * 0.24 - 0.15, 0.10), 0.0);
        float d = length(edge);
        float back = 1.0 - smoothstep(0.130, 0.147, d);
        float rim = smoothstep(0.098, 0.126, d) * back;
        float x = (vUv.x - 0.035) * slots;
        float slot = floor(x);
        float ink = 0.0;
        if (slot < 1.0 && x >= 0.0) {
          vec2 p = vec2(fract(x) - 0.5, vUv.y - 0.5);
          float shape = abs(p.x) + abs(p.y) * 0.84;
          ink = 1.0 - smoothstep(0.031, 0.064, abs(shape - 0.205));
        } else if (slot <= vLabel.y) {
          float digit = mod(floor(vLabel.x / pow(10.0, vLabel.y - slot) + 0.001), 10.0);
          ink = texture2D(uGlyphs, vec2((digit + fract(x) * 0.96 + 0.02) * 0.1, vUv.y)).a;
        }
        vec3 fill = mix(vec3(0.071, 0.018, 0.118), vec3(0.68, 0.35, 0.97), rim);
        gl_FragColor = vec4(mix(fill, vec3(1.0, 0.90, 1.0), ink), max(back, ink));
      }
    `,
    transparent: true, depthWrite: false, depthTest: false,
  });
  const layer = createInstancedLayer(MAX_ENEMIES, { iLabel: 4, iDigits: 1 }, material);
  layer.mesh.renderOrder = 9;
  const labels = layer.arrays.iLabel!, digits = layer.arrays.iDigits!;
  return {
    mesh: layer.mesh,
    update(w: World, alpha: number, sizes: readonly number[]): void {
      const e = w.enemies;
      let count = 0;
      for (let i = 0; i < e.n; i++) {
        const stacks = e.chromosomes[i]!;
        if (!e.alive[i] || stacks === 0) continue;
        const size = (sizes[e.type[i]!] ?? 1.5) * e.power[i]!;
        const x = THREE.MathUtils.lerp(e.px[i]!, e.x[i]!, alpha);
        const z = THREE.MathUtils.lerp(e.pz[i]!, e.z[i]!, alpha);
        labels.set([x, z, size * 1.13 + 0.40, stacks], count * 4);
        digits[count++] = String(stacks).length;
      }
      layer.setCount(count);
      if (count > 0) layer.commit();
    },
  };
}
