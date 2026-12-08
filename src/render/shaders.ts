import * as THREE from 'three';
import { LANE_WINDOW, type Lane } from '../sim/index.ts';

const COMMON = /* glsl */ `
#define PI 3.14159265
float sdNgon(vec2 p, float r, float n) {
  float a = atan(p.x, p.y) + PI;
  float s = 2.0 * PI / n;
  return cos(floor(0.5 + a / s) * s - a) * length(p) - r;
}
float sdCapsule(vec2 p, vec2 a, vec2 b, float r) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hash22(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
`;

/** Camera-facing SDF enemies. iPos = (x, z, size, type); iState = (flash, mark, slow, phase). */
export function createEnemyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec4 iPos;
      attribute vec4 iState;
      varying vec2 vLocal;
      varying vec4 vState;
      varying float vType;
      void main() {
        vec4 mv = modelViewMatrix * vec4(iPos.x, iPos.z * 0.35, iPos.y, 1.0);
        mv.xy += position.xy * iPos.z;
        vLocal = position.xy * 2.0;
        vState = iState;
        vType = iPos.w;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vLocal;
      varying vec4 vState;
      varying float vType;
      ${COMMON}
      void main() {
        vec2 p = vLocal;
        float flash = vState.x, mark = vState.y, slow = vState.z, ph = vState.w;
        float t = uTime + ph * 6.28;
        vec3 col; float d; float armored = 0.0; float core = 0.0;
        if (vType < 0.5) {            // reactive oxygen: two bonded oxygen atoms with a free electron circling them
          col = vec3(1.0, 0.3, 0.45);
          p = rot(t * 0.5) * p;
          d = smin(length(p - vec2(-0.2, 0.0)) - 0.26, length(p - vec2(0.2, 0.0)) - 0.26, 0.1);
          vec2 el = 0.58 * vec2(cos(t * 4.2), sin(t * 4.2));
          float spark = length(p - el) - (0.05 + 0.02 * sin(t * 20.0));
          core = smoothstep(0.0, -0.1, spark);
          d = min(d, spark);
        } else if (vType < 1.5) {     // virus particle: an icosahedral capsid seen as a hexagon, with spikes on its corners
          col = vec3(1.0, 0.72, 0.2);
          p = rot(t * 0.9 + sin(t * 9.0) * 0.1) * p;
          d = sdNgon(p, 0.3, 6.0);
          for (int k = 0; k < 6; k++) {
            float a = float(k) * 1.0472;
            vec2 dir = vec2(cos(a), sin(a));
            d = min(d, sdCapsule(p, dir * 0.34, dir * 0.46, 0.025));
            d = min(d, length(p - dir * 0.5) - 0.065);
          }
        } else if (vType < 2.5) {     // invading bacterium: a rod with a nucleoid inside and a waving flagellum
          col = vec3(0.68, 0.36, 1.0);
          p = rot(t * 0.45 + ph * 6.28) * p;
          d = sdCapsule(p, vec2(-0.2, 0.0), vec2(0.12, 0.0), 0.22);
          if (p.x > 0.28 && p.x < 0.9) d = min(d, abs(p.y - 0.1 * sin(p.x * 12.0 - t * 9.0)) * 0.8 - 0.015);
          core = smoothstep(0.06, -0.06, sdCapsule(p, vec2(-0.12, 0.0), vec2(0.02, 0.0), 0.07));
        } else if (vType < 3.5) {     // latent virus: a round enveloped particle with club-shaped spikes, shut while it is hidden
          p = rot(t * 0.3) * p;
          armored = 1.0 - smoothstep(0.0, 0.5, mark);
          float spikeR = 0.075 * (1.0 - 0.7 * armored);
          d = length(p) - 0.3;
          for (int k = 0; k < 10; k++) {
            float a = float(k) * 0.6283;
            vec2 dir = vec2(cos(a), sin(a));
            d = min(d, sdCapsule(p, dir * 0.3, dir * (0.5 - 0.1 * armored), 0.022));
            d = min(d, length(p - dir * (0.54 - 0.1 * armored)) - spikeR);
          }
          col = mix(vec3(1.0, 0.18, 0.2), vec3(0.55, 0.62, 0.7), armored);
          core = (1.0 - armored) * smoothstep(0.1, -0.1, length(p) - 0.14);
        } else if (vType < 4.5) {     // protein aggregate: an irregular clump of misfolded protein with loose fibrils
          col = vec3(1.0, 0.8, 0.25);
          p = rot(t * 0.15) * p;
          d = 1e3;
          for (int k = 0; k < 7; k++) {
            float fk = float(k);
            vec2 o = (hash22(vec2(fk, ph * 17.0 + 3.7)) - 0.5) * 0.62;
            o += 0.035 * vec2(sin(t * 1.3 + fk), cos(t * 1.1 + fk * 2.0));
            float rr = 0.1 + 0.1 * hash21(vec2(fk, ph * 13.0 + 9.1));
            d = smin(d, length(p - o) - rr, 0.1);
          }
          for (int k = 0; k < 3; k++) {
            float a = ph * 6.28 + float(k) * 2.094 + 0.4 * sin(t * 0.8 + float(k));
            vec2 dir = vec2(cos(a), sin(a));
            d = min(d, sdCapsule(p, dir * 0.36, dir * 0.6, 0.014));
          }
        } else if (vType > 8.5) {     // helper virus: a hexagonal capsid ringed by a slowly turning crown of small particles that shows the aura it gives off
          col = vec3(0.7, 0.55, 1.0);
          p = rot(t * 0.25) * p;
          d = abs(sdNgon(p, 0.26, 6.0)) - 0.035;
          for (int k = 0; k < 8; k++) {
            float a = float(k) * 0.7854 + t * 0.6;
            d = min(d, length(p - 0.5 * vec2(cos(a), sin(a))) - 0.045);
          }
          d = min(d, abs(length(p) - 0.5) - 0.01);
          core = smoothstep(0.1, -0.1, length(p) - 0.12 - 0.02 * sin(t * 5.0));
        } else if (vType > 7.5) {     // listeria: a rod with a comet of actin behind it that lengthens while the cell winds up
          col = vec3(1.0, 0.5, 0.85);
          p = rot(t * 0.35 + ph * 6.28) * p;
          d = sdCapsule(p, vec2(0.0, 0.0), vec2(0.22, 0.0), 0.17);
          for (int k = 0; k < 6; k++) {
            float fk = float(k);
            vec2 q = vec2(-0.12 - 0.11 * fk, 0.05 * sin(fk * 1.7 + t * 6.0));
            d = min(d, length(p - q) - (0.06 - 0.007 * fk));
          }
          core = smoothstep(0.07, -0.07, sdCapsule(p, vec2(0.04, 0.0), vec2(0.16, 0.0), 0.05));
        } else if (vType > 6.5) {     // viral factory: a dense inclusion in the cytoplasm packed with new virus particles
          col = vec3(0.45, 0.72, 1.0);
          p = rot(t * 0.2) * p;
          float a = atan(p.y, p.x);
          float body = length(p) - (0.54 + 0.05 * sin(a * 3.0 + t) + 0.03 * sin(a * 5.0 - t * 1.3));
          d = abs(body) - 0.03;
          vec2 g = p * 5.0;
          vec2 id = floor(g);
          vec2 f = fract(g) - 0.5;
          float h = hash21(id + floor(ph * 7.0));
          float dots = h < 0.25 ? 1.0 : (length(f) - (0.17 + 0.07 * sin(t * 3.0 + h * 6.28))) / 5.0;
          d = min(d, max(dots, body + 0.06));
        } else if (vType > 5.5) {     // budding virus: a round particle with spikes and a bud that swells and pinches off
          col = vec3(0.5, 1.0, 0.2);
          p = rot(ph * 6.28 + t * 0.2) * p;
          d = length(p) - 0.27;
          for (int k = 0; k < 8; k++) {
            float a = float(k) * 0.7854;
            vec2 dir = vec2(cos(a + 0.4), sin(a + 0.4));
            d = min(d, length(p - dir * 0.37) - 0.04);
          }
          float s = fract(t * 0.3);
          float bud = length(p - vec2(0.24 + 0.4 * s, 0.0)) - (0.06 + 0.1 * s);
          d = s < 0.8 ? smin(d, bud, 0.14) : min(d, bud);
          core = smoothstep(0.08, -0.08, length(p) - 0.12 - 0.03 * sin(t * 6.0));
        } else {                      // giant virus: a large icosahedral capsid with facet lines, a glowing genome and a coat of fibres
          col = vec3(1.0, 0.5, 0.15);
          vec2 q = rot(t * 0.12) * p;
          d = abs(sdNgon(q, 0.5, 6.0)) - 0.04;
          for (int k = 0; k < 6; k++) {
            float a = float(k) * 1.0472;
            vec2 dir = vec2(cos(a), sin(a));
            d = min(d, sdCapsule(q, dir * 0.12, dir * 0.57, 0.012));
          }
          d = min(d, abs(sdNgon(q, 0.22, 6.0)) - 0.012);
          float ang = atan(q.y, q.x);
          float sector = 6.2831853 / 22.0;
          float aa = mod(ang + sector * 0.5, sector) - sector * 0.5;
          vec2 rp = length(q) * vec2(cos(aa), sin(aa));
          if (length(q) > 0.55) d = min(d, sdCapsule(rp, vec2(0.64, 0.0), vec2(0.78 + 0.04 * sin(t * 3.0 + ang * 6.0), 0.0), 0.006));
          vec2 sg = q - vec2(0.577, 0.0);
          float sgA = atan(sg.y, sg.x);
          d = min(d, length(sg) - (0.05 + 0.035 * cos(sgA * 5.0 + t * 0.8)));
          core = smoothstep(0.0, -0.2, length(q) - 0.2);
        }
        float edge = smoothstep(0.07, 0.0, abs(d));
        float fill = smoothstep(0.02, -0.4, d);
        float halo = exp(-max(d, 0.0) * 7.0);
        float inten = edge * 1.15 + fill * 0.42 + halo * 0.24;
        vec3 rgb = col * inten + mix(col, vec3(1.0), 0.6) * core * 0.5;
        rgb = mix(rgb, vec3(1.0) * (edge + fill * 0.5), clamp(flash * 6.0, 0.0, 1.0));
        rgb = mix(rgb, rgb * vec3(0.45, 0.75, 1.3), step(0.001, slow) * 0.7);
        float r = length(vLocal);
        float markRing = step(0.001, mark) * smoothstep(0.05, 0.0, abs(r - 0.9 + 0.04 * sin(uTime * 8.0)));
        rgb += vec3(1.0, 0.9, 0.55) * markRing * 0.9;
        float cut = 1.0 - smoothstep(0.82, 1.0, r);
        gl_FragColor = vec4(rgb * cut, 1.0);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  });
}

