/**
 * 수면 셰이더(05 문서 4절). 근거리(NEAR)와 수평선 링(HORIZON)이 같은 코드를 define으로 분기한다.
 *
 * 격자무늬를 없애기 위한 구조(05 문서 4.6):
 * - 정점: 기하 변위만. 정점 간격의 4배보다 짧은 파는 변위에서 빼서(대역 제한) 삼각형이 파를 표현하지 못해 생기는
 *   각진 면이 없다. 대역 제한 거리 함수는 두 메시가 같은 식(월드 좌표, 수면 중심 거리)이라 이음새가 없다.
 * - 픽셀: 노멀·높이·Jacobian을 모든 파에서 다시 계산한다(정점 보간에 의존하지 않음). 픽셀 크기보다 짧은 파는
 *   걸러서 앨리어싱이 없다. 디테일 노멀은 그래디언트 노이즈 4스케일(회전·흐름이 모두 다름).
 * - 최종 색에 해시 디더링(±0.5/255)으로 색 띠를 없앤다.
 */
import { DoubleSide, ShaderMaterial, UniformsLib, UniformsUtils } from 'three';
import { MAX_WAVES } from '@/src/game/ocean/gerstner';
import { waveFactorGlsl } from '@/src/weather/waveParams';
import { modGlsl } from '@/src/game/ocean/spectrum';
import { fogGlsl, noiseGlsl, uwFogFnGlsl, voronoiGlsl } from './common';
import { shorelineGlsl } from './shoreline';
import { shared } from './uniforms';
import { currentWaterView, waterViewIndex } from '@/src/lib/debugParams';

/** 파 배열 uniform 선언(정점·픽셀 공용) */
const waveUniforms = /* glsl */ `
#define MAX_WAVES ${MAX_WAVES}
uniform vec3 uWaves[MAX_WAVES];   // dx, dz, k
uniform float uWaveA[MAX_WAVES];
uniform float uWaveQ[MAX_WAVES];
uniform float uPhase[MAX_WAVES];
uniform vec2 uWaveMod[MAX_WAVES];
uniform int uWaveCount;
uniform vec2 uWaveAnchor;
uniform float uChopCap;
uniform float uGridStep;
uniform vec2 uOceanCenter;

/** 정점 변위 대역 제한: 정점 간격 s(수면 중심에서 멀수록 성김)의 2~4배 파장에서 0 → 1 */
float bandLimit(float k, vec2 xz) {
  float s = max(uGridStep, distance(xz, uOceanCenter) * 0.045);
  return smoothstep(2.0, 4.0, 6.2831853 / (k * s));
}
`;

