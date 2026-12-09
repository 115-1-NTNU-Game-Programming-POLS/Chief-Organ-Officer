import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { chromosomeAt, DT, fingerDepth, rayAngle, SPEC, SPECTACLE_KINDS, spindlePole, type Capsule, type World } from '../sim/index.ts';
import type { Spectacle } from '../sim/world.ts';
import type { Fx, Rgb } from './fx.ts';

/**
 * The three large events as real objects in the scene, with an entrance for each: a killing ring that arrives as three arcs and is
 * driven into the floor, a spindle struck down at its poles, and a pseudopod that bulges the membrane before it plunges in. They follow
 * the simulation's own geometry (src/sim/spectacle.ts); the timings here only decide how the arrival looks.
 */

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (x: number): number => { const c = clamp01(x); return c * c * (3 - 2 * c); };
const easeOut = (x: number): number => 1 - (1 - clamp01(x)) ** 3;
const hash = (n: number): number => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
/** A spring that overshoots once: 0 before x = 0, settling at 1. */
const pop = (x: number): number => (x <= 0 ? 0 : 1 - Math.exp(-7 * x) * Math.cos(15 * x));

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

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
  const geometry = new THREE.CylinderGeometry(0.1, 0.55, 1, 14, 1, true);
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
        float taper = 1.0 - smoothstep(0.5, 1.0, along);
        float run = 0.72 + 0.28 * sin(along * 22.0 - uTime * 11.0 + uPhase);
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

const PORE_STAVES = 21, PORE_ARCS = 3, PORE_HEIGHT = 4.0, HOVER = 11;
const FLY = 1.35, WELD_AT = 1.95, FALL_AT = 2.35;

function staveGeometry(radius: number): { body: THREE.BufferGeometry; head: THREE.BufferGeometry } {
  const half = (Math.PI / PORE_STAVES) * 0.92;
  const sector = (inner: number, outer: number): THREE.Shape => {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, outer, -half, half, false);
    shape.absarc(0, 0, inner, half, -half, true);
    shape.closePath();
    return shape;
  };
  const bevel = { bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.14, bevelSegments: 2, curveSegments: 5 };
  const body = new THREE.ExtrudeGeometry(sector(radius - 0.7, radius + 0.7), { depth: PORE_HEIGHT, ...bevel });
  const head = new THREE.ExtrudeGeometry(sector(radius - 1.0, radius + 1.15), { depth: 1.1, ...bevel });
  head.translate(0, 0, PORE_HEIGHT - 0.5);
  for (const g of [body, head]) { g.rotateX(-Math.PI / 2); g.translate(-radius, 0, 0); }
  return { body, head };
}