/** Camera-facing glow sprites. iPos = (x, y, z, size); iColor = (r, g, b, kind). */
export function createSpriteMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec4 iPos;
      attribute vec4 iColor;
      varying vec2 vLocal;
      varying vec4 vColor;
      void main() {
        vec4 mv = modelViewMatrix * vec4(iPos.x, iPos.y, iPos.z, 1.0);
        mv.xy += position.xy * iPos.w;
        vLocal = position.xy * 2.0;
        vColor = iColor;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vLocal;
      varying vec4 vColor;
      ${COMMON}
      void main() {
        float r = length(vLocal);
        float kind = vColor.a;
        float v;
        if (kind < 0.5) {                       // soft dot (particles)
          v = pow(max(1.0 - r, 0.0), 2.2);
        } else if (kind < 1.5) {                // gem: crisp diamond with halo
          vec2 q = rot(0.785) * vLocal;
          float d = sdNgon(q, 0.34, 4.0);
          v = smoothstep(0.04, -0.04, d) * 1.0 + exp(-max(d, 0.0) * 6.0) * 0.28;
        } else if (kind < 2.5) {                 // plain hot glow
          v = exp(-r * r * 9.0) * 1.0 + pow(max(1.0 - r, 0.0), 2.0) * 0.3;
        } else if (kind < 4.5) {                // ubiquitin chain: a bead leading and smaller beads trailing, angle packed into kind - 3
          float th = (kind - 3.0) * 6.2831853;
          vec2 f = vec2(cos(th), sin(th));
          vec2 q = vec2(dot(vLocal, vec2(-f.y, f.x)), dot(vLocal, f));
          q *= 1.35;
          float d = length(q - vec2(0.0, 0.34)) - 0.17;
          d = min(d, length(q - vec2(0.0, 0.02)) - 0.12);
          d = min(d, length(q - vec2(0.0, -0.26)) - 0.09);
          d = min(d, length(q - vec2(0.0, -0.46)) - 0.065);
          d = min(d, sdCapsule(q, vec2(0.0, -0.46), vec2(0.0, 0.34), 0.025));
          v = smoothstep(0.04, -0.02, d) * 1.0 + exp(-max(d, 0.0) * 7.0) * 0.3;
        } else if (kind < 6.5) {                // proteasome: four stacked rings lying along the direction packed into kind - 5
          float th = (kind - 5.0) * 6.2831853;
          vec2 f = vec2(cos(th), sin(th));
          vec2 q = vec2(dot(vLocal, vec2(-f.y, f.x)), dot(vLocal, f)) * 1.45;
          float all = 1e3;
          v = 0.0;
          for (int k = 0; k < 4; k++) {
            float dk = length(vec2(q.x, (q.y - (float(k) - 1.5) * 0.19) * 2.7)) - 0.34;
            all = min(all, dk);
            v = max(v, max(smoothstep(0.06, 0.0, abs(dk)), smoothstep(0.0, -0.12, dk) * 0.4));
          }
          v += exp(-max(all, 0.0) * 6.0) * 0.25;
        } else {                                // clathrin triskelion: three bent legs around a hub, turned by the angle packed into kind - 7
          float th = (kind - 7.0) * 6.2831853;
          vec2 q = rot(th) * vLocal * 1.3;
          float d = length(q) - 0.1;
          for (int k = 0; k < 3; k++) {
            vec2 s = rot(float(k) * 2.0944) * q;
            d = min(d, sdCapsule(s, vec2(0.0, 0.05), vec2(0.0, 0.3), 0.05));
            d = min(d, sdCapsule(s, vec2(0.0, 0.3), vec2(0.12, 0.52), 0.045));
          }
          v = smoothstep(0.04, -0.02, d) + exp(-max(d, 0.0) * 7.0) * 0.3;
        }
        float cut = 1.0 - smoothstep(0.85, 1.0, r);
        gl_FragColor = vec4(vColor.rgb * v * cut, 1.0);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  });
}

