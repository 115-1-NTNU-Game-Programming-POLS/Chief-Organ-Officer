import * as THREE from 'three';

export interface InstancedLayer {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  geometry: THREE.InstancedBufferGeometry;
  arrays: Record<string, Float32Array>;
  attrs: Record<string, THREE.InstancedBufferAttribute>;
  setCount(n: number): void;
  commit(): void;
}

/** A unit quad drawn once per instance; the vertex shader reads one vec-N attribute per entry in `layout`. */
export function createInstancedLayer(capacity: number, layout: Record<string, number>, material: THREE.Material): InstancedLayer {
  const plane = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.setAttribute('position', plane.getAttribute('position'));
  geometry.setAttribute('uv', plane.getAttribute('uv'));
  const arrays: Record<string, Float32Array> = {};
  const attrs: Record<string, THREE.InstancedBufferAttribute> = {};
  for (const [name, size] of Object.entries(layout)) {
    const arr = new Float32Array(capacity * size);
    const attr = new THREE.InstancedBufferAttribute(arr, size);
    attr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, attr);
    arrays[name] = arr;
    attrs[name] = attr;
  }
  geometry.instanceCount = 0;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return {
    mesh, geometry, arrays, attrs,
    setCount(n) { geometry.instanceCount = n; },
    commit() { for (const a of Object.values(attrs)) a.needsUpdate = true; },
  };
}