/** Adds a fresnel rim and a glowing seam at one height to a lit material, both scaled by its own emissive so the event timeline drives them. */
function armour(m: THREE.MeshStandardMaterial, seam: number, rim: number): THREE.MeshStandardMaterial {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vH;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = position.y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vH;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float rimK = pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 2.4);
        float seamK = exp(-pow((vH - ${seam.toFixed(2)}) / 0.16, 2.0));
        totalEmissiveRadiance += emissive * (rimK * ${rim.toFixed(2)} + seamK * 3.2);`);
  };
  return m;
}

class PoreView {
  readonly group = new THREE.Group();
  private readonly radius = SPEC.pore.radius;
  private readonly staves: THREE.InstancedMesh;
  private readonly heads: THREE.InstancedMesh;
  private readonly material = armour(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.75, emissive: 0xff3a10, emissiveIntensity: 0.1 }), 2.7, 2.2);
  private readonly headMaterial = armour(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.55, emissive: 0xff7a30, emissiveIntensity: 0.4 }), 3.55, 1.6);
  private readonly beam = makePillar([1.0, 0.62, 0.38]);
  private readonly pillar = makePillar([1.0, 0.82, 0.62]);
  private readonly shadow: THREE.Mesh;
  private readonly light = new THREE.PointLight(0xff6a30, 0, 46, 1.3);
  private readonly dummy = new THREE.Object3D();
  private readonly q = new THREE.Quaternion();
  private readonly qa = new THREE.Quaternion();
  private readonly qb = new THREE.Quaternion();
  private readonly fx: Fx;
  private frame = 0;

  constructor(fx: Fx) {
    this.fx = fx;
    const parts = staveGeometry(this.radius);
    this.staves = new THREE.InstancedMesh(parts.body, this.material, PORE_STAVES);
    this.heads = new THREE.InstancedMesh(parts.head, this.headMaterial, PORE_STAVES);
    const tint = new THREE.Color();
    for (let k = 0; k < PORE_STAVES; k++) {
      tint.setHSL(0.02 + hash(k) * 0.03, 0.3, 0.17 + hash(k + 40) * 0.06);
      this.staves.setColorAt(k, tint);
      tint.setHSL(0.06 + hash(k + 7) * 0.03, 0.45, 0.4 + hash(k + 20) * 0.1);
      this.heads.setColorAt(k, tint);
    }
    this.staves.frustumCulled = this.heads.frustumCulled = false;
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: { uA: { value: 0 } },
        vertexShader: 'varying vec2 vLocal; void main() { vLocal = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform float uA; varying vec2 vLocal; void main() { float r = length(vLocal); gl_FragColor = vec4(0.0, 0.004, 0.01, uA * (1.0 - smoothstep(0.55, 1.0, r))); }',
        transparent: true, depthWrite: false,
      }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.06;
    this.shadow.renderOrder = 3.5;
    this.shadow.scale.setScalar(this.radius * 1.3);
    this.beam.mat.uniforms.uMode!.value = 2;
    this.pillar.mesh.visible = false;
    this.group.add(this.staves, this.heads, this.shadow, this.beam.mesh, this.pillar.mesh, this.light);
  }

  update(s: Spectacle, t: number, time: number, m: Milestones, soft: number): void {
    const R = this.radius, W = SPEC.pore.warn, linger = SPEC.pore.linger;
    const since = t - W;
    const fall = clamp01((t - FALL_AT) / (W - FALL_AT));
    const hoverY = t < FALL_AT ? HOVER + 0.35 * Math.sin(t * 3) : HOVER * (1 - fall ** 2.6);
    const yBase = since < 0 ? hoverY : -1.55 * (1 - Math.exp(-since * 24)) * (1 + 0.18 * Math.exp(-since * 6) * Math.cos(since * 26));
    const weld = Math.exp(-Math.max(0, t - WELD_AT) * 9) * (t >= WELD_AT ? 1 : 0);
    const strike = since >= 0 ? Math.exp(-since * 2.8) : 0;
    this.frame++;

    for (let k = 0; k < PORE_STAVES; k++) {
      const arc = Math.floor(k / (PORE_STAVES / PORE_ARCS)), i = k % (PORE_STAVES / PORE_ARCS);
      const phi = (k / PORE_STAVES) * Math.PI * 2;
      const fx0 = Math.cos(phi) * R, fz0 = Math.sin(phi) * R;
      const psi = (arc / PORE_ARCS) * Math.PI * 2 + 0.55;
      const sa = psi + (i - 3) * 0.1;
      const p = easeOut((t - arc * 0.28) / FLY);
      const sx = Math.cos(sa) * (R + 38), sz = Math.sin(sa) * (R + 38), sy = 34 + i * 0.8;
      const x = sx + (fx0 - sx) * p, z = sz + (fz0 - sz) * p;
      const y = sy + (yBase - sy) * p + Math.sin(Math.PI * p) * 3.2;
      const sink = since > linger - 0.8 ? clamp01((since - (linger - 0.8) - k * 0.018) / 0.4) : 0;
      this.dummy.position.set(x, y - sink * 2.5, z);
      this.qa.setFromAxisAngle(Y, -phi + (1 - p) * (arc + 1) * 0.9);
      this.qb.setFromAxisAngle(Z, (1 - p) * (hash(k) * 2 - 1) * 1.6);
      this.q.copy(this.qa).multiply(this.qb);
      this.qb.setFromAxisAngle(X, (1 - p) * (hash(k + 9) * 2 - 1) * 2.4);
      this.q.multiply(this.qb);
      this.dummy.quaternion.copy(this.q);
      this.dummy.scale.setScalar(Math.max(0.001, 1 - sink));
      this.dummy.updateMatrix();
      this.staves.setMatrixAt(k, this.dummy.matrix);
      this.heads.setMatrixAt(k, this.dummy.matrix);
      if (m.live && p > 0.03 && p < 0.97 && (this.frame + k) % 3 === 0) {
        this.fx.emit(s.x + x, Math.max(0.3, y + 1.5), s.z + z, 1, 1.6, 0.4, 0.38, [1.0, 0.5, 0.25], 0.2, 0);
      }
    }
    this.staves.instanceMatrix.needsUpdate = this.heads.instanceMatrix.needsUpdate = true;
    if (this.staves.instanceColor) this.staves.instanceColor.needsUpdate = true;
    if (this.heads.instanceColor) this.heads.instanceColor.needsUpdate = true;

    const fly = t < WELD_AT ? 1 - smooth(t / WELD_AT) : 0;
    const dim = since > linger - 0.8 ? 1 - clamp01((since - (linger - 0.8)) / 0.8) : 1;
    this.material.emissiveIntensity = (0.1 + 0.3 * fly + 0.5 * weld * soft + 0.5 * fall ** 2 + 1.0 * strike * soft) * dim;
    this.headMaterial.emissiveIntensity = (0.4 + 0.6 * fly + 1.4 * weld * soft + 1.2 * fall ** 2 + 1.8 * strike * soft) * dim;

    this.group.position.set(s.x, 0, s.z);
    this.light.position.set(0, Math.max(2.5, yBase + 3.2), 0);
    this.light.intensity = (30 * weld + 40 * fall ** 2 + 120 * strike) * soft;

    this.shadow.visible = since < 0.2;
    (this.shadow.material as THREE.ShaderMaterial).uniforms.uA!.value = 0.62 * smooth((t - FALL_AT + 0.6) / (W - FALL_AT + 0.6));

    const beamOn = t > WELD_AT - 0.2 && since < 0.05;
    this.beam.mesh.visible = beamOn;
    if (beamOn) {
      const h = Math.max(0.2, yBase + 0.5);
      this.beam.mesh.scale.set(R - 0.5, h, R - 0.5);
      this.beam.mat.uniforms.uI!.value = (0.10 + 0.75 * fall ** 1.5) * soft;
      this.beam.mat.uniforms.uTime!.value = time;
    }

    const pillarOn = since >= 0 && since < 1.8;
    this.pillar.mesh.visible = pillarOn;
    if (pillarOn) {
      this.pillar.mesh.scale.set(R - 0.9, 34, R - 0.9);
      this.pillar.mat.uniforms.uReveal!.value = clamp01(since / 0.1 + 0.02);
      this.pillar.mat.uniforms.uI!.value = 1.15 * Math.exp(-since * 2.6) * soft * smooth(since / 0.03);
      this.pillar.mat.uniforms.uTime!.value = time;
    }

    if (m.live && t >= FALL_AT && since < 0) this.fx.shake = Math.max(this.fx.shake, 0.04 + 0.34 * fall ** 2);
    if (crossed(m, WELD_AT)) {
      this.fx.flashLight(s.x, s.z, [1.0, 0.6, 0.3], 22 * soft, 0.5);
      this.fx.ring(s.x, s.z, R * 1.5, 0.7, [1.0, 0.55, 0.3]);
      this.fx.shake = Math.max(this.fx.shake, 0.3);
    }
    if (crossed(m, W)) {
      for (let k = 0; k < 28; k++) {
        const a = (k / 28) * Math.PI * 2;
        this.fx.emit(s.x + Math.cos(a) * R, 0.4, s.z + Math.sin(a) * R, Math.round(4 * (soft > 0.9 ? 1 : 0.5)), 8, 1.0, 0.55, [0.95, 0.62, 0.42], 1.6, 1);
      }
      this.fx.ring(s.x, s.z, R * 2.3, 1.0, [1.0, 0.5, 0.28]);
      this.fx.ring(s.x, s.z, R * 1.5, 0.55, [1.0, 0.85, 0.6]);
      this.fx.shake = Math.max(this.fx.shake, 1.1);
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
    for (let j = 0; j < 11; j++) {
      const f = (j - 5) / 5, pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 10; i++) {
        const sp = i / 10, u = 1 - sp;
        pts.push(new THREE.Vector3(side * half * u, POLE_Y + 1.05 * sp * (1 - 0.35 * Math.abs(f)), f * SPINDLE_WIDTH * (1 - u * u)));
      }
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.075, 5, false);
      tube.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(tube.attributes.position!.count).fill(hash(j * 3 + side)), 1));
      parts.push(tube);
    }
  }
  return mergeGeometries(parts)!;
}

/** One sister chromatid: two arms meeting at the centromere and trailing behind it along -x. */
function chromatidGeometry(): THREE.BufferGeometry {
  const arm = (sign: number): THREE.BufferGeometry => {
    const g = new THREE.CapsuleGeometry(0.2, 1.3, 4, 8);
    g.rotateZ(Math.PI / 2);
    g.translate(-0.75, 0, 0);
    g.rotateY(sign * 0.45);
    return g;
  };
  return mergeGeometries([arm(1), arm(-1)])!;
}

class SpindleView {
  readonly group = new THREE.Group();
  private readonly frame = new THREE.Group();
  private readonly half = SPEC.spindle.half;
  private readonly fibres: THREE.Mesh;
  private readonly fibreMat: THREE.ShaderMaterial;
  private readonly orbs: THREE.Mesh[] = [];
  private readonly halos: THREE.Sprite[] = [];
  private readonly spokes: THREE.LineSegments[] = [];
  private readonly strikes: Array<{ mesh: THREE.Mesh; mat: THREE.ShaderMaterial }> = [];
  private readonly beams: Array<{ mesh: THREE.Mesh; mat: THREE.ShaderMaterial }> = [];
  private readonly chromatids: [THREE.InstancedMesh, THREE.InstancedMesh];
  private readonly dummy = new THREE.Object3D();
  private readonly fx: Fx;
  private readonly glow: THREE.Texture;

  constructor(fx: Fx, glow: THREE.Texture) {
    this.fx = fx;
    this.glow = glow;
    const S = SPEC.spindle;
    this.fibreMat = additive(new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uGrow: { value: 0 }, uShrink: { value: 0 }, uFade: { value: 0 }, uLive: { value: 0 }, uColor: { value: new THREE.Color(0.35, 1.0, 0.85) } },
      vertexShader: 'attribute float aPhase; varying float vAlong; varying float vPhase; void main() { vAlong = uv.x; vPhase = aPhase; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform float uTime, uGrow, uShrink, uFade, uLive; uniform vec3 uColor;
        varying float vAlong; varying float vPhase;
        void main() {
          float g = clamp(uGrow * 1.4 - vPhase * 0.4, 0.0, 1.0);
          float vis = 1.0 - smoothstep(g - 0.02, g + 0.001, vAlong);
          float hd = (vAlong - g) * 14.0;
          float head = exp(-hd * hd) * step(g, 0.999) * 2.6;
          float cut = 1.0 - smoothstep(0.88 - 0.85 * uShrink, 0.92 - 0.85 * uShrink, vAlong);
          float flux = 0.55 + 0.45 * sin(vAlong * 16.0 + uTime * 5.0 + vPhase * 6.28);
          gl_FragColor = vec4(uColor * ((vis * (0.6 + 0.9 * uLive) * flux + head) * cut) * (1.0 - uFade), 1.0);
        }
      `,
    }));
    this.fibres = new THREE.Mesh(fibreGeometry(this.half), this.fibreMat);
    this.fibres.frustumCulled = false;
    this.fibres.renderOrder = 4;
    this.frame.add(this.fibres);

    const orbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 1.7, 1.5) });
    const spokeGeo = new THREE.BufferGeometry();
    const sp: number[] = [];
    for (let k = 0; k < 18; k++) {
      const a = hash(k) * Math.PI * 2, e = (hash(k + 30) - 0.35) * 1.1, len = 2.2 + hash(k + 60) * 2.4;
      sp.push(0, 0, 0, Math.cos(a) * Math.cos(e) * len, Math.sin(e) * len * 0.8, Math.sin(a) * Math.cos(e) * len);
    }
    spokeGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    for (const side of [1, -1]) {
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.6, 20, 14), orbMat);
      orb.position.set(side * this.half, POLE_Y, 0);
      const halo = glowSprite(glow, [0.3, 0.9, 0.72], 4.4);
      halo.position.copy(orb.position);
      const spoke = new THREE.LineSegments(spokeGeo, new THREE.LineBasicMaterial({ color: new THREE.Color(0.3, 0.9, 0.8), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
      spoke.position.copy(orb.position);
      const strike = makePillar([0.7, 1.0, 0.95]);
      strike.mesh.position.set(side * this.half, 0, 0);
      strike.mesh.scale.set(0.5, 40, 0.5);
      strike.mat.uniforms.uMode!.value = 1;
      this.orbs.push(orb); this.halos.push(halo); this.spokes.push(spoke); this.strikes.push(strike);
      this.frame.add(orb, halo, spoke, strike.mesh);
    }
    for (let k = 0; k < 2 * S.rays; k++) {
      const beam = makeBeam();
      this.beams.push(beam);
      this.group.add(beam.mesh);
    }
    const chromatid = new THREE.MeshStandardMaterial({ color: 0x7fb0ff, roughness: 0.45, metalness: 0.2, emissive: 0x3a7dff, emissiveIntensity: 1.5 });
    const geometry = chromatidGeometry();
    this.chromatids = [new THREE.InstancedMesh(geometry, chromatid, S.chromosomes), new THREE.InstancedMesh(geometry, chromatid, S.chromosomes)];
    for (const c of this.chromatids) { c.frustumCulled = false; this.frame.add(c); }
    this.group.add(this.frame);
  }

  update(s: Spectacle, t: number, time: number, m: Milestones, soft: number): void {
    const S = SPEC.spindle, H = this.half;
    const held = S.warn + S.hold, done = held + S.pull, total = done + S.fade;
    const ana = smooth((t - held) / S.pull), fade = smooth((t - done) / S.fade);
    const live = smooth((t - S.warn) / 0.2);
    const flash = t >= S.warn ? Math.exp(-(t - S.warn) * 6) : 0;
    this.frame.position.set(s.x, 0, s.z);
    this.frame.rotation.y = -s.a;
    const cos = Math.cos(s.a), sin = Math.sin(s.a);

    const u = this.fibreMat.uniforms;
    u.uTime!.value = time;
    u.uGrow!.value = easeOut((t - 0.45) / 1.25);
    u.uShrink!.value = ana;
    u.uFade!.value = fade;
    u.uLive!.value = live + flash * soft;

    const orbScale = pop((t - STRIKE_AT) / 0.5) * (1 - fade);
    for (let k = 0; k < 2; k++) {
      this.orbs[k]!.scale.setScalar(Math.max(0.001, orbScale * (1 + 0.1 * Math.sin(time * 7 + k))));
      this.halos[k]!.scale.setScalar(Math.max(0.001, 4.4 * orbScale * (1 + 0.5 * flash * soft)));
      this.spokes[k]!.scale.setScalar(Math.max(0.001, easeOut((t - 0.35) / 0.8) * (1 - fade)));
      this.spokes[k]!.rotation.y = time * 0.5 * (k === 0 ? 1 : -1);
      const strike = this.strikes[k]!;
      strike.mesh.visible = t < 0.85;
      strike.mat.uniforms.uTime!.value = time;
      strike.mat.uniforms.uReveal!.value = clamp01(t / 0.2 + 0.02);
      strike.mat.uniforms.uI!.value = 1.7 * (1 - smooth((t - 0.3) / 0.5)) * soft;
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
        const wide = 0.4 + 0.3 * live;
        beam.mesh.scale.set(S.rayLen * reach, wide, wide);
        beam.mat.uniforms.uTime!.value = time;
        beam.mat.uniforms.uPhase!.value = j * 2.1 + side;
        beam.mat.uniforms.uI!.value = (0.22 + 0.9 * live + 1.1 * flash * soft) * (1 - smooth((t - done) / 0.3));
      }
    }

    const [a, b] = this.chromatids;
    for (let k = 0; k < S.chromosomes; k++) {
      const start = DROP_AT + 0.1 * k, fall = clamp01((t - start) / 0.5);
      const alive = s.calive[k] === 1 && t >= start;
      const cdx = s.cx[k]! - s.x, cdz = s.cz[k]! - s.z;
      const homeX = cdx * cos + cdz * sin, homeZ = -cdx * sin + cdz * cos;
      const [wx, wz] = chromosomeAt(s, k);
      const ex = wx - s.x, ez = wz - s.z;
      const lx = ex * cos + ez * sin, lz = -ex * sin + ez * cos;
      const y = 0.9 + 15.1 * (1 - fall * fall) + (fall >= 1 ? 0.05 * Math.sin(time * 5 + k) : 0);
      const lead = k % 2 === 0 ? 0 : Math.PI;
      const scale = alive ? 1 - fade : 0.001;
      this.dummy.scale.setScalar(Math.max(0.001, scale));
      this.dummy.position.set(lx, y, lz);
      this.dummy.rotation.set((1 - fall) * 2.2 * (hash(k) - 0.5), lead, 0);
      this.dummy.updateMatrix();
      a.setMatrixAt(k, this.dummy.matrix);
      this.dummy.position.set(2 * homeX - lx, y, 2 * homeZ - lz);
      this.dummy.rotation.set((1 - fall) * 2.2 * (hash(k) - 0.5), lead + Math.PI, 0);
      this.dummy.updateMatrix();
      b.setMatrixAt(k, this.dummy.matrix);
      if (crossed(m, start + 0.5) && alive) this.fx.emit(wx, 0.7, wz, 10, 3.5, 0.45, 0.25, [0.5, 0.75, 1.0], 1.2, 1);
    }
    a.instanceMatrix.needsUpdate = true;
    b.instanceMatrix.needsUpdate = true;
    (a.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.4 + 1.2 * flash * soft;

    if (crossed(m, STRIKE_AT)) {
      for (const sd of [1, -1] as const) {
        const [px, pz] = spindlePole(s, sd);
        this.fx.emit(px, 0.8, pz, 64, 11, 1.0, 0.45, [0.5, 1.0, 0.9], 1.4, -1);
        this.fx.flashLight(px, pz, [0.5, 1.0, 0.9], 24 * soft, 0.5);
        this.fx.ring(px, pz, 8, 0.7, [0.4, 1.0, 0.85]);
      }
      this.fx.shake = Math.max(this.fx.shake, 0.75);
    }
    if (crossed(m, MEET_AT)) {
      this.fx.ring(s.x, s.z, 13, 0.8, [0.45, 1.0, 0.9]);
      this.fx.flashLight(s.x, s.z, [0.5, 1.0, 0.9], 18 * soft, 0.4);
      this.fx.shake = Math.max(this.fx.shake, 0.3);
    }
    if (crossed(m, S.warn)) {
      this.fx.ring(s.x, s.z, 16, 1.0, [0.6, 1.0, 0.95]);
      this.fx.flashLight(s.x, s.z, [0.6, 1.0, 0.95], 30 * soft, 0.7);
      for (const sd of [1, -1] as const) { const [px, pz] = spindlePole(s, sd); this.fx.emit(px, 1, pz, 40, 9, 0.9, 0.4, [0.55, 1.0, 0.95], 1.2, -1); }
      this.fx.shake = Math.max(this.fx.shake, 0.55);
    }
    this.group.visible = t < total;
  }

  setVisible(v: boolean): void { this.group.visible = v; }
}

