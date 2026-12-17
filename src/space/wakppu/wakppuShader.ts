/**
 * 왁뿌 셰이더(텍스처 파일 없음). 출력은 선형 색(후처리가 sRGB로 바꾼다).
 *  - 껍질: 종류별 무늬(그라데이션·점박이·마블·반짝이·초코 흘림·오로라·무지개·줄무늬) + 왁스 광택(블린 하이라이트)
 *  - 금: 충격마다 보로노이 조각 금(F2−F1) + 방사형 긴 금이 0.3초 동안 퍼진다. 금 사이·큰 충격 가운데는 말랑한 속이 보인다
 */
import { noise3Glsl } from '../shaders';
import { CRACK_MAX } from './crackField';
import { ZONE_COUNT, WAKPPU_TYPES } from './wakppuTypes';

const common = /* glsl */ `
${noise3Glsl}
vec2 wkHash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
vec3 wkHash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
// 2D 보로노이: x = 경계까지 거리 근사(F2 − F1), y = 조각 난수
vec2 wkVoro2(vec2 x) {
  vec2 n = floor(x);
  vec2 f = fract(x);
  float f1 = 8.0;
  float f2 = 8.0;
  vec2 id = n;
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 r = g + wkHash22(n + g) - f;
    float d = dot(r, r);
    if (d < f1) { f2 = f1; f1 = d; id = n + g; }
    else if (d < f2) { f2 = d; }
  }
  return vec2(sqrt(f2) - sqrt(f1), wkHash22(id).x);
}
// 3D 보로노이(공 껍질 조각)
vec2 wkVoro3(vec3 x) {
  vec3 n = floor(x);
  vec3 f = fract(x);
  float f1 = 8.0;
  float f2 = 8.0;
  vec3 id = n;
  for (int k = -1; k <= 1; k++)
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++) {
    vec3 g = vec3(float(i), float(j), float(k));
    vec3 r = g + wkHash33(n + g) - f;
    float d = dot(r, r);
    if (d < f1) { f2 = f1; f1 = d; id = n + g; }
    else if (d < f2) { f2 = d; }
  }
  return vec2(sqrt(f2) - sqrt(f1), wkHash33(id).x);
}
vec3 wkHue(float h) {
  return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
}
// 껍질 색. n: 표면 법선, c: 무늬 중심 축(구역 중심 / 공 꼭대기), v: 시선, s: 큰 무늬 배율,
// fine: 잔무늬(점·반짝이) 밀도(단위 구 기준, 실제 크기에 맞춘다), fade: 멀면 0(잔무늬 깜박임 방지)
vec3 wkShell(vec3 a, vec3 b, float pat, vec3 n, vec3 c, vec3 v, float s, float fine, float fade, float time, out float sparkle) {
  sparkle = 0.0;
  float m = fbm3d(n * 7.0 * s);
  vec3 col = a;
  if (pat < 0.5) {
    // 그라데이션(과일 볼 빛깔): 중심 쪽이 보조색
    col = mix(a, b, smoothstep(0.2, 1.0, dot(n, c)) * 0.65 + (m - 0.5) * 0.25);
  } else if (pat < 1.5) {
    // 점박이(달걀·레몬 껍질·딸기 씨·민트초코 칩)
    float sp = smoothstep(0.6, 0.66, fbm3d(n * 7.0 * fine + 3.1));
    col = mix(a * (0.94 + 0.12 * m), b, mix(0.12, sp, fade));
  } else if (pat < 2.5) {
    // 마블(물감 소용돌이)
    float w = 0.5 + 0.5 * sin(dot(n, vec3(1.0, 1.7, 0.6)) * 14.0 * s + m * 9.0);
    col = mix(a, b, smoothstep(0.25, 0.75, w));
  } else if (pat < 3.5) {
    // 반짝이: 은은한 얼룩 + 반짝 점
    col = mix(a, b, m * 0.8);
    vec3 cell = floor(n * 14.0 * fine);
    vec3 h = wkHash33(cell);
    sparkle = step(0.94, h.x) * (0.55 + 0.45 * sin(time * 4.0 + h.y * 40.0)) * fade;
  } else if (pat < 4.5) {
    // 초코 흘림(세로로 흘러내린 무늬)
    float dr = smoothstep(0.48, 0.56, fbm3d(vec3(n.x * 9.0, n.y * 2.5, n.z * 9.0) * s + 1.7));
    col = mix(a, b, dr);
  } else if (pat < 5.5) {
    // 오로라: 보는 각도에 따라 색이 흐른다(무지갯빛 반사)
    float h = fract(dot(n, v) * 1.3 + m * 0.6 + time * 0.03);
    col = mix(mix(a, b, m), wkHue(h) * 0.7 + 0.35, 0.55);
  } else if (pat < 6.5) {
    // 무지개: 무늬 중심 둘레 각도로 파스텔 무지개
    vec3 t1 = normalize(cross(c, abs(c.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 t2 = cross(c, t1);
    float ang = atan(dot(n, t2), dot(n, t1)) / 6.2832 + 0.5;
    col = mix(wkHue(fract(ang + m * 0.15)), vec3(1.0), 0.45);
  } else {
    // 줄무늬(수박)
    vec3 t1 = normalize(cross(c, abs(c.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 t2 = cross(c, t1);
    float ang = atan(dot(n, t2), dot(n, t1));
    float st = 0.5 + 0.5 * sin(ang * 14.0 + m * 5.0);
    col = mix(a, b, smoothstep(0.35, 0.65, st));
  }
  return col;
}
// 왁스 조명: 감싸는 난반사 + 높은 광택 + 가장자리 빛
vec3 wkLight(vec3 albedo, vec3 n, vec3 v, vec3 sun, float gloss, float sparkle, float rimK) {
  float diff = max(dot(n, sun) * 0.75 + 0.25, 0.0);
  vec3 h = normalize(sun + v);
  float spec = pow(max(dot(n, h), 0.0), mix(40.0, 120.0, gloss)) * mix(0.35, 0.9, gloss);
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0) * rimK;
  return albedo * (diff + 0.3) + vec3(spec) + vec3(1.0, 0.96, 0.9) * sparkle * (0.6 + diff) + albedo * rim * 0.6;
}
`;

