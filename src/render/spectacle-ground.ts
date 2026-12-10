import * as THREE from 'three';
import { pressArms, PRESS_ARM_CAP, PRESS_PULL_AT, rayAngle, SPEC, SPECTACLE_KINDS, spindlePole } from '../sim/index.ts';
import type { Spectacle } from '../sim/world.ts';
import { createInstancedLayer } from './instanced.ts';
import { PRESS_PATH_GLSL } from './press-path.ts';

/** Ground markings use the simulation's circle and capsules, independent of the 3D animation. */
export function createSpectacleGround() {
  const material = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute vec4 iPose;  // origin x/z, direction, length of capsule segment
      attribute vec4 iStyle; // radius, progress, shape, flash strength
      attribute float iBend;
      varying vec2 vLocal;
      varying vec4 vStyle;
      varying float vLength;
      varying float vBend;
      void main() {
        vStyle = iStyle;
        vLength = iPose.w;
        vBend = iBend;
        float margin = iStyle.x + 0.55;
        vLocal = vec2(position.x * (vLength + 2.0 * margin) + 0.5 * vLength, position.y * 2.0 * (margin + abs(iBend)));
        float c = cos(iPose.z), s = sin(iPose.z);
        vec2 xz = iPose.xy + mat2(c, s, -s, c) * vLocal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(xz.x, 0.08, xz.y, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vLocal;
      varying vec4 vStyle;
      varying float vLength;
      varying float vBend;
      ${PRESS_PATH_GLSL}
      void main() {
        vec2 p = vLocal;
        float radius = vStyle.x, progress = vStyle.y, kind = vStyle.z, soft = vStyle.w;
        float dist = length(p - vec2(clamp(p.x, 0.0, vLength), 0.0)) - radius;
        if (kind > 1.5) dist = pressPathDistance(p, vLength, vLength, 0.0, vBend) - radius;
        float aa = max(0.012, fwidth(dist));
        float inside = 1.0 - smoothstep(-aa, aa, dist);
        float rim = 1.0 - smoothstep(0.036, 0.036 + aa, abs(dist));
        float key = 1.0 - smoothstep(0.15, 0.15 + aa, abs(dist));
        float fill, strength;
        vec3 tint, core;
        if (kind < 0.5) { // Perforin: a fixed edge, with a countdown tracing its circumference.
          float angle = fract(atan(p.y, p.x) / 6.2831853 + 0.25);
          float arc = 1.0 - smoothstep(progress - 0.012, progress, angle);
          float tick = smoothstep(0.78, 0.96, cos(angle * 75.3982));
          float marks = tick * (1.0 - smoothstep(0.02, 0.19, abs(dist + 0.26)));
          float after = max(0.0, progress - 1.0), pre = min(progress, 1.0);
          strength = 1.0 - smoothstep(0.0, 0.36, after);
          float inner = exp(-abs(dist + 0.52) * 2.5);
          // Ripples run toward the centre and quicken as the collar comes down; the strike floods the whole disc once.
          float rr = length(p) / radius;
          float ripple = pow(0.5 + 0.5 * cos(rr * 15.0 + pre * pre * 46.0), 5.0) * smoothstep(0.05, 0.5, rr);
          float strike = step(1.0, progress) * exp(-after * 9.0);
          fill = inside * (0.04 + 0.07 * pre + ripple * pre * 0.22 * soft + inner * (0.06 + pre * 0.16) + strike * (0.62 - 0.3 * rr) * soft) + marks * 0.6;
          tint = mix(vec3(0.72, 0.18, 0.16), vec3(1.0, 0.56, 0.32), strike);
          core = mix(vec3(0.77, 0.26, 0.19), vec3(1.0, 0.65, 0.34), arc * soft);
        } else if (kind < 1.5) { // Spindle: preview dashes become solid when the microtubules deal damage.
          // progress keeps counting past 1 so the live beam can carry a flow; it is a soft bundle of filaments, not a solid bar.
          float hot = step(1.0, progress), pre = min(progress, 1.0);
          float dash = 0.24 + 0.76 * smoothstep(0.18, 0.34, fract(p.x * 1.4));
          float across = clamp(abs(p.y) / radius, 0.0, 1.0);
          float strands = pow(0.5 + 0.5 * cos(p.y / radius * 9.42 + sin(p.x * 0.7) * 0.8), 3.0);
          float flow = pow(fract(p.x * 0.32 - progress * 3.2), 6.0) * soft;
          float body = 1.0 - smoothstep(0.35, 1.0, across);
          strength = mix((0.28 + pre * 0.37) * dash, 0.9, hot);
          float tail = 1.0 - 0.6 * smoothstep(vLength * 0.7, vLength + radius, p.x);
          float halo = exp(-abs(dist) * 3.0);
          fill = inside * mix(0.05, (0.05 + body * (0.07 + strands * 0.16) + flow * strands * 0.32 + halo * 0.12) * tail, hot);
          key = 0.0;
          rim *= mix(0.76, 0.12, hot);
          tint = vec3(0.095, 0.64, 0.59);
          core = vec3(0.22, 0.79, 0.64);
        } else if (kind < 2.5) { // Pressure: arrows indicate where the hovering arm will land.
          strength = 1.0;
          float lateral = abs(p.y - pressCurveOffset(p.x, vLength, vBend));
          float phase = fract((p.x + lateral - min(progress, 1.0) * 10.0 * soft) * 0.26);
          float chevron = smoothstep(0.16, 0.22, phase) * (1.0 - smoothstep(0.32, 0.39, phase));
          float reach = smoothstep(0.0, 0.28, min(progress, 1.0) - p.x / (vLength + radius) + 0.12);
          float endArrow = 1.0 - smoothstep(0.12, 0.37, abs(p.x + lateral * 0.80 - vLength));
          endArrow *= 1.0 - smoothstep(radius * 0.54, radius * 0.81, lateral);
          // The falling arm's shadow gathers along the centre line instead of the lane filling flat.
          float shadow = smoothstep(0.55, 0.99, progress);
          float centre = 1.0 - smoothstep(0.0, 1.0, lateral / radius);
          float hug = exp(-abs(dist) * 1.7);
          float sides = 1.0 - smoothstep(0.35, 0.95, lateral / radius);
          fill = inside * (0.05 + 0.11 * hug + shadow * (0.12 + 0.38 * centre) + 0.22 * chevron * reach * sides + 0.42 * endArrow);
          tint = mix(vec3(0.70, 0.19, 0.34), vec3(0.15, 0.035, 0.12), shadow * centre * 0.85);
          core = mix(vec3(0.77, 0.42, 0.57), vec3(1.0, 0.69, 0.68), shadow * soft);
          key *= 0.3;
        } else { // The wider pull band uses arrows pointing back toward the membrane.
          float lateral = abs(p.y - pressCurveOffset(p.x, vLength, vBend));
          float wave = fract((p.x - lateral * 0.8 + min(progress, 1.0) * 8.0) * 0.31);
          float arrow = smoothstep(0.20, 0.28, wave) * (1.0 - smoothstep(0.36, 0.46, wave));
          float sides = 1.0 - smoothstep(0.25, 0.85, lateral / radius);
          float edge = exp(-abs(dist) * 1.4);
          strength = smoothstep(0.0, 0.18, progress) * (1.0 - smoothstep(1.0, 1.24, progress));
          fill = inside * (0.07 + 0.2 * edge + 0.3 * arrow * sides);
          key *= 0.3;
          tint = vec3(0.93, 0.37, 0.15);
          core = vec3(1.0, 0.69, 0.31);
        }
        vec3 color = mix(tint, vec3(0.016, 0.011, 0.024), key);
        color = mix(color, core, rim);
        float alpha = max(fill * mix(0.72, 1.0, soft), max(key * 0.72, rim * 0.96));
        gl_FragColor = vec4(color, alpha * strength);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const layer = createInstancedLayer(Math.max(2 * SPEC.spindle.rays, PRESS_ARM_CAP), { iPose: 4, iStyle: 4, iBend: 1 }, material);
  layer.mesh.renderOrder = 4;
  const pose = layer.arrays.iPose!, style = layer.arrays.iStyle!, bends = layer.arrays.iBend!;
  let count = 0;
  function put(x: number, z: number, angle: number, length: number, radius: number, progress: number, kind: number, soft: number, bend = 0): void {
    bends[count] = bend;
    const i = count++ * 4;
    pose[i] = x; pose[i + 1] = z; pose[i + 2] = angle; pose[i + 3] = length;
    style[i] = radius; style[i + 1] = progress; style[i + 2] = kind; style[i + 3] = soft;
  }
  return {
    mesh: layer.mesh,
    update(s: Spectacle, reduceFlash: boolean): void {
      count = 0;
      const soft = reduceFlash ? 0.5 : 1;
      const P = SPEC.pore, S = SPEC.spindle, F = SPEC.press;
      if (s.kind === SPECTACLE_KINDS.pore) {
        const progress = s.t < P.warn ? s.t / P.warn : 1 + (s.t - P.warn) / P.linger;
        if (progress < 1.36) put(s.x, s.z, 0, 0, P.radius, progress, 0, soft);
      } else if (s.kind === SPECTACLE_KINDS.spindle && s.t < S.warn + S.hold + S.pull) {
        const progress = s.t / S.warn;
        for (const side of [1, -1] as const) {
          const [x, z] = spindlePole(s, side);
          for (let j = 0; j < S.rays; j++) put(x, z, rayAngle(s, side, j), S.rayLen, S.rayHalf, progress, 1, soft);
        }
      } else if (s.kind === SPECTACLE_KINDS.press) {
        for (const arm of pressArms(s)) {
          const t = s.t - arm.delay;
          if (t < F.warn) {
            put(arm.rx, arm.rz, arm.a, arm.len - arm.radius, arm.radius, Math.max(0, t / F.warn), 2, soft, arm.bend);
          } else if (t > PRESS_PULL_AT - F.pullWarn && t < PRESS_PULL_AT + 0.14) {
            const progress = t < PRESS_PULL_AT ? 1 + (t - PRESS_PULL_AT) / F.pullWarn : 1 + (t - PRESS_PULL_AT) * 0.24 / 0.14;
            put(arm.rx, arm.rz, arm.a, arm.len - arm.radius, arm.radius + F.pullReach, progress, 3, soft, arm.bend);
          }
        }
      }
      layer.setCount(count);
      if (count > 0) layer.commit();
    },
  };
}