/** Flat effects on the floor. iPos = (x, z, radius, kind); iA = (dir, half, progress, intensity); iColor = (r, g, b, _). */
export function createGroundFxMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec4 iPos;
      attribute vec4 iA;
      attribute vec4 iColor;
      varying vec2 vLocal;
      varying vec4 vPos;
      varying vec4 vA;
      varying vec3 vColor;
      void main() {
        vLocal = position.xy * 2.0;
        vPos = iPos; vA = iA; vColor = iColor.rgb;
        vec3 wp = vec3(iPos.x + vLocal.x * iPos.z, 0.06, iPos.y + vLocal.y * iPos.z);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vLocal;
      varying vec4 vPos;
      varying vec4 vA;
      varying vec3 vColor;
      ${COMMON}
      void main() {
        float r = length(vLocal);
        float kind = vPos.w;
        float prog = vA.z;
        float v = 0.0;
        float ang = atan(vLocal.y, vLocal.x);
        float da = abs(mod(ang - vA.x + PI, 2.0 * PI) - PI);
        if (kind < 0.5) {                       // calcium wave: a spreading front with a faint echo behind it
          float rr = prog + 0.012 * sin(ang * 6.0 + uTime * 3.0) * (1.0 - prog);
          float front = smoothstep(0.09, 0.0, abs(r - rr));
          float echo = smoothstep(0.05, 0.0, abs(r - rr * 0.72)) * 0.45;
          float glowIn = smoothstep(rr, 0.0, r) * 0.14;
          v = (front + echo + glowIn) * (1.0 - prog);
        } else if (kind < 1.5) {                // macrophage: pseudopod lobes with a bright membrane and granules
          float inside = smoothstep(vA.y, vA.y - 0.18, da);
          float lobes = 0.86 + 0.14 * sin(da * 15.0 - uTime * 18.0) + 0.06 * sin(da * 31.0 + uTime * 9.0);
          float reach = smoothstep(0.0, 0.4, prog) * lobes;
          float body = smoothstep(reach, reach - 0.16, r) * inside;
          float rim = smoothstep(0.085, 0.0, abs(r - reach)) * inside;
          vec2 gcell = floor(vLocal * 16.0);
          float gran = step(0.82, hash21(gcell)) * smoothstep(0.34, 0.1, length(fract(vLocal * 16.0) - 0.5));
          v = (body * 0.22 + rim * 1.1 + gran * body * 0.7) * pow(1.0 - prog, 0.8);
        } else if (kind < 2.5) {                // complement: protein particles streaming outward
          float inside = smoothstep(vA.y, vA.y * 0.25, da);
          vec2 pc = vec2(r * 20.0 - prog * 12.0, (mod(ang - vA.x + PI, 2.0 * PI) - PI) * 6.0 / max(vA.y, 0.05));
          vec2 id = floor(pc);
          vec2 f = fract(pc) - 0.5 - (hash22(id) - 0.5) * 0.5;
          float dots = smoothstep(0.26, 0.06, length(f)) * step(0.4, hash21(id));
          v = (dots * 1.0 + 0.06) * inside * (1.0 - r * 0.55) * (1.0 - prog) * step(r, 1.0);
        } else if (kind > 10.5) {               // polymerase run meter: a faint full ring at the walker's feet with an arc filling clockwise as the speed builds, shimmering once full
          float a0 = mod(ang + PI * 0.5, 2.0 * PI);
          float rimR = smoothstep(0.045, 0.0, abs(r - 0.95));
          float fill = step(a0, prog * 2.0 * PI);
          float full = step(0.999, prog) * (0.5 + 0.5 * sin(uTime * 8.0 - ang * 3.0));
          v = rimR * (0.14 + fill * (0.5 + 0.3 * full));
        } else if (kind > 9.5) {                // helper virus aura: a thin violet rim with dashes turning along it over a faint fill
          float rimH = smoothstep(0.035, 0.0, abs(r - 0.97));
          float dashH = step(0.5, fract(ang * (8.0 / PI) - uTime * 0.5)) * rimH;
          v = (rimH * 0.3 + dashH * 0.3 + (1.0 - r) * 0.04) * step(r, 1.0);
        } else if (kind > 8.5) {                // proton pump: a steady acid rim, bubbles rising through a faint fill and a ripple that leaves the walker about once a second
          float rimA = smoothstep(0.07, 0.0, abs(r - 0.95));
          vec2 bc = vLocal * 5.0 - vec2(0.0, uTime * 0.9);
          vec2 bid = floor(bc);
          vec2 bf = fract(bc) - 0.5 - (hash22(bid) - 0.5) * 0.5;
          float bub = smoothstep(0.28, 0.1, length(bf)) * step(0.55, hash21(bid)) * (0.5 + 0.5 * sin(uTime * 4.0 + hash21(bid) * 6.0));
          float ripple = smoothstep(0.05, 0.0, abs(r - fract(uTime * 0.9))) * 0.4 * (1.0 - r);
          v = (rimA * 0.85 + (1.0 - r) * 0.14 + bub * 0.55 + ripple) * step(r, 1.0);
        } else if (kind > 7.5) {                // landmark: a beacon ring whose glyph tells the three organelle stations apart (vA.x is the kind)
          float ringL = smoothstep(0.06, 0.0, abs(r - 0.92));
          float dashes = step(0.5, fract(ang * (6.0 / PI) + uTime * 0.15)) * ringL;
          float sweep = smoothstep(0.05, 0.0, abs(r - (0.3 + 0.6 * fract(uTime * 0.6)))) * 0.45;
          float halo = smoothstep(0.9, 0.0, r) * (0.16 + 0.08 * sin(uTime * 3.0));
          float glyph = 0.0;
          if (vA.x < 0.5) {                     // Golgi: three nested curved cisternae
            vec2 q = vLocal - vec2(0.0, -0.3);
            float rr = length(q);
            float arc = smoothstep(0.15, 0.5, q.y / max(rr, 0.01));
            for (int k = 0; k < 3; k++) glyph = max(glyph, smoothstep(0.05, 0.0, abs(rr - (0.34 + 0.13 * float(k)))) * arc);
          } else if (vA.x < 1.5) {              // lysosome: a cluster of small round vesicles
            for (int k = 0; k < 5; k++) {
              float a2 = float(k) * 1.2566 + uTime * 0.4;
              vec2 c = k == 0 ? vec2(0.0) : vec2(cos(a2), sin(a2)) * 0.32;
              glyph = max(glyph, smoothstep(0.11, 0.05, length(vLocal - c)));
            }
          } else {                              // ER chaperone: an open ring that holds a small folded dot
            float opening = smoothstep(0.4, 0.7, abs(ang));
            glyph = max(smoothstep(0.06, 0.0, abs(r - 0.42)) * opening, smoothstep(0.13, 0.06, length(vLocal)));
          }
          v = (ringL * 0.55 + dashes * 0.55 + sweep + halo + glyph * 1.1) * step(r, 1.0);
        } else if (kind > 6.5) {                // oxidative stress zone (internal id bile): a faint hatched circle while it warns, then a bubbling yellow-green pool
          float armed = vA.y;
          float rimB = smoothstep(0.07, 0.0, abs(r - 0.95));
          vec2 bc = vLocal * 4.0 + vec2(0.0, uTime * 0.6);
          vec2 bid = floor(bc);
          vec2 bf = fract(bc) - 0.5 - (hash22(bid) - 0.5) * 0.5;
          float bub = smoothstep(0.3, 0.12, length(bf)) * step(0.5, hash21(bid)) * (0.5 + 0.5 * sin(uTime * 3.0 + hash21(bid) * 6.0));
          float hatchW = step(0.5, fract((vLocal.x - vLocal.y) * 6.0 + uTime * 0.4)) * 0.2;
          float poolB = (1.0 - r) * 0.3 + bub * 0.7;
          v = (rimB * (0.75 + 0.25 * armed) + mix(hatchW * 1.6, poolB, armed)) * step(r, 1.0) * (1.0 - max(prog, 0.0));
        } else if (kind > 5.5) {                // actin meshwork: crossing filaments under a bright rim
          vec2 u1 = rot(0.45) * vLocal * 4.5;
          vec2 u2 = rot(-0.5) * vLocal * 4.0;
          float l1 = smoothstep(0.08, 0.0, abs(fract(u1.x + 0.15 * sin(u1.y * 1.7) + 0.5) - 0.5));
          float l2 = smoothstep(0.08, 0.0, abs(fract(u2.x + 0.15 * sin(u2.y * 1.9 + 1.0) + 0.5) - 0.5));
          float rimP = smoothstep(0.07, 0.0, abs(r - 0.94));
          float fade = 1.0 - max(prog, 0.0);
          v = ((l1 + l2) * 0.5 + l1 * l2 * 0.6 + (1.0 - r) * 0.12 + rimP * 0.9) * step(r, 1.0) * fade;
        } else if (kind > 4.5) {                // boss blast: a hazard circle that fills up until it goes off
          float ringB = smoothstep(0.07, 0.0, abs(r - 0.97));
          float fillB = smoothstep(prog, prog - 0.08, r);
          float edgeB = smoothstep(0.06, 0.0, abs(r - prog)) * 0.9;
          float hatch = step(0.5, fract((vLocal.x + vLocal.y) * 5.0 - uTime * 0.7));
          v = (ringB * (0.7 + 0.3 * sin(uTime * 18.0)) + fillB * (0.18 + 0.16 * hatch) + edgeB) * step(r, 1.0);
        } else if (kind > 3.5) {                // rest point: a steady ring, orbiting beads and a fill that follows the standing progress
          float fillAng = prog * 6.2831853;
          float a01 = mod(ang + PI * 0.5, 2.0 * PI);
          float ringW = smoothstep(0.07, 0.0, abs(r - 0.92));
          float done = ringW * step(a01, fillAng);
          float inner = smoothstep(0.62, 0.0, r) * (0.22 + 0.18 * sin(uTime * 2.5));
          float orbit = smoothstep(0.1, 0.0, length(vec2(cos(uTime * 1.4), sin(uTime * 1.4)) * 0.75 - vLocal)) * 0.9;
          float orbit2 = smoothstep(0.08, 0.0, length(vec2(cos(uTime * -1.1 + 3.1), sin(uTime * -1.1 + 3.1)) * 0.55 - vLocal)) * 0.7;
          float pulse = smoothstep(0.05, 0.0, abs(r - fract(uTime * 0.5))) * 0.35;
          v = (ringW * 0.5 + done * 1.2 + inner + orbit + orbit2 + pulse) * step(r, 1.0);
        } else {                                // autophagosome: a double membrane around its cargo
          float wob = 0.018 * sin(ang * 5.0 + uTime * 1.7) + 0.012 * sin(ang * 9.0 - uTime * 2.3);
          float outer = smoothstep(0.06, 0.0, abs(r - (0.96 + wob)));
          float inner = smoothstep(0.045, 0.0, abs(r - (0.80 + wob * 1.4))) * 0.7;
          vec2 cc = vLocal * 7.0;
          vec2 cid = floor(cc);
          vec2 cf = fract(cc) - 0.5 - (hash22(cid) - 0.5) * 0.5;
          float cargo = smoothstep(0.3, 0.1, length(cf)) * step(0.55, hash21(cid)) * step(r, 0.72) * (0.5 + 0.5 * sin(uTime * 2.0 + hash21(cid) * 6.0));
          float fade = smoothstep(0.0, 0.25, 1.0 - prog) * smoothstep(0.0, 0.1, prog);
          float armed = vA.w;
          v = (outer + inner + cargo * 0.6 + (1.0 - r) * 0.08) * step(r, 1.0) * fade * (0.4 + 0.6 * armed);
        }
        gl_FragColor = vec4(vColor * v * vA.w, 1.0);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/** Procedural floor glow: ridged-noise capillaries that pulse outward from the player, plus soft bioluminescent pools. */
export function createVeinMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uCenter: { value: new THREE.Vector2() } },
    vertexShader: /* glsl */ `
      varying vec2 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec2 uCenter;
      varying vec2 vWorld;
      float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float a = 0.5, s = 0.0;
        for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.0, 9.0); a *= 0.5; }
        return s;
      }
      void main() {
        vec2 p = vWorld * 0.085;
        vec2 q = vec2(fbm(p + uTime * 0.012), fbm(p + vec2(5.2, 1.3) - uTime * 0.01));
        float n = fbm(p * 1.5 + q * 1.9);
        float vein = pow(1.0 - abs(n * 2.0 - 1.0), 16.0);
        float n2 = fbm(p * 3.2 + q * 2.4 + 7.7);
        float fine = pow(1.0 - abs(n2 * 2.0 - 1.0), 22.0) * 0.55;
        float pulse = 0.5 + 0.5 * sin(uTime * 1.5 - length(vWorld - uCenter) * 0.16 + n * 10.0);
        float tone = fbm(p * 0.55 + 3.0);
        vec3 c = mix(vec3(0.03, 0.75, 0.68), vec3(0.95, 0.18, 0.5), smoothstep(0.52, 0.7, tone));
        float lines = (vein + fine) * (0.06 + 0.3 * pulse * pulse);
        float pools = smoothstep(0.5, 0.82, fbm(p * 0.9 + 11.0)) * 0.05;
        float fadeOut = smoothstep(120.0, 20.0, length(vWorld - uCenter));
        gl_FragColor = vec4(c * (lines + pools) * fadeOut, 1.0);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  });
}

/**
 * The cell itself: nucleus, the microtubule lanes with dashes that flow the way the walker is heading, scattered
 * mitochondria, and the membrane with darkness outside it. Output is premultiplied so one pass can add glow and darken.
 */
export function createCellMaterial(radius: number, lanes: readonly Lane[]): THREE.ShaderMaterial {
  const n = lanes.length;
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPlayer: { value: new THREE.Vector2() },
      uBoost: { value: 0 },
      uSense: { value: 1 },
      uLanes: { value: 1 },
      uRadius: { value: radius },
      uLaneA: { value: lanes.map((l) => new THREE.Vector4(l.a0, l.r0, l.r1, l.half)) },
      uLaneB: { value: lanes.map((l) => new THREE.Vector4(l.sweep, l.amp, l.freq, l.phase)) },
      uLaneC: { value: lanes.map((l) => new THREE.Vector4(l.bright, l.dash, 0, 0)) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      #define LANES ${n}
      uniform float uTime, uBoost, uSense, uRadius, uLanes;
      uniform vec4 uLaneA[LANES], uLaneB[LANES], uLaneC[LANES];
      uniform vec2 uPlayer;
      varying vec2 vWorld;
      const float TAU = 6.2831853;
      float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      vec2 h22(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
      float vn(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        vec2 w = vWorld;
        float r = length(w);
        vec3 col = vec3(0.0);

        float dark = smoothstep(uRadius - 0.1, uRadius + 0.9, r);
        float rim = exp(-pow((r - uRadius + 0.35) / 0.5, 2.0));
        float glowIn = exp(-max(uRadius - r, 0.0) * 0.45) * step(r, uRadius);
        float glowOut = exp(-max(r - uRadius, 0.0) * 0.6) * step(uRadius, r);
        col += vec3(0.2, 1.0, 0.85) * (rim * 1.1 + glowIn * 0.12 + glowOut * 0.18);

        float nuc = 1.0 - smoothstep(8.2, 8.9, r);
        float env = exp(-pow((r - 8.6) / 0.28, 2.0));
        float nucleolus = 1.0 - smoothstep(1.0, 2.2, length(w - vec2(-2.2, 1.6)));
        float chrom = 0.5 + 0.5 * sin(w.x * 1.7 + sin(w.y * 1.3) * 1.5);
        col += vec3(0.42, 0.28, 0.9) * (nuc * (0.07 + 0.05 * chrom) + env * 0.5) + vec3(0.9, 0.55, 1.0) * nucleolus * nuc * 0.14;

        vec3 tc = mix(vec3(0.18, 0.95, 0.85), vec3(1.0, 0.78, 0.3), step(uSense, 0.0));
        // Each lane is the curve sim/lanes.ts describes; only the lanes near this point's sector can reach it (LANE_WINDOW).
        float angW = atan(w.y, w.x);
        float angP = angW < 0.0 ? angW + TAU : angW;
        int n0 = int(floor(angP / (TAU / float(LANES))));
        float near = 1.0 - smoothstep(9.0, 26.0, length(w - uPlayer));
        float lit = 0.3 + 0.7 * near;
        float under = uBoost * uLanes * (1.0 - smoothstep(3.0, 9.0, length(w - uPlayer)));
        for (int k = -${LANE_WINDOW.before}; k <= ${LANE_WINDOW.after}; k++) {
          int j = (n0 + k + LANES) % LANES;
          vec4 LA = uLaneA[j], LB = uLaneB[j], LC = uLaneC[j];
          if (r < LA.y - 1.0 || r > LA.z + 1.0) continue;
          float th = LA.x + LB.x * (r - LA.y) / (uRadius - LA.y) + LB.y / (r + 20.0) * sin(LB.z * r + LB.w);
          float dd = th - angW;
          dd -= TAU * floor(dd / TAU + 0.5);
          if (abs(dd) > 0.9) continue;
          float dist = abs(sin(dd)) * r;
          float live = smoothstep(LA.y - 0.3, LA.y + 1.5, r) * (1.0 - smoothstep(LA.z - 2.5, LA.z + 0.3, r));
          float core = exp(-pow(dist / 0.085, 2.0)) * (0.8 + 0.2 * sin(r * 0.23 + LC.y * 1.7));
          float band = 1.0 - smoothstep(LA.w - 0.5, LA.w, dist);
          float dash = 0.5 + 0.5 * sin(r * 1.1 - uTime * 3.2 * uSense + LC.y);
          col += tc * live * (core * (0.22 + 0.5 * dash) * LC.x * lit + band * 0.025 * lit) * mix(0.4, 1.0, uLanes) + tc * live * band * under * 0.22;
        }

        // rough endoplasmic reticulum around the nucleus: warped membrane sheets studded with ribosomes
        float er = smoothstep(8.8, 13.0, r) * (1.0 - smoothstep(34.0, 56.0, r));
        float wob = (vn(w * 0.075) * 0.65 + vn(w * 0.17 + 9.0) * 0.35) * 4.0;
        float sheet = pow(0.5 + 0.5 * sin(r * 1.35 + wob * 2.0), 10.0);
        vec2 rg = w * 2.6;
        vec2 rid = floor(rg);
        float ribo = step(0.8, h21(rid)) * exp(-pow(length(rg - (rid + 0.2 + 0.6 * h22(rid))) / 0.2, 2.0)) * smoothstep(0.2, 0.8, sheet + 0.3);
        col += vec3(0.35, 0.5, 1.0) * er * (sheet * 0.16 + ribo * 0.45);

        // actin cortex under the membrane: a crossing meshwork
        float cortex = smoothstep(uRadius - 15.0, uRadius - 5.0, r) * step(r, uRadius);
        vec2 cp = w * 0.55;
        float m1 = abs(sin(cp.x * 1.3 + sin(cp.y * 0.9) * 2.0));
        float m2 = abs(sin(cp.y * 1.1 + sin(cp.x * 1.2) * 2.0 + 1.5));
        float m3 = abs(sin((cp.x + cp.y) * 0.9 + sin(cp.x - cp.y) * 1.5));
        float mesh = pow(1.0 - min(min(m1, m2), m3), 12.0);
        col += vec3(0.25, 1.0, 0.65) * cortex * (mesh * 0.34 + 0.03);

        // scattered organelles, one candidate per grid cell: mitochondria, Golgi stacks and lysosome clusters
        const float CELLSZ = 17.0;
        vec2 gid = floor(w / CELLSZ);
        for (int j = -1; j <= 1; j++) {
          for (int i = -1; i <= 1; i++) {
            vec2 id = gid + vec2(float(i), float(j));
            vec2 c = (id + 0.2 + 0.6 * h22(id)) * CELLSZ;
            float cr = length(c);
            if (cr < 15.0 || cr > uRadius - 7.0) continue;
            vec2 d = w - c;
            if (dot(d, d) > 64.0) continue;
            float ty = h21(id + 13.7);
            float golgi = 0.03 + 0.35 * (1.0 - smoothstep(30.0, 100.0, cr));
            float ang = h21(id + 3.3) * 3.14159;
            vec2 q = vec2(cos(ang) * d.x + sin(ang) * d.y, -sin(ang) * d.x + cos(ang) * d.y);
            if (ty < 0.32) {
              float L = 2.6 + 2.4 * h21(id + 5.1);
              float e = length(vec2(q.x / L, q.y / (L * 0.4)));
              float body = 1.0 - smoothstep(0.9, 1.0, e);
              float edge = exp(-pow((e - 0.96) / 0.07, 2.0));
              float folds = pow(0.5 + 0.5 * sin(q.x * 3.4 + sin(q.y * 2.2) * 0.9), 5.0) * body * (1.0 - smoothstep(0.45, 0.8, abs(q.y) / (L * 0.4)));
              col += vec3(0.95, 0.5, 0.18) * (edge * 0.32 + body * 0.035 + folds * 0.1);
            } else if (ty < 0.32 + golgi) {
              vec2 o = q - vec2(0.0, -3.4);
              float rr = length(o);
              float arc = smoothstep(0.3, 0.55, o.y / max(rr, 0.01));
              float stack = 0.0;
              for (int k = 0; k < 4; k++) stack = max(stack, exp(-pow((rr - 3.4 - 0.62 * float(k)) / 0.1, 2.0)));
              col += vec3(0.95, 0.35, 0.8) * stack * arc * 0.34;
            } else if (ty < 0.52 + golgi) {
              for (int k = 0; k < 5; k++) {
                vec2 o = (h22(id + float(k) * 1.7) - 0.5) * 5.0;
                float dd = length(d - o);
                col += vec3(1.0, 0.85, 0.35) * (exp(-pow(dd / 0.4, 2.0)) * 0.45 + exp(-dd * 1.6) * 0.06);
              }
            }
          }
        }
        gl_FragColor = vec4(col, dark);
      }
    `,
    transparent: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    depthTest: false,
    depthWrite: false,
  });
}