/* ------------------------------------------------------------------------------------------------------------------ *
 * Pseudopod
 * ------------------------------------------------------------------------------------------------------------------ */

const BULGE = 5.6, BULGE_LEAD = 1.1;

/** How far the front of the visible pseudopod is from the membrane: a trembling bulge during the last of the warning, then the real thing. */
export function visualDepth(s: Spectacle): number {
  const P = SPEC.press;
  const bulge = s.t < P.warn + P.thrust ? BULGE * smooth((s.t - (P.warn - BULGE_LEAD)) / BULGE_LEAD) : 0;
  const tremble = s.t < P.warn ? 0.16 * Math.sin(s.t * 70) * bulge / BULGE : 0;
  return Math.max(fingerDepth(s), bulge) + tremble;
}

/** The pseudopod as the renderer draws it, for the floor and the membrane to follow. */
export function visualFinger(s: Spectacle): Capsule | null {
  if (s.kind !== SPECTACLE_KINDS.press) return null;
  const dx = Math.cos(s.a), dz = Math.sin(s.a), depth = visualDepth(s), r = SPEC.press.radius;
  return { ax: s.rx - dx * SPEC.press.outside, az: s.rz - dz * SPEC.press.outside, bx: s.rx + dx * (depth - r), bz: s.rz + dz * (depth - r), r };
}

