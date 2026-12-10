import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { chromosomeAt, DT, fingerDepth, pressArms, pressOffset, PRESS_ARM_CAP, PRESS_PULL_AT, rayAngle, SPEC, SPECTACLE_KINDS, SPECTACLE_LENGTH, spindlePole, type PressArm, type World } from '../sim/index.ts';
import type { Spectacle } from '../sim/world.ts';
import type { Fx, Rgb } from './fx.ts';
import { PRESS_PATH_GLSL } from './press-path.ts';

/**
 * The three large events as real objects in the scene, with an entrance for each: a killing ring that arrives as three arcs and is
 * driven into the floor, a spindle struck down at its poles, and a pseudopod that bends the membrane as it presses in. They follow
 * the simulation's own geometry (src/sim/spectacle.ts); the timings here only decide how the arrival looks.
 */

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (x: number): number => { const c = clamp01(x); return c * c * (3 - 2 * c); };
const easeOut = (x: number): number => 1 - (1 - clamp01(x)) ** 3;
const hash = (n: number): number => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
/** A spring that overshoots once: 0 before x = 0, settling at 1. */
const pop = (x: number): number => (x <= 0 ? 0 : 1 - Math.exp(-7 * x) * Math.cos(15 * x));

function glowTexture(): THREE.DataTexture {
  const n = 64, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const r = Math.hypot(((x + 0.5) / n) * 2 - 1, ((y + 0.5) / n) * 2 - 1);
      const a = Math.max(0, 1 - r) ** 2.2;
      data.set([255, 255, 255, Math.round(a * 255)], (y * n + x) * 4);
    }
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function glowSprite(map: THREE.Texture, color: Rgb, size: number): THREE.Sprite {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map, color: new THREE.Color(color[0], color[1], color[2]), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false,
  }));
  sprite.scale.set(size, size, 1);
  sprite.renderOrder = 4;
  return sprite;
}

const additive = (m: THREE.ShaderMaterial): THREE.ShaderMaterial => {
  m.transparent = true; m.blending = THREE.AdditiveBlending; m.depthWrite = false; m.depthTest = true; m.side = THREE.DoubleSide;
  return m;
};

