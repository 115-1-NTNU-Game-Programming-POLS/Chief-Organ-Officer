import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import {
  activeFights, ADVANCE_DEF, BOSS_LASER_WARNING, SYNERGY_IDS, CELL_RADIUS, CHARACTER_DEFS, chromosomeAt, pressPath, SPEC, SPECTACLE_KINDS, CHARACTER_IDS, DT, EnemyType, HELPER_RADIUS, isBossType, PRION, hasMod, LANDMARK_LIFE, LANDMARK_MAX, LANDMARK_RADIUS, LANES, protonpump, REST_STAND, stepsOf, type CharacterId, type SimEvent, type World,
} from '../sim/index.ts';
import { barrelAngle, isOrbit, orbitBaseHit, orbitHit, orbitRings, orbitSpin } from '../sim/orbit.ts';
import { createMitochondrion, STATION_MODELS } from './organelle.ts';
import { createAvatar, type Avatar } from './avatar.ts';
import { createContactShadow, Membrane } from './cellscape.ts';
import { DualBloomPass } from './dualbloom.ts';
import { Fx, LANDMARK_COLORS, SYNERGY_LOOK, skinColor, type Rgb } from './fx.ts';
import { createHazardLayer } from './hazard.ts';
import { createInstancedLayer, type InstancedLayer } from './instanced.ts';
import { createSpectacleGround } from './spectacle-ground.ts';
import { SpectacleView, visualFingers } from './spectacle-view.ts';
import { TerrainView } from './terrain-view.ts';
import { BossView } from './boss-view.ts';
import { createChromosomeLabels } from './chromosome-labels.ts';
import {
  createCellMaterial, createEnemyMaterial, createGroundFxMaterial, createSpriteMaterial,
} from './shaders.ts';

const VIEW_HEIGHT = 19;
const PITCH = (55 * Math.PI) / 180;
const CAM_DIST = 60;
const SIN_PITCH = Math.sin(PITCH);
const SPRITE_CAP = 3600;
const GROUNDFX_CAP = 96;
const BLOOM_STRENGTH = 0.34;
const CYTOPLASM_PARTICLES = 70;
const CYTOPLASM_DYES = [[0.09, 0.27, 0.29], [0.27, 0.13, 0.21]] as const;
const hash01 = (n: number): number => { const s = Math.sin(n * 12.9898) * 43758.5453; return s - Math.floor(s); };
const ORBIT_TINT = { proteasome: [1.0, 0.78, 0.4], peroxisome: [0.4, 0.95, 1.0], clathrin: [0.7, 1.0, 0.45] } as const;
const ENEMY_SIZE = [2.0, 1.7, 1.9, 2.5, 3.0, 7.0, 2.1, 2.7, 2.4, 2.7, 3.0, 2.7, 6.2, 6.4] as const;
const LANE_COLOR = [1.0, 0.38, 0.8] as const;
const LASH_COLOR = [0.72, 1.0, 0.36] as const;
const MISFOLD_COLOR = [0.78, 0.4, 1.0] as const;

