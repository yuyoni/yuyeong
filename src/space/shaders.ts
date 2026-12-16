/** 우주 장면용 GLSL(템플릿 문자열). 모든 천체는 지구 고정 좌표(월드 = 오브젝트 방향)에서 그린다. */

export const noise3Glsl = /* glsl */ `
float h13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float vn3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(h13(i), h13(i + vec3(1,0,0)), u.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), u.x), u.y);
  float b = mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), u.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), u.x), u.y);
  return mix(a, b, u.z);
}
float fbm3d(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += a * vn3(p);
    p = p * 2.03 + 11.7;
    a *= 0.5;
  }
  return s;
}
`;

/** 지구: world-map.png(육지 g>b, 바다 b>g)를 색칠해 쓴다. 낮/밤/황혼, 바다 반사, 야경 */
export const earthVert = /* glsl */ `
varying vec3 vPos;
void main() {
  vPos = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const earthFrag = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uSunDir;
varying vec3 vPos;
${noise3Glsl}
void main() {
  vec3 n = normalize(vPos);
  float lat = asin(clamp(n.y, -1.0, 1.0));
  float lon = atan(n.x, n.z);
  vec2 uv = vec2(lon / 6.2831853 + 0.5, lat / 3.1415927 + 0.5);
  vec4 t = texture2D(uMap, uv);
  float land = smoothstep(-0.01, 0.02, t.g - t.b);
  float alat = abs(lat);
  // 육지: 숲 ↔ 사막 ↔ 극지 눈
  float n1 = fbm3d(n * 5.0);
  float n2 = fbm3d(n * 18.0 + 3.0);
  float dry = smoothstep(0.30, 0.62, n1 + (1.0 - smoothstep(0.1, 0.55, alat)) * 0.12 - alat * 0.1);
  vec3 forest = mix(vec3(0.06, 0.20, 0.07), vec3(0.14, 0.30, 0.10), n2);
  vec3 desert = mix(vec3(0.55, 0.43, 0.25), vec3(0.70, 0.58, 0.36), n2);
  vec3 ground = mix(forest, desert, dry);
  float snow = smoothstep(1.02 + (n2 - 0.5) * 0.18, 1.2, alat);
  ground = mix(ground, vec3(0.92, 0.95, 0.98), snow);
  // 바다: 깊은 곳 ↔ 얕은 곳
  float shallow = smoothstep(0.28, 0.62, t.g);
  vec3 sea = mix(vec3(0.005, 0.045, 0.17), vec3(0.04, 0.38, 0.50), shallow);
  float ice = smoothstep(1.2, 1.34, alat + (n2 - 0.5) * 0.1);
  sea = mix(sea, vec3(0.85, 0.92, 0.97), ice);
  vec3 albedo = mix(sea, ground, land);
  float seaMask = (1.0 - land) * (1.0 - ice);
  // 조명
  float ndl = dot(n, uSunDir);
  float day = smoothstep(-0.06, 0.28, ndl);
  float diff = max(ndl, 0.0);
  vec3 v = normalize(cameraPosition - vPos);
  vec3 hv = normalize(uSunDir + v);
  float spec = pow(max(dot(n, hv), 0.0), 110.0) * seaMask * day;
  vec3 col = albedo * (diff * 1.15 + 0.012);
  col += vec3(1.0, 0.92, 0.78) * spec * 0.9;
  // 황혼대(붉은 띠)
  float tw = exp(-pow(ndl / 0.1, 2.0)) * 0.35;
  col += vec3(1.0, 0.45, 0.2) * tw * (0.3 + land * 0.4);
  // 대기 산란(가장자리 푸른 빛)
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  col += vec3(0.25, 0.5, 1.0) * rim * (0.15 + day * 0.7);
  // 야경(도시 불빛 느낌): 육지 위 작은 점들
  float cities = smoothstep(0.74, 0.9, vn3(n * 90.0) * 0.6 + fbm3d(n * 12.0) * 0.55) * land * (1.0 - snow);
  col += vec3(1.0, 0.72, 0.38) * cities * (1.0 - day) * 1.4;
  gl_FragColor = vec4(col, 1.0);
}`;

export const cloudFrag = /* glsl */ `
uniform vec3 uSunDir;
uniform float uTime;
varying vec3 vPos;
${noise3Glsl}
void main() {
  vec3 n = normalize(vPos);
  // 위도 방향 띠가 약간 흐르게
  float a = uTime * 0.004;
  vec3 q = vec3(n.x * cos(a) - n.z * sin(a), n.y, n.x * sin(a) + n.z * cos(a));
  float c = fbm3d(q * vec3(4.0, 7.0, 4.0) + 2.0) * 0.8 + fbm3d(q * 14.0) * 0.35;
  float alpha = smoothstep(0.52, 0.8, c);
  float ndl = dot(n, uSunDir);
  float lit = smoothstep(-0.12, 0.3, ndl) * 0.95 + 0.03;
  vec3 col = vec3(1.0) * lit;
  col += vec3(1.0, 0.5, 0.25) * exp(-pow(ndl / 0.1, 2.0)) * 0.25;
  gl_FragColor = vec4(col, alpha * 0.85);
}`;