const SHELL_VERT = /* glsl */ `
  varying vec2 vUv; varying vec3 vN; varying vec3 vV;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

/** An open cylinder of light. Mode 0 rises from its base, 1 is a strike that runs down from its top, 2 is a beam bright at its top end. */
function makePillar(color: Rgb): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const geometry = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true);
  geometry.translate(0, 0.5, 0);
  const mat = additive(new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uI: { value: 0 }, uMode: { value: 0 }, uReveal: { value: 1 }, uColor: { value: new THREE.Color(color[0], color[1], color[2]) } },
    vertexShader: SHELL_VERT,
    fragmentShader: /* glsl */ `
      uniform float uTime, uI, uMode, uReveal; uniform vec3 uColor;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        float y = vUv.y;
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float body = 0.25 + 0.75 * pow(facing, 0.8);
        float dirn = uMode > 1.5 ? -1.0 : 1.0;
        float streak = 0.55 + 0.45 * sin(vUv.x * 94.2 + sin(y * 9.0 + uTime * 3.0) * 1.6 + uTime * 5.0 * dirn);
        float vis = 1.0, bright = 1.0;
        if (uMode < 0.5) { vis = 1.0 - smoothstep(uReveal - 0.06, uReveal, y); bright = pow(max(1.0 - y, 0.0), 0.75); }
        else if (uMode < 1.5) { float d = 1.0 - y; vis = 1.0 - smoothstep(uReveal - 0.04, uReveal, d); float hd = (uReveal - d) * 14.0; bright = 0.4 + 2.2 * exp(-hd * hd); }
        else { bright = pow(max(y, 0.0), 1.3); }
        gl_FragColor = vec4(uColor * (body * streak * bright * vis * uI), 1.0);
      }
    `,
  }));
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;
  return { mesh, mat };
}

/** A tapering shaft that lies along +x from its base to its tip and fades out before the tip. */
function makeBeam(): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const geometry = new THREE.CylinderGeometry(0.15, 0.42, 1, 12, 1, true);
  geometry.rotateZ(-Math.PI / 2);
  geometry.translate(0.5, 0, 0);
  const mat = additive(new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uI: { value: 0 }, uPhase: { value: 0 }, uColor: { value: new THREE.Color(0.45, 1.0, 0.95) } },
    vertexShader: SHELL_VERT,
    fragmentShader: /* glsl */ `
      uniform float uTime, uI, uPhase; uniform vec3 uColor;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        float along = vUv.y;
        float core = pow(abs(dot(normalize(vN), normalize(vV))), 1.2);
        float taper = 1.0 - smoothstep(0.76, 1.0, along);
        // A twisted bundle of microtubules with growth pulses running out from the pole.
        float strands = pow(0.5 + 0.5 * cos(vUv.x * 31.4 + along * 7.0 + uPhase), 3.0);
        float pulse = pow(fract(along * 2.6 - uTime * 1.3 + uPhase * 0.17), 9.0);
        float run = (0.3 + 0.7 * strands) * (0.75 + 0.25 * sin(along * 22.0 - uTime * 6.0 + uPhase)) + pulse * (0.4 + strands);
        gl_FragColor = vec4(uColor * (core * taper * run * uI), 1.0);
      }
    `,
  }));
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;
  return { mesh, mat };
}

/** The simulation time before and after this frame, and whether it moved at all (it does not while the game is paused). */
interface Milestones { prev: number; now: number; live: boolean }
const crossed = (m: Milestones, at: number): boolean => m.prev < at && m.now >= at;

/* ------------------------------------------------------------------------------------------------------------------ *
 * Killing ring
 * ------------------------------------------------------------------------------------------------------------------ */

const PORE_ARCS = 3, HOVER = 4.3;
const WELD_AT = 1.95, FALL_AT = 2.22;

/** Cross-section of the perforin collar: a shallow, flared sheet with a rolled inner edge. */
function poreArc(radius: number, sector: number): THREE.BufferGeometry {
  const segments = 64, sides = 20;
  const positions: number[] = [], uv: number[] = [], indices: number[] = [];
  const sweep = Math.PI * 2 / PORE_ARCS;
  for (let i = 0; i <= segments; i++) {
    const u = i / segments, a = (sector + u) * sweep;
    const wave = Math.sin(a * 9 + 0.55 * Math.sin(a * 3)) * 0.15 + Math.cos(a * 17) * 0.055;
    const end = 0.95 + 0.05 * Math.min(1, Math.sin(u * Math.PI) * 13);
    for (let j = 0; j <= sides; j++) {
      const phase = j / sides * Math.PI * 2;
      const outward = Math.cos(phase), up = Math.sin(phase);
      const r = radius + outward * (1.05 + wave * 0.7) * end + wave * 0.50;
      const y = (up * 0.39 - outward * 0.39 + wave * (1.8 + outward)) * end;
      positions.push(Math.cos(a) * r, y, Math.sin(a) * r);
      uv.push((sector + u) / PORE_ARCS, j / sides);
      if (i < segments && j < sides) {
        const k = i * (sides + 1) + j, next = k + sides + 1;
        indices.push(k, k + 1, next, k + 1, next + 1, next);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute('normal');
  // Weld the normals across the duplicated UV seam.
  const normal = new THREE.Vector3(), other = new THREE.Vector3();
  for (let i = 1; i < segments; i++) {
    const a = i * (sides + 1), b = a + sides;
    normal.fromBufferAttribute(normals, a).add(other.fromBufferAttribute(normals, b)).normalize();
    normals.setXYZ(a, normal.x, normal.y, normal.z);
    normals.setXYZ(b, normal.x, normal.y, normal.z);
  }
  return geometry;
}

class PoreView {
  readonly group = new THREE.Group();
  private readonly arcs: THREE.Mesh[] = [];
  private readonly veil = makePillar([0.94, 0.37, 0.27]);
  private readonly light = new THREE.PointLight(0xff8265, 0, 26, 1.55);
  private readonly fx: Fx;
  private readonly material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uCharge: { value: 0 }, uDissolve: { value: 0 }, uSoft: { value: 1 } },
    vertexShader: SHELL_VERT,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vN, vV;
      uniform float uTime, uCharge, uDissolve, uSoft;
      float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0)), f.x), f.y);
      }
      void main() {
        float a = vUv.x * 6.2831853;
        float side = cos(vUv.y * 6.2831853), top = sin(vUv.y * 6.2831853);
        float warp = sin(a * 9.0 + 0.55 * sin(a * 3.0)) + 0.38 * cos(a * 17.0);
        float ribs = pow(0.5 + 0.5 * cos(a * 56.0 + side * 3.5 + warp * 0.8), 9.0);
        float lamellae = 0.5 + 0.5 * cos(side * 23.0 + warp * 0.94);
        // Sampled on the ring's circle and cross-section so the pattern has no seam; the crest goes first, the base last.
        vec2 q = vec2(cos(a), sin(a)) * 5.0 + vec2(side, top) * 1.6;
        float loss = vnoise(q) * 0.62 + vnoise(q * 2.7 + 7.3) * 0.38;
        loss = clamp(loss * 0.85 + 0.15 * (0.5 - 0.5 * top), 0.0, 1.0);
        if (loss < uDissolve) discard;
        float inner = 1.0 - smoothstep(-1.0, -0.45, side);
        float edge = pow(max(0.0, -side), 11.0);
        float seam = pow(0.5 + 0.5 * cos(a * 15.0 - uTime * 4.6 - side * 2.4), 8.0);
        vec3 n = normalize(vN), v = normalize(vV), l = normalize(vec3(-0.4, 0.68, 0.57));
        float turned = max(dot(n, l), 0.0);
        float glint = pow(max(0.0, dot(n, normalize(v + l))), 17.0);
        float fresnel = pow(1.0 - abs(dot(n, v)), 3.0);
        float joint = pow(abs(cos(a * 1.5)), 220.0);
        vec3 base = mix(vec3(0.12, 0.025, 0.066), vec3(0.47, 0.131, 0.087), inner * 0.65 + max(top, 0.0) * 0.29);
        vec3 light = vec3(1.0, 0.31, 0.22);
        vec3 col = base * (0.43 + 0.55 * turned + lamellae * 0.10);
        col += mix(vec3(0.55, 0.16, 0.36), vec3(1.0, 0.58, 0.24), inner) * (fresnel * 0.23 + ribs * (0.11 + inner * 0.10));
        col += vec3(1.0, 0.60, 0.40) * glint * 0.3;
        col += light * (0.16 + 0.55 * uCharge * uSoft) * (edge * 0.66 + inner * seam * 0.29 + joint * 0.16);
        col += light * (1.0 - smoothstep(uDissolve, uDissolve + 0.07, loss)) * smoothstep(0.02, 0.15, uDissolve) * 0.75 * uSoft;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.DoubleSide,
  });

  constructor(fx: Fx) {
    this.fx = fx;
    for (let i = 0; i < PORE_ARCS; i++) {
      const arc = new THREE.Mesh(poreArc(SPEC.pore.radius, i), this.material);
      this.arcs.push(arc);
      this.group.add(arc);
    }
    this.veil.mat.uniforms.uMode!.value = 2;
    this.group.add(this.veil.mesh, this.light);
  }

  update(s: Spectacle, t: number, m: Milestones, soft: number): void {
    const { radius, warn, linger } = SPEC.pore;
    const since = t - warn;
    const fall = clamp01((t - FALL_AT) / (warn - FALL_AT));
    const land = Math.max(0, since);
    const settle = since < 0 ? 0 : 0.42 * Math.sin(land * 18) * Math.exp(-land * 9);
    const dissolve = smooth((since - 0.30) / (linger - 0.46));
    const hover = HOVER + Math.sin(t * 2.1) * 0.22;
    const y = 0.53 + hover * (1 - fall ** 2.3) - settle - dissolve * 0.75;
    const charge = 0.35 + 0.66 * fall ** 2 + 0.85 * Math.exp(-land * 4.8) * Number(since >= 0);
    const u = this.material.uniforms;
    u.uTime!.value = t;
    u.uCharge!.value = charge;
    u.uDissolve!.value = dissolve;
    u.uSoft!.value = soft;

    this.group.position.set(s.x, 0, s.z);
    for (const [i, arc] of this.arcs.entries()) {
      const a = (i + 0.5) * Math.PI * 2 / PORE_ARCS;
      const assemble = smooth((t - i * 0.13) / (WELD_AT - i * 0.13));
      const drift = 1 - assemble;
      const offset = (14 + 4 * i) * drift ** 1.25;
      arc.position.set(Math.cos(a + drift * 0.54) * offset, y + (7.8 + i * 1.25) * drift, Math.sin(a + drift * 0.54) * offset);
      arc.rotation.set(drift * Math.sin(a) * 0.64, (i % 2 === 0 ? -0.62 : 0.71) * drift, -drift * Math.cos(a) * 0.58);
      arc.visible = dissolve < 1;
    }

    this.veil.mesh.visible = fall > 0.04 && since < 0.28;
    this.veil.mesh.scale.set(radius - 0.84, Math.max(0.45, y), radius - 0.84);
    this.veil.mat.uniforms.uI!.value = (0.065 + fall * 0.17) * (1 - smooth(land / 0.28)) * soft;
    this.veil.mat.uniforms.uTime!.value = t;
    this.light.position.set(0, Math.max(1.1, y + 0.7), 0);
    this.light.intensity = (9 + 27 * fall ** 2 + 54 * Number(since >= 0) * Math.exp(-land * 7)) * soft * (1 - dissolve);

    if (crossed(m, warn)) {
      for (let i = 0; i < 24; i++) {
        const a = (i + hash(i) * 0.46) * Math.PI * 2 / 24;
        this.fx.emit(s.x + Math.cos(a) * radius, 0.36, s.z + Math.sin(a) * radius, soft < 1 ? 2 : 4, 6.8, 0.81, 0.34, [1.0, 0.53, 0.31], 1.25, 1);
      }
      this.fx.ring(s.x, s.z, radius * 1.6, 0.68, [1.0, 0.48, 0.32]);
      this.fx.shake = Math.max(this.fx.shake, 0.72);
    }
  }

  setVisible(v: boolean): void { this.group.visible = v; }
}

/* ------------------------------------------------------------------------------------------------------------------ *
 * Spindle
 * ------------------------------------------------------------------------------------------------------------------ */

const SPINDLE_WIDTH = 6.4, POLE_Y = 1.35;
const STRIKE_AT = 0.28, MEET_AT = 1.7, DROP_AT = 1.05;

function fibreGeometry(half: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [1, -1]) {
    for (let j = 0; j < 15; j++) {
      const f = (j - 7) / 7, phase = hash(j * 3 + side), pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 14; i++) {
        const p = i / 14, arch = Math.sin(p * Math.PI);
        const spread = f * SPINDLE_WIDTH * (p + arch * 0.32);
        const bow = arch * Math.sin(phase * Math.PI * 2 + p * 3) * 0.62;
        const lift = arch * (0.75 + phase * 1.75 + (1 - Math.abs(f)) * 0.84);
        pts.push(new THREE.Vector3(side * half * (1 - p), POLE_Y + lift - p * (0.40 + 0.27 * phase), spread + bow));
      }
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 36, j % 4 === 0 ? 0.066 : 0.039, 5, false);
      tube.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(tube.attributes.position!.count).fill(phase), 1));
      parts.push(tube);
    }
  }
  return mergeGeometries(parts)!;
}

/** One sister chromatid: two arms meeting at the centromere and trailing behind it along -x. */
function chromatidGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const sign of [1, -1]) {
    const end = new THREE.Vector3(sign === 1 ? -1.06 : -0.86, 0.12 * sign, 0.50 * sign);
    const path = new THREE.CatmullRomCurve3([new THREE.Vector3(), new THREE.Vector3(-0.33, 0.13 * sign, 0.30 * sign), new THREE.Vector3(-0.68, -0.06 * sign, 0.62 * sign), end]);
    const tube = new THREE.TubeGeometry(path, 15, 0.21, 10, false);
    const vertices = tube.getAttribute('position'), v = new THREE.Vector3();
    for (let i = 0; i <= 15; i++) {
      const t = i / 15, center = path.getPointAt(t);
      const taper = 0.69 + Math.sin(t * Math.PI) * 0.32;
      for (let j = 0; j <= 10; j++) {
        const k = i * 11 + j;
        v.fromBufferAttribute(vertices, k).lerp(center, 1 - taper);
        vertices.setXYZ(k, v.x, v.y, v.z);
      }
    }
    parts.push(tube, new THREE.SphereGeometry(0.145, 10, 8).translate(end.x, end.y, end.z));
  }
  return mergeGeometries(parts)!;
}

class SpindleView {
  readonly group = new THREE.Group();
  private readonly frame = new THREE.Group();
  private readonly half = SPEC.spindle.half;
  private readonly fibres: THREE.Mesh;
  private readonly fibreMat: THREE.ShaderMaterial;
  private readonly poles: THREE.Group[] = [];
  private readonly halos: THREE.Sprite[] = [];
  private readonly spokes: THREE.LineSegments[] = [];
  private readonly strikes: Array<{ mesh: THREE.Mesh; mat: THREE.ShaderMaterial }> = [];
  private readonly beams: Array<{ mesh: THREE.Mesh; mat: THREE.ShaderMaterial }> = [];
  private readonly chromatids: [THREE.InstancedMesh, THREE.InstancedMesh];
  private readonly centromeres: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private readonly fx: Fx;

  constructor(fx: Fx, glow: THREE.Texture) {
    this.fx = fx;
    const S = SPEC.spindle;
    this.fibreMat = additive(new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uGrow: { value: 0 }, uShrink: { value: 0 }, uFade: { value: 0 }, uLive: { value: 0 }, uSoft: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float aPhase;
        varying float vAlong, vPhase, vFacing;
        void main() {
          vAlong = uv.x;
          vPhase = aPhase;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime, uGrow, uShrink, uFade, uLive, uSoft;
        varying float vAlong, vPhase, vFacing;
        void main() {
          float g = clamp(uGrow * 1.4 - vPhase * 0.4, 0.0, 1.0);
          float vis = 1.0 - smoothstep(g - 0.02, g + 0.001, vAlong);
          float hd = (vAlong - g) * 14.0;
          float head = exp(-hd * hd) * smoothstep(0.0, 0.16, g) * (1.0 - smoothstep(0.7, 1.0, g)) * 0.56 * uSoft;
          float cut = 1.0 - smoothstep(0.94 - 0.87 * uShrink, 1.0 - 0.87 * uShrink, vAlong);
          float flux = pow(0.5 + 0.5 * sin(vAlong * 20.0 + uTime * 4.5 + vPhase * 6.28), 6.0);
          vec3 cold = mix(vec3(0.14, 0.74, 0.61), vec3(0.32, 0.40, 0.86), vPhase);
          float illumination = (0.18 + uLive * 0.11 + flux * 0.21 * uSoft) * (0.40 + vFacing * 0.60);
          gl_FragColor = vec4(cold * (vis * illumination + head) * cut * (1.0 - uFade), 1.0);
        }
      `,
    }));
    this.fibres = new THREE.Mesh(fibreGeometry(this.half), this.fibreMat);
    this.fibres.frustumCulled = false;
    this.fibres.renderOrder = 4;
    this.frame.add(this.fibres);

    const coreGeo = new THREE.SphereGeometry(0.35, 16, 10);
    const coreMat = new THREE.MeshStandardMaterial({ color: 0x6dd4c5, emissive: 0x3ea593, emissiveIntensity: 0.24, roughness: 0.25 });
    const barrelGeo = new THREE.CapsuleGeometry(0.38, 0.75, 6, 16);
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0x3b858e, emissive: 0x339f8a, emissiveIntensity: 0.20, roughness: 0.34 });
    const bandGeo = new THREE.TorusGeometry(0.376, 0.05, 6, 16);
    bandGeo.rotateX(Math.PI / 2);
    const barrels: THREE.BufferGeometry[] = [];
    for (const sign of [-1, 1]) {
      const tilt = sign * 0.78;
      const top = bandGeo.clone().translate(0, 0.32, 0);
      const bottom = bandGeo.clone().translate(0, -0.32, 0);
      for (const part of [barrelGeo.clone(), top, bottom]) {
        barrels.push(part.rotateZ(tilt).translate(0.42 * sign, 0, 0.34 * sign));
      }
    }
    const pairGeo = mergeGeometries(barrels)!;
    const spokeGeo = new THREE.BufferGeometry();
    const sp: number[] = [];
    for (let k = 0; k < 18; k++) {
      const a = hash(k) * Math.PI * 2, e = (hash(k + 30) - 0.35) * 1.1, len = 2.2 + hash(k + 60) * 2.4;
      sp.push(0, 0, 0, Math.cos(a) * Math.cos(e) * len, Math.sin(e) * len * 0.8, Math.sin(a) * Math.cos(e) * len);
    }
    spokeGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    for (const side of [1, -1]) {
      const pole = new THREE.Group();
      pole.position.set(side * this.half, POLE_Y, 0);
      pole.add(new THREE.Mesh(pairGeo, barrelMat), new THREE.Mesh(coreGeo, coreMat));
      const halo = glowSprite(glow, [0.12, 0.44, 0.43], 3.0);
      halo.position.copy(pole.position);
      const spoke = new THREE.LineSegments(spokeGeo, new THREE.LineBasicMaterial({ color: new THREE.Color(0.22, 0.64, 0.65), opacity: 0.37, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
      spoke.position.copy(pole.position);
      const strike = makePillar([0.7, 1.0, 0.95]);
      strike.mesh.position.set(side * this.half, 0, 0);
      strike.mesh.scale.set(0.42, 13, 0.42);
      strike.mat.uniforms.uMode!.value = 1;
      this.poles.push(pole); this.halos.push(halo); this.spokes.push(spoke); this.strikes.push(strike);
      this.frame.add(pole, halo, spoke, strike.mesh);
    }
    for (let k = 0; k < 2 * S.rays; k++) {
      const beam = makeBeam();
      this.beams.push(beam);
      this.group.add(beam.mesh);
    }
    const chromatid = new THREE.MeshStandardMaterial({ color: 0xf5be8b, roughness: 0.29, metalness: 0.06, emissive: 0xe8924c, emissiveIntensity: 0.30 });
    const geometry = chromatidGeometry();
    this.chromatids = [new THREE.InstancedMesh(geometry, chromatid, S.chromosomes), new THREE.InstancedMesh(geometry, chromatid, S.chromosomes)];
    for (const c of this.chromatids) { c.frustumCulled = false; this.frame.add(c); }
    this.centromeres = new THREE.InstancedMesh(new THREE.SphereGeometry(0.19, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffddaa }), S.chromosomes);
    this.centromeres.frustumCulled = false;
    this.frame.add(this.centromeres);
    this.group.add(this.frame);
  }

  update(s: Spectacle, t: number, m: Milestones, soft: number): void {
    const S = SPEC.spindle;
    const held = S.warn + S.hold, done = held + S.pull, total = done + S.fade;
    const ana = smooth((t - held) / S.pull), fade = smooth((t - done) / S.fade);
    const live = smooth((t - S.warn) / 0.2);
    const flash = t >= S.warn ? Math.exp(-(t - S.warn) * 6) : 0;
    this.frame.position.set(s.x, 0, s.z);
    this.frame.rotation.y = -s.a;
    const cos = Math.cos(s.a), sin = Math.sin(s.a);

    const u = this.fibreMat.uniforms;
    u.uTime!.value = t;
    u.uGrow!.value = easeOut((t - 0.45) / 1.25);
    u.uShrink!.value = ana;
    u.uFade!.value = fade;
    u.uLive!.value = live + flash * soft;
    u.uSoft!.value = soft;

    const orbScale = pop((t - STRIKE_AT) / 0.5) * (1 - fade);
    for (let k = 0; k < 2; k++) {
      this.poles[k]!.scale.setScalar(Math.max(0.001, orbScale));
      this.poles[k]!.rotation.y = t * (k === 0 ? 0.52 : -0.52);
      this.halos[k]!.scale.setScalar(Math.max(0.001, 3.0 * orbScale * (1 + 0.25 * flash * soft)));
      this.spokes[k]!.scale.setScalar(Math.max(0.001, easeOut((t - 0.35) / 0.8) * (1 - fade)));
      this.spokes[k]!.rotation.y = t * 0.5 * (k === 0 ? 1 : -1);
      const strike = this.strikes[k]!;
      strike.mesh.visible = t < 0.85;
      strike.mat.uniforms.uTime!.value = t;
      strike.mat.uniforms.uReveal!.value = clamp01(t / 0.2 + 0.02);
      strike.mat.uniforms.uI!.value = 0.85 * (1 - smooth((t - 0.3) / 0.5)) * soft;
    }

    for (let side = 0; side < 2; side++) {
      const sd = side === 0 ? 1 : -1;
      const [px, pz] = spindlePole(s, sd);
      for (let j = 0; j < S.rays; j++) {
        const beam = this.beams[side * S.rays + j]!;
        const on = t > 0.6 && t < done + 0.3;
        beam.mesh.visible = on;
        if (!on) continue;
        const reach = easeOut((t - 0.6) / 0.9);
        beam.mesh.position.set(px, 1.0, pz);
        beam.mesh.rotation.y = -rayAngle(s, sd, j);
        const wide = 0.4 + 0.34 * live;
        beam.mesh.scale.set(S.rayLen * reach, wide, wide);
        beam.mat.uniforms.uTime!.value = t;
        beam.mat.uniforms.uPhase!.value = j * 2.1 + side;
        beam.mat.uniforms.uI!.value = (0.09 + 0.28 * live + 0.34 * flash * soft) * (1 - smooth((t - done) / 0.3));
      }
    }

    const [a, b] = this.chromatids;
    for (let k = 0; k < S.chromosomes; k++) {
      const start = DROP_AT + 0.09 * (S.chromosomes - 1 - Math.abs(2 * k - (S.chromosomes - 1)));
      const fall = clamp01((t - start) / 0.54);
      const alive = s.calive[k] === 1 && t >= start;
      const cdx = s.cx[k]! - s.x, cdz = s.cz[k]! - s.z;
      const homeX = cdx * cos + cdz * sin, homeZ = -cdx * sin + cdz * cos;
      const [wx, wz] = chromosomeAt(s, k);
      const ex = wx - s.x, ez = wz - s.z;
      const lx = ex * cos + ez * sin, lz = -ex * sin + ez * cos;
      const y = 1.05 + 5.4 * (1 - fall * fall) + (fall >= 1 ? 0.08 * Math.sin(t * 3 + k) : 0);
      const side = k % 2 === 0 ? 1 : -1, lead = side === 1 ? 0 : Math.PI;
      const scale = alive ? smooth(fall * 5) * (1 - smooth((t - done + 0.15) / 0.4)) : 0;
      this.dummy.scale.setScalar(Math.max(0.001, 0.81 * scale));
      this.dummy.position.set(lx, y, lz);
      this.dummy.rotation.set((1 - fall) * 2.2 * (hash(k) - 0.5), lead, 0);
      this.dummy.updateMatrix();
      a.setMatrixAt(k, this.dummy.matrix);
      this.dummy.position.set(THREE.MathUtils.lerp(homeX, -side * this.half, ana), y, homeZ * (1 - ana));
      this.dummy.scale.setScalar(Math.max(0.001, 0.81 * scale * (1 - ana)));
      this.dummy.rotation.set((1 - fall) * 2.2 * (hash(k) - 0.5), lead + Math.PI, 0);
      this.dummy.updateMatrix();
      b.setMatrixAt(k, this.dummy.matrix);
      this.dummy.position.set(lx, y + 0.09, lz);
      this.dummy.scale.setScalar(Math.max(0.001, scale * (1 + 0.12 * Math.sin(t * 3 + k))));
      this.dummy.rotation.set(0, t * 1.3 + k, Math.PI / 4);
      this.dummy.updateMatrix();
      this.centromeres.setMatrixAt(k, this.dummy.matrix);
      if (crossed(m, start + 0.54) && alive) this.fx.emit(wx, 0.7, wz, soft < 1 ? 4 : 8, 2.3, 0.42, 0.24, [1.0, 0.75, 0.34], 1.2, 1);
    }
    a.instanceMatrix.needsUpdate = true;
    b.instanceMatrix.needsUpdate = true;
    this.centromeres.instanceMatrix.needsUpdate = true;
    (a.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.30 + 0.17 * flash * soft;

    if (crossed(m, STRIKE_AT)) {
      for (const sd of [1, -1] as const) {
        const [px, pz] = spindlePole(s, sd);
        this.fx.emit(px, 0.8, pz, soft < 1 ? 14 : 28, 7, 0.78, 0.35, [0.5, 1.0, 0.9], 1.4, -1);
        this.fx.flashLight(px, pz, [0.5, 1.0, 0.9], 15 * soft, 0.5);
        this.fx.ring(px, pz, 4.8, 0.65, [0.4, 1.0, 0.85]);
      }
      this.fx.shake = Math.max(this.fx.shake, 0.36);
    }
    if (crossed(m, MEET_AT)) {
      this.fx.flashLight(s.x, s.z, [0.5, 1.0, 0.9], 10 * soft, 0.4);
    }
    if (crossed(m, S.warn)) {
      this.fx.flashLight(s.x, s.z, [0.6, 1.0, 0.95], 16 * soft, 0.45);
    }
    if (crossed(m, done)) {
      for (const sd of [1, -1] as const) {
        const [px, pz] = spindlePole(s, sd);
        this.fx.emit(px, 1, pz, soft < 1 ? 9 : 18, 5, 0.68, 0.28, [0.64, 0.89, 1.0], 1.2, -1);
      }
    }
    this.group.visible = t < total;
  }

  setVisible(v: boolean): void { this.group.visible = v; }
}

/* ------------------------------------------------------------------------------------------------------------------ *
 * Pseudopod
 * ------------------------------------------------------------------------------------------------------------------ */

const PRESS_HOVER_LEAD = 1.13, PRESS_DROP_TIME = 0.19;
const PRESS_SKINS = [
  [1.08, 0.99, 0.95], [0.86, 0.94, 1.18], [1.08, 0.97, 1.15], [0.93, 0.89, 1.16], [1.12, 0.88, 0.90],
] as const;

/** Only arms that touch down deform the membrane and floor. */
export function visualFingers(s: Spectacle): { arm: PressArm; depth: number }[] {
  const fingers: { arm: PressArm; depth: number }[] = [];
  for (const arm of pressArms(s)) {
    const depth = fingerDepth(s, arm);
    if (depth - arm.radius > 0.1) fingers.push({ arm, depth });
  }
  return fingers;
}

class PressView {
  readonly group = new THREE.Group();
  private readonly lobe: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly tissue: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly fallWake = makePillar([0.88, 0.32, 0.51]);
  private readonly light: THREE.PointLight | null;
  private readonly fx: Fx;

  constructor(fx: Fx, index: number) {
    this.fx = fx;
    const geometry = new THREE.CapsuleGeometry(1, 1, 14, 30, 48);
    geometry.rotateZ(-Math.PI / 2);
    geometry.translate(-1.5, 0, 0);
    geometry.scale(1, 0.72, 1);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uHeat: { value: 0 }, uRadius: { value: 1 }, uSoft: { value: 1 }, uBase: { value: 0 },
        uPath: { value: new THREE.Vector3(1, 1, 0) }, uMotion: { value: new THREE.Vector3() },
        uPresence: { value: 1 }, uTint: { value: new THREE.Vector3(1, 1, 1) },
      },
      vertexShader: /* glsl */ `
        uniform float uRadius, uTime, uHeat, uBase;
        uniform vec3 uPath, uMotion; // full end, current depth, bend / lift, compression, pull
        varying vec3 vN, vV, vP;
        ${PRESS_PATH_GLSL}
        void main() {
          float end = uPath.x, depth = uPath.y;
          float body = depth + ${SPEC.press.outside.toFixed(1)} - uRadius;
          vP = position * uRadius;
          vP.x -= (body - uRadius) * clamp(-position.x - 1.0, 0.0, 1.0);
          float back = -vP.x;
          float waist = 0.94 + 0.06 * cos(back * 0.34 - uTime * 1.2);
          vP.yz *= mix(waist, 1.0, uBase);
          float x = min(depth + vP.x, depth - uRadius);
          float z = pressCurveOffset(x, end, uPath.z);
          float slope = (pressCurveOffset(x + 0.07, end, uPath.z) - pressCurveOffset(x - 0.07, end, uPath.z)) / 0.14;
          vec2 dir = normalize(vec2(1.0, slope));
          mat2 turn = mat2(dir.x, dir.y, -dir.y, dir.x);
          vec2 xz = vec2(x - depth, z) + turn * vec2(max(0.0, vP.x + uRadius), vP.z);
          float neck = exp(-back * 0.094);
          float lift = uMotion.x * (1.0 - smoothstep(17.0, 56.0, back)) + (uMotion.z * 2.4 - uMotion.y * 0.60) * neck;
          float y = vP.y * (1.0 - 0.28 * uMotion.y - 0.30 * uMotion.z) + lift;
          vec4 world = modelMatrix * vec4(xz.x, y, xz.y, 1.0);
          vV = cameraPosition - world.xyz;
          vec2 facing = turn * normal.xz;
          vN = normalMatrix * vec3(facing.x, normal.y, facing.y);
          vN = vec3(dot(viewMatrix[0].xyz, vN), dot(viewMatrix[1].xyz, vN), dot(viewMatrix[2].xyz, vN));
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime, uHeat, uSoft, uRadius, uPresence;
        uniform vec3 uTint, uMotion, uPath;
        varying vec3 vN, vV, vP;
        float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0)), f.x), f.y);
        }
        void main() {
          float ax = vP.x;
          vec2 yz = vP.yz + vec2(0.0001, 0.0);
          float th = atan(yz.y, yz.x);
          float veil = vnoise(vec2(ax * 0.32 + yz.x * 0.62, yz.y * 1.42));
          float fine = vnoise(vec2(ax * 4.1 + yz.y, yz.x * 5.7 + yz.y * 3.5));
          // Extends out of the membrane toward its tip behind a glowing front.
          float span = max(uPath.y + ${SPEC.press.outside.toFixed(1)} - uRadius, 1.0);
          float grow = clamp(1.0 + ax / span, 0.0, 1.0) * 0.9 + veil * 0.1;
          float front = uPresence * 1.02;
          if (grow > front) discard;
          float forming = (1.0 - step(0.999, uPresence)) * (1.0 - smoothstep(0.0, 0.05, front - grow));
          float tip = smoothstep(-6.5, -0.4, ax);
          float bundles = pow(0.5 + 0.5 * cos(th * 12.0 + 2.3 * sin(ax * 0.29) + veil * 2.8), 6.0);
          bundles *= smoothstep(0.12, 0.72, length(yz) / uRadius);
          float pull = uMotion.z;
          float flow = pow(0.5 + 0.5 * cos(ax * (1.3 - 0.35 * pull) - uTime * 3.8 - pull * 16.0 + veil * 2.9), 5.0);
          float fold = pow(0.5 + 0.5 * sin(ax * 5.5 + yz.y * yz.y * 0.66 + veil * 2.0), 7.0) * tip;
          vec3 n = normalize(vN), v = normalize(vV), l = normalize(vec3(-0.38, 0.76, 0.48));
          float diffuse = 0.45 + 0.55 * max(0.0, dot(n, l));
          float rim = pow(1.0 - max(0.0, dot(n, v)), 2.4);
          float gloss = pow(max(0.0, dot(n, normalize(l + v))), 19.0);
          vec3 col = mix(vec3(0.065, 0.020, 0.112), vec3(0.39, 0.099, 0.24), veil * 0.65 + tip * 0.25);
          col *= diffuse * (0.78 + 0.34 * fine);
          col += vec3(0.52, 0.23, 0.49) * (bundles * (0.18 + flow * uHeat * uSoft * 0.30) + fold * 0.19);
          col += vec3(0.82, 0.59, 0.70) * gloss * (0.21 + 0.22 * veil);
          col += mix(vec3(0.28, 0.28, 0.53), vec3(0.91, 0.35, 0.52), tip) * rim * (0.35 + uHeat * 0.22 * uSoft);
          col += vec3(0.44, 0.10, 0.17) * tip * uHeat * 0.38 * uSoft;
          gl_FragColor = vec4(col * uTint + vec3(1.0, 0.5, 0.72) * forming * 0.85 * uSoft, 1.0);
        }
      `,
    });
    const tissueSkin = material.clone();
    tissueSkin.uniforms.uBase!.value = 1;
    tissueSkin.uniforms.uTint!.value.set(0.50, 0.35, 0.55);
    this.tissue = new THREE.Mesh(geometry, tissueSkin);
    this.tissue.scale.y = 0.27;
    this.tissue.position.y = 0.10;
    this.tissue.frustumCulled = false;
    this.group.add(this.tissue);
    material.uniforms.uTint!.value.set(...PRESS_SKINS[index]!);
    this.lobe = new THREE.Mesh(geometry, material);
    this.lobe.position.y = 0.50;
    this.lobe.frustumCulled = false;
    this.fallWake.mat.uniforms.uMode!.value = 1;
    this.group.add(this.lobe, this.fallWake.mesh);
    this.light = index === 0 ? new THREE.PointLight(0xff7099, 0, 18, 1.6) : null;
    if (this.light) {
      this.group.add(this.light);
    }
  }

  update(s: Spectacle, arm: PressArm, time: number, milestones: Milestones, soft: number): void {
    const P = SPEC.press, r = arm.radius, t = time - arm.delay;
    const m = { prev: milestones.prev - arm.delay, now: milestones.now - arm.delay, live: milestones.live };
    const dx = Math.cos(arm.a), dz = Math.sin(arm.a), end = arm.len - r;
    const presence = smooth((t - P.warn + PRESS_HOVER_LEAD) / 0.5);
    const fall = clamp01((t - P.warn + PRESS_DROP_TIME) / PRESS_DROP_TIME);
    const landed = s.t >= P.warn + arm.delay;
    const depth = landed ? fingerDepth(s, arm) : arm.len;
    const since = Math.max(0, t - P.warn);
    const pull = smooth((t - PRESS_PULL_AT + 0.035) / 0.18);
    const tension = smooth((t - PRESS_PULL_AT + P.pullWarn) / P.pullWarn);
    const lift = landed ? 0 : (5.95 + arm.delay * 0.32 + 0.055 * Math.sin(t * 6)) * (1 - fall ** 2.65);
    const squash = landed ? Math.exp(-since * 10) : 0;
    const front = depth - r, lat = pressOffset(end, arm.bend, front);
    const tipX = arm.rx + dx * front - dz * lat, tipZ = arm.rz + dz * front + dx * lat;
    this.group.position.set(arm.rx + dx * depth, 0, arm.rz + dz * depth);
    this.group.rotation.y = -arm.a;
    this.group.visible = (landed || presence > 0) && depth > 0.05;
    if (!this.group.visible) return;
    const heat = 0.27 + 0.82 * squash + 0.18 * tension + 0.24 * pull;
    this.tissue.visible = landed;
    const base = this.tissue.material.uniforms;
    base.uRadius!.value = r;
    base.uPath!.value.set(end, depth, arm.bend);
    base.uSoft!.value = soft;
    const width = r * 0.94, u = this.lobe.material.uniforms;
    this.lobe.position.x = width - r;
    u.uRadius!.value = width;
    u.uPath!.value.set(end, depth + width - r, arm.bend);
    u.uMotion!.value.set(lift, squash, pull);
    u.uTime!.value = t;
    u.uPresence!.value = landed ? 1 : presence;
    u.uHeat!.value = heat;
    u.uSoft!.value = soft;
    this.fallWake.mesh.visible = !landed && presence > 0.32;
    if (this.fallWake.mesh.visible) {
      this.fallWake.mesh.position.set(-r, 0.05, lat);
      this.fallWake.mesh.scale.set(r * 0.7, Math.max(0.12, lift), r * 0.7);
      const wake = this.fallWake.mat.uniforms;
      wake.uTime!.value = t;
      wake.uReveal!.value = 0.18 + 0.82 * fall;
      wake.uI!.value = (0.09 + 0.44 * fall) * presence * soft;
    }
    if (this.light) {
      this.light.position.set(-r, 2.3 + lift * 0.8, lat);
      this.light.intensity = (7 + 35 * squash) * soft;
    }

    if (crossed(m, P.warn)) {
      this.fx.emit(tipX, 0.65, tipZ, soft < 1 ? 17 : 39, 12, 0.86, 0.36, [0.94, 0.61, 0.65], 1.45, 2);
      this.fx.ring(tipX, tipZ, r * 3.9, 0.55, [1.0, 0.47, 0.50]);
      this.fx.flashLight(tipX, tipZ, [1.0, 0.56, 0.53], 30 * soft, 0.38);
    }
    if (crossed(m, PRESS_PULL_AT)) {
      const x = arm.rx + dx * end, z = arm.rz + dz * end;
      this.fx.emit(x, 0.65, z, soft < 1 ? 13 : 30, 8.0, 0.57, 0.29, [1.0, 0.63, 0.34], 0.9, 0.6, -dx * 29, -dz * 29);
      this.fx.flashLight(x, z, [1.0, 0.51, 0.26], 19 * soft, 0.29);
    }
    if (t > PRESS_PULL_AT && Math.floor(m.now * 21) > Math.floor(m.prev * 21)) {
      this.fx.emit(tipX, 0.43, tipZ, soft < 1 ? 2 : 5, 5.0, 0.45, 0.24, [0.85, 0.51, 0.62], 0.7, 0.7, -dx * 21, -dz * 21);
    }
  }

  setVisible(v: boolean): void { this.group.visible = v; }
}

