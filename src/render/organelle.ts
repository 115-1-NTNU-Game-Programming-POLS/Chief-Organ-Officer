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
    color: 0xb75933, emissive: 0xad572c, emissiveIntensity: 0.18, roughness: 0.38, transparent: true, opacity: 0.38, depthWrite: false,
  });
  const fold = new THREE.MeshStandardMaterial({ color: 0xe99364, emissive: 0xf19d58, emissiveIntensity: 0.38, roughness: 0.48 });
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
  body.renderOrder = 7;
  return {
    group,
    update(fade, charge, time) {
      group.visible = fade > 0.01;
      group.scale.setScalar(Math.max(0.01, fade));
      shell.emissiveIntensity = 0.18 + 0.45 * charge + 0.04 * Math.sin(time * 3);
      fold.emissiveIntensity = 0.38 + 0.65 * charge;
      group.rotation.y = 0.35;
    },
  };
}

export interface Station {
  group: THREE.Group;
  pose(time: number): void;
}

function membrane(color: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25, roughness: 0.42 });
}

function golgi(): Station {
  const group = new THREE.Group();
  const sheet = new THREE.Shape();
  // A cisterna seen from above: a broad, tapering ribbon cupped toward the budding vesicles.
  sheet.moveTo(-1, 0.26);
  sheet.bezierCurveTo(-0.55, -0.56, 0.65, -0.5, 1, 0.28);
  sheet.bezierCurveTo(0.84, 0.5, 0.57, 0.06, 0.05, 0.08);
  sheet.bezierCurveTo(-0.54, 0.08, -0.78, 0.45, -1, 0.26);
  const geometry = new THREE.ExtrudeGeometry(sheet, { depth: 0.07, bevelSize: 0.09, bevelThickness: 0.06, bevelSegments: 2, curveSegments: 12, steps: 1 });
  geometry.rotateX(-Math.PI / 2);
  const mat = membrane(0xd987ad);
  for (let i = 0; i < 5; i++) {
    const layer = new THREE.Mesh(geometry, mat);
    layer.position.set(0, 0.25 + i * 0.22, (i - 2) * 0.19);
    layer.scale.setScalar(1.27 - Math.abs(i - 2) * 0.13);
    layer.rotation.y = (i - 2) * 0.11;
    group.add(layer);
  }
  const vesicle = new THREE.SphereGeometry(0.17, 12, 8);
  const vesicleMat = membrane(0xf3abc3);
  const buds = Array.from({ length: 5 }, () => new THREE.Mesh(vesicle, vesicleMat));
  group.add(...buds);
  return {
    group,
    pose(time) {
      for (const [i, bud] of buds.entries()) {
        const age = (time * 0.29 + i / buds.length) % 1;
        const angle = -0.65 + i * 0.3;
        const reach = 0.6 + age * 1.25;
        bud.position.set(Math.sin(angle) * reach, 0.55 + age * 0.6, Math.cos(angle) * reach);
        bud.scale.setScalar(Math.max(0.03, Math.sin(Math.PI * age)) * (1 + (i % 2) * 0.35));
      }
    },
  };
}

function lysosomes(): Station {
  const group = new THREE.Group();
  const sphere = new THREE.SphereGeometry(0.55, 16, 12);
  const shell = membrane(0xe7a457);
  shell.transparent = true;
  shell.opacity = 0.51;
  shell.depthWrite = false;
  const filled = membrane(0xc27224);
  const bubbles = Array.from({ length: 5 }, (_, i) => {
    const bubble = new THREE.Group();
    const wall = new THREE.Mesh(sphere, shell);
    wall.renderOrder = 7;
    const contents = new THREE.Mesh(sphere, filled);
    contents.scale.set(0.55, 0.62, 0.51);
    contents.position.y = -0.1;
    bubble.add(wall, contents);
    const angle = i * 2.39996;
    const radius = i === 0 ? 0 : 0.94;
    bubble.position.set(Math.cos(angle) * radius, 0.5, Math.sin(angle) * radius);
    bubble.scale.setScalar(1.1 - i * 0.105);
    group.add(bubble);
    return bubble;
  });
  return {
    group,
    pose(time) {
      for (const [i, bubble] of bubbles.entries()) bubble.position.y = 0.58 + 0.14 * Math.sin(time * 1.3 + i * 1.7);
    },
  };
}

function reticulum(): Station {
  const group = new THREE.Group();
  const mat = membrane(0x837db6);
  const ribosome = new THREE.SphereGeometry(0.083, 7, 6);
  const dots = new THREE.InstancedMesh(ribosome, membrane(0xc5afe6), 30);
  const pose = new THREE.Matrix4();
  for (let fold = 0; fold < 3; fold++) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.2, 0.35, -0.36),
      new THREE.Vector3(-0.48, 0.62, -0.2),
      new THREE.Vector3(0.22, 0.48, 0.3),
      new THREE.Vector3(1.18, 0.65, -0.25),
    ].map((p) => p.add(new THREE.Vector3(0, fold * 0.16, (fold - 1) * 0.63))));
    const band = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.24, 8, false), mat);
    group.add(band);
    for (let bead = 0; bead < 10; bead++) {
      const point = curve.getPoint((bead + 0.3) / 10);
      dots.setMatrixAt(fold * 10 + bead, pose.makeTranslation(point.x, point.y + 0.24, point.z + Math.sin(bead * 2.3) * 0.12));
    }
  }
  group.add(dots);
  return { group, pose(time) { group.position.y = Math.sin(time * 1.1) * 0.05; } };
}

export const STATION_MODELS = [golgi, lysosomes, reticulum] as const;
