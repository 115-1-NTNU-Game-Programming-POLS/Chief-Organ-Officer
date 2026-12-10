import * as THREE from 'three';
import { CHARACTER_DEFS, CHARACTER_IDS, type CharacterId } from '../sim/index.ts';
import { createAvatar } from './avatar.ts';

/** Show the playable model and a short motion loop at a scale where its parts are easy to read. */
export class CharacterPreview {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
  private readonly specimen = new THREE.Group();
  private readonly avatars = new Map(CHARACTER_IDS.map((id) => [id, createAvatar(id)]));
  private readonly track = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.14, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0x548889, emissive: 0x254c51, emissiveIntensity: 0.34, roughness: 0.48 }),
    78,
  );
  private readonly chain = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.097, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0x6fadf8, emissive: 0x375398, emissiveIntensity: 0.44, roughness: 0.45 }),
    20,
  );
  private readonly matrix = new THREE.Matrix4();
  private readonly rim = new THREE.DirectionalLight(0xb0e5fa, 2.2);
  private shown: CharacterId | undefined;
  private lastFrame = -Infinity;
  private start = 0;
  private width = 0;
  private height = 0;
  private still = false;
  private needsRedraw = false;
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    canvas.addEventListener('webglcontextrestored', () => { this.needsRedraw = true; });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.4));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.camera.position.set(5.7, 3.6, 4.6);
    this.camera.lookAt(0, 0.88, 0);
    this.specimen.add(this.track, this.chain);
    this.track.frustumCulled = this.chain.frustumCulled = false;
    for (const avatar of this.avatars.values()) {
      avatar.group.rotation.y = Math.PI;
      for (const glow of avatar.glow) glow.mat.emissiveIntensity = glow.base * 0.58;
      this.specimen.add(avatar.group);
    }
    const key = new THREE.DirectionalLight(0xf1e5d9, 2);
    key.position.set(4, 5, 2);
    this.rim.position.set(-3, 2, -3.5);
    this.scene.add(this.specimen, key, this.rim, new THREE.HemisphereLight(0x9abdd3, 0x494155, 1.2));
  }

  draw(id: CharacterId, seconds: number, reduced: boolean): void {
    const width = this.canvas.clientWidth, height = this.canvas.clientHeight;
    const selected = id !== this.shown;
    const resized = width !== this.width || height !== this.height;
    if (width === 0 || height === 0) return;
    if (!this.needsRedraw && !selected && !resized && reduced === this.still && (reduced || seconds - this.lastFrame < 1 / 30)) return;
    const avatar = this.avatars.get(id)!;
    if (selected) {
      for (const [option, model] of this.avatars) model.group.visible = option === id;
      this.shown = id;
      this.start = seconds;
      this.rim.color.setHex(avatar.light);
    }
    if (resized) {
      this.width = width;
      this.height = height;
      this.renderer.setSize(width, height, false);
      const half = Math.max(2.05, 2.52 * height / width);
      this.camera.left = -half * width / height;
      this.camera.right = -this.camera.left;
      this.camera.top = half;
      this.camera.bottom = -half;
      this.camera.updateProjectionMatrix();
    }
    this.still = reduced;
    this.lastFrame = seconds;
    const time = reduced ? 0.4 : seconds - this.start + 0.4;
    const sense = CHARACTER_DEFS[id].track;
    avatar.group.rotation.y = sense < 0 ? Math.PI : 0;
    avatar.pose(avatar.cadence * time * 1.45, reduced ? 0.32 : 0.87, time);
    this.specimen.rotation.y = 0.20 + (reduced ? 0 : Math.sin(time * 0.52) * 0.20);
    this.track.visible = sense !== 0;
    this.chain.visible = sense === 0;
    if (sense === 0) this.drawChain(id, time);
    else this.drawTrack(sense, time);
    this.renderer.render(this.scene, this.camera);
    this.needsRedraw = false;
  }

  private drawTrack(sense: number, time: number): void {
    const rows = 3, dimers = 26, spacing = 0.22;
    for (let row = 0; row < rows; row++) {
      for (let i = 0; i < dimers; i++) {
        const z = THREE.MathUtils.euclideanModulo(i * spacing - time * sense * 1.1, dimers * spacing) - dimers * spacing * 0.5;
        const fade = THREE.MathUtils.clamp(3.1 - Math.abs(z), 0.025, 1);
        this.matrix.makeScale(fade, 0.69 * fade, fade);
        this.matrix.setPosition((row - 1) * 0.21, -0.1 + (row === 1 ? 0.015 : -0.07), z + row * 0.065);
        this.track.setMatrixAt(row * dimers + i, this.matrix);
      }
    }
    this.track.instanceMatrix.needsUpdate = true;
  }

  private drawChain(id: CharacterId, time: number): void {
    const dna = id === 'dnap';
    const strands = dna ? 2 : 1;
    this.chain.count = strands * 10;
    this.chain.material.color.setHex(dna ? 0x88b1f1 : 0xe8925e);
    for (let strand = 0; strand < strands; strand++) {
      for (let i = 0; i < 10; i++) {
        const length = (i + (time * 2.8) % 1) / 10;
        const helix = length * 15 + strand * Math.PI;
        const fade = THREE.MathUtils.clamp((1 - length) * 5, 0.03, 1) * (dna ? 1 : 0.7);
        this.matrix.makeScale(fade, fade, fade);
        this.matrix.setPosition(Math.sin(helix) * 0.16 + length * 0.55, 0.47 + Math.cos(helix) * 0.14, -0.63 - length * 1.9);
        this.chain.setMatrixAt(strand * 10 + i, this.matrix);
      }
    }
    this.chain.instanceMatrix.needsUpdate = true;
  }
}