/** 대기 가장자리 글로(뒷면 껍질, 가산 합성) */
export const atmoVert = /* glsl */ `
varying vec3 vWorld;
void main() {
  vWorld = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const atmoFrag = /* glsl */ `
uniform vec3 uSunDir;
uniform float uFade;
varying vec3 vWorld;
void main() {
  vec3 n = normalize(vWorld);
  vec3 v = normalize(cameraPosition - vWorld);
  float rim = clamp(-dot(n, v), 0.0, 1.0);
  float glow = pow(rim, 2.2) * 1.5;
  float sunSide = smoothstep(-0.35, 0.45, dot(n, uSunDir));
  vec3 col = mix(vec3(0.12, 0.28, 0.75), vec3(0.35, 0.65, 1.0), sunSide) * glow * (0.12 + sunSide * 0.88) * uFade;
  gl_FragColor = vec4(col, 1.0);
}`;

/** 달: 마리아(어두운 바다) + 보로노이 크레이터 */
export const moonVert = /* glsl */ `
varying vec3 vN;
void main() {
  vN = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const moonFrag = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uEarthDir;
uniform sampler2D uRabbit;
varying vec3 vN;
// uEarthDir = 지구 쪽 면 중심 = 달토끼 자리. 그 둘레만 은은하게 밝혀 밤에도 토끼 마을이 보이게
${noise3Glsl}
vec3 h33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float crater(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  float d = 9.0;
  for (int z = -1; z <= 1; z++)
  for (int y = -1; y <= 1; y++)
  for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 o = h33(i + g);
    d = min(d, length(g + o - f));
  }
  return d;
}
void main() {
  vec3 n = normalize(vN);
  float maria = smoothstep(0.46, 0.58, fbm3d(n * 2.2 + 5.0));
  float c = crater(n * 11.0);
  float bowl = smoothstep(0.0, 0.34, c);
  float rim = smoothstep(0.30, 0.38, c) * (1.0 - smoothstep(0.38, 0.5, c));
  float c2 = crater(n * 30.0);
  float bowl2 = smoothstep(0.0, 0.3, c2);
  float tex = 0.78 + 0.22 * fbm3d(n * 40.0);
  float albedo = mix(0.62, 0.30, maria) * tex * (0.72 + 0.28 * bowl) * (0.85 + 0.15 * bowl2) + rim * 0.07;
  float ndl = max(dot(n, uSunDir), 0.0);
  float earthshine = max(dot(n, uEarthDir), 0.0) * 0.03;
  // 앞면의 떡방아 토끼 무늬(지구에서 본 방향: 오른쪽 = Y × e, 위 = e × 오른쪽). 실제 달의 "바다"처럼 어둡게
  vec3 e = normalize(uEarthDir);
  vec3 rt = normalize(vec3(e.z, 0.0, -e.x));
  vec3 upv = cross(e, rt);
  vec2 q = vec2(dot(n, rt), dot(n, upv)) / 0.78 * 0.5 + 0.5;
  float face = smoothstep(0.0, 0.25, dot(n, e));
  float bunny = texture2D(uRabbit, vec2(q.x, q.y)).r * face * step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
  albedo *= 1.0 - bunny * 0.62;
  float village = smoothstep(0.9965, 0.99995, dot(n, uEarthDir));
  // 동화 속 달: 햇빛이 없는 쪽도 은은하게 빛난다(지구 쪽 면은 더 밝게 → 토끼 무늬가 언제나 보인다)
  float glow = 0.16 + 0.22 * face;
  vec3 col = vec3(albedo) * (ndl * 1.1 + glow) * vec3(1.0, 0.97, 0.9) + vec3(0.4, 0.55, 1.0) * earthshine * albedo;
  col += vec3(1.0, 0.9, 0.78) * albedo * village * 0.55;
  gl_FragColor = vec4(col, 1.0);
}`;

/**
 * 화성: 녹슨 붉은 사막(fbm), 어두운 고원 무늬, 크레이터, 극관(흰 얼음), 가장자리 먼지 대기.
 * uEarthDir = 지구 쪽 면 중심 = 일론 머스크 기지. 그 둘레를 은은하게 밝혀 밤에도 보이게.
 */
export const marsFrag = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uEarthDir;
uniform vec3 uCamPos;
uniform vec3 uCenter;
uniform float uRadius;
varying vec3 vN;
varying vec3 vW;
${noise3Glsl}
vec3 mh33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float mcrater(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  float d = 9.0;
  for (int z = -1; z <= 1; z++)
  for (int y = -1; y <= 1; y++)
  for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    d = min(d, length(g + mh33(i + g) - f));
  }
  return d;
}
void main() {
  vec3 n = normalize(vN);
  float big = fbm3d(n * 2.6 + 3.0);
  float dark = smoothstep(0.48, 0.62, big);
  float fine = fbm3d(n * 18.0 + 1.0);
  // 선형 색 공간 값(출력 때 sRGB로 밝아진다): 녹슨 붉은 모래 / 어두운 현무암
  vec3 sand = mix(vec3(0.42, 0.10, 0.035), vec3(0.58, 0.19, 0.07), fine);
  vec3 rock = vec3(0.13, 0.035, 0.015);
  vec3 col = mix(sand, rock, dark * 0.8);
  float c = mcrater(n * 9.0);
  col *= 0.8 + 0.2 * smoothstep(0.0, 0.33, c);
  col += vec3(0.08, 0.04, 0.02) * smoothstep(0.30, 0.37, c) * (1.0 - smoothstep(0.37, 0.48, c));
  // 극관(북·남): 경계를 노이즈로 흔든다
  float pole = smoothstep(0.86, 0.92, abs(n.y) + (fbm3d(n * 6.0) - 0.5) * 0.08);
  col = mix(col, vec3(0.82, 0.8, 0.78), pole);
  float ndl = max(dot(n, uSunDir), 0.0);
  float face = max(dot(n, normalize(uEarthDir)), 0.0);
  // 동화풍: 그늘도 완전히 검지 않게, 지구 쪽 면은 조금 더 밝게
  vec3 lit = col * (ndl * 1.05 + 0.1 + 0.1 * face);
  // 기지 둘레 불빛
  float base = smoothstep(0.9965, 0.99995, dot(n, normalize(uEarthDir)));
  lit += vec3(1.0, 0.75, 0.5) * col * base * 0.6;
  // 가장자리 먼지 대기(카메라 시선이 비스듬할수록 주황 안개)
  vec3 v = normalize(uCamPos - vW);
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  // 표면 가까이(걸을 때)는 시선이 늘 비스듬해서 안개를 끈다
  float far = smoothstep(1.3, 2.5, length(uCamPos - uCenter) / uRadius);
  lit += vec3(0.6, 0.22, 0.08) * rim * far * (0.15 + 0.5 * ndl);
  gl_FragColor = vec4(lit, 1.0);
}`;
export const marsVert = /* glsl */ `
varying vec3 vN;
varying vec3 vW;
void main() {
  vN = normalize(position);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
/** 배경: 은하수 띠 + 성운 */
export const skyVert = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const skyFrag = /* glsl */ `
varying vec3 vDir;
${noise3Glsl}
void main() {
  vec3 d = normalize(vDir);
  vec3 bandN = normalize(vec3(0.25, 0.9, 0.35));
  float b = dot(d, bandN);
  float band = exp(-b * b * 14.0);
  float cloudA = fbm3d(d * 3.2 + 1.7);
  float cloudB = fbm3d(d * 7.0 + 9.1);
  float dust = smoothstep(0.35, 0.8, cloudA);
  vec3 col = vec3(0.0025, 0.004, 0.011);
  col += vec3(0.07, 0.085, 0.17) * band * (0.35 + dust);
  col += vec3(0.18, 0.06, 0.20) * band * pow(cloudB, 3.0) * 1.6;
  col += vec3(0.04, 0.11, 0.2) * pow(cloudA, 4.0) * 0.8;
  // 은하수 속 어두운 먼지 띠
  col *= 1.0 - 0.55 * smoothstep(0.55, 0.8, fbm3d(d * 9.0 + 4.0)) * band;
  gl_FragColor = vec4(col, 1.0);
}`;

/** 별: 크기/색/반짝임을 속성으로 */
export const starVert = /* glsl */ `
attribute float aSize;
attribute vec3 aColor;
uniform float uTime;
uniform float uScale;
varying vec3 vColor;
void main() {
  vColor = aColor * (0.85 + 0.15 * sin(uTime * (1.0 + aSize) + position.x * 0.01));
  gl_PointSize = aSize * uScale;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const starFrag = /* glsl */ `
varying vec3 vColor;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(vColor * a * a * 1.6, 1.0);
}`;

/** 주변 우주 먼지: 우주선을 중심으로 상자 안에서 감겨 돌아 속도감을 준다 */
export const dustVert = /* glsl */ `
uniform vec3 uCenter;
uniform float uBox;
uniform float uScale;
varying float vFade;
void main() {
  vec3 p = mod(position - uCenter + uBox * 0.5, uBox) - uBox * 0.5;
  float d = length(p);
  vFade = 1.0 - smoothstep(uBox * 0.25, uBox * 0.5, d);
  vec4 mv = modelViewMatrix * vec4(uCenter + p, 1.0);
  gl_PointSize = clamp(uScale / max(1.0, -mv.z) * 3.0, 1.0, 14.0);
  gl_Position = projectionMatrix * mv;
}`;

export const dustFrag = /* glsl */ `
varying float vFade;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.1, d) * vFade;
  gl_FragColor = vec4(vec3(0.75, 0.85, 1.0) * a * 0.55, 1.0);
}`;
