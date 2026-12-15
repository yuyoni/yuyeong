/** 화면 공간 이펙트 셰이더(물살 타기 스피드 라인) */
export const speedLinesVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const speedLinesFragment = /* glsl */ `
uniform float uAmount;
uniform float uTime;
uniform float uAspect;
varying vec2 vUv;
float h11(float x) { return fract(sin(x * 127.1) * 43758.5453); }
void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  float r = length(p);
  float ang = atan(p.y, p.x);
  float n = 160.0;
  float id = floor((ang / 6.2831853 + 0.5) * n);
  float rnd = h11(id);
  // 각 줄은 바깥으로 흘러가는 짧은 선분
  float flow = fract(rnd * 7.0 - uTime * (1.2 + rnd * 1.5));
  float seg = smoothstep(0.0, 0.15, flow) * smoothstep(0.6, 0.3, flow);
  float width = 1.0 - smoothstep(0.0, 0.14, abs(fract((ang / 6.2831853 + 0.5) * n) - 0.5) * 2.0);
  float radial = smoothstep(0.38, 0.85, r);
  float a = seg * width * radial * step(0.7, rnd) * uAmount * 0.22;
  gl_FragColor = vec4(vec3(0.92, 0.98, 1.0), a);
}
`;