export const wakppuVert = /* glsl */ `
varying vec3 vN;
varying vec3 vW;
void main() {
  vN = normalize(position);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/** 공: 로컬 법선(무늬·금) + 월드 법선(조명) */
export const wakppuBallVert = /* glsl */ `
varying vec3 vN;
varying vec3 vW;
varying vec3 vWN;
void main() {
  vN = normalize(position);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vWN = normalize(w.xyz - (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/** 행성 표면 */
export const wakppuPlanetFrag = /* glsl */ `
#define ZN ${ZONE_COUNT}
#define TN ${WAKPPU_TYPES.length}
#define CN ${CRACK_MAX}
uniform vec3 uSunDir;
uniform vec3 uCamPos;
uniform float uRadius;
uniform float uTime;
// uniform 예산을 아끼려고 묶는다: 구역 = (방향 xyz, 종류), 껍질 = (색 rgb, 무늬)
uniform vec4 uZone[ZN];
uniform vec4 uShell[TN];
uniform vec3 uShell2[TN];
uniform vec3 uFill[TN];
uniform vec4 uCrackA[CN];
uniform vec2 uCrackB[CN];
varying vec3 vN;
varying vec3 vW;
${common}
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(uCamPos - vW);
  // 구역(가장 가까운 중심) + 경계(두 구역이 맞붙은 이음매)
  int zi = 0;
  float best = -2.0;
  float second = -2.0;
  for (int i = 0; i < ZN; i++) {
    float d = dot(n, uZone[i].xyz);
    if (d > best) { second = best; best = d; zi = i; }
    else if (d > second) { second = d; }
  }
  int ti = int(uZone[zi].w + 0.5);
  float seam = 1.0 - smoothstep(0.0, 0.0035, best - second);
  float sparkle;
  // 잔무늬: 실제 크기 약 0.15u, 카메라가 40u보다 멀면 서서히 없앤다
  float fade = 1.0 - smoothstep(25.0, 90.0, length(uCamPos - vW));
  vec3 shell = wkShell(uShell[ti].rgb, uShell2[ti], uShell[ti].w, n, uZone[zi].xyz, v, 1.0, uRadius, fade, uTime, sparkle);
  vec3 fill = uFill[ti];
  // ── 금 ──
  float crack = 0.0;
  float edge = 0.0;
  float shard = 0.0;
  for (int i = 0; i < CN; i++) {
    vec2 B = uCrackB[i];
    if (B.x <= 0.0) continue;
    vec4 A = uCrackA[i];
    float maxR = B.x * 1.7;
    float ca = maxR / uRadius;
    float d = dot(n, A.xyz);
    if (d < 1.0 - 0.5 * ca * ca) continue;
    float age = max(0.0, uTime - A.w);
    float grow = 1.0 - exp(-age * 10.0);
    vec3 t1 = normalize(cross(A.xyz, abs(A.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 t2 = cross(A.xyz, t1);
    vec2 p = vec2(dot(n, t1), dot(n, t2)) * uRadius;
    float r = length(p);
    float R0 = B.x * grow;
    float wob = fbm3d(vec3(p * 0.9, B.y * 13.0)) - 0.5;
    float inside = 1.0 - smoothstep(R0 * 0.7, R0 * (1.0 + wob * 0.5), r);
    // 조각: 가운데일수록 잘게
    float scale = mix(4.2, 2.2, smoothstep(0.0, R0 + 0.01, r)) / max(0.6, B.x * 0.55);
    vec2 vo = wkVoro2(p * scale + B.y * 31.0);
    float line = (1.0 - smoothstep(0.02, 0.07, vo.x)) * inside;
    float rim = (1.0 - smoothstep(0.05, 0.16, vo.x)) * inside;
    // 방사형 긴 금(가지)
    float k = 5.0 + floor(fract(B.y * 7.31) * 4.0);
    float ang = atan(p.y, p.x) / 6.2832 * k + B.y * 3.0 + wob * 0.6;
    float u = fract(ang);
    float du = min(u, 1.0 - u) * 6.2832 * r / k;
    float radial = (1.0 - smoothstep(0.03, 0.09, du)) * (1.0 - smoothstep(R0 * 0.9, R0 * 1.7, r)) * step(R0 * 0.25, r) * grow;
    crack = max(crack, max(line, radial));
    edge = max(edge, rim);
    shard = max(shard, inside * (vo.y - 0.5));
    // 큰 충격: 가운데 껍질이 떨어져 나가 속이 드러난다
    crack = max(crack, (1.0 - smoothstep(R0 * 0.16, R0 * 0.24, r)) * step(2.5, B.x) * step(0.6, vo.y));
  }
  // 껍질: 이음매·금 가장자리는 살짝 어둡게(들뜬 조각 그림자), 조각마다 밝기 조금씩 다르게
  vec3 shellCol = shell * (1.0 + shard * 0.22) * (1.0 - edge * 0.28) * (1.0 - seam * 0.35);
  vec3 litShell = wkLight(shellCol, n, v, uSunDir, 0.6, sparkle * (1.0 - crack), 0.4);
  // 속: 말랑한 젤(밝고 더 반짝)
  vec3 litFill = wkLight(fill * 1.05, n, v, uSunDir, 1.0, 0.0, 0.2) + fill * 0.15;
  vec3 col = mix(litShell, litFill, crack);
  gl_FragColor = vec4(col, 1.0);
}`;

/** 커다란 왁뿌볼(공 하나) */
export const wakppuBallFrag = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uCamPos;
uniform float uTime;
uniform vec3 uShellA;
uniform vec3 uShellB;
uniform vec3 uFillC;
uniform float uPatN;
uniform vec3 uUp;
/** 금 진행 0..1(1 = 다 갈라짐), 떨어져 나간 조각 비율 0..1, 맞은 방향(공 로컬), 시드 */
uniform float uProg;
uniform float uPop;
uniform vec3 uHit;
uniform float uSeed;
varying vec3 vN;
varying vec3 vW;
varying vec3 vWN;
${common}
void main() {
  vec3 n = normalize(vN);
  vec3 wn = normalize(vWN);
  vec3 v = normalize(uCamPos - vW);
  float sparkle;
  vec3 shell = wkShell(uShellA, uShellB, uPatN, n, uUp, v, 2.2, 12.0, 1.0, uTime, sparkle);
  float ang = acos(clamp(dot(n, normalize(uHit)), -1.0, 1.0));
  float R0 = uProg * 3.3;
  float wob = fbm3d(n * 3.0 + uSeed) - 0.5;
  float inside = 1.0 - smoothstep(R0 * 0.85, R0 * (1.0 + wob * 0.3) + 0.001, ang);
  vec2 vo = wkVoro3(n * 4.5 + uSeed * 7.0);
  float line = (1.0 - smoothstep(0.02, 0.08, vo.x)) * inside;
  float rim = (1.0 - smoothstep(0.06, 0.18, vo.x)) * inside;
  // 다 갈라지면 조각이 하나둘 떨어져 속이 드러난다
  float gone = step(vo.y, uPop * 0.85) * inside;
  float crack = max(line, gone);
  vec3 sc = shell * (1.0 + (vo.y - 0.5) * 0.2 * inside) * (1.0 - rim * 0.3);
  vec3 litShell = wkLight(sc, wn, v, uSunDir, 0.6, sparkle * (1.0 - crack), 0.5);
  vec3 litFill = wkLight(uFillC * 1.05, wn, v, uSunDir, 1.0, 0.0, 0.3) + uFillC * 0.15;
  gl_FragColor = vec4(mix(litShell, litFill, crack), 1.0);
}`;
