import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createCellMaterial } from '../src/render/shaders.ts';
import { CELL_RADIUS } from '../src/sim/config.ts';
import { LANES, LANE_WINDOW } from '../src/sim/lanes.ts';

const material = createCellMaterial(CELL_RADIUS, LANES);
const source = material.fragmentShader;

describe('cell floor shader', () => {
  it('is given the lanes the sim uses, component by component', () => {
    const a = material.uniforms.uLaneA!.value as THREE.Vector4[];
    const b = material.uniforms.uLaneB!.value as THREE.Vector4[];
    const c = material.uniforms.uLaneC!.value as THREE.Vector4[];
    expect(a).toHaveLength(LANES.length);
    expect(source).toContain(`#define LANES ${LANES.length}`);
    LANES.forEach((l, i) => {
      expect(a[i]!.toArray()).toEqual([l.a0, l.r0, l.r1, l.half]);
      expect(b[i]!.toArray()).toEqual([l.sweep, l.amp, l.freq, l.phase]);
      expect(c[i]!.x).toBe(l.bright);
      expect(c[i]!.y).toBe(l.dash);
    });
    expect(material.uniforms.uRadius!.value).toBe(CELL_RADIUS);
  });

  it('searches the same window of lanes around a point that the sim tests prove is enough', () => {
    expect(source).toContain(`for (int k = -${LANE_WINDOW.before}; k <= ${LANE_WINDOW.after}; k++)`);
  });

  it('keys no noise or hash on the polar angle, which jumps where it wraps round on the negative x axis', () => {
    for (const line of source.split('\n')) {
      if (/\b(vn|h21|h22)\s*\(/.test(line)) expect(line).not.toMatch(/atan/);
    }
    expect(source.match(/atan\(/g)).toHaveLength(1);
  });
});
