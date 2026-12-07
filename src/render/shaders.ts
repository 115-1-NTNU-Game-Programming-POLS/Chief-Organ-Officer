import * as THREE from 'three';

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
        vec3 col; float d; float armored = 0.0;
        if (vType < 0.5) {            // salesman: defeatable polygon
          col = vec3(1.0, 0.28, 0.52);
          p = rot(t * 0.6) * p;
          d = sdNgon(p, 0.46, 5.0);
        } else if (vType < 1.5) {     // flyer: small flickering diamond
          col = vec3(1.0, 0.72, 0.2);
          p = rot(0.785 + sin(t * 9.0) * 0.12) * p;
          d = sdNgon(p, 0.4, 4.0);
          d = min(d, sdCapsule(p, vec2(-0.55, 0.0), vec2(0.55, 0.0), 0.05 + 0.04 * sin(t * 18.0)));
        } else if (vType < 2.5) {     // opportunist: reforming capsule
          col = vec3(0.68, 0.36, 1.0);
          p = rot(t * 0.8) * p;
          float wob = 0.06 * sin(t * 3.0);
          d = sdCapsule(p, vec2(-0.2, 0.0), vec2(0.2 + wob, 0.0), 0.26);
        } else if (vType < 3.5) {     // virus: immune spiked circle
          float a = atan(p.y, p.x) + t * 0.5;
          float spikes = pow(abs(cos(a * 4.0)), 3.0);
          d = length(p) - (0.34 + 0.2 * spikes);
          armored = 1.0 - smoothstep(0.0, 0.5, mark);
          col = mix(vec3(1.0, 0.18, 0.2), vec3(0.55, 0.62, 0.7), armored);
        } else if (vType < 4.5) {     // collector: gold pentagon with ring
          col = vec3(1.0, 0.8, 0.25);
          p = rot(-t * 0.35) * p;
          d = min(sdNgon(p, 0.5, 6.0), abs(length(p) - 0.78) - 0.025);
        } else if (vType > 6.5) {     // colony: a pale ring around three swelling cells
          col = vec3(0.45, 0.72, 1.0);
          p = rot(t * 0.3) * p;
          d = abs(length(p) - 0.5) - 0.035;
          for (int k = 0; k < 3; k++) {
            float a = float(k) * 2.094;
            d = min(d, length(p - 0.26 * vec2(cos(a), sin(a))) - (0.1 + 0.025 * sin(t * 3.0 + float(k) * 2.0)));
          }
        } else if (vType > 5.5) {     // sneezer: a ring with a pulsing core and three orbiting droplets
          col = vec3(0.5, 1.0, 0.2);
          d = min(abs(length(p) - 0.34) - 0.035, length(p) - (0.12 + 0.05 * sin(t * 6.0)));
          for (int k = 0; k < 3; k++) {
            float a = t * 1.3 + float(k) * 2.094;
            d = min(d, length(p - 0.52 * vec2(cos(a), sin(a))) - 0.09);
          }
        } else {                      // boss: a hexagonal seal with an orbiting ring and a counter-rotating triangle
          col = vec3(1.0, 0.5, 0.15);
          vec2 q = rot(t * 0.25) * p;
          float hex = abs(sdNgon(q, 0.62, 6.0)) - 0.035;
          float ring = abs(length(p) - 0.86) - 0.02;
          float tri = sdNgon(rot(-t * 0.6) * p, 0.34, 3.0);
          d = min(min(hex, ring), tri);
          col = mix(col, vec3(1.0, 0.82, 0.4), smoothstep(0.0, -0.3, tri));
        }
        float edge = smoothstep(0.07, 0.0, abs(d));
        float fill = smoothstep(0.02, -0.4, d);
        float halo = exp(-max(d, 0.0) * 7.0);
        float inten = edge * 1.15 + fill * 0.42 + halo * 0.24;
        vec3 rgb = col * inten;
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
        } else {                                // ubiquitin chain: a bead leading and smaller beads trailing, angle packed into kind - 3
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
          vec2 pc = vec2(r * 20.0 - prog * 12.0, (ang - vA.x) * 6.0 / max(vA.y, 0.05));
          vec2 id = floor(pc);
          vec2 f = fract(pc) - 0.5 - (hash22(id) - 0.5) * 0.5;
          float dots = smoothstep(0.26, 0.06, length(f)) * step(0.4, hash21(id));
          v = (dots * 1.0 + 0.06) * inside * (1.0 - r * 0.55) * (1.0 - prog) * step(r, 1.0);
        } else if (kind > 6.5) {                // bile pool: a faint hatched circle while it warns, then a bubbling yellow-green pool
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
export function createCellMaterial(radius: number, count: number, offset: number, inner: number, lane: number, mito: Float32Array): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPlayer: { value: new THREE.Vector2() },
      uBoost: { value: 0 },
      uSense: { value: 1 },
      uRadius: { value: radius },
      uCount: { value: count },
      uOffset: { value: offset },
      uInner: { value: inner },
      uLane: { value: lane },
      uMito: { value: Array.from({ length: mito.length / 4 }, (_, i) => new THREE.Vector4(mito[i * 4]!, mito[i * 4 + 1]!, mito[i * 4 + 2]!, mito[i * 4 + 3]!)) },
    },
    defines: { MITO_N: mito.length / 4 },
    vertexShader: /* glsl */ `
      varying vec2 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uBoost, uSense, uRadius, uCount, uOffset, uInner, uLane;
      uniform vec2 uPlayer;
      uniform vec4 uMito[MITO_N];
      varying vec2 vWorld;
      const float TAU = 6.2831853;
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
        float ang = atan(w.y, w.x) - uOffset;
        float seg = TAU / uCount;
        float a = ang - floor(ang / seg + 0.5) * seg;
        float dist = abs(sin(a)) * r;
        float live = smoothstep(uInner - 1.0, uInner + 0.6, r) * (1.0 - smoothstep(uRadius - 1.5, uRadius - 0.2, r));
        float core = exp(-pow(dist / 0.085, 2.0));
        float band = 1.0 - smoothstep(uLane - 0.5, uLane, dist);
        float dash = 0.5 + 0.5 * sin(r * 1.1 - uTime * 3.2 * uSense);
        float near = 1.0 - smoothstep(9.0, 26.0, length(w - uPlayer));
        float lit = 0.3 + 0.7 * near;
        float under = uBoost * (1.0 - smoothstep(3.0, 9.0, length(w - uPlayer)));
        col += tc * live * (core * (0.22 + 0.5 * dash) * lit + band * 0.025 * lit + band * under * 0.22);

        for (int i = 0; i < MITO_N; i++) {
          vec4 m = uMito[i];
          vec2 d = w - m.xy;
          if (dot(d, d) > m.w * m.w * 1.5) continue;
          float c = cos(m.z), s = sin(m.z);
          vec2 q = vec2(c * d.x + s * d.y, -s * d.x + c * d.y);
          float e = length(vec2(q.x / m.w, q.y / (m.w * 0.4)));
          float body = 1.0 - smoothstep(0.9, 1.0, e);
          float edge = exp(-pow((e - 0.96) / 0.07, 2.0));
          float folds = pow(0.5 + 0.5 * sin(q.x * 3.4 + sin(q.y * 2.2) * 0.9), 5.0) * body * (1.0 - smoothstep(0.45, 0.8, abs(q.y) / (m.w * 0.4)));
          col += vec3(0.95, 0.5, 0.18) * (edge * 0.32 + body * 0.035 + folds * 0.1);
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