const vertex = /* glsl */ `
uniform float uTime;
uniform sampler2D uFieldTex;
uniform vec2 uFieldOrigin;
uniform float uFieldSize;
uniform float uHalfSize;
uniform float uMaxHeight;
uniform vec2 uNoiseOffset;
${waveUniforms}

varying vec3 vWorld;
varying vec2 vRef;
varying float vDamp;
varying float vSteep;
varying float vCoast;
varying float vDepthM;
varying float vShoreH;
varying float vBand;
varying vec2 vShoreDir;
${noiseGlsl}
${voronoiGlsl}
${waveFactorGlsl}
${modGlsl}
${shorelineGlsl}

vec2 fieldAt(vec2 xz) {
  vec2 uv = (xz - uFieldOrigin) / uFieldSize;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec2(5000.0, 0.4);
  return texture2D(uFieldTex, uv).rg;
}

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec2 xz = wp.xz;
  vec2 field = fieldAt(xz);
  vCoast = field.r;
  vDepthM = field.g * 11000.0;
  // 최종 진폭 = 날씨 파고 × 해안 계수 × 공간 변화(세트파) × 파별 변조. CPU(gerstner.ts)와 같은 식
  float damp = coastFactor(field.r) * setFactor(xz);
  float steep = coastSteepness(field.r);
  vec2 mn = modNoise(xz);

  float shoreH = 0.0;
  vShoreDir = vec2(0.0);
#ifdef NEAR
  // 해안 파도(shoreline.ts)는 근거리에만: 가장자리 20u에서 0으로(링과 높이 연속)
  float edge = 1.0 - smoothstep(uHalfSize - 20.0, uHalfSize, max(abs(position.x), abs(position.z)));
  if (field.r < 80.0 && field.r > -25.0) {
    shoreH = shoreWave(xz + uNoiseOffset, field.r, uTime, shoreStrength(xz, uMaxHeight)).x * edge;
    vec2 g = vec2(fieldAt(xz + vec2(3.0, 0.0)).r - fieldAt(xz - vec2(3.0, 0.0)).r,
                  fieldAt(xz + vec2(0.0, 3.0)).r - fieldAt(xz - vec2(0.0, 3.0)).r);
    vShoreDir = -g / max(length(g), 1e-3);
  }
#endif

  vec3 disp = vec3(0.0);
  float band = 0.0;
  for (int i = 0; i < MAX_WAVES; i++) {
    if (i >= uWaveCount) break;
    vec3 w = uWaves[i];
    float bl = bandLimit(w.z, xz);
    band += bl;
    if (bl <= 0.0) continue;
    float a = uWaveA[i] * damp * modFactor(uWaveMod[i], mn) * bl;
    float q = min(uChopCap, uWaveQ[i] * steep);
    float f = w.z * (w.x * (xz.x - uWaveAnchor.x) + w.y * (xz.y - uWaveAnchor.y)) + uPhase[i];
    float c = cos(f);
    disp.x += w.x * q * a * c;
    disp.y += a * sin(f);
    disp.z += w.y * q * a * c;
  }
  disp.y += shoreH;
  wp.xyz += disp;
  vRef = xz;
  vDamp = damp;
  vSteep = steep;
  vShoreH = shoreH;
  vBand = band / max(1.0, float(uWaveCount));
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const fragment = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunIntensity;
uniform float uNight;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform vec2 uNoiseOffset;
uniform float uUnderwater;
uniform vec3 uUwFogColor;
uniform float uUwFogDensity;
uniform float uFoamThreshold;
uniform float uMaxHeight;
uniform float uHeightScale;
uniform float uRain;
uniform float uCloud;
uniform vec4 uWindFrame;
uniform float uWind;
uniform int uDetailLayers;
uniform int uWaterView;
${waveUniforms}

varying vec3 vWorld;
varying vec2 vRef;
varying float vDamp;
varying float vSteep;
varying float vCoast;
varying float vDepthM;
varying float vShoreH;
varying float vBand;
varying vec2 vShoreDir;

${noiseGlsl}
${voronoiGlsl}
${waveFactorGlsl}
${modGlsl}
${shorelineGlsl}
${fogGlsl}
${uwFogFnGlsl}

// 그래디언트 노이즈 + 해석적 도함수(값, d/dx, d/dy). 격자 256 주기(hash12)
vec2 grad2(vec2 i) {
  float a = hash12(i) * 6.2831853;
  return vec2(cos(a), sin(a));
}
vec3 gnoised(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec2 ga = grad2(i);
  vec2 gb = grad2(i + vec2(1.0, 0.0));
  vec2 gc = grad2(i + vec2(0.0, 1.0));
  vec2 gd = grad2(i + vec2(1.0, 1.0));
  float va = dot(ga, f);
  float vb = dot(gb, f - vec2(1.0, 0.0));
  float vc = dot(gc, f - vec2(0.0, 1.0));
  float vd = dot(gd, f - vec2(1.0, 1.0));
  float k = va - vb - vc + vd;
  return vec3(
    va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * k,
    ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (u.yx * k + vec2(vb, vc) - va)
  );
}

// 3-4-5 회전(성분이 ±0.6/±0.8이라 스케일이 0.05의 배수면 25600 모듈러 연속성이 유지된다)
const mat2 ROT_A = mat2(0.6, 0.8, -0.8, 0.6);
const mat2 ROT_B = mat2(0.8, -0.6, 0.6, 0.8);
const mat2 ROT_C = mat2(-0.6, 0.8, -0.8, -0.6);

/** 디테일 노멀 한 층: 월드 기울기(∂h/∂x, ∂h/∂z) = 세기 × Rᵀ∇n */
vec2 detailLayer(vec2 p, mat2 R, float scale, vec2 flow, float strength) {
  vec3 n = gnoised(R * p * scale + flow * uTime);
  return strength * (n.yz * R);
}

// 태양 반짝임: 셀마다 무작위 마이크로 면(기울기 ±0.35)이 태양을 정반사하면 작은 점으로 깜빡인다
float glint(vec2 q, vec3 N, vec3 V, float rate) {
  vec2 c = floor(q);
  float h = hash12(c);
  float tt = uTime * rate * (0.6 + 0.8 * h) + h * 20.0;
  float id = floor(tt);
  vec2 m = vec2(hash12(c + 3.1 + id), hash12(c + 7.7 + id)) * 2.0 - 1.0;
  vec3 Nm = normalize(N + vec3(m.x, 0.0, m.y) * 0.35);
  float s = pow(max(dot(reflect(-V, Nm), uSunDir), 0.0), 900.0);
  vec2 off = vec2(hash12(c + 11.3 + id), hash12(c + 5.9 + id)) * 0.6 + 0.2;
  float px = max(fwidth(q.x), fwidth(q.y));
  float r = length(fract(q) - off);
  float dotMask = 1.0 - smoothstep(0.04, 0.04 + px * 1.3, r);
  return s * dotMask * sin(fract(tt) * 3.14159);
}

vec3 skyColor(vec3 dir) {
  float h = clamp(dir.y, 0.0, 1.0);
  return mix(uSkyHorizon, uSkyZenith, pow(h, 0.5));
}

void main() {
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  vec2 p = vRef + uNoiseOffset;
  // 픽셀 하나가 덮는 월드 길이(파·노이즈 앨리어싱 필터)
  float fp = max(length(fwidth(vRef)), 1e-4);

  // ───── 1. 파도(픽셀 단위 Gerstner): 높이·노멀·Jacobian ─────
  vec2 mn = modNoise(vRef);
  float hgt = 0.0, sxx = 0.0, szz = 0.0, sxz = 0.0, nx = 0.0, nz = 0.0;
  for (int i = 0; i < MAX_WAVES; i++) {
    if (i >= uWaveCount) break;
    vec3 w = uWaves[i];
    // 파장이 픽셀 4개보다 짧으면 흐리게(→ 거칠기로 넘김), 2개보다 짧으면 0
    float aa = 1.0 - smoothstep(0.25, 0.5, fp * w.z / 6.2831853);
    if (aa <= 0.0) continue;
    float a = uWaveA[i] * vDamp * modFactor(uWaveMod[i], mn) * aa;
    float q = min(uChopCap, uWaveQ[i] * vSteep);
    float f = w.z * (w.x * (vRef.x - uWaveAnchor.x) + w.y * (vRef.y - uWaveAnchor.y)) + uPhase[i];
    float s = sin(f);
    float c = cos(f);
    hgt += a * s;
    float ka = w.z * a;
    sxx += w.x * w.x * q * ka * s;
    szz += w.y * w.y * q * ka * s;
    sxz += w.x * w.y * q * ka * s;
    nx += w.x * ka * c;
    nz += w.y * ka * c;
  }
  vec3 Ng = normalize(cross(vec3(-sxz, nz, 1.0 - szz), vec3(1.0 - sxx, nx, -sxz)));
  float jac = (1.0 - sxx) * (1.0 - szz) - sxz * sxz;
  float height = (hgt + vShoreH) / uHeightScale;

  // ───── 2. 바람: 돌풍 패치(cat's paw)·슬릭·바람 줄무늬 ─────
  // 바람 좌표계(풍하, 직각). 원점 이동량은 CPU가 25600 모듈러로 넘긴다 → 노이즈 스케일은 0.01의 배수
  vec2 wc = vec2(dot(vWorld.xz, uWindFrame.xy), -vWorld.x * uWindFrame.y + vWorld.z * uWindFrame.x) + uWindFrame.zw;
  float windAmt = smoothstep(1.5, 9.0, uWind);
  // 돌풍 패치: 20~60u, 경계가 또렷하고 풍하로 빠르게 지나간다. 색은 그대로, 잔물결·거칠기만 바뀐다
  vec2 gq = vec2(wc.x - uTime * (1.5 + uWind * 0.7), wc.y) * 0.03;
  float gustN = vnoise(gq + 11.0) * 0.6 + vnoise(gq * 2.0 + 5.0) * 0.4;
  float gust = smoothstep(0.58, 0.63, gustN) * (0.3 + 0.7 * windAmt) * step(1.0, uWind);
  // 슬릭: 바람 방향으로 길쭉하고 매끈한 줄(풍속 6~11에서 사라짐)
  float slickN = vnoise(vec2(wc.x * 0.01 - uTime * 0.004, wc.y * 0.04) + 37.0);
  float slick = smoothstep(0.66, 0.78, slickN) * (1.0 - gust) * (1.0 - smoothstep(6.0, 11.0, uWind));

  // ───── 3. 디테일 노멀 4스케일(≈0.6u, 2.2u, 10u, 33u) ─────
  float far = smoothstep(150.0, 1800.0, dist);
  float rip = (0.55 + 0.45 * windAmt) * (1.0 + 1.3 * gust) * (1.0 - 0.75 * slick);
  vec2 dn = vec2(0.0);
  // 각 층: 픽셀 크기 대비 너무 촘촘하면 사라진다(대신 거칠기 ↑)
  float w0 = 1.0 - smoothstep(0.25, 0.5, fp * 1.65);
  float w1 = 1.0 - smoothstep(0.25, 0.5, fp * 0.45);
  float w2 = 1.0 - smoothstep(0.25, 0.5, fp * 0.10);
  float w3 = 1.0 - smoothstep(0.25, 0.5, fp * 0.03);
  if (uDetailLayers >= 4 && w0 > 0.0) dn += detailLayer(p, ROT_A, 1.65, vec2(0.55, 0.37), 0.22 * rip * w0);
  if (w1 > 0.0) dn += detailLayer(p, ROT_B, 0.45, vec2(-0.19, 0.24), 0.20 * rip * w1);
  if (uDetailLayers >= 3 && w2 > 0.0) dn += detailLayer(p, ROT_C, 0.10, vec2(0.045, -0.06), 0.16 * (1.0 - 0.5 * slick) * w2);
  if (w3 > 0.0) dn += detailLayer(p.yx, mat2(1.0), 0.03, vec2(0.017, 0.012), 0.10 * w3);
  vec3 N = normalize(Ng + vec3(-dn.x, 0.0, -dn.y));
  // 거칠기: 사라진 잔물결(먼 곳·픽셀보다 작은 파), 돌풍 패치에서 ↑, 슬릭에서 ↓
  float rough = clamp(0.12 + far * 0.55 + (1.0 - w0) * 0.15 + gust * 0.55 + windAmt * 0.15 - slick * 0.35, 0.0, 1.0);

  // 빗방울 링: 셀마다 무작위 위치에서 퍼지는 고리(가까운 곳만)
  if (uRain > 0.01 && dist < 70.0) {
    vec2 rp = p * 2.5;
    vec2 rippleN = vec2(0.0);
    for (int L = 0; L < 2; L++) {
      vec2 q = rp + float(L) * 17.3;
      vec2 cell = floor(q);
      vec2 f = fract(q);
      float h = hash12(cell + float(L) * 3.1);
      float t = fract(uTime * (0.9 + h * 0.6) + h * 7.0);
      vec2 c = vec2(0.25 + 0.5 * hash12(cell + 1.7), 0.25 + 0.5 * hash12(cell + 9.2));
      vec2 d = f - c;
      float r = length(d);
      float ring = sin((r - t * 0.45) * 40.0) * smoothstep(0.08, 0.0, abs(r - t * 0.45)) * (1.0 - t);
      rippleN += (d / max(r, 1e-3)) * ring * step(h, 0.2 + uRain * 0.4);
    }
    N = normalize(N + vec3(rippleN.x, 0.0, rippleN.y) * 0.15 * uRain * (1.0 - smoothstep(15.0, 50.0, dist)));
  }

  vec3 col;
  float F = 0.0;
  float foam = 0.0;
  if (gl_FrontFacing || uUnderwater < 0.5) {
    if (!gl_FrontFacing) N = -N;
    // ───── 수면 위에서 본 물 ─────
    float NdV = max(dot(N, V), 0.0);
    // 프레넬(Schlick, F0 0.02): 수직으로 봐도 최소 2% 하늘 반사
    F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
    // 반사 노멀: 수평선 쪽은 기하 노멀로(하늘 반사가 길게 늘어진 매끈한 띠)
    vec3 Nr = normalize(mix(N, Ng, far * 0.85));
    vec3 R = reflect(-V, Nr);
    R.y = abs(R.y);
    float sunAmt = uSunIntensity;
    vec3 refl = skyColor(R);
    refl = mix(refl, vec3(dot(refl, vec3(0.299, 0.587, 0.114))) * 0.85, uCloud * 0.6);
    float moonDot = max(dot(R, normalize(vec3(-uSunDir.x, 0.45, -uSunDir.z))), 0.0);
    float moon = (pow(moonDot, 300.0) * 1.5 + pow(moonDot, 24.0) * 0.12) * uNight * (1.0 - uCloud);
    float sunVis = 1.0 - uCloud * 0.85;
    // 태양: 큰 하이라이트 하나가 아니라 반짝임 수천 개(마이크로 면) + 약한 본 하이라이트
    float rs = max(dot(R, uSunDir), 0.0);
    float lobe = pow(rs, mix(110.0, 20.0, rough));
    float spec = pow(rs, mix(2400.0, 600.0, rough)) * mix(1.6, 0.5, rough) * sunAmt * sunVis;
    float specWide = lobe * 0.05 * sunAmt * sunVis;
    float glit = 0.0;
    if (sunAmt * sunVis > 0.02 && dist < 1500.0) {
      // 태양 쪽: 로브 안에서 강하게. 위에서 볼 때도 약하게(마이크로 면이 태양을 향하면)
      float gl = glint(p * 1.65, N, V, 3.1) * (1.0 - smoothstep(25.0, 90.0, dist));
      gl += glint(p * 0.45 + 17.0, N, V, 1.9) * smoothstep(20.0, 70.0, dist) * (1.0 - smoothstep(300.0, 1500.0, dist));
      glit = gl * (0.25 + 6.0 * lobe) * 3.0 * sunAmt * sunVis * (0.6 + 0.6 * windAmt + 0.6 * gust);
    }

    // 굴절/물색: 해안이 가깝고 얕을수록 얕은 색
    float shallow = (1.0 - smoothstep(0.0, 260.0, vCoast)) * (1.0 - smoothstep(4.0, 120.0, vDepthM));
    vec3 water = mix(uDeepColor, uShallowColor, shallow);
    // 대규모 색 변화: 300~900u 저주파(파 변조와 같은 노이즈)로 ±8%만
    water *= 1.0 + 0.08 * (0.6 * mn.x + 0.4 * mn.y);
    // 골은 짙은 남색(#0A2740), 마루는 서브서피스 청록(#1E8C9A). 높이와 기울기로 섞어 파 형태가 색으로 읽힌다
    float slope = 1.0 - Ng.y;
    float troughW = (1.0 - smoothstep(-0.9, 0.1, height)) * (1.0 - shallow);
    water = mix(water, vec3(0.0030, 0.0203, 0.0513), troughW * 0.75);
    float back = pow(max(dot(V, -vec3(uSunDir.x, 0.0, uSunDir.z)), 0.0), 2.0);
    // 넓은 높이 성분은 1/3로(위에서 보면 흐릿한 청록 얼룩이 됐다), 가파른 마루 앞면(기울기) 위주
    float crestW = (smoothstep(0.55, 1.3, height) * 0.33 + smoothstep(0.06, 0.28, slope) * 0.7) * (1.0 - far);
    vec3 sss = vec3(0.0129, 0.262, 0.323) * crestW * (0.35 + 0.9 * back);
    float diffuse = 0.35 + 0.65 * max(dot(N, uSunDir), 0.0);
    float lit = mix(0.35, 1.0, sunAmt) * diffuse + 0.05;
    water = water * lit + sss * mix(0.15, 1.0, sunAmt);
    water = max(water, vec3(0.0165, 0.0501, 0.0907) * 0.85);
    // 물가: 물 두께에 따라 얕은 색 램프 → 아주 얇으면 젖은 모래
    float thick = vWorld.y - shoreFloorY(vCoast, vDepthM);
    float sandShow = 0.0;
    if (thick < 6.0) {
      vec3 ramp = mix(vec3(0.212, 0.745, 0.672), vec3(0.0137, 0.462, 0.539), smoothstep(0.3, 5.0, thick));
      water = mix(ramp * lit, water, smoothstep(2.0, 6.0, thick));
      sandShow = 1.0 - smoothstep(0.05, 0.8, thick);
      water = mix(water, vec3(0.378, 0.314, 0.178) * lit, sandShow);
    }

    // 하늘 조각: 잔물결 면이 기울수록 하늘을 더 비춘다(위에서 볼 때도 질감이 읽히게). 기하 노멀 대비 기울기만 사용
    float facet = 1.0 - dot(N, Ng);
    F = min(1.0, F + smoothstep(0.004, 0.05, facet) * 0.055 * (1.0 - far));
    col = mix(water, refl, F * (1.0 - 0.7 * sandShow)) + uSunColor * (spec + specWide + glit) + vec3(0.6, 0.7, 0.9) * moon;

    // ───── 거품 ─────
    vec2 pw = p + vec2(vnoise(p * 0.13 + 4.0), vnoise(p * 0.13 - 9.0)) * 6.0;
    float n1 = vnoise(pw * 0.5 + uTime * 0.2) * 0.6 + vnoise(pw * 1.9 - uTime * 0.3) * 0.4;
    // 마루 포말: 픽셀 Jacobian(수면이 접히려는 곳). 바람이 셀수록 임계값이 올라간다
    float crestFoam = smoothstep(uFoamThreshold - 0.2, uFoamThreshold - 0.45, jac) * smoothstep(0.5, 0.8, n1) * smoothstep(0.2, 0.7, height);
    // 바람 줄무늬(풍속 5 이상): 바람 방향으로 길게 늘어진 가는 거품 줄
    float streak = 0.0;
    float stAmt = smoothstep(5.0, 10.0, uWind);
    if (stAmt > 0.0 && dist < 900.0) {
      // 폭 ~0.3u의 가는 줄(넓으면 위에서 볼 때 흐릿한 안개 띠가 된다) + 잔거품으로 끊어 레이스처럼
      vec2 sq = vec2(wc.x * 0.03 - uTime * 0.03, wc.y * 1.2);
      // 그래디언트 노이즈: 값 노이즈는 늘이면 격자 계단(톱니)이 보인다
      float sn = 0.5 + 0.75 * (gnoised(sq + 3.0).x * 0.7 + gnoised(sq * vec2(2.0, 1.0) + 19.0).x * 0.3);
      float grain = smoothstep(-0.15, 0.25, gnoised(p * 3.1 + 11.0).x);
      streak = smoothstep(0.78, 0.9, sn) * grain * smoothstep(0.3, 0.7, vnoise(wc * 0.05 + 7.0)) * stAmt * 0.4 * (1.0 - smoothstep(400.0, 900.0, dist));
    }
    // 해안 거품(shoreline.ts)
    float coastFoam = 0.0;
    if (vCoast < 80.0 && vCoast > -25.0) {
      vec4 sw = shoreWave(p, vCoast, uTime, shoreStrength(vWorld.xz, uMaxHeight));
      coastFoam = shoreFoamMask(sw.y, shoreFoamPattern(p, uTime, vShoreDir));
      coastFoam = max(coastFoam, sandShow * (1.0 - sandShow) * 2.4 * smoothstep(0.35, 0.75, shoreFoamPattern(p * 1.7, uTime, vShoreDir)));
    }
    // 흰 물마루(풍속 7 이상): 셀마다 불규칙하게 생겨 3~5초에 걸쳐 레이스처럼 흩어진다
    float whitecap = 0.0;
    float wcAmt = smoothstep(7.0, 13.0, uWind);
    if (wcAmt > 0.0 && dist < 1500.0) {
      vec2 q = vec2(wc.x - uTime * (1.2 + uWind * 0.12), wc.y) * 0.07;
      vec2 c = floor(q);
      vec2 f = fract(q);
      float h = hash12(c + 51.0);
      float cyc = 9.0 + 7.0 * h;
      float tl = mod(uTime + h * 40.0, cyc);
      float life = 3.0 + 2.0 * hash12(c + 13.0);
      float born = smoothstep(0.0, 0.35, tl);
      float fade = 1.0 - smoothstep(0.35, 0.35 + life, tl);
      float alive = step(hash12(c + 77.0), 0.15 + 0.3 * wcAmt);
      vec2 cc = vec2(0.35, 0.35) + 0.3 * vec2(hash12(c + 5.0), hash12(c + 9.0));
      vec2 d = (f - cc) * vec2(1.6, 0.8);
      float edgeN = vnoise(p * 0.9 + c * 3.0) * 0.1;
      float blob = 1.0 - smoothstep(0.05, 0.2 + edgeN, length(d) * (1.0 + (1.0 - fade) * 0.5));
      float lace = smoothstep(0.3, 0.7, vnoise(p * 0.8 + h * 9.0) * 0.6 + vnoise(p * 2.4 - h * 5.0) * 0.4);
      whitecap = blob * born * fade * alive * mix(lace, 1.0, fade * fade) * smoothstep(-0.6, 0.1, height)
               * wcAmt * (1.0 - smoothstep(700.0, 1500.0, dist));
    }
    foam = clamp(crestFoam + coastFoam + whitecap + streak, 0.0, 1.0);
    vec3 foamCol = vec3(0.902, 0.969, 0.976) * mix(0.15, 1.0, sunAmt + 0.1);
    col = mix(col, foamCol, foam * 0.8);

    col = applyFog(col, dist);
  } else {
    // ───── 수중에서 올려다본 수면(아랫면): 스넬의 창 ─────
    vec3 D = -V;
    float cosI = clamp(dot(D, N), 0.0, 1.0);
    float angle = acos(cosI);
    const float CRIT = 0.8482;   // 48.6°
    const float SOFT = 0.0524;   // 3°
    float inWindow = 1.0 - smoothstep(CRIT - SOFT, CRIT, angle);
    vec3 refr = refract(D, -N, 1.33);
    vec3 rdir = dot(refr, refr) > 1e-4 ? normalize(refr) : vec3(0.0, 1.0, 0.0);
    vec3 skyIn = mix(uSkyZenith, skyColor(rdir), 0.55) * 0.8;
    float sd = max(dot(rdir, uSunDir), 0.0);
    float gl = step(0.62, vnoise(p * 3.1 + uTime * 1.7)) * pow(sd, 90.0);
    float sun = (pow(sd, 900.0) * 6.0 + gl * 1.6) * uSunIntensity * (1.0 - uCloud * 0.85);
    skyIn += uSunColor * sun;
    float camDepth = max(0.0, -cameraPosition.y);
    float nearSurf = 1.0 - smoothstep(0.0, 8.0, camDepth);
    vec3 tir = uwFogDir(vec3(0.0, -1.0, 0.0)) * 0.9 * (1.0 + 0.35 * nearSurf * (0.6 + 0.4 * vnoise(p * 0.9 + uTime * 0.6)));
    float ring = exp(-pow((angle - CRIT) / SOFT, 2.0)) * 0.22;
    col = mix(tir, skyIn, inWindow) + vec3(0.6, 0.9, 0.95) * ring * (0.3 + 0.7 * uSunIntensity);
    col = uwFog(col, vWorld);
  }

  // 진단 뷰(?debug=1&water=)
  if (uWaterView == 1) col = N * 0.5 + 0.5;
  else if (uWaterView == 2) {
#ifdef NEAR
    vec3 tint = vec3(0.15, 0.45, 1.0);
#else
    vec3 tint = vec3(1.0, 0.55, 0.15);
#endif
    // 밝기 = 정점 변위에 쓰인 파 비율(대역 제한 LOD), 줄무늬 = 50u 거리 링
    col = tint * (0.25 + 0.75 * vBand) * (0.85 + 0.15 * step(0.5, fract(distance(vRef, uOceanCenter) / 50.0)));
  }
  else if (uWaterView == 3) col = vec3(F);
  else if (uWaterView == 4) col = vec3(clamp(height * 0.5 + 0.5, 0.0, 1.0));
  else if (uWaterView == 5) col = vec3(foam);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // 디더링 ±0.5/255(색 띠 제거)
  gl_FragColor.rgb += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
}
`;