/* ------------------------------------------------------------------------------------------------------------------ */

export class SpectacleView {
  readonly group = new THREE.Group();
  private readonly pore: PoreView;
  private readonly spindle: SpindleView;
  private readonly press: PressView[];
  private readonly fx: Fx;
  /** Where the camera should lean, as an offset from the player: an entrance is framed instead of happening off the top of the screen. */
  readonly focus = { x: 0, z: 0 };
  readonly recoil = { x: 0, z: 0 };
  zoom = 1;
  private lastT = 0;
  private lastKind = -1;

  constructor(fx: Fx) {
    this.fx = fx;
    const glow = glowTexture();
    this.pore = new PoreView(fx);
    this.spindle = new SpindleView(fx, glow);
    this.press = Array.from({ length: PRESS_ARM_CAP }, (_, index) => new PressView(fx, index));
    this.group.add(this.pore.group, this.spindle.group, ...this.press.map((view) => view.group));
  }

  private lean(w: World, t: number, kind: number, soft: number): void {
    const s = w.spec;
    let weight = 0;
    if (kind === SPECTACLE_KINDS.pore) weight = 0.6 * smooth(t / 0.7) * (1 - smooth((t - SPEC.pore.warn - 0.9) / 1.1));
    else if (kind === SPECTACLE_KINDS.spindle) weight = 0.5 * smooth(t / 0.5) * (1 - smooth((t - SPEC.spindle.warn - 1.0) / 1.5));
    const dx = s.x - w.player.x, dz = s.z - w.player.z, d = Math.hypot(dx, dz) || 1;
    const k = weight * soft * Math.min(d, 9) / d;
    this.focus.x = dx * k;
    this.focus.z = dz * k;
    const frame = kind === SPECTACLE_KINDS.press
      ? 1.08 * smooth(t / 0.85) * (1 - smooth((t - SPECTACLE_LENGTH[SPECTACLE_KINDS.press] + 1.15) / 1.15))
      : weight;
    this.zoom = 1 / (1 + frame * soft * 0.24);
  }

