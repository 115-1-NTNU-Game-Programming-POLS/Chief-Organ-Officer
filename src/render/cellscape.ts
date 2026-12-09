import * as THREE from 'three';

const LEAFLETS = [[0.42, 0.36, 0.06, 0x9ac6ba], [1.12, 0.28, 0.04, 0x6d92b6]] as const;
const SHADOW = new THREE.Color(0x233a63);

/** The ridged look of a leaflet at a point of the wall: its height and its brightness depend on where it is, not on how it was sampled. */
function ridgeAt(angle: number): { ridges: number; swell: number } {
  return {
    ridges: 0.5 + 0.5 * Math.sin(angle * 138 + 1.2 * Math.sin(angle * 31)),
    swell: 1 + 0.16 * Math.sin(angle * 19) + 0.1 * Math.cos(angle * 51),
  };
}

function createStillMembrane(radius: number, material: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const tint = new THREE.Color();
  for (const [offset, tube, height, color] of LEAFLETS) {
    const highlight = new THREE.Color(color);
    const geometry = new THREE.TorusGeometry(radius + offset, tube, 8, 512);
    geometry.rotateX(-Math.PI / 2);
    const positions = geometry.attributes.position!;
    const colors = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i), z = positions.getZ(i), y = positions.getY(i);
      const { ridges, swell } = ridgeAt(Math.atan2(z, x));
      positions.setY(i, height + y * swell + ridges * 0.04);
      const light = (0.35 + 0.55 * ridges) * (0.6 + 0.4 * y / tube);
      tint.copy(SHADOW).lerp(highlight, light).toArray(colors, i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    group.add(new THREE.Mesh(geometry, material));
  }
  return group;
}

const SIDE_RINGS = 72, CAP_RINGS = 48, ARC_RINGS = 512, PATH_RINGS = SIDE_RINGS * 2 + CAP_RINGS + ARC_RINGS, TUBE_SIDES = 8;

/** A leaflet that can follow a wall with a finger pushed into it; the same ridged tube, rebuilt along the new path. */
class BentLeaflet {
  readonly mesh: THREE.Mesh;
  private readonly positions = new Float32Array(PATH_RINGS * TUBE_SIDES * 3);
  private readonly colors = new Float32Array(PATH_RINGS * TUBE_SIDES * 3);
  private readonly highlight: THREE.Color;
  private readonly tint = new THREE.Color();
  private readonly offset: number;
  private readonly tube: number;
  private readonly height: number;

  constructor(offset: number, tube: number, height: number, color: number, material: THREE.Material) {
    this.offset = offset; this.tube = tube; this.height = height;
    this.highlight = new THREE.Color(color);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    const index: number[] = [];
    for (let r = 0; r < PATH_RINGS; r++) {
      const r1 = (r + 1) % PATH_RINGS;
      for (let j = 0; j < TUBE_SIDES; j++) {
        const j1 = (j + 1) % TUBE_SIDES;
        const a = r * TUBE_SIDES + j, b = r1 * TUBE_SIDES + j, c = r1 * TUBE_SIDES + j1, d = r * TUBE_SIDES + j1;
        index.push(a, b, d, b, c, d);
      }
    }
    geometry.setIndex(index);
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
  }

  fit(px: Float32Array, pz: Float32Array, nx: Float32Array, nz: Float32Array): void {
    for (let r = 0; r < PATH_RINGS; r++) {
      const { ridges, swell } = ridgeAt(Math.atan2(pz[r]!, px[r]!));
      for (let j = 0; j < TUBE_SIDES; j++) {
        const v = (j / TUBE_SIDES) * Math.PI * 2, dr = this.offset + this.tube * Math.cos(v), h = this.tube * Math.sin(v);
        const o = (r * TUBE_SIDES + j) * 3;
        this.positions[o] = px[r]! + nx[r]! * dr;
        this.positions[o + 1] = this.height + h * swell + ridges * 0.04;
        this.positions[o + 2] = pz[r]! + nz[r]! * dr;
        this.tint.copy(SHADOW).lerp(this.highlight, (0.35 + 0.55 * ridges) * (0.6 + 0.4 * h / this.tube)).toArray(this.colors, o);
      }
    }
    const g = this.mesh.geometry;
    g.attributes.position!.needsUpdate = true;
    g.attributes.color!.needsUpdate = true;
    g.computeVertexNormals();
  }
}

export interface WallFinger { ax: number; az: number; bx: number; bz: number; r: number }

const px = new Float32Array(PATH_RINGS), pz = new Float32Array(PATH_RINGS), nx = new Float32Array(PATH_RINGS), nz = new Float32Array(PATH_RINGS);

/**
 * The wall as a closed path, counter-clockwise with the cell on its left: the circle, except where a finger of `f.r` reaches in from
 * outside along the segment a to b. There the path leaves the circle, runs in along one side of the finger, round its tip and back out.
 * Returns false while the finger has not yet come in far enough for that to make sense.
 */
