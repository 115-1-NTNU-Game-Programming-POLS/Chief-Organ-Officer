import * as THREE from 'three';
import type { CharacterId } from '../sim/index.ts';

export interface Avatar {
  group: THREE.Group;
  /** Materials whose emissive strength flickers while the player is invulnerable. */
  glow: Array<{ mat: THREE.MeshStandardMaterial; base: number }>;
  light: number;
  /** `phase` advances with distance walked, `stride` fades the gait in and out, `time` drives idle motion. */
  pose(phase: number, stride: number, time: number): void;
  /** Radians of gait phase per world unit walked. */
  cadence: number;
  /** Shows one halo ring per advancement tier, in the branch colour. */
  setRank(rank: number, r: number, g: number, b: number): void;
}

const UP = new THREE.Vector3(0, 1, 0);
const dir = new THREE.Vector3();

/** Stretches a unit-height cylinder between two points. */
function link(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
  dir.subVectors(b, a);
  const len = Math.max(1e-4, dir.length());
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.scale.set(1, len, 1);
  mesh.quaternion.setFromUnitVectors(UP, dir.divideScalar(len));
}

function rod(radius: number, mat: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1, 8), mat);
}

function standard(color: number, emissive: number, intensity: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color, emissive: new THREE.Color(emissive), emissiveIntensity: intensity, roughness: 0.35, metalness: 0.2, transparent: true, ...extra,
  });
}

function cargo(radius: number, tint: number, core: number): { vesicle: THREE.Group; glow: THREE.MeshStandardMaterial } {
  const vesicle = new THREE.Group();
  const shell = standard(tint, tint, 0.45, { opacity: 0.5, roughness: 0.1, depthWrite: false });
  const inner = standard(core, core, 1.2, { opacity: 1 });
  vesicle.add(new THREE.Mesh(new THREE.SphereGeometry(radius, 20, 14), shell));
  const blobs: Array<[number, number, number, number]> = [[0.0, 0.05, 0.0, 0.42], [0.45, -0.25, 0.2, 0.26], [-0.4, 0.3, -0.25, 0.28], [0.1, -0.45, -0.4, 0.2]];
  for (const [x, y, z, s] of blobs) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(radius * s, 10, 8), inner);
    m.position.set(x * radius, y * radius, z * radius);
    vesicle.add(m);
  }
  return { vesicle, glow: inner };
}

/** Rings that hover over the cargo once the walker has advanced: one per tier, the second turning faster. */
function halos(group: THREE.Group, y: number, radius: number): Avatar['setRank'] {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false });
  const rings = [0, 1].map((k) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * (1 + 0.25 * k), 0.035, 6, 36), mat);
    ring.rotation.x = Math.PI / 2 + 0.35 * k;
    ring.position.y = y + 0.22 * k;
    ring.visible = false;
    ring.renderOrder = 11;
    group.add(ring);
    return ring;
  });
  return (rank, r, g, b) => {
    mat.color.setRGB(r, g, b);
    rings.forEach((ring, k) => { ring.visible = rank > k; });
  };
}

function renderOrder(group: THREE.Group): void {
  group.traverse((o) => { o.renderOrder = 10; });
}

