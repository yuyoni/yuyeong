/**
 * 수면 셰이더(05 문서 4절). 근거리(NEAR)와 수평선 링(HORIZON)이 같은 코드를 define으로 분기한다.
 */
import { DoubleSide, ShaderMaterial, UniformsLib, UniformsUtils } from 'three';
import { MAX_WAVES } from '@/src/game/ocean/gerstner';
import { fogGlsl, noiseGlsl } from './common';
import { shared } from './uniforms';

const vertex = /* glsl */ `
#define MAX_WAVES ${MAX_WAVES}
uniform float uTime;
uniform vec3 uWaves[MAX_WAVES];   // dx, dz, k
uniform float uWaveA[MAX_WAVES];
uniform float uWaveC[MAX_WAVES];
uniform float uPhase[MAX_WAVES];
uniform int uWaveCount;
uniform sampler2D uFieldTex;
uniform vec2 uFieldOrigin;
uniform float uFieldSize;
uniform float uHalfSize;
uniform float uMaxHeight;

varying vec3 vWorld;
varying vec3 vNormal;
varying float vJac;
varying float vCoast;
varying float vDepthM;
varying float vHeight;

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
  float damp = smoothstep(0.0, 40.0, field.r);

  float edge = 1.0;
#ifdef NEAR
  vec2 l = abs(position.xz) / uHalfSize;
  edge = 1.0 - smoothstep(0.65, 1.0, max(l.x, l.y));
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
    float f = w.z * (w.x * xz.x + w.y * xz.y) - uWaveC[i] * uTime + uPhase[i];
    float s = sin(f);
    float c = cos(f);
    disp.x += w.x * a * c;
    disp.y += a * s;
    disp.z += w.y * a * c;
    float ka = w.z * a;
    sxx += w.x * w.x * ka * s;
    szz += w.y * w.y * ka * s;
    sxz += w.x * w.y * ka * s;
    nx += w.x * ka * c;
    nz += w.y * ka * c;
  }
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

varying vec3 vWorld;
varying vec3 vNormal;
varying float vJac;
varying float vCoast;
varying float vDepthM;
varying float vHeight;

${noiseGlsl}
${fogGlsl}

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
    // 밤: 달빛 반사
    float moon = pow(max(dot(R, normalize(vec3(-uSunDir.x, 0.45, -uSunDir.z))), 0.0), 300.0) * uNight * 1.5;
    float spec = pow(max(dot(R, uSunDir), 0.0), 720.0) * sunAmt * 18.0;
    float specWide = pow(max(dot(R, uSunDir), 0.0), 64.0) * sunAmt * 0.25;

    // 굴절/물색: 해안이 가깝고 얕을수록 얕은 색
    float shallow = (1.0 - smoothstep(0.0, 260.0, vCoast)) * (1.0 - smoothstep(4.0, 120.0, vDepthM));
    vec3 water = mix(uDeepColor, uShallowColor, shallow);
    float diffuse = 0.35 + 0.65 * max(dot(N, uSunDir), 0.0);
    water *= mix(0.28, 1.0, sunAmt) * diffuse + 0.05;

    // 서브서피스: 파도 마루 + 태양 역광
    float crest = smoothstep(0.25, 0.9, vHeight);
    float back = pow(max(dot(V, -vec3(uSunDir.x, 0.0, uSunDir.z)), 0.0), 2.0);
    water += vec3(0.169, 0.71, 0.69) * crest * (0.25 + 0.75 * back) * 0.35 * sunAmt;

    col = mix(water, refl, F) + uSunColor * (spec + specWide) + vec3(0.6, 0.7, 0.9) * moon;

    // 포말: 파도 마루(Jacobian) + 해안 띠
    float n1 = vnoise(p * 0.5 + uTime * 0.2);
    float n2 = vnoise(p * 0.12 - uTime * 0.05);
    float crestFoam = smoothstep(0.35, 0.15, vJac) * smoothstep(0.45, 0.75, n1);
    float coastFoam = 0.0;
    if (vCoast < 25.0) {
      float n3 = vnoise(p * 1.3 + uTime * vec2(0.4, -0.3));
      float band = sin(vCoast * 0.9 - uTime * 1.4) * 0.5 + 0.5;
      float edgeFade = 1.0 - smoothstep(2.0, 22.0, vCoast);
      coastFoam = smoothstep(0.82, 0.97, band) * smoothstep(0.35, 0.7, n2 * 0.6 + n3 * 0.6) * edgeFade;
      coastFoam = max(coastFoam, (1.0 - smoothstep(0.0, 2.5, vCoast)) * smoothstep(0.5, 0.85, n3) * 0.8);
    }
    float foam = clamp(crestFoam * (1.0 - detailFade * 0.0) + coastFoam, 0.0, 1.0);
    vec3 foamCol = vec3(0.902, 0.969, 0.976) * mix(0.15, 1.0, sunAmt + 0.1);
    col = mix(col, foamCol, foam * 0.8);

    col = applyFog(col, dist);
  } else {
    // ───── 수중에서 올려다본 수면: 스넬의 창 ─────
    vec3 Nd = -N;             // 시선 쪽(아래)을 향하는 노멀
    vec3 D = -V;              // 눈 → 수면
    float cosI = clamp(dot(D, -Nd), 0.0, 1.0);
    float angle = acos(cosI);
    float critical = radians(48.6);
    float inWindow = 1.0 - smoothstep(critical - 0.05, critical, angle);
    vec3 refr = refract(D, Nd, 1.33);
    vec3 skyIn = skyColor(normalize(refr + vec3(0.0, 0.2, 0.0))) * 1.25 + uSunColor * pow(max(dot(normalize(refr), uSunDir), 0.0), 60.0) * uSunIntensity * 2.0;
    vec3 tir = uUwFogColor * 1.2;
    float ring = exp(-pow((angle - critical) * 18.0, 2.0)) * 0.6;
    col = mix(tir, skyIn, inWindow) + vec3(0.6, 0.9, 0.95) * ring * (0.3 + 0.7 * uSunIntensity);
    float f = 1.0 - exp(-pow(dist * uUwFogDensity, 2.0));
    col = mix(col, uUwFogColor, clamp(f, 0.0, 1.0));
  }

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createWaterMaterial(kind: 'near' | 'horizon', halfSize: number, maxHeight: number): ShaderMaterial {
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
      uWaves: shared.uWaves,
      uWaveA: shared.uWaveA,
      uWaveC: shared.uWaveC,
      uPhase: shared.uPhase,
      uWaveCount: shared.uWaveCount,
      uNoiseOffset: shared.uNoiseOffset,
      uFieldTex: shared.uFieldTex,
      uFieldOrigin: shared.uFieldOrigin,
      uFieldSize: shared.uFieldSize,
      uHalfSize: { value: halfSize },
      uMaxHeight: { value: maxHeight },
    },
    vertexShader: vertex,
    fragmentShader: fragment,
    side: DoubleSide,
    defines: kind === 'near' ? { NEAR: '' } : { HORIZON: '' },
  });
  return m;
}