class PressView {
  readonly group = new THREE.Group();
  private readonly finger: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;
  private readonly light = new THREE.PointLight(0xff7a3a, 0, 30, 1.3);
  private readonly fx: Fx;

  constructor(fx: Fx) {
    this.fx = fx;
    const r = SPEC.press.radius - 0.12, body = 200;
    const geometry = new THREE.CapsuleGeometry(r, body, 14, 28, 1);
    geometry.rotateZ(-Math.PI / 2);
    geometry.translate(-(body / 2 + r), 0, 0);
    geometry.scale(1, 0.9, 1);
    geometry.computeVertexNormals();
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uHeat: { value: 0 } },
      vertexShader: 'varying vec3 vN; varying vec3 vP; void main() { vP = position; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform float uTime, uHeat;
        varying vec3 vN; varying vec3 vP;
        float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0)), f.x), f.y);
        }
        void main() {
          float th = atan(vP.z, vP.y);
          float ax = vP.x;
          float warp = vnoise(vec2(ax * 0.25, th * 2.0)) * 1.6;
          float fib = pow(abs(sin(th * 11.0 + warp + ax * 0.05)), 14.0);
          float flow = 0.5 + 0.5 * sin(ax * 0.9 + uTime * 3.0 + warp * 3.0);
          vec2 gp = vec2(ax * 0.9, th * 3.2);
          float gr = step(0.72, h21(floor(gp))) * smoothstep(0.34, 0.08, length(fract(gp) - 0.5));
          float bump = vnoise(vec2(ax * 0.7, th * 5.0)) - 0.5;
          vec3 n = normalize(vN + vec3(0.0, bump * 0.35, bump * 0.2));
          float lam = 0.34 + 0.66 * clamp(dot(n, normalize(vec3(-0.5, 0.8, 0.3))), 0.0, 1.0);
          float fres = pow(clamp(1.0 - abs(dot(n, vec3(0.0, 0.8192, 0.5736))), 0.0, 1.0), 2.2);
          vec3 col = mix(vec3(0.2, 0.07, 0.09), vec3(0.62, 0.28, 0.22), lam) * lam;
          col += vec3(1.0, 0.72, 0.45) * fib * (0.25 + 0.55 * flow) * 0.8;
          col += vec3(1.0, 0.85, 0.35) * gr * (0.3 + 0.6 * uHeat);
          col += vec3(1.0, 0.4, 0.25) * fres * (0.35 + 0.6 * uHeat);
          float tip = smoothstep(-6.0, 0.0, ax);
          col += vec3(1.0, 0.45, 0.2) * tip * tip * uHeat * 0.9;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.finger = new THREE.Mesh(geometry, this.mat);
    this.finger.position.y = 1.1;
    this.finger.frustumCulled = false;
    this.group.add(this.finger, this.light);
  }

  update(s: Spectacle, t: number, time: number, m: Milestones, soft: number): void {
    const P = SPEC.press, r = P.radius;
    const dx = Math.cos(s.a), dz = Math.sin(s.a);
    const depth = visualDepth(s);
    const tipX = s.rx + dx * depth, tipZ = s.rz + dz * depth;
    this.group.position.set(tipX, 0, tipZ);
    this.group.rotation.y = -s.a;
    this.group.visible = depth > 0.4;
    const thrusting = t >= P.warn && t < P.warn + P.thrust;
    const heat = thrusting ? 1 : t >= P.warn + P.thrust && t < P.warn + P.thrust + 0.8 ? 1 - (t - P.warn - P.thrust) / 0.8 * 0.6 : 0.35;
    this.mat.uniforms.uTime!.value = time;
    this.mat.uniforms.uHeat!.value = heat * soft;
    this.light.position.set(-r, 2.4, 0);
    this.light.intensity = (thrusting ? 160 : 40 * heat) * soft;

    if (m.live && t >= P.warn - BULGE_LEAD && t < P.warn) this.fx.shake = Math.max(this.fx.shake, 0.12);
    if (m.live && thrusting) {
      for (const sd of [-1, 1]) this.fx.emit(tipX - dx * r + -dz * sd * r, 0.3, tipZ - dz * r + dx * sd * r, 2, 6, 0.6, 0.4, [0.85, 0.6, 0.45], 0.8, 1);
      this.fx.shake = Math.max(this.fx.shake, 0.22);
    }
    if (crossed(m, P.warn)) {
      this.fx.emit(s.rx, 0.6, s.rz, 70, 9, 1.0, 0.5, [0.95, 0.6, 0.4], 1.4, 1);
      this.fx.ring(s.rx, s.rz, 12, 0.8, [1.0, 0.55, 0.3]);
    }
    if (crossed(m, P.warn + P.thrust)) {
      this.fx.emit(tipX - dx * r, 0.7, tipZ - dz * r, 90, 11, 1.1, 0.5, [1.0, 0.65, 0.4], 1.4, 1);
      this.fx.ring(tipX, tipZ, 11, 0.9, [1.0, 0.55, 0.3]);
      this.fx.flashLight(tipX, tipZ, [1.0, 0.6, 0.3], 28 * soft, 0.6);
      this.fx.shake = Math.max(this.fx.shake, 1.0);
    }
  }

  setVisible(v: boolean): void { this.group.visible = v; }
}