function wallPath(radius: number, f: WallFinger): boolean {
  const len = Math.hypot(f.bx - f.ax, f.bz - f.az);
  if (len < 1e-3) return false;
  const dx = (f.bx - f.ax) / len, dz = (f.bz - f.az) / len, ox = -dz, oz = dx;
  const hit = (sign: number): { ix: number; iz: number; bx: number; bz: number; ang: number } | null => {
    const qx = f.ax + ox * sign * f.r, qz = f.az + oz * sign * f.r;
    const qd = qx * dx + qz * dz, disc = qd * qd - (qx * qx + qz * qz) + radius * radius;
    if (disc < 0) return null;
    const t = -qd - Math.sqrt(disc);
    const ix = qx + dx * t, iz = qz + dz * t, bx = f.bx + ox * sign * f.r, bz = f.bz + oz * sign * f.r;
    if ((bx - ix) * dx + (bz - iz) * dz < 0.05) return null;
    return { ix, iz, bx, bz, ang: Math.atan2(iz, ix) };
  };
  const plus = hit(1), minus = hit(-1);
  if (!plus || !minus) return false;
  let gap = minus.ang - plus.ang;
  gap -= Math.PI * 2 * Math.floor(gap / (Math.PI * 2) + 0.5);
  const first = gap > 0 ? plus : minus, second = gap > 0 ? minus : plus, sf = gap > 0 ? 1 : -1;
  let k = 0;
  for (let i = 0; i < SIDE_RINGS; i++, k++) {
    const t = i / SIDE_RINGS;
    px[k] = first.ix + (first.bx - first.ix) * t; pz[k] = first.iz + (first.bz - first.iz) * t;
  }
  for (let i = 0; i < CAP_RINGS; i++, k++) {
    const phi = (Math.PI * i) / CAP_RINGS, e1 = sf * f.r * Math.cos(phi), e2 = f.r * Math.sin(phi);
    px[k] = f.bx + ox * e1 + dx * e2; pz[k] = f.bz + oz * e1 + dz * e2;
  }
  for (let i = 0; i < SIDE_RINGS; i++, k++) {
    const t = i / SIDE_RINGS;
    px[k] = second.bx + (second.ix - second.bx) * t; pz[k] = second.bz + (second.iz - second.bz) * t;
  }
  const a0 = second.ang;
  let a1 = first.ang;
  while (a1 <= a0) a1 += Math.PI * 2;
  for (let i = 0; i < ARC_RINGS; i++, k++) {
    const a = a0 + ((a1 - a0) * i) / ARC_RINGS;
    px[k] = Math.cos(a) * radius; pz[k] = Math.sin(a) * radius;
  }
  for (let r = 0; r < PATH_RINGS; r++) {
    const p = (r + PATH_RINGS - 1) % PATH_RINGS, q = (r + 1) % PATH_RINGS;
    const tx = px[q]! - px[p]!, tz = pz[q]! - pz[p]!, m = Math.hypot(tx, tz) || 1;
    nx[r] = tz / m; nz[r] = -tx / m;
  }
  return true;
}

/** Two sculpted leaflets follow the simulation's circular boundary, or a boundary with a finger pushed into it. The variation is outside the playable disc. */
export class Membrane {
  readonly group = new THREE.Group();
  private readonly still: THREE.Group;
  private readonly bent: BentLeaflet[];
  private readonly radius: number;
  private fitted = '';

  constructor(radius: number) {
    this.radius = radius;
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, emissive: 0x3a687b, emissiveIntensity: 0.24 });
    this.still = createStillMembrane(radius, material);
    this.bent = LEAFLETS.map(([offset, tube, height, color]) => new BentLeaflet(offset, tube, height, color, material));
    for (const leaflet of this.bent) { leaflet.mesh.visible = false; this.group.add(leaflet.mesh); }
    this.group.add(this.still);
  }

  update(finger: WallFinger | null): void {
    // Refitting rebuilds about 45k vertices, so a finger that is holding still must not pay for it every frame.
    const key = finger === null ? '' : `${finger.ax},${finger.az},${finger.bx},${finger.bz},${finger.r}`;
    const bent = finger !== null && (key === this.fitted || wallPath(this.radius, finger));
    if (bent && key !== this.fitted) { for (const leaflet of this.bent) leaflet.fit(px, pz, nx, nz); this.fitted = key; }
    if (!bent) this.fitted = '';
    this.still.visible = !bent;
    for (const leaflet of this.bent) leaflet.mesh.visible = bent;
  }
}

/** Cheap soft occlusion under foreground models; it has no light or shadow-map cost. */
export function createContactShadow(): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec2 vLocal;
      void main() {
        vLocal = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vLocal;
      void main() {
        float r = dot(vLocal, vLocal);
        float soft = 1.0 - smoothstep(0.09, 1.0, r);
        gl_FragColor = vec4(0.002, 0.007, 0.013, soft * soft * 0.76);
      }
    `,
    transparent: true,
    depthWrite: false,
  }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 2.75;
  return mesh;
}