/** Kinesin: two small heads that step alternately, a long stalk and a vesicle of cargo overhead. */
function kinesin(): Avatar {
  const group = new THREE.Group();
  const body = standard(0x1f6f78, 0x0d4a52, 0.5);
  const head = standard(0x2bb8a8, 0x33ffe0, 1.0);
  const rings = standard(0x0a2530, 0x33ffe0, 1.5);
  const feet = [new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), head), new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), head)];
  for (const f of feet) f.scale.set(1, 0.75, 1.4);
  const necks = [rod(0.05, body), rod(0.05, body)];
  const torso = new THREE.Group();
  const hip = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), body);
  hip.position.y = 0.78;
  const stalk = rod(0.075, body);
  link(stalk, new THREE.Vector3(0, 0.78, 0), new THREE.Vector3(0, 1.22, 0));
  torso.add(hip, stalk);
  for (const y of [0.9, 1.01, 1.12]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.02, 6, 14), rings);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    torso.add(ring);
  }
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), head);
  tail.position.y = 1.24;
  torso.add(tail);
  const c = cargo(0.62, 0x7ffcff, 0xb8fff6);
  c.vesicle.position.y = 1.78;
  torso.add(c.vesicle);
  group.add(feet[0]!, feet[1]!, necks[0]!, necks[1]!, torso);
  group.scale.setScalar(1.2);
  const setRank = halos(torso, 2.75, 0.55);
  renderOrder(group);

  const a = new THREE.Vector3(), b = new THREE.Vector3(0, 0.78, 0);
  return {
    group,
    setRank,
    cadence: 2.6,
    light: 0x55ffe8,
    glow: [{ mat: head, base: 1.0 }, { mat: rings, base: 1.5 }, { mat: c.glow, base: 1.2 }],
    pose(phase, stride, time) {
      const bob = Math.abs(Math.sin(phase)) * 0.06 * stride + Math.sin(time * 2.2) * 0.015;
      torso.position.y = bob;
      torso.rotation.z = Math.sin(phase) * 0.07 * stride;
      c.vesicle.position.y = 1.78 + Math.sin(time * 2.6) * 0.03;
      b.set(0, 0.78 + bob, 0);
      for (let i = 0; i < 2; i++) {
        const p = phase + i * Math.PI;
        const lift = Math.max(0, Math.cos(p));
        feet[i]!.position.set(i === 0 ? -0.2 : 0.2, 0.17 + lift * 0.2 * stride, Math.sin(p) * 0.34 * stride);
        feet[i]!.rotation.x = -lift * 0.5 * stride;
        a.copy(feet[i]!.position).y += 0.06;
        link(necks[i]!, a, b);
      }
    },
  };
}

/** Dynein: a heavier body on two ring-shaped motor domains, carrying its cargo lower and slower. */
function dynein(): Avatar {
  const group = new THREE.Group();
  const body = standard(0x7a4a1c, 0x5a3010, 0.5);
  const ring = standard(0xd9892b, 0xffb347, 1.0);
  const bands = standard(0x2a1608, 0xffb347, 1.5);
  const feet = [new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.09, 8, 18), ring), new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.09, 8, 18), ring)];
  for (const f of feet) f.rotation.x = Math.PI / 2;
  const stalks = [rod(0.06, body), rod(0.06, body)];
  const torso = new THREE.Group();
  const hip = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), body);
  hip.position.y = 0.74;
  const trunk = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.2, 6, 12), body);
  trunk.position.y = 0.98;
  torso.add(hip, trunk);
  for (const y of [0.9, 1.06]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.025, 6, 16), bands);
    band.rotation.x = Math.PI / 2;
    band.position.y = y;
    torso.add(band);
  }
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 8, 18), ring);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.2;
  torso.add(collar);
  const c = cargo(0.58, 0xffd08a, 0xfff0cf);
  c.vesicle.position.y = 1.72;
  torso.add(c.vesicle);
  group.add(feet[0]!, feet[1]!, stalks[0]!, stalks[1]!, torso);
  group.scale.setScalar(1.3);
  const setRank = halos(torso, 2.65, 0.52);
  renderOrder(group);

  const a = new THREE.Vector3(), b = new THREE.Vector3();
  return {
    group,
    setRank,
    cadence: 1.8,
    light: 0xffb35a,
    glow: [{ mat: ring, base: 1.0 }, { mat: bands, base: 1.5 }, { mat: c.glow, base: 1.2 }],
    pose(phase, stride, time) {
      const bob = Math.abs(Math.sin(phase)) * 0.09 * stride + Math.sin(time * 1.8) * 0.02;
      torso.position.y = bob;
      torso.rotation.z = Math.sin(phase) * 0.05 * stride;
      c.vesicle.position.y = 1.72 + Math.sin(time * 2.2) * 0.035;
      b.set(0, 0.74 + bob, 0);
      for (let i = 0; i < 2; i++) {
        const p = phase + i * Math.PI;
        const lift = Math.max(0, Math.cos(p));
        feet[i]!.position.set(i === 0 ? -0.3 : 0.3, 0.12 + lift * 0.26 * stride, Math.sin(p) * 0.3 * stride);
        feet[i]!.rotation.x = Math.PI / 2 - lift * 0.35 * stride;
        a.copy(feet[i]!.position).y += 0.05;
        link(stalks[i]!, a, b);
      }
    },
  };
}