export function createWaterMaterial(kind: 'near' | 'horizon', halfSize: number): ShaderMaterial {
  const view = currentWaterView();
  const m = new ShaderMaterial({
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.common),
      uTime: shared.uTime,
      uSunDir: shared.uSunDir,
      uSunColor: shared.uSunColor,
      uSunIntensity: shared.uSunIntensity,
      uNight: shared.uNight,
      uSkyZenith: shared.uSkyZenith,
      uSkyHorizon: shared.uSkyHorizon,
      uFogColor: shared.uFogColor,
      uFogDensity: shared.uFogDensity,
      uDeepColor: shared.uDeepColor,
      uShallowColor: shared.uShallowColor,
      uUnderwater: shared.uUnderwater,
      uUwFogColor: shared.uUwFogColor,
      uUwFogDensity: shared.uUwFogDensity,
      uUwFogUp: shared.uUwFogUp,
      uUwFogDown: shared.uUwFogDown,
      uUwDeep: shared.uUwDeep,
      uUwSun: shared.uUwSun,
      uWaves: shared.uWaves,
      uWaveA: shared.uWaveA,
      uWaveQ: shared.uWaveQ,
      uPhase: shared.uPhase,
      uWaveCount: shared.uWaveCount,
      uWaveAnchor: shared.uWaveAnchor,
      uSetPhase: shared.uSetPhase,
      uChopCap: shared.uChopCap,
      uFoamThreshold: shared.uFoamThreshold,
      uWaveMod: shared.uWaveMod,
      uModPhase: shared.uModPhase,
      uWindFrame: shared.uWindFrame,
      uWind: shared.uWind,
      uHeightScale: shared.uHeightScale,
      uGridStep: shared.uGridStep,
      uOceanCenter: shared.uOceanCenter,
      uDetailLayers: shared.uDetailLayers,
      uWaterView: { value: waterViewIndex(view) },
      uRain: shared.uRain,
      uCloud: shared.uCloud,
      uNoiseOffset: shared.uNoiseOffset,
      uFieldTex: shared.uFieldTex,
      uFieldOrigin: shared.uFieldOrigin,
      uFieldSize: shared.uFieldSize,
      uHalfSize: { value: halfSize },
      uMaxHeight: shared.uMaxHeight,
    },
    vertexShader: vertex,
    fragmentShader: fragment,
    side: DoubleSide,
    defines: kind === 'near' ? { NEAR: '' } : { HORIZON: '' },
    wireframe: view === 'wire',
  });
  return m;
}
