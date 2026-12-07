import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const DOWN = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 texel;
uniform float threshold;
varying vec2 vUv;
vec3 pre(vec3 c) {
#ifdef PREFILTER
  float l = max(c.r, max(c.g, c.b));
  return c * (max(l - threshold, 0.0) / max(l, 1e-4));
#else
  return c;
#endif
}
void main() {
  vec3 a = pre(texture2D(tSrc, vUv + texel * vec2(-1.0, -1.0)).rgb);
  vec3 b = pre(texture2D(tSrc, vUv + texel * vec2( 1.0, -1.0)).rgb);
  vec3 c = pre(texture2D(tSrc, vUv + texel * vec2(-1.0,  1.0)).rgb);
  vec3 d = pre(texture2D(tSrc, vUv + texel * vec2( 1.0,  1.0)).rgb);
  gl_FragColor = vec4((a + b + c + d) * 0.25, 1.0);
}
`;

const UP = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 texel;
uniform float weight;
varying vec2 vUv;
void main() {
  vec3 s = texture2D(tSrc, vUv + texel * vec2(-0.5, -0.5)).rgb
         + texture2D(tSrc, vUv + texel * vec2( 0.5, -0.5)).rgb
         + texture2D(tSrc, vUv + texel * vec2(-0.5,  0.5)).rgb
         + texture2D(tSrc, vUv + texel * vec2( 0.5,  0.5)).rgb;
  gl_FragColor = vec4(s * 0.25 * weight, 1.0);
}
`;

function material(fragmentShader: string, defines: Record<string, number>, blending: THREE.Blending, weight: number, threshold: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader,
    defines,
    uniforms: {
      tSrc: { value: null },
      texel: { value: new THREE.Vector2() },
      threshold: { value: threshold },
      weight: { value: weight },
    },
    blending,
    depthTest: false,
    depthWrite: false,
  });
}

/** Threshold, 4-tap downsample chain, additive tent upsample, additive composite into the read buffer. */
export class DualBloomPass extends Pass {
  private targets: THREE.WebGLRenderTarget[] = [];
  private readonly firstDown: THREE.ShaderMaterial;
  private readonly down: THREE.ShaderMaterial;
  private readonly up: THREE.ShaderMaterial;
  private readonly composite: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;
  levels: number;

  constructor(width: number, height: number, levels = 4, threshold = 1.0, strength = 0.55) {
    super();
    this.needsSwap = false;
    this.levels = levels;
    this.firstDown = material(DOWN, { PREFILTER: 1 }, THREE.NoBlending, 1, threshold);
    this.down = material(DOWN, {}, THREE.NoBlending, 1, threshold);
    this.up = material(UP, {}, THREE.AdditiveBlending, 1, threshold);
    this.composite = material(UP, {}, THREE.AdditiveBlending, strength, threshold);
    this.quad = new FullScreenQuad(this.firstDown);
    this.setSize(width, height);
  }

  setStrength(v: number): void {
    this.composite.uniforms.weight!.value = v;
  }

  override setSize(width: number, height: number): void {
    for (const t of this.targets) t.dispose();
    this.targets = [];
    let w = width, h = height;
    for (let i = 0; i < this.levels; i++) {
      w = Math.max(2, Math.round(w / 2));
      h = Math.max(2, Math.round(h / 2));
      const t = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      });
      t.texture.generateMipmaps = false;
      this.targets.push(t);
    }
  }

  override render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    const oldAuto = renderer.autoClear;
    renderer.autoClear = false;
    let src = readBuffer;
    const run = (m: THREE.ShaderMaterial, from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, clear: boolean, texelFrom: THREE.WebGLRenderTarget): void => {
      m.uniforms.tSrc!.value = from.texture;
      (m.uniforms.texel!.value as THREE.Vector2).set(1 / texelFrom.width, 1 / texelFrom.height);
      this.quad.material = m;
      renderer.setRenderTarget(to);
      if (clear) renderer.clear();
      this.quad.render(renderer);
    };
    for (let i = 0; i < this.levels; i++) {
      const to = this.targets[i]!;
      run(i === 0 ? this.firstDown : this.down, src, to, true, src);
      src = to;
    }
    for (let i = this.levels - 1; i >= 1; i--) {
      const from = this.targets[i]!;
      run(this.up, from, this.targets[i - 1]!, false, from);
    }
    const s0 = this.targets[0]!;
    run(this.composite, s0, readBuffer, false, s0);
    renderer.autoClear = oldAuto;
  }

  override dispose(): void {
    for (const t of this.targets) t.dispose();
    this.firstDown.dispose();
    this.down.dispose();
    this.up.dispose();
    this.composite.dispose();
    this.quad.dispose();
  }
}