function noiseNormalMap(size: number): THREE.DataTexture {
  const hash = (x: number, y: number, seed: number): number => {
    let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const height = new Float32Array(size * size);
  for (let oct = 0; oct < 4; oct++) {
    const period = 8 << oct;
    const amp = 1 / (1 << oct);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * period, fy = (y / size) * period;
        const x0 = Math.floor(fx), y0 = Math.floor(fy);
        const tx = fx - x0, ty = fy - y0;
        const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
        const a = hash(x0 % period, y0 % period, oct), b = hash((x0 + 1) % period, y0 % period, oct);
        const c = hash(x0 % period, (y0 + 1) % period, oct), d = hash((x0 + 1) % period, (y0 + 1) % period, oct);
        height[y * size + x] = height[y * size + x]! + amp * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy);
      }
    }
  }
  const data = new Uint8Array(size * size * 4);
  const at = (x: number, y: number): number => height[((y + size) % size) * size + ((x + size) % size)]!;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 5;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 5;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const o = (y * size + x) * 4;
      data[o] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      data[o + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      data[o + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      // The cell shader samples the same height field for animated caustics.
      data[o + 3] = Math.round(height[y * size + x]! * (255 / 1.875));
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export class GameRenderer {
  readonly fx: Fx;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloom: DualBloomPass;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.OrthographicCamera;
  private readonly enemyLayer: InstancedLayer;
  private readonly spriteLayer: InstancedLayer;
  private readonly groundFxLayer: InstancedLayer;
  private readonly hazards = createHazardLayer();
  private readonly bossAttacks = new BossView();
  private readonly chromosomeLabels = createChromosomeLabels();
  private readonly enemyMat = createEnemyMaterial();
  private readonly spriteMat = createSpriteMaterial();
  private readonly groundFxMat = createGroundFxMaterial();
  private readonly cellMat = createCellMaterial(CELL_RADIUS, LANES);
  private readonly membrane = new Membrane(CELL_RADIUS);
  private readonly spectacle: SpectacleView;
  private readonly terrain: TerrainView;
  private readonly spectacleGround = createSpectacleGround();
  private readonly restSite = createMitochondrion();
  private readonly restShadow = createContactShadow();
  private readonly playerShadow = createContactShadow();
  private readonly stationSlots = Array.from({ length: LANDMARK_MAX }, () => {
    const models = STATION_MODELS.map((make) => make());
    return { models, shadow: createContactShadow() };
  });
  private boost = 0;
  private readonly player = new THREE.Group();
  private readonly playerLight: THREE.PointLight;
  private readonly avatars = {} as Record<CharacterId, Avatar>;
  private shown: CharacterId = 'kinesin';
  private phase = 0;
  private stride = 0;
  private lastX = NaN;
  private lastZ = NaN;
  private readonly cam = new THREE.Vector3();
  private bossUid = -1;
  private readonly bossOrder: number[] = [];
  private bossPhase = -1;
  private bossPhaseTime = 2;
  private scale = 1;
  private facing = 0;
  private width = 1;
  private height = 1;

  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.scene.background = new THREE.Color(0x02070b);

    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new DualBloomPass(2, 2, 4, 1.05, BLOOM_STRENGTH);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.scene.add(new THREE.HemisphereLight(0x8eb5da, 0x241828, 1.05));
    const sun = new THREE.DirectionalLight(0xc0e7ee, 1.55);
    sun.position.set(-18, 30, 12);
    this.scene.add(sun);

    const normal = noiseNormalMap(256);
    normal.repeat.set(43, 43);
    this.cellMat.uniforms.uNoise!.value = normal;
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(330, 330),
      new THREE.MeshStandardMaterial({
        color: 0x162d3a, roughness: 0.56, normalMap: normal, normalScale: new THREE.Vector2(0.6, 0.6),
      }),
    );
    ground.rotation.x = -Math.PI / 2;
    this.scene.add(ground);

    const cell = new THREE.Mesh(new THREE.PlaneGeometry(330, 330), this.cellMat);
    cell.rotation.x = -Math.PI / 2;
    cell.position.y = 0.03;
    cell.renderOrder = 2.5;
    this.scene.add(cell);

    this.scene.add(this.membrane.group);
    this.restSite.group.visible = false;
    this.scene.add(this.restSite.group, this.restShadow, this.playerShadow);
    this.playerShadow.scale.set(1.25, 0.84, 1);
    this.restShadow.scale.set(2.2, 1.55, 1);
    for (const { models, shadow } of this.stationSlots) {
      shadow.scale.set(2.2, 1.7, 1);
      this.scene.add(shadow, ...models.map((model) => model.group));
    }

    this.groundFxLayer = createInstancedLayer(GROUNDFX_CAP, { iPos: 4, iA: 4, iColor: 4 }, this.groundFxMat);
    this.groundFxLayer.mesh.renderOrder = 3;
    this.scene.add(this.groundFxLayer.mesh);

    this.enemyLayer = createInstancedLayer(400, { iPos: 4, iState: 4 }, this.enemyMat);
    this.enemyLayer.mesh.renderOrder = 5;
    this.scene.add(this.enemyLayer.mesh);

    this.spriteLayer = createInstancedLayer(SPRITE_CAP, { iPos: 4, iColor: 4 }, this.spriteMat);
    this.spriteLayer.mesh.renderOrder = 6;
    this.scene.add(this.spriteLayer.mesh, this.hazards.mesh, this.bossAttacks.group, this.chromosomeLabels.mesh);

    for (const id of CHARACTER_IDS) {
      const a = createAvatar(id);
      a.group.visible = id === this.shown;
      this.avatars[id] = a;
      this.player.add(a.group);
    }
    this.scene.add(this.player);

    this.playerLight = new THREE.PointLight(this.avatars[this.shown].light, 16, 13, 1.6);
    this.playerLight.position.set(0, 2.2, 0);
    this.scene.add(this.playerLight);

    this.fx = new Fx(this.scene);
    this.spectacle = new SpectacleView(this.fx);
    this.terrain = new TerrainView(this.fx);
    this.scene.add(this.spectacleGround.mesh, this.spectacle.group, this.terrain.group);
    this.resize();
    this.renderer.compile(this.scene, this.camera);
    this.spectacle.showAll(false);
  }

  setScale(s: number): void {
    this.scale = s;
    this.resize();
  }

  getScale(): number {
    return this.scale;
  }

  setReduceFlash(v: boolean): void {
    this.fx.reduceFlash = v;
    this.bloom.setStrength(v ? 0.15 : BLOOM_STRENGTH);
    this.enemyMat.uniforms.uFlash!.value = v ? 0.24 : 0.72;
  }

  resize(): void {
    const w = Math.max(1, this.canvas.clientWidth), h = Math.max(1, this.canvas.clientHeight);
    this.width = w; this.height = h;
    const pr = Math.min(window.devicePixelRatio || 1, 1.5) * this.scale;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    const a = w / h;
    this.camera.left = (-VIEW_HEIGHT * a) / 2;
    this.camera.right = (VIEW_HEIGHT * a) / 2;
    this.camera.top = VIEW_HEIGHT / 2;
    this.camera.bottom = -VIEW_HEIGHT / 2;
    this.camera.updateProjectionMatrix();
  }

  handleEvents(events: readonly SimEvent[]): void {
    this.fx.handle(events);
    this.terrain.handle(events);
    for (const e of events) {
      if (e.t !== 'land') continue;
      const c = this.zoneTint(e.kind);
      this.fx.emit(e.x, 0.3, e.z, this.fx.reduceFlash ? 7 : 16, 4.5, 0.42, 0.24, c, 0.9, 1.5);
      this.fx.ring(e.x, e.z, e.radius * 1.15, 0.32, c);
    }
  }

  /** Colours of the zones the walker throws, kept from the last frame so that a landing can be coloured before the next one. */
  private readonly tints = { net: [0.35, 0.8, 1.0] as Rgb, leash: [0.95, 0.85, 0.35] as Rgb };

  private zoneTint(kind: number): Rgb {
    if (kind === 4) return this.tints.leash;
    if (kind === 1) return [1.0, 0.28, 0.4];
    if (kind === 5) return [0.85, 1.0, 0.25];
    return this.tints.net;
  }

  render(w: World, alpha: number, dt: number, time: number): void {
    const p = w.player;
    const ix = p.px + (p.x - p.px) * alpha, iz = p.pz + (p.z - p.pz) * alpha;
    this.fx.playerX = ix; this.fx.playerZ = iz;
    this.fx.update(dt);
    this.spectacle.update(w, alpha);

    const follow = 1 - Math.exp(-dt * 9);
    if (this.cam.lengthSq() === 0) this.cam.set(ix, 0, iz);
    this.cam.x += (ix + this.spectacle.focus.x - this.cam.x) * follow;
    this.cam.z += (iz + this.spectacle.focus.z - this.cam.z) * follow;
    const shake = this.fx.reduceFlash ? 0 : this.fx.shake;
    const sx = (Math.random() - 0.5) * shake + this.spectacle.recoil.x;
    const sz = (Math.random() - 0.5) * shake + this.spectacle.recoil.z;
    if (this.camera.zoom !== this.spectacle.zoom) {
      this.camera.zoom = this.spectacle.zoom;
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.set(this.cam.x + sx, Math.sin(PITCH) * CAM_DIST, this.cam.z + Math.cos(PITCH) * CAM_DIST + sz);
    this.camera.lookAt(this.cam.x + sx, 0, this.cam.z + sz);

    const moving = Math.hypot(p.x - p.px, p.z - p.pz) > 1e-4;
    if (moving) {
      const target = Math.atan2(p.dirX, p.dirZ);
      let d = target - this.facing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.facing += d * Math.min(1, dt * 14);
    }
    if (w.character !== this.shown) {
      this.avatars[this.shown].group.visible = false;
      this.shown = w.character;
      this.avatars[this.shown].group.visible = true;
      this.playerLight.color.setHex(this.avatars[this.shown].light);
    }
    const avatar = this.avatars[this.shown];
    if (Number.isNaN(this.lastX)) { this.lastX = ix; this.lastZ = iz; }
    this.phase += Math.hypot(ix - this.lastX, iz - this.lastZ) * avatar.cadence;
    this.lastX = ix; this.lastZ = iz;
    this.stride += ((moving ? 1 : 0) - this.stride) * Math.min(1, dt * 10);
    avatar.pose(this.phase, this.stride, time);
    const tint = skinColor(w.branch === '' ? 0 : ADVANCE_DEF[w.branch].skin, [1, 1, 1]);
    avatar.setRank(w.rank, tint[0], tint[1], tint[2]);
    this.player.position.set(ix, 0, iz);
    this.playerShadow.position.set(ix, 0.044, iz);
    this.player.rotation.y = this.facing;
    this.playerLight.position.set(ix, 2.4, iz);
    const hitAccent = p.invuln > 0 && !this.fx.reduceFlash ? 1 + Math.min(0.28, p.invuln * 0.56) : 1;
    for (const g of avatar.glow) g.mat.emissiveIntensity = 0.64 * g.base * hitAccent * (1 + 0.25 * this.boost);
    this.playerLight.intensity = 8 + 6 * this.boost;
    this.updateOrganelles(w, time);

    this.boost += ((p.track ? 1 : 0) - this.boost) * Math.min(1, dt * 12);
    this.cellMat.uniforms.uTime!.value = time;
    (this.cellMat.uniforms.uPlayer!.value as THREE.Vector2).set(ix, iz);
    this.cellMat.uniforms.uBoost!.value = this.boost;
    const track = CHARACTER_DEFS[w.character].track;
    this.cellMat.uniforms.uSense!.value = track === 0 ? 1 : track;
    this.cellMat.uniforms.uLanes!.value = track === 0 ? 0 : 1;
    const reflection = this.cellMat.uniforms.uReflection!.value as THREE.Vector4;
    const light = this.fx.transients.find((t) => t.reflect);
    if (light) {
      const progress = light.t / light.dur;
      reflection.set(light.x, light.z, light.radius * progress, (1 - progress) * (this.fx.reduceFlash ? 0.38 : 1));
      (this.cellMat.uniforms.uReflectionColor!.value as THREE.Color).setRGB(...light.color);
    } else reflection.w = 0;
    this.spectacleGround.update(w.spec, this.fx.reduceFlash);
    this.updateFingers(w);
    this.enemyMat.uniforms.uTime!.value = time;
    this.groundFxMat.uniforms.uTime!.value = time;
    this.updateBoss(w, dt);

    this.fillEnemies(w, alpha);
    this.fillSprites(w, ix, iz, time, alpha);
    this.fillGroundFx(w, ix, iz);
    this.hazards.update(w, this.fx.reduceFlash);
    this.bossAttacks.update(w, this.fx.reduceFlash);
    this.chromosomeLabels.update(w, alpha, ENEMY_SIZE);
    this.terrain.update(w, ix, iz, dt);

    this.composer.render();
  }

  private updateFingers(w: World): void {
    const fingers = visualFingers(w.spec), u = this.cellMat.uniforms;
    const poses = u.uFingerPoses!.value as THREE.Vector4[], shapes = u.uFingerShapes!.value as THREE.Vector4[];
    for (const [i, { arm, depth }] of fingers.entries()) {
      poses[i]!.set(arm.rx, arm.rz, Math.cos(arm.a), Math.sin(arm.a));
      shapes[i]!.set(arm.len - arm.radius, depth - arm.radius, arm.radius, arm.bend);
    }
    u.uFingerCount!.value = fingers.length;
    this.membrane.update(fingers.map(({ arm, depth }) => pressPath(arm, depth)));
  }

  private updateOrganelles(w: World, time: number): void {
    const rest = w.rest;
    this.restSite.group.position.set(rest.x, 0, rest.z);
    this.restSite.update(rest.active ? Math.min(1, rest.life / 2) : 0, Math.min(1, rest.progress / REST_STAND), time);
    this.restShadow.position.set(rest.x, 0.044, rest.z);
    this.restShadow.visible = rest.active;
    for (const [i, { models, shadow }] of this.stationSlots.entries()) {
      const station = w.landmarks[i];
      shadow.visible = station !== undefined;
      for (const [kind, model] of models.entries()) model.group.visible = station?.kind === kind;
      if (!station) continue;
      const model = models[station.kind]!;
      const fade = Math.min(1, (LANDMARK_LIFE - station.life) / 1.5, station.life / 3);
      model.group.position.set(station.x, 0, station.z);
      model.group.rotation.y = hash01(station.x * 0.5 + station.z) * Math.PI * 2;
      model.group.scale.setScalar(Math.max(0.015, fade));
      model.pose(time);
      shadow.position.set(station.x, 0.044, station.z);
      shadow.scale.set(fade * 2.2, fade * 1.7, 1);
    }
  }

  private updateBoss(w: World, dt: number): void {
    // The shared uniform drives the giant virus's capsid only; the later bosses animate from their own state.
    const boss = activeFights(w).find((f) => f.kind === 'virus');
    if (!boss) { this.bossPhase = -1; return; }
    if (boss.uid !== this.bossUid || boss.phase !== this.bossPhase) {
      this.bossUid = boss.uid;
      this.bossPhase = boss.phase;
      this.bossPhaseTime = 0;
    }
    this.bossPhaseTime += dt;
    const motion = this.fx.reduceFlash ? 1 : Math.min(1, this.bossPhaseTime / 1.25);
    const charge = boss.laser ? 1 - THREE.MathUtils.clamp(boss.laser.time / BOSS_LASER_WARNING, 0, 1) : 1 - THREE.MathUtils.clamp(boss.blastClock / 1.15, 0, 1);
    (this.enemyMat.uniforms.uBoss!.value as THREE.Vector3).set(boss.phase, motion, charge);
  }

  private fillEnemies(w: World, alpha: number): void {
    const e = w.enemies;
    const L = this.enemyLayer;
    const pos = L.arrays.iPos!, st = L.arrays.iState!;
    let n = 0;
    const bosses = this.bossOrder;
    bosses.length = 0;
    // Bosses cover the ordinary crowd, while the hazard layer still paints over both.
    for (let index = 0; index < e.n + bosses.length; index++) {
      const i = index < e.n ? index : bosses[index - e.n]!;
      if (!e.alive[i]) continue;
      if (index < e.n && isBossType(e.type[i]!)) { bosses.push(i); continue; }
      const o = n * 4;
      pos[o] = e.px[i]! + (e.x[i]! - e.px[i]!) * alpha;
      pos[o + 1] = e.pz[i]! + (e.z[i]! - e.pz[i]!) * alpha;
      pos[o + 2] = (ENEMY_SIZE[e.type[i]!] ?? 1.5) * e.power[i]!;
      pos[o + 3] = e.type[i]!;
      if (index >= e.n) this.fx.bossPosition.set(pos[o]!, pos[o + 1]!);
      st[o] = e.flash[i]!;
      st[o + 1] = e.mark[i]!;
      st[o + 2] = e.stun[i]! > 0 ? -e.stun[i]! : e.slow[i]!;
      st[o + 3] = (e.uid[i]! * 0.6180339) % 1 + (e.power[i]! > 1 ? 1 : 0);
      n++;
    }
    L.setCount(n);
    L.commit();
  }

  private fillSprites(w: World, px: number, pz: number, time: number, alpha: number): void {
    const L = this.spriteLayer;
    const pos = L.arrays.iPos!, col = L.arrays.iColor!;
    let n = 0;
    const put = (x: number, y: number, z: number, size: number, r: number, g: number, b: number, kind: number): void => {
      if (n >= SPRITE_CAP) return;
      const o = n * 4;
      pos[o] = x; pos[o + 1] = y; pos[o + 2] = z; pos[o + 3] = size;
      col[o] = r; col[o + 1] = g; col[o + 2] = b; col[o + 3] = kind;
      n++;
    };
    const trail = w.trail;
    if (trail.n > 0) {
      const dna = w.character === 'dnap';
      for (let k = 0; k < trail.n; k++) {
        const f = Math.min(1, trail.life[k]! / 0.8), size = trail.r[k]! * 2.2 * (0.5 + 0.5 * f);
        if (dna) put(trail.x[k]!, 0.12, trail.z[k]!, size, 0.2 * f, 0.4 * f, 0.7 * f, 2);
        else put(trail.x[k]!, 0.12, trail.z[k]!, size, 0.7 * f, 0.32 * f, 0.15 * f, 2);
      }
    }
    const span = Math.max(46, VIEW_HEIGHT * this.width / this.height + 10);
    for (let i = 0; i < CYTOPLASM_PARTICLES; i++) {
      const sx = hash01(i * 3.1), sz = hash01(i * 7.7 + 1.3), sy = hash01(i * 5.3 + 2.1);
      const x = this.cam.x + THREE.MathUtils.euclideanModulo(sx * span + time * (0.14 + sy * 0.28) - this.cam.x, span) - span / 2;
      const z = this.cam.z + THREE.MathUtils.euclideanModulo(sz * span + time * 0.21 * (sy - 0.5) - this.cam.z, span) - span / 2;
      if (x * x + z * z >= CELL_RADIUS * CELL_RADIUS) continue;
      const depth = 0.35 + sy * 0.65;
      const tint = CYTOPLASM_DYES[i % 6 === 0 ? 1 : 0];
      put(x, 0.24 + sy * 3.4, z, 0.13 + sy * sy * 0.42, tint[0]! * depth, tint[1]! * depth, tint[2]! * depth, 0);
    }
    const g = w.gems;
    for (let i = 0; i < g.n; i++) {
      const v = g.value[i]!;
      const bob = 0.35 + Math.sin(time * 3 + i) * 0.06;
      if (v >= 5) put(g.x[i]!, bob, g.z[i]!, 1.0, 1.0, 0.85, 0.25, 1);
      else if (v >= 2) put(g.x[i]!, bob, g.z[i]!, 0.8, 0.5, 0.85, 1.0, 1);
      else put(g.x[i]!, bob, g.z[i]!, 0.7, 0.2, 1.0, 0.9, 1);
    }
    const pr = w.projectiles;
    const ligase = skinColor(w.weapons.find((x) => x.id === 'antibody')?.skin ?? 0, [0.55, 1.0, 0.85]);
    const coat = skinColor(w.weapons.find((x) => x.id === 'gbp')?.skin ?? 0, [1.0, 0.55, 0.9]);
    for (let i = 0; i < pr.n; i++) {
      if (pr.kind[i] === 1) {
        put(pr.x[i]!, 0.7, pr.z[i]!, 1.1, 0.95, 0.97, 1.0, 2);
        put(pr.x[i]!, 0.7, pr.z[i]!, 0.45, 1.0, 1.0, 1.0, 0);
        continue;
      }
      const th = Math.atan2(-pr.vz[i]! * SIN_PITCH, pr.vx[i]!);
      const packed = 3 + (((th / (Math.PI * 2)) % 1) + 1) % 1 * 0.999;
      const tint = pr.kind[i]! >= 3 ? coat : ligase;
      put(pr.x[i]!, 0.8, pr.z[i]!, pr.kind[i] === 4 ? 3.0 : pr.kind[i] === 3 ? 2.4 : pr.kind[i] === 2 ? 2.6 : 2.0, tint[0]!, tint[1]!, tint[2]!, packed);
    }
    for (const wp of w.weapons) {
      if (!isOrbit(wp.id) || w.timers.disarm > 0) continue;
      const tint = skinColor(wp.skin, ORBIT_TINT[wp.id]);
      const phase = wp.aux + orbitSpin(w, wp) * alpha * DT;
      const grow = orbitHit(wp) / orbitBaseHit(wp);
      for (const ring of orbitRings(w, wp)) {
        for (let k = 0; k < ring.count; k++) {
          const a = barrelAngle(ring, k, phase);
          const x = px + Math.cos(a) * ring.radius, z = pz + Math.sin(a) * ring.radius;
          if (wp.id === 'peroxisome') { put(x, 0.8, z, 2.0 * grow, tint[0]!, tint[1]!, tint[2]!, 2); continue; }
          const along = ring.dir;
          const th = wp.id === 'clathrin' ? a + phase * 0.5 : Math.atan2(-Math.cos(a) * along * SIN_PITCH, -Math.sin(a) * along);
          const turn = (((th / (Math.PI * 2)) % 1) + 1) % 1 * 0.999;
          put(x, 0.8, z, (wp.id === 'clathrin' ? 3.0 : 2.3) * grow, tint[0]!, tint[1]!, tint[2]!, (wp.id === 'clathrin' ? 7 : 5) + turn);
        }
      }
    }
    // A thrown zone is a glowing glob on an arc from where it left the walker, with a short trail, until it lands.
    const zn = w.zones;
    for (let i = 0; i < zn.n; i++) {
      const fly = zn.fly[i]!;
      if (fly <= 0 || zn.delay[i]! <= 0) continue;
      const c = this.zoneTint(zn.kind[i]!);
      const ox = zn.ox[i]!, oz = zn.oz[i]!, tx = zn.x[i]!, tz = zn.z[i]!;
      const lob = Math.min(4.2, 1.3 + Math.hypot(tx - ox, tz - oz) * 0.2);
      const head = THREE.MathUtils.clamp(1 - (zn.delay[i]! - alpha * DT) / fly, 0, 1);
      for (let j = 4; j >= 0; j--) {
        const f = head - j * 0.06;
        if (f < 0) continue;
        const y = 0.9 * (1 - f) + 0.2 * f + lob * 4 * f * (1 - f);
        const x = ox + (tx - ox) * f, z = oz + (tz - oz) * f, k = 1 - j / 5;
        put(x, y, z, (j === 0 ? 2.4 : 1.5) * k, c[0] * k, c[1] * k, c[2] * k, 2);
        if (j === 0) put(x, y, z, 0.8, 1.0, 1.0, 1.0, 0);
      }
    }
    const sh = w.shots;
    for (let i = 0; i < sh.n; i++) {
      put(sh.x[i]!, 0.7, sh.z[i]!, 1.2 * sh.power[i]!, 0.5, 1.0, 0.2, 2);
      put(sh.x[i]!, 0.7, sh.z[i]!, 0.5 * sh.power[i]!, 1.0, 1.0, 0.85, 0);
    }
    const f = this.fx;
    for (let i = 0; i < f.n; i++) {
      const k = f.fade(i);
      put(f.px[i]!, f.py[i]!, f.pz[i]!, f.size[i]! * (0.4 + 0.6 * k), f.cr[i]! * k, f.cg[i]! * k, f.cb[i]! * k, 0);
    }
    L.setCount(n);
    L.commit();
  }

  private fillGroundFx(w: World, px: number, pz: number): void {
    const L = this.groundFxLayer;
    const pos = L.arrays.iPos!, a = L.arrays.iA!, col = L.arrays.iColor!;
    let n = 0;
    const put = (kind: number, x: number, z: number, r: number, dir: number, half: number, prog: number, k: number, c: readonly number[]): void => {
      if (n >= GROUNDFX_CAP) return;
      const o = n * 4;
      pos[o] = x; pos[o + 1] = z; pos[o + 2] = r; pos[o + 3] = kind;
      a[o] = dir; a[o + 1] = half; a[o + 2] = prog; a[o + 3] = k;
      col[o] = c[0]!; col[o + 1] = c[1]!; col[o + 2] = c[2]!; col[o + 3] = 0;
      n++;
    };
    for (const t of this.fx.transients) {
      put(t.kind, t.x, t.z, t.radius, t.dir, t.half, t.t / t.dur, this.fx.reduceFlash && t.kind >= 12 ? 0.58 : 1, t.color);
    }
    const z = w.zones;
    const netColor = skinColor(w.weapons.find((x) => x.id === 'nets')?.skin ?? 0, [0.35, 0.8, 1.0]);
    const leashColor = skinColor(w.weapons.find((x) => x.id === 'tetherin')?.skin ?? 0, [0.95, 0.85, 0.35]);
    this.tints.net = netColor; this.tints.leash = leashColor;
    for (let i = 0; i < z.n; i++) {
      if (z.fly[i]! > 0 && z.delay[i]! > 0) continue;
      const life = z.life[i]!;
      const prog = life > 0.8 ? 0.2 : 0.2 + 0.8 * (1 - life / 0.8);
      if (z.kind[i] === 2) continue;
      if (z.kind[i] === 5) { put(9, z.x[i]!, z.z[i]!, z.r[i]!, 0, 0, 0, Math.min(1, life / 0.7) * (z.delay[i]! > 0 ? 0.4 : 0.85), [0.85, 1.0, 0.25]); continue; }
      if (z.kind[i] === 4) put(17, z.x[i]!, z.z[i]!, z.r[i]!, 0, 0, life < 0.6 ? 1 - life / 0.6 : 0, z.delay[i]! > 0 ? 0.5 : 1.0, leashColor);
      else if (z.kind[i] === 1) put(6, z.x[i]!, z.z[i]!, z.r[i]!, z.hpMax[i]! > 0 ? 1 - Math.max(0, z.hp[i]!) / z.hpMax[i]! : 0, 0, life < 0.6 ? 1 - life / 0.6 : 0, 1.0, [1.0, 0.28, 0.4]);
      else put(3, z.x[i]!, z.z[i]!, z.r[i]!, 0, 0, prog, z.delay[i]! > 0 ? 0.5 : 1.0, netColor);
    }
    for (const wp of w.weapons) {
      if (wp.id !== 'protonpump' || w.timers.disarm > 0) continue;
      const radius = protonpump(stepsOf(wp)).radius * w.stats.area * (hasMod(wp, 'protonpump.wide') ? 1.35 : 1);
      put(9, px, pz, radius, 0, 0, 0, 1.0, skinColor(wp.skin, [1.0, 0.55, 0.25]));
    }
    let ring = 0;
    for (const [k] of SYNERGY_IDS.entries()) {
      if ((w.syn & (1 << k)) === 0) continue;
      const look = SYNERGY_LOOK[k]!;
      put(18, px, pz, 1.25 + 0.3 * ring, k * 0.8, look.petals, -1, this.fx.reduceFlash ? 0.3 : 0.55, look.color);
      ring++;
    }
    this.putSpindleGlow(w, put);
    this.putBossMoves(w, put);
    if (CHARACTER_DEFS[w.character].run && w.player.run > 0.01) put(11, px, pz, 1.4, 0, 0, w.player.run, 1.0, w.character === 'dnap' ? [0.5, 0.75, 1.0] : [1.0, 0.62, 0.3]);
    if (w.ward > 0) put(10, w.player.x, w.player.z, 1.9, 0, 0, 0, 1.0, [0.45, 0.9, 1.0]);
    if (w.ward > 1) put(10, w.player.x, w.player.z, 2.3, 0, 0, 0, 1.0, [0.45, 0.9, 1.0]);
    const en = w.enemies;
    for (let i = 0; i < en.n; i++) {
      if (en.alive[i] && en.type[i] === EnemyType.Helper) put(10, en.x[i]!, en.z[i]!, HELPER_RADIUS * en.power[i]!, 0, 0, 0, 1.0, [0.8, 0.55, 1.0]);
    }
    for (const m of w.landmarks) {
      const fade = Math.min(1, (LANDMARK_LIFE - m.life) / 1.5, m.life / 3);
      put(8, m.x, m.z, LANDMARK_RADIUS, 0, 0, 0, fade, LANDMARK_COLORS[m.kind] ?? LANDMARK_COLORS[0]!);
    }
    const rest = w.rest;
    if (rest.active) {
      const fade = Math.min(1, rest.life / 2);
      put(4, rest.x, rest.z, 3.0, 0, 0, Math.min(1, rest.progress / REST_STAND), fade, [0.3, 1.0, 0.7]);
    }
    L.setCount(n);
    L.commit();
  }

  /** The prion's lane and misfolding ring and the giant bacterium's lash, drawn from the same numbers the simulation tests. */
  private putBossMoves(w: World, put: (kind: number, x: number, z: number, r: number, dir: number, half: number, prog: number, k: number, c: readonly number[]) => void): void {
    const e = w.enemies;
    for (const f of activeFights(w)) {
      const m = f.move;
      if (m?.kind === 'charge' && m.stage !== 'rest') {
        const hl = m.length * 0.5;
        const aiming = m.stage === 'aim';
        put(22, m.x + m.dx * hl, m.z + m.dz * hl, hl + m.half, Math.atan2(m.dz, m.dx), m.half, aiming ? 1 - m.time / m.full : 1, aiming ? 1 : 0.35, LANE_COLOR);
      } else if (m?.kind === 'lash') {
        put(23, m.x, m.z, m.length, Math.atan2(m.dz, m.dx), m.half, 1 - m.time / m.full, 1, LASH_COLOR);
      }
      if (f.misfold <= 0) continue;
      for (let i = 0; i < e.n; i++) {
        if (e.uid[i] !== f.uid || !e.alive[i]) continue;
        put(24, e.x[i]!, e.z[i]!, PRION.pulseRadius * e.power[i]!, 0, 0, 1 - f.misfold / PRION.pulseWarn, 1, MISFOLD_COLOR);
        break;
      }
    }
  }

  private putSpindleGlow(w: World, put: (kind: number, x: number, z: number, r: number, dir: number, half: number, prog: number, k: number, c: readonly number[]) => void): void {
    const s = w.spec;
    if (s.kind !== SPECTACLE_KINDS.spindle) return;
    const S = SPEC.spindle, held = S.warn + S.hold, done = held + S.pull;
    const soft = this.fx.reduceFlash ? 0.6 : 1;
    const build = Math.min(1, s.t / S.warn), ana = THREE.MathUtils.clamp((s.t - held) / S.pull, 0, 1), fade = Math.max(0, (s.t - done) / S.fade);
    put(21, s.x, s.z, S.half * 1.9, s.a, S.half, build + ana + fade, soft, [0.24, 0.75, 0.68]);
    if (s.t < S.warn || s.t >= done) return;
    for (let k = 0; k < S.chromosomes; k++) {
      if (!s.calive[k]) continue;
      const [cx, cz] = chromosomeAt(s, k);
      put(20, cx, cz, S.spacing * 0.58, 0, 1, 1, soft, [1.0, 0.73, 0.35]);
    }
  }

  get info(): { calls: number; triangles: number } {
    return { calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles };
  }

  get size(): { w: number; h: number } {
    return { w: this.width, h: this.height };
  }
}
