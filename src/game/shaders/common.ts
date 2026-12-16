/* 공용 GLSL 조각 */

/** 주기 256의 값 노이즈(오프셋을 25600 모듈러로 넘기면 rebase와 무관하게 이어진다; 스케일은 0.01의 배수) */
export const noiseGlsl = /* glsl */ `
float hash12(vec2 p) {
  p = mod(p, 256.0);
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
vec2 vnoiseGrad(vec2 p) {
  float e = 0.08;
  float n = vnoise(p);
  return vec2(vnoise(p + vec2(e, 0.0)) - n, vnoise(p + vec2(0.0, e)) - n) / e;
}
float fbm3(vec2 p) {
  return vnoise(p) * 0.55 + vnoise(p * 2.03 + 17.0) * 0.3 + vnoise(p * 4.01 + 31.0) * 0.15;
}
`;

/** 보로노이 거리(코스틱용) */
export const voronoiGlsl = /* glsl */ `
vec2 hash22(vec2 p) {
  p = mod(p, 256.0);
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float voronoi(vec2 p, float t) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float md = 8.0;
  for (int y = -1; y <= 1; y++)
  for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = hash22(i + g);
    o = 0.5 + 0.5 * sin(t + 6.2831 * o);
    vec2 r = g + o - f;
    md = min(md, dot(r, r));
  }
  return sqrt(md);
}
float caustics(vec2 p, float t) {
  float a = voronoi(p * 0.5 + vec2(t * 0.05, t * 0.03), t * 0.9);
  float b = voronoi(p * 0.71 + vec2(-t * 0.04, t * 0.06) + 13.0, t * 1.1);
  float c = min(a, b);
  return pow(1.0 - smoothstep(0.0, 0.55, c), 3.0);
}
`;

/** 사용자 정의 안개(수면 위: Exp2, 수중: 수중 안개) */
export const fogGlsl = /* glsl */ `
uniform vec3 uFogColor;
uniform float uFogDensity;
vec3 applyFog(vec3 col, float dist) {
  float f = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  return mix(col, uFogColor, clamp(f, 0.0, 1.0));
}
`;

/** 수중 안개 함수(uUwFogColor, uUwFogDensity 유니폼은 사용처에서 선언) */
export const uwFogFnGlsl = /* glsl */ `
// 수중 안개색의 시선 방향 그라데이션: 올려다보면(수면 쪽) 밝고, 내려다보면 어둡다
vec3 uwFogDir(float viewY) {
  return uUwFogColor * mix(1.0, 1.4, smoothstep(-0.6, 0.9, viewY));
}
vec3 uwFog(vec3 col, float dist, float viewY) {
  float f = 1.0 - exp(-pow(dist * uUwFogDensity, 2.0));
  return mix(col, uwFogDir(viewY), clamp(f, 0.0, 1.0));
}
`;

/** 수면 위/수중 안개를 uUnderwater로 블렌드 */
export const sceneFogGlsl = /* glsl */ `
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uUwFogColor;
uniform float uUwFogDensity;
uniform float uUnderwater;
${uwFogFnGlsl}
vec3 sceneFog(vec3 col, float dist, float viewY) {
  float fa = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  float fu = 1.0 - exp(-pow(dist * uUwFogDensity, 2.0));
  vec3 above = mix(col, uFogColor, clamp(fa, 0.0, 1.0));
  vec3 below = mix(col, uwFogDir(viewY), clamp(fu, 0.0, 1.0));
  return mix(above, below, uUnderwater);
}
`;
