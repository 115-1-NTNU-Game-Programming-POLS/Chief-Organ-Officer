import * as THREE from 'three';
import type { EnemyTypeId } from '../sim/index.ts';
import { createInstancedLayer } from './instanced.ts';
import { createEnemyMaterial } from './shaders.ts';

/** A still portrait from the same billboard shader used in combat. */
export class EnemyPortrait {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
  private readonly material = createEnemyMaterial(true);
  private readonly layer = createInstancedLayer(1, { iPos: 4, iState: 4 }, this.material);

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.camera.position.z = 5;
    this.material.uniforms.uTime!.value = 1.7;
    (this.material.uniforms.uBoss!.value as THREE.Vector3).set(0, 1, 0.22);
    this.layer.setCount(1);
    this.scene.add(this.layer.mesh);
    new ResizeObserver(() => this.draw()).observe(canvas);
    canvas.addEventListener('webglcontextrestored', () => this.draw());
  }

  show(type: EnemyTypeId): void {
    this.layer.arrays.iPos![3] = type;
    this.layer.commit();
    this.draw();
  }

  private draw(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return;
    const aspect = width / height;
    const size = 2.12 * Math.min(1, aspect);
    this.layer.arrays.iPos![2] = size;
    this.layer.commit();
    this.camera.left = -aspect;
    this.camera.right = aspect;
    this.camera.position.y = size * 0.35;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.renderer.render(this.scene, this.camera);
  }
}
