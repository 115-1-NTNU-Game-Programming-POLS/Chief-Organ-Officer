import { SPEC } from '../sim/index.ts';

// The same curve knots as pressPath in the simulation, used for the warning and the floor cutout.
export const PRESS_PATH_GLSL = /* glsl */ `
  float pressCurve(float q) { return 6.75 * q * q * (1.0 - q); }
  float pressCurveStart(float end) { return max(0.0, end - ${SPEC.press.curveSpan.toFixed(1)}); }
  float pressCurveOffset(float x, float end, float bend) {
    float start = pressCurveStart(end);
    return bend * pressCurve(clamp((x - start) / (end - start), 0.0, 1.0));
  }
  float pressSegmentSq(vec2 p, vec2 a, vec2 b) {
    vec2 s = b - a;
    vec2 d = p - a - s * clamp(dot(p - a, s) / max(dot(s, s), 0.00001), 0.0, 1.0);
    return dot(d, d);
  }
  float pressPathDistance(vec2 p, float end, float front, float origin, float bend) {
    float start = pressCurveStart(end);
    vec2 prev = vec2(min(start, front), 0.0);
    float dsq = pressSegmentSq(p, vec2(origin, 0.0), prev);
    if (front <= start || p.x < start - 8.0) return sqrt(dsq);
    for (int i = 1; i <= ${SPEC.press.curveSteps}; i++) {
      float q = float(i) / ${SPEC.press.curveSteps.toFixed(1)};
      vec2 next = vec2(mix(start, end, q), bend * pressCurve(q));
      if (next.x > front) next = mix(prev, next, (front - prev.x) / (next.x - prev.x));
      dsq = min(dsq, pressSegmentSq(p, prev, next));
      if (next.x >= front - 0.00001) break;
      prev = next;
    }
    return sqrt(dsq);
  }
`;