interface PolymeraseLook {
  body: number; glowColor: number; clamp: number; strand: number; light: number;
  /** Radius of the sliding clamp that rings the enzyme, and whether the template is a double helix (DNA polymerase) or a single strand under a growing RNA. */
  clampRadius: number; double: boolean; scale: number;
}

/**
 * A polymerase glides along its template: a two-lobed enzyme body inside a turning sliding clamp, a template strand under it,
 * and the new strand trailing from the back. It has no legs, so the walk shows as the clamp turning and the lobes breathing.
 */
function polymerase(look: PolymeraseLook): Avatar {
  const group = new THREE.Group();
  const body = standard(look.body, look.glowColor, 0.4);
  const clampMat = standard(look.clamp, look.clamp, 0.75);
  const strandMat = standard(look.strand, look.strand, 0.55);
  const torso = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 12), body);
  palm.scale.set(1.15, 0.9, 1.0);
  palm.position.y = 0.85;
  const lobes = [-1, 1].map((side) => {
    const lobe = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.32, 6, 10), body);
    lobe.position.set(side * 0.34, 0.9, 0.34);
    lobe.rotation.x = Math.PI / 2;
    lobe.rotation.z = side * 0.4;
    torso.add(lobe);
    return lobe;
  });
  const clamp = new THREE.Mesh(new THREE.TorusGeometry(look.clampRadius, 0.07, 8, 28), clampMat);
  clamp.position.y = 0.85;
  clamp.rotation.y = Math.PI / 2;
  const strands: THREE.Mesh[] = [];
  for (const y of look.double ? [0.38, 0.55] : [0.45]) {
    const rail = rod(0.045, strandMat);
    rail.scale.set(1, 2.2, 1);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(0, y, 0);
    strands.push(rail);
    group.add(rail);
  }
  const beads: THREE.Mesh[] = [];
  for (let k = 0; k < 5; k++) {
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.1 - k * 0.012, 8, 6), strandMat);
    beads.push(bead);
    torso.add(bead);
  }
  torso.add(palm, clamp);
  group.add(torso);
  group.scale.setScalar(look.scale);
  const setRank = halos(torso, 1.75, 0.5);
  renderOrder(group);

  return {
    group,
    setRank,
    cadence: 2.2,
    light: look.light,
    glow: [{ mat: clampMat, base: 0.75 }, { mat: strandMat, base: 0.55 }, { mat: body, base: 0.4 }],
    pose(phase, stride, time) {
      const bob = Math.abs(Math.sin(phase)) * 0.05 * stride + Math.sin(time * 1.9) * 0.025;
      torso.position.y = bob;
      clamp.rotation.x = phase * 0.8;
      lobes.forEach((lobe, i) => { lobe.rotation.z = (i === 0 ? -1 : 1) * (0.4 + Math.sin(phase * 1.5) * 0.18 * stride + Math.sin(time * 2.4) * 0.04); });
      beads.forEach((bead, k) => {
        bead.position.set(Math.sin(time * 3 + k * 1.2) * 0.08, 0.95 + Math.sin(time * 2 + k) * 0.03, -0.5 - k * 0.2);
      });
    },
  };
}

export function createAvatar(id: CharacterId): Avatar {
  switch (id) {
    case 'dynein': return dynein();
    case 'rnap': return polymerase({ body: 0x8a2f1c, glowColor: 0xff6a4a, clamp: 0xff9a5a, strand: 0xffd0a0, light: 0xff8a5a, clampRadius: 0.5, double: false, scale: 1.25 });
    case 'dnap': return polymerase({ body: 0x1f3a8a, glowColor: 0x6a8cff, clamp: 0x7aa8ff, strand: 0xbfd4ff, light: 0x7a9cff, clampRadius: 0.62, double: true, scale: 1.35 });
    default: return kinesin();
  }
}
