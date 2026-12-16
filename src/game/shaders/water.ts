/**
 * 수면 셰이더(05 문서 4절). 근거리(NEAR)와 수평선 링(HORIZON)이 같은 코드를 define으로 분기한다.
 */
import { DoubleSide, ShaderMaterial, UniformsLib, UniformsUtils } from 'three';
import { MAX_WAVES } from '@/src/game/ocean/gerstner';
import { waveFactorGlsl } from '@/src/weather/waveParams';
import { fogGlsl, noiseGlsl, uwFogFnGlsl, voronoiGlsl } from './common';
import { shorelineGlsl } from './shoreline';
import { shared } from './uniforms';

const vertex = /* glsl */ `
#define MAX_WAVES ${MAX_WAVES}
uniform float uTime;
uniform vec3 uWaves[MAX_WAVES];   // dx, dz, k
uniform float uWaveA[MAX_WAVES];
uniform float uWaveQ[MAX_WAVES];
uniform float uPhase[MAX_WAVES];
uniform int uWaveCount;
uniform vec2 uWaveAnchor;
uniform float uChopCap;
uniform sampler2D uFieldTex;
uniform vec2 uFieldOrigin;
uniform float uFieldSize;
uniform float uHalfSize;
uniform float uMaxHeight;
uniform vec2 uNoiseOffset;

varying vec3 vWorld;
varying vec3 vNormal;
varying float vJac;
varying float vCoast;
varying float vDepthM;
varying float vHeight;
varying vec2 vShoreDir;
${noiseGlsl}
${voronoiGlsl}
${waveFactorGlsl}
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
  // 최종 진폭 = 날씨 파고 × 해안 계수 × 공간 변화(세트파). CPU(gerstner.ts)와 같은 식
  float damp = coastFactor(field.r) * setFactor(xz);
  float steep = coastSteepness(field.r);

  float edge = 1.0;
  float shoreH = 0.0;
  vShoreDir = vec2(0.0);
#ifdef NEAR
  // 가장자리 20u: 링에 없는 파도(3번째 이후)와 해안 파도를 0으로 → 링과 높이가 연속(기본 2파는 양쪽이 같은 식)
  edge = 1.0 - smoothstep(uHalfSize - 20.0, uHalfSize, max(abs(position.x), abs(position.z)));
  // 해안 파도(shoreline.ts): 파면이 해안 쪽으로 가팔라지며 밀려온다
  if (field.r < 80.0 && field.r > -25.0) {
    shoreH = shoreWave(xz + uNoiseOffset, field.r, uTime, shoreStrength(xz, uMaxHeight)).x * edge;
    // 해안 방향(해안 거리가 줄어드는 방향): 거품이 이쪽으로 흐른다
    vec2 g = vec2(fieldAt(xz + vec2(3.0, 0.0)).r - fieldAt(xz - vec2(3.0, 0.0)).r,
                  fieldAt(xz + vec2(0.0, 3.0)).r - fieldAt(xz - vec2(0.0, 3.0)).r);
    vShoreDir = -g / max(length(g), 1e-3);
  }
#endif

  vec3 disp = vec3(0.0);
  float sxx = 0.0, szz = 0.0, sxz = 0.0, nx = 0.0, nz = 0.0;
#ifdef HORIZON
  const int COUNT = 2;
#else
  int COUNT = uWaveCount;
#endif
  for (int i = 0; i < MAX_WAVES; i++) {
    if (i >= COUNT) break;
    vec3 w = uWaves[i];
    float a = uWaveA[i] * damp * (i >= 2 ? edge : 1.0);
    float q = min(uChopCap, uWaveQ[i] * steep);
    float f = w.z * (w.x * (xz.x - uWaveAnchor.x) + w.y * (xz.y - uWaveAnchor.y)) + uPhase[i];
    float s = sin(f);
    float c = cos(f);
    disp.x += w.x * q * a * c;
    disp.y += a * s;
    disp.z += w.y * q * a * c;
    float ka = w.z * a;
    sxx += w.x * w.x * q * ka * s;
    szz += w.y * w.y * q * ka * s;
    sxz += w.x * w.y * q * ka * s;
    nx += w.x * ka * c;
    nz += w.y * ka * c;
  }
  disp.y += shoreH;
  wp.xyz += disp;
  vec3 dPdx = vec3(1.0 - sxx, nx, -sxz);
  vec3 dPdz = vec3(-sxz, nz, 1.0 - szz);
  vNormal = normalize(cross(dPdz, dPdx));
  vJac = (1.0 - sxx) * (1.0 - szz) - sxz * sxz;
  vHeight = disp.y / uMaxHeight;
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
uniform float uRain;
uniform float uCloud;

varying vec3 vWorld;
varying vec3 vNormal;
varying float vJac;
varying float vCoast;
varying float vDepthM;
varying float vHeight;
varying vec2 vShoreDir;

${noiseGlsl}
${voronoiGlsl}
${waveFactorGlsl}
${shorelineGlsl}
${fogGlsl}
${uwFogFnGlsl}

vec3 skyColor(vec3 dir) {
  float h = clamp(dir.y, 0.0, 1.0);
  return mix(uSkyHorizon, uSkyZenith, pow(h, 0.5));
}

void main() {
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  vec2 p = vWorld.xz + uNoiseOffset;

  // 디테일 노멀: 노이즈 2레이어를 반대 방향으로 흘림(스케일 0.15 / 0.37)
  float detailFade = 1.0 - smoothstep(60.0, 400.0, dist);
  vec2 g1 = vnoiseGrad(p * 0.15 + uTime * vec2(0.21, 0.13));
  vec2 g2 = vnoiseGrad(p * 0.37 - uTime * vec2(0.17, -0.27));
  vec3 N = normalize(vNormal + vec3(g1.x * 0.12 + g2.x * 0.07, 0.0, g1.y * 0.12 + g2.y * 0.07) * detailFade);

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
  if (gl_FrontFacing || uUnderwater < 0.5) {
    // 수면 위 카메라가 파도 뒷면을 보는 경우에도 위쪽 수면처럼 칠한다
    if (!gl_FrontFacing) N = -N;
    // ───── 수면 위에서 본 물 ─────
    float NdV = max(dot(N, V), 0.0);
    float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
    vec3 R = reflect(-V, N);
    R.y = abs(R.y);
    float sunAmt = uSunIntensity;
    vec3 refl = skyColor(R);
    // 흐릴수록 반사가 회색빛
    refl = mix(refl, vec3(dot(refl, vec3(0.299, 0.587, 0.114))) * 0.85, uCloud * 0.6);
    // 밤: 달빛 반사
    // 밤: 달빛 반사(좁은 하이라이트 + 넓은 은빛 띠)
    float moonDot = max(dot(R, normalize(vec3(-uSunDir.x, 0.45, -uSunDir.z))), 0.0);
    float moon = (pow(moonDot, 300.0) * 1.5 + pow(moonDot, 24.0) * 0.12) * uNight * (1.0 - uCloud);
    float sunVis = 1.0 - uCloud * 0.85;
    float spec = pow(max(dot(R, uSunDir), 0.0), 720.0) * sunAmt * 18.0 * sunVis;
    float specWide = pow(max(dot(R, uSunDir), 0.0), 64.0) * sunAmt * 0.25 * sunVis;

    // 굴절/물색: 해안이 가깝고 얕을수록 얕은 색
    float shallow = (1.0 - smoothstep(0.0, 260.0, vCoast)) * (1.0 - smoothstep(4.0, 120.0, vDepthM));
    vec3 water = mix(uDeepColor, uShallowColor, shallow);
    float diffuse = 0.35 + 0.65 * max(dot(N, uSunDir), 0.0);
    // 밤 계수 하한 0.35, 물색 하한: 화면에서 #0A2D47로 보이는 씬 값(ACES 역함수, palette.ts)
    float lit = mix(0.35, 1.0, sunAmt) * diffuse + 0.05;
    water *= lit;
    water = max(water, vec3(0.0165, 0.0501, 0.0907));
    // 물가: 물 두께에 따라 얕은 색 램프(#1FB5C2 → #7FE0D6) → 아주 얇으면 젖은 모래가 비친다
    float thick = vWorld.y - shoreFloorY(vCoast, vDepthM);
    float sandShow = 0.0;
    if (thick < 6.0) {
      vec3 ramp = mix(vec3(0.212, 0.745, 0.672), vec3(0.0137, 0.462, 0.539), smoothstep(0.3, 5.0, thick));
      water = mix(ramp * lit, water, smoothstep(2.0, 6.0, thick));
      sandShow = 1.0 - smoothstep(0.05, 0.8, thick);
      water = mix(water, vec3(0.378, 0.314, 0.178) * lit, sandShow);
    }

    // 서브서피스: 파도 마루 + 태양 역광
    float crest = smoothstep(0.25, 0.9, vHeight);
    float back = pow(max(dot(V, -vec3(uSunDir.x, 0.0, uSunDir.z)), 0.0), 2.0);
    water += vec3(0.169, 0.71, 0.69) * crest * (0.25 + 0.75 * back) * 0.35 * sunAmt;

    col = mix(water, refl, F * (1.0 - 0.7 * sandShow)) + uSunColor * (spec + specWide) + vec3(0.6, 0.7, 0.9) * moon;

    // 포말: 파도 마루(Jacobian) + 해안 띠
    // 두 옥타브 + 워프: 단일 값노이즈의 동그란 반점 대신 불규칙한 조각
    vec2 pw = p + vec2(vnoise(p * 0.13 + 4.0), vnoise(p * 0.13 - 9.0)) * 6.0;
    float n1 = vnoise(pw * 0.5 + uTime * 0.2) * 0.6 + vnoise(pw * 1.9 - uTime * 0.3) * 0.4;
    // 마루 포말: 바람이 셀수록 임계값이 올라가 흰 파도가 많아진다
    float crestFoam = smoothstep(uFoamThreshold, uFoamThreshold - 0.2, vJac) * smoothstep(0.45, 0.75, n1);
    // 해안 거품(shoreline.ts): 부서진 물마루 → 남은 거품이 레이스처럼 녹으며 해안으로 흐른다
    float coastFoam = 0.0;
    if (vCoast < 80.0 && vCoast > -25.0) {
      vec4 sw = shoreWave(p, vCoast, uTime, shoreStrength(vWorld.xz, uMaxHeight));
      coastFoam = shoreFoamMask(sw.y, shoreFoamPattern(p, uTime, vShoreDir));
      // 물과 모래 경계: 가는 거품 선
      coastFoam = max(coastFoam, sandShow * (1.0 - sandShow) * 2.4 * smoothstep(0.35, 0.75, shoreFoamPattern(p * 1.7, uTime, vShoreDir)));
    }
    float foam = clamp(crestFoam + coastFoam, 0.0, 1.0);
    vec3 foamCol = vec3(0.902, 0.969, 0.976) * mix(0.15, 1.0, sunAmt + 0.1);
    col = mix(col, foamCol, foam * 0.8);

    col = applyFog(col, dist);
  } else {
    // ───── 수중에서 올려다본 수면(아랫면): 스넬의 창 ─────
    // N: 위를 향한 수면 노멀(파도 + 디테일 노멀 → 창 안쪽이 일렁인다), D: 눈 → 수면(위쪽)
    vec3 D = -V;
    float cosI = clamp(dot(D, N), 0.0, 1.0);
    float angle = acos(cosI);
    const float CRIT = 0.8482;   // 48.6°
    const float SOFT = 0.0524;   // 3°
    float inWindow = 1.0 - smoothstep(CRIT - SOFT, CRIT, angle);
    // 물(1.33) → 공기(1.0) 굴절. 창 밖은 전반사(refract가 0)
    vec3 refr = refract(D, -N, 1.33);
    vec3 rdir = dot(refr, refr) > 1e-4 ? normalize(refr) : vec3(0.0, 1.0, 0.0);
    // 창 가장자리(굴절 방향이 수평에 가까움)는 지평선 색 → 하얀 띠가 되지 않게 천정 색 쪽으로
    vec3 skyIn = mix(uSkyZenith, skyColor(rdir), 0.55) * 0.8;
    // 태양: 창 안쪽에서만, 굴절된 태양 방향 주변 작고 날카로운 하이라이트 + 파도에 쪼개지는 반짝임
    float sd = max(dot(rdir, uSunDir), 0.0);
    float glint = step(0.62, vnoise(p * 3.1 + uTime * 1.7)) * pow(sd, 90.0);
    float sun = (pow(sd, 900.0) * 6.0 + glint * 1.6) * uSunIntensity * (1.0 - uCloud * 0.85);
    skyIn += uSunColor * sun;
    // 창 밖: 전반사 = 아래쪽 바다 색 반사(수중 안개색 × 0.9). 하얗게 되지 않는다
    float camDepth = max(0.0, -cameraPosition.y);
    float nearSurf = 1.0 - smoothstep(0.0, 8.0, camDepth);   // 깊이 0~4: 은빛 반짝임, 8 이상: 거의 안개색
    vec3 tir = uwFogDir(vec3(0.0, -1.0, 0.0)) * 0.9 * (1.0 + 0.35 * nearSurf * (0.6 + 0.4 * vnoise(p * 0.9 + uTime * 0.6)));
    float ring = exp(-pow((angle - CRIT) / SOFT, 2.0)) * 0.22;
    col = mix(tir, skyIn, inWindow) + vec3(0.6, 0.9, 0.95) * ring * (0.3 + 0.7 * uSunIntensity);
    // 거리 안개(핵심): 먼 수면은 수중 안개색으로 녹아 메시 끝이 절대 보이지 않는다
    col = uwFog(col, vWorld);
  }

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createWaterMaterial(kind: 'near' | 'horizon', halfSize: number): ShaderMaterial {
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
  });
  return m;
}
