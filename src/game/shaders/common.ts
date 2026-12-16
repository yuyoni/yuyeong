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

/**
 * 수중 안개(05 문서 5.2): 거리 + 높이 안개 + 시선 방향 3색 그라데이션. FogExp2 대신 모든 커스텀 셰이더가 공유한다.
 * 사용처에서 uUwFogColor(수평색), uSunDir, (cameraPosition)을 제공해야 한다. 배경 구도 같은 uwFogDir을 쓴다.
 */
export const uwFogFnGlsl = /* glsl */ `
uniform vec3 uUwFogUp;
uniform vec3 uUwFogDown;
uniform float uUwDeep;
uniform float uUwSun;
// 가시거리: 안개 90% 거리 얕은 곳(< 20m) 110u → 깊이 100에서 60u (palette.ts uwFogDensity와 같은 식)
float uwDensityAt(float depth) {
  return 1.5174 / mix(110.0, 60.0, smoothstep(20.0, 100.0, depth));
}
// 위: 밝은 청록(태양 쪽 더 밝게) → 수평 → 아래: 깊은 남색(바닥이 안 보이는 깊은 바다면 더 어둡게)
vec3 uwFogDir(vec3 dir) {
  vec3 down = uUwFogDown * (1.0 - 0.45 * uUwDeep);
  vec3 c = dir.y >= 0.0
    ? mix(uUwFogColor, uUwFogUp, smoothstep(0.0, 0.9, dir.y))
    : mix(uUwFogColor, down, smoothstep(0.0, 0.75, -dir.y));
  float s = pow(max(dot(dir, uSunDir), 0.0), 6.0) * smoothstep(-0.2, 0.6, dir.y);
  return c * (1.0 + 0.45 * s * uUwSun);
}
// 거리 + 높이 안개: 시선 경로의 평균 깊이로 밀도를 정한다(깊은 곳을 지나는 시선일수록 진함)
vec3 uwFog(vec3 col, vec3 fragPos) {
  vec3 d = fragPos - cameraPosition;
  float dist = length(d);
  vec3 dir = d / max(dist, 1e-3);
  float k = uwDensityAt(max(0.0, -0.5 * (cameraPosition.y + fragPos.y)));
  float f = 1.0 - exp(-pow(dist * k, 2.0));
  return mix(col, uwFogDir(dir), clamp(f, 0.0, 1.0));
}
`;

/** 수면 위/수중 안개를 uUnderwater로 블렌드(uSunDir은 사용처에서 선언) */
export const sceneFogGlsl = /* glsl */ `
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uUwFogColor;
uniform float uUwFogDensity;
uniform float uUnderwater;
${uwFogFnGlsl}
vec3 sceneFog(vec3 col, vec3 fragPos) {
  float dist = length(fragPos - cameraPosition);
  float fa = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  vec3 above = mix(col, uFogColor, clamp(fa, 0.0, 1.0));
  return mix(above, uwFog(col, fragPos), uUnderwater);
}
`;