  /** Shown for a moment before the first frame so that every program is compiled before an event needs it. */
  showAll(v: boolean): void {
    this.pore.setVisible(v); this.spindle.setVisible(v);
    for (const view of this.press) view.setVisible(v);
  }

  update(w: World, alpha: number): void {
    const s = w.spec, kind = s.kind;
    this.recoil.x = this.recoil.z = 0;
    if (kind < 0) {
      this.lastKind = -1;
      this.showAll(false);
      this.focus.x = this.focus.z = 0;
      this.zoom = 1;
      return;
    }
    const fresh = kind !== this.lastKind || s.t < this.lastT;
    const m: Milestones = { prev: fresh ? -1 : this.lastT, now: s.t, live: fresh || s.t !== this.lastT };
    const t = Math.max(0, s.t - (1 - alpha) * DT);
    const soft = this.fx.reduceFlash ? 0.55 : 1;
    this.pore.setVisible(kind === SPECTACLE_KINDS.pore);
    this.spindle.setVisible(kind === SPECTACLE_KINDS.spindle);
    const arms = pressArms(s);
    for (const [i, view] of this.press.entries()) {
      const arm = arms[i];
      if (!arm) { view.setVisible(false); continue; }
      view.update(s, arm, t, m, soft);
      if (this.fx.reduceFlash) continue;
      const age = t - arm.delay, dx = Math.cos(arm.a), dz = Math.sin(arm.a);
      const impact = (elapsed: number, power: number, direction: number): void => {
        if (elapsed < 0 || elapsed >= 0.53) return;
        const decay = power * (1 - elapsed / 0.53) ** 2.9;
        this.recoil.x += decay * (0.62 * Math.sin(elapsed * 53 + 0.26) + direction * dx * 0.42 * Math.cos(elapsed * 32));
        this.recoil.z += decay * (0.83 * Math.cos(elapsed * 49) + direction * dz * 0.36 * Math.cos(elapsed * 32));
      };
      impact(age - SPEC.press.warn, i === 0 ? 2.30 : 1.66, 1);
      impact(age - PRESS_PULL_AT, i === 0 ? 2.82 : 2.04, -1);
    }
    if (kind === SPECTACLE_KINDS.pore) this.pore.update(s, t, m, soft);
    else if (kind === SPECTACLE_KINDS.spindle) this.spindle.update(s, t, m, soft);
    this.lean(w, t, kind, soft);
    this.lastKind = kind;
    this.lastT = s.t;
  }
}
