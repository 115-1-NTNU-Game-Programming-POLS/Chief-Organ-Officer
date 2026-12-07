import * as THREE from 'three';

export interface Mitochondrion {
  group: THREE.Group;
  /** `fade` scales it in and out, `charge` (0 to 1) brightens it while the walker rests beside it. */
  update(fade: number, charge: number, time: number): void;
}

/** The rest point: a bean-shaped mitochondrion with folded inner membranes. */
export function createMitochondrion(): Mitochondrion {
  const group = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({
    color: 0x7a4a1c, emissive: new THREE.Color(0xff9a3c), emissiveIntensity: 0.5, roughness: 0.3, transparent: true, opacity: 0.55, depthWrite: false,
  });
  const fold = new THREE.MeshStandardMaterial({ color: 0x2a1608, emissive: new THREE.Color(0xffc26a), emissiveIntensity: 1.2, roughness: 0.4, transparent: true });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), shell);
  body.scale.set(1.9, 0.75, 0.95);
  body.position.y = 0.8;
  group.add(body);
  for (let k = -3; k <= 3; k++) {
    const f = new THREE.Mesh(new THREE.TorusGeometry(0.55 - Math.abs(k) * 0.05, 0.05, 6, 14, Math.PI * 1.5), fold);
    f.rotation.y = Math.PI / 2;
    f.rotation.z = k % 2 === 0 ? 0.3 : -0.3;
    f.position.set(k * 0.45, 0.8, 0);
    group.add(f);
  }
  group.traverse((o) => { o.renderOrder = 7; });
  return {
    group,
    update(fade, charge, time) {
      group.visible = fade > 0.01;
      group.scale.setScalar(Math.max(0.01, fade));
      shell.emissiveIntensity = 0.5 + 1.1 * charge + 0.15 * Math.sin(time * 3);
      fold.emissiveIntensity = 1.0 + 1.8 * charge;
      group.rotation.y = 0.35;
    },
  };
}