/* ------------------------------------------------------------------------------------------------------------------ */

export class SpectacleView {
  readonly group = new THREE.Group();
  private readonly pore: PoreView;
  private readonly spindle: SpindleView;
  private readonly press: PressView;
  private readonly fx: Fx;
  /** Where the camera should lean, as an offset from the player: an entrance is framed instead of happening off the top of the screen. */
  readonly focus = { x: 0, z: 0 };
  private lastT = 0;
  private lastKind = -1;

  constructor(fx: Fx) {
    this.fx = fx;
    const glow = glowTexture();
    this.pore = new PoreView(fx);
    this.spindle = new SpindleView(fx, glow);
    this.press = new PressView(fx);
    this.group.add(this.pore.group, this.spindle.group, this.press.group);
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
  }

  /** Shown for a moment before the first frame so that every program is compiled before an event needs it. */
  showAll(v: boolean): void {
    this.pore.setVisible(v); this.spindle.setVisible(v); this.press.setVisible(v);
  }

  update(w: World, alpha: number, time: number): void {
    const s = w.spec, kind = s.kind;
    if (kind < 0) {
      this.lastKind = -1;
      this.showAll(false);
      this.focus.x = this.focus.z = 0;
      return;
    }
    const fresh = kind !== this.lastKind || s.t < this.lastT;
    const m: Milestones = { prev: fresh ? -1 : this.lastT, now: s.t, live: fresh || s.t !== this.lastT };
    const t = Math.max(0, s.t - (1 - alpha) * DT);
    const soft = this.fx.reduceFlash ? 0.55 : 1;
    this.pore.setVisible(kind === SPECTACLE_KINDS.pore);
    this.spindle.setVisible(kind === SPECTACLE_KINDS.spindle);
    this.press.setVisible(kind === SPECTACLE_KINDS.press);
    if (kind === SPECTACLE_KINDS.pore) this.pore.update(s, t, time, m, soft);
    else if (kind === SPECTACLE_KINDS.spindle) this.spindle.update(s, t, time, m, soft);
    else this.press.update(s, t, time, m, soft);
    this.lean(w, t, kind, soft);
    this.lastKind = kind;
    this.lastT = s.t;
  }
}
