import * as THREE from 'three';
import { LANE_WINDOW, PRESS_ARM_CAP, SPEC, type Lane } from '../sim/index.ts';
import { PRESS_PATH_GLSL } from './press-path.ts';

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

/** Camera-facing SDF enemies. iPos = (x, z, size, type); iState = (flash, mark, slow, phase), where a negative slow is the seconds of stun left. */
export function createEnemyMaterial(portrait = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    defines: portrait ? { ENEMY_PORTRAIT: 1 } : {},
    uniforms: { uTime: { value: 0 }, uBoss: { value: new THREE.Vector3() }, uFlash: { value: 1 } },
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
      uniform vec3 uBoss; // phase, time since the phase opened (normalized), and blast windup
      uniform float uFlash;
      varying vec2 vLocal;
      varying vec4 vState;
      varying float vType;
      ${COMMON}
      void main() {
        vec2 p = vLocal;
        float flash = vState.x, mark = vState.y, slow = vState.z, ph = fract(vState.w);
        float stun = step(slow, -0.001);
        // A stunned enemy stops its own animation and only trembles.
        float t = mix(uTime, sin(uTime * 23.0) * 0.03, stun) + ph * 6.28;
        vec3 col; float d; float armored = 0.0; float core = 0.0;
        float facet = 1.0;
        float seam = 0.0;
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
        } else if (vType > 12.5) {    // giant rod bacterium: a long rod pinching at a septum, two nucleoids and flagella all round
          col = vec3(0.66, 0.93, 0.32);
          vec2 q = rot(t * 0.1 + ph * 6.28) * p;
          float rod = sdCapsule(q, vec2(-0.36, 0.0), vec2(0.36, 0.0), 0.27);
          rod += smoothstep(0.2, 0.0, abs(q.x)) * (0.05 + 0.03 * sin(t * 1.4));
          d = rod;
          seam = smoothstep(0.03, 0.0, abs(rod + 0.07)) * 0.32 + smoothstep(0.025, 0.0, abs(q.x)) * step(rod, -0.02) * 0.55;
          core = max(smoothstep(0.06, -0.06, length(q - vec2(-0.2, 0.0)) - 0.09), smoothstep(0.06, -0.06, length(q - vec2(0.2, 0.0)) - 0.09));
          for (int k = 0; k < 8; k++) {
            float fk = float(k);
            float a = fk * 0.7854 + 0.2;
            vec2 base = vec2(cos(a) * 0.6, sin(a) * 0.27);
            vec2 dir = normalize(vec2(cos(a), sin(a) * 0.8));
            vec2 rr = q - base;
            float along = dot(rr, dir), across = dot(rr, vec2(-dir.y, dir.x));
            if (along > 0.0 && along < 0.36) d = min(d, abs(across - 0.05 * sin(along * 17.0 - t * 8.0 + fk * 1.3)) * 0.8 - 0.011);
          }
        } else if (vType > 11.5) {    // prion: a knot of misfolded protein in cross-beta bands with twisted amyloid fibrils growing out of it
          col = vec3(0.96, 0.36, 0.78);
          vec2 q = rot(t * 0.07) * p;
          float knot = 1e3;
          for (int k = 0; k < 6; k++) {
            float fk = float(k);
            vec2 o = 0.2 * vec2(cos(fk * 1.047 + 0.3), sin(fk * 1.047 + 0.3)) * (0.7 + 0.5 * hash21(vec2(fk, 4.1)));
            o += 0.02 * vec2(sin(t * 1.1 + fk), cos(t * 0.9 + fk * 1.7));
            knot = smin(knot, length(q - o) - (0.2 + 0.05 * hash21(vec2(fk, 8.3))), 0.12);
          }
          d = knot;
          vec2 sb = rot(0.6) * q;
          float band = abs(fract(sb.y * 6.0 + abs(fract(sb.x * 3.0) - 0.5) * 0.9) - 0.5);
          seam = smoothstep(0.36, 0.46, band) * step(knot, -0.03) * 0.5;
          for (int k = 0; k < 5; k++) {
            float fk = float(k);
            float a = fk * 1.2566 + 0.5 + 0.15 * sin(t * 0.6 + fk);
            vec2 dir = vec2(cos(a), sin(a));
            float len = 0.62 + 0.14 * hash21(vec2(fk, 2.7)) + 0.04 * sin(t * 0.8 + fk * 2.0);
            float along = dot(q, dir), across = dot(q, vec2(-dir.y, dir.x));
            float tw = 0.035 * sin(along * 26.0 - t * 2.0 + fk);
            if (along > 0.25 && along < len) d = min(d, min(abs(across - tw), abs(across + tw)) - 0.016);
            d = min(d, length(q - dir * len) - 0.04);
          }
          core = smoothstep(0.08, -0.12, knot + 0.18) * (0.55 + 0.45 * sin(t * 3.0));
        } else if (vType > 10.5) {    // salmonella: a short rod with flagella all round it, waving, and the nucleoid showing through
          col = vec3(0.25, 0.85, 0.8);
          p = rot(t * 0.3 + ph * 6.28) * p;
          d = sdCapsule(p, vec2(-0.09, 0.0), vec2(0.09, 0.0), 0.17);
          for (int k = 0; k < 7; k++) {
            float fk = float(k);
            vec2 q = rot(fk * 0.8976 + 0.3) * p;
            if (q.x > 0.16 && q.x < 0.82) d = min(d, abs(q.y - 0.06 * sin(q.x * 11.0 - t * 8.0 + fk * 1.3)) * 0.8 - 0.012);
          }
          core = smoothstep(0.07, -0.07, sdCapsule(p, vec2(-0.05, 0.0), vec2(0.05, 0.0), 0.06));
        } else if (vType > 9.5) {     // tuberculosis bacillus: a long, slightly bent rod inside a thick waxy wall, with granules along it
          col = vec3(0.92, 0.32, 0.55);
          p = rot(t * 0.2 + ph * 6.28) * p;
          p.y -= 0.4 * p.x * p.x;
          float rod = sdCapsule(p, vec2(-0.36, 0.0), vec2(0.36, 0.0), 0.2);
          d = rod;
          seam = smoothstep(0.03, 0.0, abs(rod + 0.06)) * 0.4;
          for (int k = 0; k < 4; k++) core = max(core, smoothstep(0.05, -0.05, length(p - vec2(-0.255 + 0.17 * float(k), 0.0)) - 0.04));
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
        } else {                      // giant virus: faceted capsid with a coat of fibres and a charging vertex
          col = uBoss.x < 0.5 ? vec3(1.0, 0.58, 0.26) :
            (uBoss.x < 1.5 ? vec3(0.72, 0.46, 1.0) : vec3(1.0, 0.35, 0.49));
          vec2 q = rot(t * 0.12) * p;
          float ang = atan(q.y, q.x);
          float wedge = floor((ang + PI / 6.0) / (PI / 3.0));
          float capsid = sdNgon(q, 0.5, 6.0);
          d = capsid;
          float inner = sdNgon(q, 0.235, 6.0);
          facet = 0.49 + 0.25 * cos(wedge * PI / 3.0 - 2.0) + 0.22 * (1.0 - smoothstep(-0.02, 0.03, inner));
          seam = smoothstep(0.032, 0.0, abs(inner)) * 0.36;
          float phaseSweep = 1.0 - smoothstep(0.07, 0.22, abs(length(q) - 0.74 * uBoss.y));
          for (int k = 0; k < 6; k++) {
            float a = float(k) * 1.0472;
            vec2 dir = vec2(cos(a), sin(a));
            float spoke = 1.0 - smoothstep(0.006, 0.026, sdCapsule(q, dir * 0.24, dir * 0.57, 0.008));
            float charge = smoothstep(float(k) / 6.0, (float(k) + 1.0) / 6.0, uBoss.z);
            seam += spoke * (0.24 + charge * 0.54);
          }
          seam += phaseSweep * (1.0 - uBoss.y) * 0.7 * step(capsid, 0.03);
          float sector = 6.2831853 / 22.0;
          float aa = mod(ang + sector * 0.5, sector) - sector * 0.5;
          vec2 rp = length(q) * vec2(cos(aa), sin(aa));
          float coat = sin(uBoss.y * PI) * 0.08;
          if (length(q) > 0.47) d = min(d, sdCapsule(rp, vec2(0.53, 0.0), vec2(0.70 + coat + 0.035 * sin(t * 3.0 + ang * 6.0), 0.0), 0.009));
          vec2 sg = q - vec2(0.577, 0.0);
          float sgA = atan(sg.y, sg.x);
          d = min(d, length(sg) - (0.05 + 0.035 * cos(sgA * 5.0 + t * 0.8)));
          core = (1.0 - smoothstep(-0.14, 0.01, inner)) * (0.33 + uBoss.z * 0.4);
        }
        float edge = 1.0 - smoothstep(0.0, 0.056, abs(d));
        float body = 1.0 - smoothstep(-0.018, 0.032, d);
        float light = clamp(0.48 + dot(vLocal, vec2(-0.36, 0.42)), 0.15, 0.85);
        vec3 rgb = col * (edge * 0.59 + body * light * 0.54 * facet + seam);
        rgb += mix(col, vec3(1.0), 0.42) * core * 0.52;
        rgb = mix(rgb, mix(col, vec3(1.0), 0.44) * (0.52 + edge * 0.36), clamp(flash * 6.0, 0.0, 1.0) * uFlash);
        rgb = mix(rgb, rgb * vec3(0.45, 0.75, 1.3), step(0.001, slow) * 0.7);
        rgb = mix(rgb, vec3(dot(rgb, vec3(0.33))) * vec3(0.85, 0.85, 1.0), stun * 0.55);
        float daze = 0.0;
        for (int k = 0; k < 3; k++) {
          float a = uTime * 4.5 + float(k) * 2.094 + ph * 6.28;
          vec2 star = vec2(cos(a) * 0.46, 0.66 + sin(a) * 0.11);
          daze = max(daze, 1.0 - smoothstep(0.035, 0.08, length(vLocal - star)));
        }
        daze *= stun;
        float r = length(vLocal);
        float tagAngle = atan(vLocal.y, vLocal.x);
        float tag = step(0.001, mark) * (1.0 - smoothstep(0.015, 0.053, abs(r - 0.83)))
          * smoothstep(0.82, 0.94, cos(tagAngle * 3.0 + ph * 6.28));
        float boost = step(1.0, vState.w);
        float corona = boost * (1.0 - smoothstep(0.026, 0.10, abs(d - 0.065))) * (0.64 + 0.36 * cos(tagAngle * 9.0 - t * 3.0));
        float alpha = max(max(max(body, corona), max(edge * 0.8, tag)), daze);
        rgb = mix(rgb, rgb * 0.73 + vec3(0.35, 0.11, 0.51), boost) + vec3(0.53, 0.18, 0.89) * corona;
        gl_FragColor = vec4(mix(mix(rgb, vec3(0.98, 0.79, 0.37), tag), vec3(1.0, 0.95, 0.72), daze), alpha);
        #ifdef ENEMY_PORTRAIT
          #include <colorspace_fragment>
        #endif
      }
    `,
    transparent: true,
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
        if (kind < 0.5) {                       // thin travelling front with a soft wake
          float rr = prog + 0.012 * sin(ang * 6.0 + uTime * 3.0) * (1.0 - prog);
          float front = 1.0 - smoothstep(0.004, 0.026, abs(r - rr));
          float wake = (1.0 - smoothstep(0.014, 0.1, abs(r - max(0.0, rr - 0.07)))) * step(r, rr);
          float caustic = 0.65 + 0.35 * sin(ang * 14.0 + uTime * 4.0);
          v = (front * 0.63 + wake * caustic * 0.23) * (1.0 - prog * prog);
        } else if (kind < 1.5) {                // lysosome sweep: a fluid lobed front with granules
          float inside = smoothstep(vA.y, vA.y - 0.18, da);
          float lobes = 0.81 + 0.11 * sin(da * 15.0 - uTime * 18.0) + 0.055 * sin(da * 31.0 + uTime * 9.0);
          float reach = smoothstep(0.0, 0.4, prog) * lobes;
          float body = smoothstep(reach, reach - 0.16, r) * inside;
          float rim = (1.0 - smoothstep(0.0, 0.063, abs(r - reach))) * inside;
          vec2 gcell = floor(vLocal * 16.0);
          float gran = step(0.82, hash21(gcell)) * smoothstep(0.34, 0.1, length(fract(vLocal * 16.0) - 0.5));
          v = (body * 0.18 + rim * 0.85 + gran * body * 0.55) * pow(1.0 - prog, 0.8) * (1.0 - smoothstep(0.96, 1.0, r));
        } else if (kind < 2.5) {                // complement: protein particles streaming outward
          float inside = smoothstep(vA.y, vA.y * 0.25, da);
          vec2 pc = vec2(r * 20.0 - prog * 12.0, (mod(ang - vA.x + PI, 2.0 * PI) - PI) * 6.0 / max(vA.y, 0.05));
          vec2 id = floor(pc);
          vec2 f = fract(pc) - 0.5 - (hash22(id) - 0.5) * 0.5;
          float dots = smoothstep(0.26, 0.06, length(f)) * step(0.4, hash21(id));
          v = (dots * 1.0 + 0.06) * inside * (1.0 - r * 0.55) * (1.0 - prog) * step(r, 1.0);
        } else if (kind > 23.5) {               // prion misfolding warning: a dashed rim and a second ring closing in on the prion as it counts down
          float rimM = smoothstep(0.035, 0.0, abs(r - 0.96));
          float squeeze = smoothstep(0.04, 0.0, abs(r - (1.0 - prog) * 0.96)) * step(0.02, 1.0 - prog);
          float dashM = step(0.45, fract(ang * (10.0 / PI) + uTime * 0.6));
          v = (rimM * (0.55 + 0.45 * dashM) + squeeze * 0.7 + (1.0 - r) * 0.1 * prog) * step(r, 1.0);
        } else if (kind > 22.5) {               // giant bacterium lash warning: a fan (a disc for a spin) filling outward from the body as it winds up
          float inside = vA.y > 3.0 ? 1.0 : 1.0 - smoothstep(vA.y - 0.03, vA.y, da);
          float rimL = smoothstep(0.04, 0.0, abs(r - 0.97));
          float frontL = smoothstep(0.05, 0.0, abs(r - prog)) * 0.8;
          float sides = vA.y > 3.0 ? 0.0 : smoothstep(0.035, 0.0, abs(da - vA.y) * r) * 0.8;
          v = ((step(r, prog) * 0.07 + frontL * 0.7 + rimL * 0.7) * inside + sides * 0.8) * (1.0 - smoothstep(0.98, 1.0, r));
        } else if (kind > 21.5) {               // prion charge lane: rails, chevrons running the way it will charge, a fill thickening as the aim runs out
          float cs = cos(vA.x), sn = sin(vA.x);
          vec2 wq = vLocal * vPos.z;
          vec2 q = vec2(cs * wq.x + sn * wq.y, -sn * wq.x + cs * wq.y);
          float hw = vA.y, hl = vPos.z - vA.y;
          float span = step(abs(q.x), hl);
          float inside = step(abs(q.y), hw) * span;
          float railC = smoothstep(0.14, 0.0, abs(abs(q.y) - hw)) * span;
          float chev = smoothstep(0.12, 0.0, abs(fract((q.x - abs(q.y) * 0.8) * 0.3 - uTime * 1.6) - 0.5) - 0.18);
          v = railC * 0.75 + inside * (0.015 + 0.05 * prog + chev * 0.12 * (0.4 + 0.6 * prog));
        } else if (kind > 20.5) {               // soft light under a spindle: its body, the two poles and the plate; prog 0 to 1 builds, 1 to 2 is anaphase, 2 to 3 fades
          float cs = cos(vA.x), sn = sin(vA.x);
          vec2 wq = vLocal * vPos.z;
          vec2 q = vec2(cs * wq.x + sn * wq.y, -sn * wq.x + cs * wq.y);
          float H = vA.y;
          float build = clamp(prog, 0.0, 1.0);
          float ana = clamp(prog - 1.0, 0.0, 1.0);
          float fade = clamp(prog - 2.0, 0.0, 1.0);
          vec2 e = vec2(q.x / H, q.y / (0.72 * H));
          float body = exp(-dot(e, e) * 2.4) * 0.11;
          float poles = 0.0;
          for (int s2 = 0; s2 < 2; s2++) {
            vec2 dq = q - vec2((s2 == 0 ? 1.0 : -1.0) * H, 0.0);
            poles += exp(-dot(dq, dq) / 7.0) * 0.32;
          }
          vec2 pl = vec2(q.x / 0.9, q.y / (0.8 * H));
          float plate = exp(-pl.x * pl.x - pl.y * pl.y) * 0.07 * (1.0 - ana);
          v = (body + poles + plate) * smoothstep(0.0, 0.3, build) * (1.0 - fade) * (1.0 - smoothstep(0.7, 1.0, length(vLocal)));
        } else if (kind > 19.5) {               // a steady pickup ring under each collectible chromatid
          float ring = 1.0 - smoothstep(0.012, 0.056, abs(r - 0.78));
          float arc = 0.53 + 0.47 * smoothstep(0.03, 0.40, abs(cos(ang * 2.0)));
          v = ring * arc * 0.47 + exp(-r * r * 7.0) * 0.13;
        } else if (kind > 17.5) {               // weapon combination: a rosette of petals turning one way inside a second turning the other, petal count in half
          float steady = step(prog, -0.5);
          float pr = clamp(prog, 0.0, 1.0);
          float grow = mix(0.45 + 0.55 * (1.0 - (1.0 - pr) * (1.0 - pr)), 1.0, steady);
          float fade = mix((1.0 - pr) * smoothstep(0.0, 0.06, pr), 0.6, steady);
          float rr = r / grow;
          float n = max(3.0, floor(vA.y + 0.5));
          float p1 = pow(abs(cos((ang - uTime * 0.7 - vA.x) * n * 0.5)), 3.0);
          float p2 = pow(abs(cos((ang + uTime * 1.1 + vA.x * 1.7) * n * 0.5)), 4.0);
          float lobe1 = 0.5 + 0.38 * p1;
          float edge1 = smoothstep(0.05, 0.0, abs(rr - lobe1));
          float edge2 = smoothstep(0.045, 0.0, abs(rr - (0.22 + 0.2 * p2)));
          float rim = smoothstep(0.03, 0.0, abs(rr - 0.97)) * 0.55;
          float spark = smoothstep(0.93, 1.0, sin(ang * n * 2.0 + uTime * 3.0)) * smoothstep(0.09, 0.0, abs(rr - lobe1));
          v = (edge1 * 0.9 + edge2 * 0.8 + rim + spark * 0.8 + (1.0 - rr) * 0.07) * step(rr, 1.0) * fade;
        } else if (kind > 16.5) {               // tetherin: a rim with short stalks that pull inward from it, and a faint fill that fades as the leash lets go
          float rimT = smoothstep(0.06, 0.0, abs(r - 0.94));
          float stalk = smoothstep(0.78, 1.0, cos(ang * 7.0 + 0.4 * sin(uTime * 2.0 + ang * 3.0)));
          float reachT = step(0.4, r) * step(r, 0.94) * (0.55 + 0.45 * sin(r * 22.0 - uTime * 5.0));
          v = (rimT * 0.85 + stalk * reachT * 0.7 + (1.0 - r) * 0.12) * step(r, 1.0) * (1.0 - prog);
        } else if (kind > 15.5) {               // stress response: a slow outer boundary and contracting inner bands
          float outer = 1.0 - smoothstep(0.009, 0.031, abs(r - sqrt(prog)));
          float inner = 1.0 - smoothstep(0.006, 0.028, abs(r - 0.58 * (1.0 - prog)));
          float filaments = 0.35 + 0.65 * smoothstep(0.35, 0.62, cos(ang * 12.0 - 4.5 * r));
          v = (outer * 0.91 + inner * filaments * 0.65) * (1.0 - prog);
        } else if (kind > 14.5) {               // inflammasome: a broken front with short bright filaments
          float lobes = 0.933 + 0.067 * sin(ang * 15.0 + sin(ang * 5.0));
          float front = 1.0 - smoothstep(0.012, 0.061, abs(r - sqrt(prog) * lobes));
          float sparks = smoothstep(-0.15, 0.85, cos(ang * 30.0 + 0.7 * sin(ang * 7.0)));
          v = (front * (0.22 + sparks * 0.95)) * (1.0 - prog);
        } else if (kind > 13.5) {               // station pickup repeats the shape used by its navigation marker
          vec2 q = vLocal / (0.8 + prog * 0.2);
          float glyph = 0.0;
          if (vA.x < 0.5) {
            for (int i = 0; i < 3; i++) {
              vec2 center = vec2(0.0, -0.31 + float(i) * 0.14);
              float curve = abs(length(q - center) - (0.57 - float(i) * 0.11));
              glyph = max(glyph, (1.0 - smoothstep(0.014, 0.053, curve)) * smoothstep(0.08, 0.19, q.y - center.y));
            }
          } else if (vA.x < 1.5) {
            glyph = 1.0 - smoothstep(0.012, 0.053, min(
              abs(length(q - vec2(-0.24, -0.17)) - 0.24),
              min(abs(length(q - vec2(0.27, -0.18)) - 0.13), abs(length(q - vec2(0.1, 0.28)) - 0.18))));
          } else {
            for (int i = -1; i <= 1; i++) {
              float fold = abs(q.y - float(i) * 0.23 + 0.09 * sin(q.x * 6.0));
              glyph = max(glyph, (1.0 - smoothstep(0.014, 0.052, fold)) * (1.0 - smoothstep(0.4, 0.55, abs(q.x))));
            }
          }
          v = glyph * smoothstep(0.0, 0.15, prog) * (1.0 - prog);
        } else if (kind > 12.5) {               // the shell breaks apart when the giant virus is defeated
          float shell = 1.0 - smoothstep(0.02, 0.065, abs(sdNgon(vLocal, prog * 0.84, 6.0)));
          float shards = smoothstep(0.1, 0.7, cos(ang * 18.0 + prog));
          v = shell * shards * (1.0 - prog) * 1.3;
        } else if (kind > 11.5) {               // resolved blast: debris races away from its rim
          float rim = 1.0 - smoothstep(0.012, 0.072, abs(r - (0.16 + prog * 0.8)));
          v = rim * (0.55 + 0.45 * cos(ang * 11.0 + prog * 1.5)) * (1.0 - prog);
        } else if (kind > 10.5) {               // polymerase running progress
          float a0 = mod(ang + PI * 0.5, 2.0 * PI);
          float rimR = smoothstep(0.045, 0.0, abs(r - 0.95));
          float fill = step(a0, prog * 2.0 * PI);
          float full = step(0.999, prog) * (0.5 + 0.5 * sin(uTime * 8.0 - ang * 3.0));
          v = rimR * (0.14 + fill * (0.5 + 0.3 * full));
        } else if (kind > 9.5) {                // helper virus aura: a thin violet rim with dashes turning along it over a faint fill
          float rimH = smoothstep(0.035, 0.0, abs(r - 0.97));
          float dashH = step(0.5, fract(ang * (8.0 / PI) - uTime * 0.5)) * rimH;
          v = (rimH * 0.13 + dashH * 0.23 + (1.0 - r) * 0.025) * step(r, 1.0);
        } else if (kind > 8.5) {                // proton pump: a steady acid rim, bubbles rising through a faint fill and a ripple that leaves the walker about once a second
          float rimA = smoothstep(0.07, 0.0, abs(r - 0.95));
          vec2 bc = vLocal * 5.0 - vec2(0.0, uTime * 0.9);
          vec2 bid = floor(bc);
          vec2 bf = fract(bc) - 0.5 - (hash22(bid) - 0.5) * 0.5;
          float bub = smoothstep(0.28, 0.1, length(bf)) * step(0.55, hash21(bid)) * (0.5 + 0.5 * sin(uTime * 4.0 + hash21(bid) * 6.0));
          float ripple = smoothstep(0.05, 0.0, abs(r - fract(uTime * 0.9))) * 0.4 * (1.0 - r);
          v = (rimA * 0.85 + (1.0 - r) * 0.14 + bub * 0.55 + ripple) * step(r, 1.0);
        } else if (kind > 7.5) {                // quiet dashed outline around the raised station
          float ringL = 1.0 - smoothstep(0.008, 0.029, abs(r - 0.98));
          float dash = 0.3 + 0.7 * smoothstep(0.18, 0.34, fract(ang * (6.0 / PI) + uTime * 0.1));
          v = ringL * dash * 0.65;
        } else if (kind > 5.5) {                // actin meshwork: crossing filaments under a bright rim
          vec2 u1 = rot(0.45) * vLocal * 4.5;
          vec2 u2 = rot(-0.5) * vLocal * 4.0;
          float l1 = smoothstep(0.08, 0.0, abs(fract(u1.x + 0.15 * sin(u1.y * 1.7) + 0.5) - 0.5));
          float l2 = smoothstep(0.08, 0.0, abs(fract(u2.x + 0.15 * sin(u2.y * 1.9 + 1.0) + 0.5) - 0.5));
          float rimP = smoothstep(0.07, 0.0, abs(r - 0.94));
          float fade = 1.0 - max(prog, 0.0);
          // vA.x carries how much of the barrier is worn away: cells of the meshwork snap and the whole thing flickers
          float worn = clamp(vA.x, 0.0, 1.0);
          float snapped = step(1.0 - worn * 0.85, hash21(floor(vLocal * 9.0)));
          float flick = 1.0 - worn * 0.35 * (0.5 + 0.5 * sin(uTime * 22.0));
          v = (((l1 + l2) * 0.5 + l1 * l2 * 0.6) * (1.0 - snapped) + (1.0 - r) * 0.12 * (1.0 - worn) + rimP * (0.9 - 0.45 * worn)) * step(r, 1.0) * fade * flick;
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
      uFingerPoses: { value: Array.from({ length: PRESS_ARM_CAP }, () => new THREE.Vector4()) },
      uFingerShapes: { value: Array.from({ length: PRESS_ARM_CAP }, () => new THREE.Vector4()) },
      uFingerCount: { value: 0 },
      uNoise: { value: null },
      uReflection: { value: new THREE.Vector4() },
      uReflectionColor: { value: new THREE.Color() },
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
      uniform vec4 uFingerPoses[${PRESS_ARM_CAP}];
      uniform vec4 uFingerShapes[${PRESS_ARM_CAP}];
      uniform int uFingerCount;
      ${PRESS_PATH_GLSL}
      uniform sampler2D uNoise;
      uniform vec4 uReflection;
      uniform vec3 uReflectionColor;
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
        float df = 1000.0;
        float along = 0.0, lat = 0.0;
        for (int i = 0; i < ${PRESS_ARM_CAP}; i++) {
          if (i >= uFingerCount) break;
          vec4 pose = uFingerPoses[i], shape = uFingerShapes[i];
          vec2 delta = w - pose.xy;
          vec2 p = vec2(dot(delta, pose.zw), dot(delta, vec2(-pose.w, pose.z)));
          if (abs(p.y) > abs(shape.w) + shape.z + 2.0 || p.x > shape.y + shape.z + 2.0) continue;
          float distanceToPath = pressPathDistance(p, shape.x, shape.y, -${SPEC.press.outside.toFixed(1)}, shape.w);
          float d = distanceToPath - shape.z;
          if (d < df) { df = d; along = p.x; lat = distanceToPath; }
        }
        // A pseudopod displaces the adjacent floor as the membrane bends around it.
        float re = max(r, uRadius - df);
        if (re > uRadius + 1.45) {
          vec3 inner = vec3(0.0);
          if (uFingerCount > 0 && r < uRadius) {
            float core = exp(-pow(lat / 0.55, 2.0)) * (0.5 + 0.5 * sin(along * 0.9 - uTime * 4.0));
            float fibres = exp(-pow((lat - 1.7) / 0.2, 2.0)) * (0.5 + 0.5 * sin(along * 0.5 + uTime * 2.0));
            inner = vec3(0.2, 0.8, 0.55) * (core * 0.2 + fibres * 0.1);
          }
          gl_FragColor = vec4(inner, 1.0);
          return;
        }

        // Sample the height field packed in the generated normal map instead of running a second full-screen noise pass.
        vec2 p = w * 0.012;
        vec2 drift = vec2(uTime * 0.0009, -uTime * 0.0006);
        vec2 warp = vec2(texture2D(uNoise, p + drift).a, texture2D(uNoise, p + vec2(0.35, 0.54) - drift).a);
        float caustic = texture2D(uNoise, p * 1.52 + warp * 0.23).a;
        float fine = texture2D(uNoise, p * 2.5 - warp * 0.31).a;
        float grooves = exp(-pow((caustic - 0.52) / 0.055, 2.0)) + 0.38 * exp(-pow((fine - 0.53) / 0.041, 2.0));
        vec3 dye = mix(vec3(0.055, 0.54, 0.53), vec3(0.39, 0.23, 0.61), smoothstep(0.55, 0.71, warp.y));
        vec3 col = dye * (grooves * (0.045 + 0.08 * warp.x) + smoothstep(0.49, 0.73, fine) * 0.06);
        col *= 1.0 - smoothstep(uRadius - 0.02, uRadius + 0.55, re);

        float dark = smoothstep(uRadius - 0.1, uRadius + 0.85, re);
        float rim = 1.0 - smoothstep(0.025, 0.09, abs(re - uRadius));
        float pressureRim = (1.0 - smoothstep(0.02, 1.92, df)) * step(0.0, df);
        float cortexLight = max(exp(-max(uRadius - r, 0.0) * 0.53) * step(r, uRadius), pressureRim);
        col += vec3(0.17, 0.65, 0.66) * (rim * 0.44 + cortexLight * 0.084);

        float nuc = 1.0 - smoothstep(8.2, 8.9, r);
        float env = exp(-pow((r - 8.62) / 0.15, 2.0));
        float envInner = exp(-pow((r - 8.26) / 0.13, 2.0));
        float nucleolus = 1.0 - smoothstep(1.1, 2.4, length(w - vec2(-2.2, 1.6)));
        float chrom = vn(w * 0.84 + vn(w * 0.19) * 2.0);
        float embankment = clamp(0.64 - dot(w / max(r, 1.0), vec2(0.22, 0.28)), 0.2, 1.0);
        col += vec3(0.35, 0.27, 0.74) * (nuc * (0.046 + 0.074 * chrom) + (env * 0.27 + envInner * 0.093) * embankment);
        col += vec3(0.7, 0.38, 0.79) * nucleolus * nuc * 0.12;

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
          float strand = abs(dist - 0.07);
          float core = exp(-pow(strand / 0.105, 2.0)) * (0.69 + 0.31 * sin(r * 5.4 + LC.y * 1.7));
          float band = 1.0 - smoothstep(LA.w - 0.5, LA.w, dist);
          float dash = 0.5 + 0.5 * sin(r * 1.1 - uTime * 3.2 * uSense + LC.y);
          col += tc * live * (core * (0.16 + 0.38 * dash) * LC.x * lit + band * 0.025 * lit) * mix(0.4, 1.0, uLanes) + tc * live * band * under * 0.22;
        }

        // rough endoplasmic reticulum around the nucleus: warped membrane sheets studded with ribosomes
        float er = smoothstep(8.8, 13.0, r) * (1.0 - smoothstep(34.0, 56.0, r));
        float wob = (vn(w * 0.075) * 0.65 + vn(w * 0.17 + 9.0) * 0.35) * 4.0;
        float sheet = pow(0.5 + 0.5 * sin(r * 1.35 + wob * 2.0), 10.0);
        vec2 rg = w * 2.6;
        vec2 rid = floor(rg);
        float ribo = step(0.8, h21(rid)) * exp(-pow(length(rg - (rid + 0.2 + 0.6 * h22(rid))) / 0.2, 2.0)) * smoothstep(0.2, 0.8, sheet + 0.3);
        float foldEdge = pow(0.5 + 0.5 * sin(r * 1.35 + wob * 2.0 + 0.73), 16.0);
        float foldBreak = 0.28 + 0.72 * smoothstep(0.26, 0.62, vn(w * 0.3));
        col += vec3(0.32, 0.43, 0.84) * er * foldBreak * (sheet * 0.074 + foldEdge * 0.098 + ribo * 0.24);

        // actin cortex under the membrane: a crossing meshwork
        float cortex = max(smoothstep(uRadius - 15.0, uRadius - 5.0, r) * step(r, uRadius), pressureRim * 0.63);
        vec2 cp = w * 0.55;
        float m1 = abs(sin(cp.x * 1.3 + sin(cp.y * 0.9) * 2.0));
        float m2 = abs(sin(cp.y * 1.1 + sin(cp.x * 1.2) * 2.0 + 1.5));
        float m3 = abs(sin((cp.x + cp.y) * 0.9 + sin(cp.x - cp.y) * 1.5));
        float mesh = pow(1.0 - min(min(m1, m2), m3), 12.0);
        col += vec3(0.21, 0.62, 0.49) * cortex * (mesh * 0.16 + 0.03 * vn(w * 0.55));

        float reflected = exp(-pow((length(w - uReflection.xy) - uReflection.z) / 0.63, 2.0)) * uReflection.w;
        col += uReflectionColor * reflected * (0.075 + sheet * er * 0.14 + mesh * cortex * 0.13 + chrom * 0.075);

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
              float face = 0.65 + 0.35 * clamp(q.y / (L * 0.4), -1.0, 1.0);
              col += vec3(0.91, 0.46, 0.27) * (edge * 0.19 * face + body * 0.065 + folds * 0.083);
            } else if (ty < 0.32 + golgi) {
              vec2 o = q - vec2(0.0, -3.4);
              float rr = length(o);
              float arc = smoothstep(0.3, 0.55, o.y / max(rr, 0.01));
              float stack = 0.0;
              for (int k = 0; k < 4; k++) stack = max(stack, exp(-pow((rr - 3.4 - 0.62 * float(k)) / 0.1, 2.0)));
              col += vec3(0.77, 0.33, 0.57) * stack * arc * 0.21;
            } else if (ty < 0.52 + golgi) {
              for (int k = 0; k < 5; k++) {
                vec2 o = (h22(id + float(k) * 1.7) - 0.5) * 5.0;
                float dd = length(d - o);
                col += vec3(0.91, 0.67, 0.35) * (exp(-pow(dd / 0.4, 2.0)) * 0.22 + exp(-dd * 1.6) * 0.045);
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
    depthTest: true,
    depthWrite: false,
  });
}
