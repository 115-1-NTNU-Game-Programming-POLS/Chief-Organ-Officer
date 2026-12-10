import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { activeFights, BLAST_WARNING, BOSS_LASER_LIFE, BOSS_LASER_WARNING, MAX_BLASTS, type BossLaser, type World } from '../sim/index.ts';

export class BossView {
  readonly group = new THREE.Group();
  private readonly rods: THREE.InstancedMesh;
  private readonly tips: THREE.InstancedMesh;
  private readonly trails: THREE.InstancedMesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  private readonly warning: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly beam: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
  /** One warning and beam per boss that can fire at once: the scheduled one and up to three summoned. */
  private readonly lasers: Array<{ warning: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; beam: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial> }> = [];
  private readonly dummy = new THREE.Object3D();
  private readonly vertical = new THREE.Vector3(0, 1, 0);
  private readonly tangent = new THREE.Vector3();

  constructor() {
    const body = new THREE.CylinderGeometry(0.17, 0.31, 1.66, 7);
    this.rods = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ color: 0x7b4a49, emissive: 0x9d251a, emissiveIntensity: 0.21, roughness: 0.37, metalness: 0.18 }), MAX_BLASTS);
    const bands = mergeGeometries([
      new THREE.CylinderGeometry(0.304, 0.324, 0.15, 7).translate(0, -0.63, 0),
      new THREE.CylinderGeometry(0.224, 0.244, 0.09, 7).translate(0, 0.24, 0),
      new THREE.CylinderGeometry(0.26, 0.065, 0.36, 7).translate(0, -0.96, 0),
    ])!;
    this.tips = new THREE.InstancedMesh(bands, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.23, 0.63, 0.29) }), MAX_BLASTS);
    this.trails = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.015, 0.19, 1, 7, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xff5935, opacity: 0.36, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), MAX_BLASTS);
    this.rods.frustumCulled = this.tips.frustumCulled = this.trails.frustumCulled = false;

    const pad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.warning = new THREE.Mesh(pad, new THREE.ShaderMaterial({
      uniforms: { uProgress: { value: 0 }, uRatio: { value: 1 } },
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
      fragmentShader: /* glsl */ `
        uniform float uProgress, uRatio;
        varying vec2 vUv;
        void main() {
          vec2 p = vec2((vUv.x - 0.5) * uRatio, (vUv.y - 0.5) * 2.4);
          float b = uRatio * 0.5 - 1.2;
          float d = length(p - vec2(clamp(p.x, -b, b), 0.0)) - 1.0;
          float aa = max(0.006, fwidth(d));
          float ink = 1.0 - smoothstep(0.086, 0.086 + aa, abs(d));
          float rail = 1.0 - smoothstep(0.022, 0.022 + aa, abs(d));
          float arrows = 1.0 - smoothstep(0.025, 0.092, abs(fract((p.x + abs(p.y) * 0.66) * 0.37 - uProgress * 1.4) - 0.53));
          float alpha = max((1.0 - smoothstep(-aa, aa, d)) * (0.14 + 0.33 * arrows + 0.17 * uProgress), max(rail * 0.98, ink * 0.94));
          vec3 col = mix(vec3(0.55, 0.12, 0.19), vec3(0.012, 0.007, 0.02), ink);
          gl_FragColor = vec4(mix(col, vec3(1.0, 0.60, 0.52), rail), alpha);
        }
      `,
      transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
    }));
    this.warning.renderOrder = 7.5;
    const shaft = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true).rotateZ(-Math.PI / 2);
    this.beam = new THREE.Mesh(shaft, new THREE.ShaderMaterial({
      uniforms: { uAge: { value: 0 }, uSoft: { value: 1 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying float vFace;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vFace = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uAge, uSoft; varying vec2 vUv; varying float vFace;
        void main() {
          float core = pow(vFace, 6.0);
          float strands = pow(0.5 + 0.5 * cos(vUv.x * 44.0 + vUv.y * 69.0 - uAge * 24.0), 6.0);
          vec3 color = mix(vec3(0.94, 0.09, 0.23), vec3(1.5, 0.8, 0.56), core);
          float fade = (1.0 - smoothstep(0.27, 1.0, uAge)) * (1.0 - smoothstep(0.965, 1.0, vUv.y));
          gl_FragColor = vec4(color * (0.18 + core * 0.85 + strands * 0.25), fade * uSoft);
        }
      `,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.beam.renderOrder = 7;
    this.group.add(this.rods, this.tips, this.trails, this.warning, this.beam);
    this.lasers.push({ warning: this.warning, beam: this.beam });
    for (let k = 0; k < 3; k++) {
      const warning = this.warning.clone();
      warning.material = this.warning.material.clone();
      const beam = this.beam.clone();
      beam.material = this.beam.material.clone();
      this.group.add(warning, beam);
      this.lasers.push({ warning, beam });
    }
  }

  update(w: World, reduceFlash: boolean): void {
    const b = w.blasts, d = this.dummy;
    this.rods.count = this.tips.count = this.trails.count = b.n;
    this.trails.material.opacity = reduceFlash ? 0.17 : 0.39;
    for (let i = 0; i < b.n; i++) {
      const p = THREE.MathUtils.clamp(1 - b.time[i]! / BLAST_WARNING, 0, 1);
      const progress = Math.min(1, p / 0.55), dx = b.x[i]! - b.fromX[i]!, dz = b.z[i]! - b.fromZ[i]!;
      const roof = 10.7 + i % 4 * 1.3;
      const dy = (p - 0.55) / 0.45;
      const height = p < 0.55 ? 1.65 + (roof - 1.65) * (1 - (1 - progress) ** 2) : 0.89 + (roof - 0.89) * (1 - dy ** 2.25);
      const travel = progress * (2 - progress);
      d.position.set(b.fromX[i]! + dx * travel, height, b.fromZ[i]! + dz * travel);
      const arc = p < 0.55 ? (1 - progress) * 2 / 0.55 : 0;
      this.tangent.set(dx * arc, p < 0.55 ? (roof - 1.65) * arc + 0.001 : -2.25 * (roof - 0.89) * dy ** 1.25 / 0.45 - 0.001, dz * arc).normalize();
      d.quaternion.setFromUnitVectors(this.vertical, this.tangent.negate());
      d.scale.setScalar(0.86 + b.r[i]! * 0.10);
      d.updateMatrix();
      this.rods.setMatrixAt(i, d.matrix);
      this.tips.setMatrixAt(i, d.matrix);
      const trace = 0.25 + Math.min(3.1, p < 0.55 ? arc * 1.2 : dy * 3.4);
      d.position.addScaledVector(this.tangent, 0.73 + trace * 0.5);
      d.scale.set(0.9, trace, 0.9);
      d.updateMatrix();
      this.trails.setMatrixAt(i, d.matrix);
    }
    if (b.n) this.rods.instanceMatrix.needsUpdate = this.tips.instanceMatrix.needsUpdate = this.trails.instanceMatrix.needsUpdate = true;

    const fights = activeFights(w);
    for (let k = 0; k < this.lasers.length; k++) this.aim(this.lasers[k]!, fights[k]?.laser ?? null, reduceFlash);
  }

  private aim(pair: BossView['lasers'][number], laser: BossLaser | null, reduceFlash: boolean): void {
    const { warning, beam } = pair;
    warning.visible = laser !== null;
    beam.visible = laser !== null && laser.time <= 0;
    if (!laser) return;
    const { x, z, dx, dz, length, radius } = laser;
    const rotation = -Math.atan2(dz, dx), cx = x + dx * length * 0.5, cz = z + dz * length * 0.5;
    warning.position.set(cx, 0.09, cz);
    warning.rotation.y = rotation;
    warning.scale.set(length + radius * 2.4, 1, radius * 2.4);
    warning.material.uniforms.uRatio!.value = length / radius + 2.4;
    warning.material.uniforms.uProgress!.value = THREE.MathUtils.clamp(1 - laser.time / BOSS_LASER_WARNING, 0, 1);
    beam.position.set(cx, 0.84, cz);
    beam.rotation.y = rotation;
    beam.scale.set(length, radius * 0.64, radius * 0.97);
    beam.material.uniforms.uAge!.value = -laser.time / BOSS_LASER_LIFE;
    beam.material.uniforms.uSoft!.value = reduceFlash ? 0.48 : 1;
  }
}
