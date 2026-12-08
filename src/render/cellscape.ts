import * as THREE from 'three';

/** Two sculpted leaflets follow the simulation's circular boundary. The variation is outside the playable disc. */
export function createMembrane(radius: number): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.35, emissive: 0x3a687b, emissiveIntensity: 0.24,
  });
  const shadow = new THREE.Color(0x233a63);
  const tint = new THREE.Color();
  for (const [offset, tube, height, color] of [[0.42, 0.36, 0.06, 0x9ac6ba], [1.12, 0.28, 0.04, 0x6d92b6]] as const) {
    const highlight = new THREE.Color(color);
    const geometry = new THREE.TorusGeometry(radius + offset, tube, 8, 512);
    geometry.rotateX(-Math.PI / 2);
    const positions = geometry.attributes.position!;
    const colors = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i), z = positions.getZ(i), y = positions.getY(i);
      const angle = Math.atan2(z, x);
      const ridges = 0.5 + 0.5 * Math.sin(angle * 138 + 1.2 * Math.sin(angle * 31));
      const swell = 1 + 0.16 * Math.sin(angle * 19) + 0.1 * Math.cos(angle * 51);
      positions.setY(i, height + y * swell + ridges * 0.04);
      const light = (0.35 + 0.55 * ridges) * (0.6 + 0.4 * y / tube);
      tint.copy(shadow).lerp(highlight, light).toArray(colors, i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    group.add(new THREE.Mesh(geometry, mat));
  }
  return group;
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
