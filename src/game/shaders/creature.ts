/**
 * 바다생물 인스턴스 셰이더(B-1): 형태별 헤엄 동작(정점) + 색 무늬 7종 + 야광 + 해저와 같은 조명·수중 안개.
 * 인스턴스 속성:
 *  - aColA / aColB: 기본색 / 강조색
 *  - aInfo (pattern, phase, freq, glow): 무늬 번호(PATTERN_INDEX), 위상, 박동 빈도(Hz), 야광 0/1
 *  - aAmp: 헤엄 세기(순항 1, 도망치면 커짐)
 */
import { DoubleSide, ShaderMaterial } from 'three';
import type { PatternKind } from '@/src/data/creatures';
import { noiseGlsl, sceneFogGlsl, voronoiGlsl } from './common';
import { shared } from './uniforms';

export const PATTERN_INDEX: Record<PatternKind, number> = {
  plain: 0,
  stripes: 1,
  bands: 2,
  spots: 3,
  countershade: 4,
  gradient: 5,
  glow: 6,
};

const vertex = /* glsl */ `
uniform float uTime;
attribute vec3 aBody;
attribute vec2 aPart;
attribute vec3 aColA;
attribute vec3 aColB;
attribute vec4 aInfo;
attribute float aAmp;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vBody;
varying vec3 vColA;
varying vec3 vColB;
varying vec4 vInfo;
varying float vPart;

void main() {
  vec3 p = position;
  float t = aBody.x;
  float part = aPart.x;
  float s = aPart.y;
  float ph = uTime * aInfo.z * 6.2831853 + aInfo.y;
  float amp = aAmp;
  float tail = (1.0 - t) * (1.0 - t);
#if CREATURE_MOTION == 0
  // 물고기: 머리 → 꼬리로 전해지는 옆 흔들기, 가슴지느러미는 작게 펄럭
  p.x += amp * 0.11 * tail * sin(ph - t * 5.0);
  if (part > 1.5 && part < 2.5) p.y += 0.04 * s * sin(ph * 1.3 + aBody.y);
#elif CREATURE_MOTION == 1
  // 고래·돌고래·물범: 위아래로 치는 꼬리
  p.y += amp * 0.09 * tail * sin(ph - t * 3.0);
  if (part > 1.5 && part < 2.5) p.y += 0.03 * s * sin(ph + 1.0);
#elif CREATURE_MOTION == 2
  // 가오리: 날개 물결(앞 → 뒤), 꼬리 살랑
  if (part > 1.5 && part < 2.5) p.y += amp * 0.22 * s * sin(ph - (0.5 - p.z) * 2.5);
  if (part > 0.5 && part < 1.5) p.x += 0.05 * s * sin(ph * 0.7);
#elif CREATURE_MOTION == 3
  // 거북·펭귄: 앞발(날개) 크게 위아래 + 살짝 비틀기
  if (part > 1.5 && part < 2.5) {
    float f = sin(ph + aBody.y * 0.3);
    p.y += amp * 0.18 * s * f;
    p.z += 0.05 * s * cos(ph);
  }
  p.y += 0.01 * sin(ph);
#elif CREATURE_MOTION == 4
  // 해파리: 종이 오므렸다 폈다, 촉수는 늦게 따라 흔들림
  if (part < 0.5) {
    float k = 1.0 + 0.13 * sin(ph) * smoothstep(1.0, 0.6, t);
    p.xy *= k;
  } else {
    p.x += 0.05 * s * sin(ph * 0.6 - s * 3.0 + aBody.y);
    p.y += 0.05 * s * cos(ph * 0.5 - s * 2.5);
  }
#elif CREATURE_MOTION == 5
  // 문어·오징어: 팔 물결, 외투막 호흡
  if (part > 2.5 && part < 3.5) {
    p.x += 0.06 * s * sin(ph - s * 4.0 + aBody.y * 2.0);
    p.y += 0.05 * s * cos(ph * 0.8 - s * 3.0);
  } else if (part < 0.5) {
    p.xy *= 1.0 + 0.05 * sin(ph * 0.5);
  }
  if (part > 1.5 && part < 2.5) p.y += 0.04 * s * sin(ph * 2.0);
#elif CREATURE_MOTION == 6
  // 장어·곰치: 몸 전체 S자
  p.x += amp * 0.07 * sin(ph - t * 12.0) * (0.35 + 0.65 * (1.0 - t));
#else
  // 갑각류: 다리 빠르게 젓기, 더듬이 흔들기
  if (part > 1.5 && part < 2.5) p.z += 0.02 * s * sin(ph + p.z * 40.0);
  if (part > 2.5) p.x += 0.03 * s * sin(ph * 0.3 + aBody.y);
  p.y += 0.004 * sin(ph);
#endif
  mat4 im = instanceMatrix;
  vec4 wp = modelMatrix * im * vec4(p, 1.0);
  vWorld = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * mat3(im) * normal);
  vBody = aBody;
  vColA = aColA;
  vColB = aColB;
  vInfo = aInfo;
  vPart = part;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const fragment = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunIntensity;
uniform vec2 uNoiseOffset;
uniform float uCaustics;
uniform float uNight;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vBody;
varying vec3 vColA;
varying vec3 vColB;
varying vec4 vInfo;
varying float vPart;
${noiseGlsl}
${voronoiGlsl}
${sceneFogGlsl}

float hash21c(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  float t = vBody.x;
  float side = vBody.y;
  float up = vBody.z;
  int kind = int(vInfo.x + 0.5);
  vec3 base = vColA;
  vec3 acc = vColB;
  vec3 col = base;
  float emit = 0.0;
  // 몸 둘레 각도(무늬 좌표)
  float ang = atan(up, side);
  if (kind == 1) {
    // 세로줄(몸길이 방향 줄무늬)
    float l = smoothstep(0.35, 0.5, abs(fract(up * 2.2 + 0.25) - 0.5) * 2.0);
    col = mix(base, acc, l);
  } else if (kind == 2) {
    // 가로띠
    float b = smoothstep(0.45, 0.6, 0.5 + 0.5 * sin(t * 26.0 + 1.0));
    col = mix(base, acc, b);
  } else if (kind == 3) {
    // 점박이
    vec2 g = vec2(t * 14.0, ang * 2.6);
    vec2 c = floor(g);
    vec2 f = fract(g) - 0.5;
    vec2 o = vec2(hash21c(c), hash21c(c + 7.1)) - 0.5;
    float d = length(f - o * 0.5);
    float r = 0.12 + 0.14 * hash21c(c + 3.3);
    col = mix(base, acc, 1.0 - smoothstep(r, r + 0.06, d));
  } else if (kind == 4) {
    // 등은 진하게(기본색), 배는 밝게(강조색)
    col = mix(acc, base, smoothstep(-0.35, 0.25, up));
  } else if (kind == 5) {
    col = mix(acc, base, smoothstep(0.1, 0.9, t));
  } else if (kind == 6) {
    // 발광 무늬: 어두운 몸 + 빛나는 점 줄
    float l = 1.0 - smoothstep(0.08, 0.16, abs(up + 0.35));
    float dots = smoothstep(0.55, 0.8, 0.5 + 0.5 * sin(t * 60.0));
    emit = l * dots;
    col = base;
  }
  // 무늬가 없어도 배는 살짝 밝게(물속 물체가 덩어리로 보이지 않게)
  if (kind != 4) col *= mix(1.12, 0.92, smoothstep(-0.6, 0.6, up));
  // 지느러미·촉수는 조금 밝고 옅게
  if (vPart > 0.5) col = mix(col, acc, 0.25) * 1.08;

  float under = max(0.0, -vWorld.y);
  float diff = max(dot(N, uSunDir), 0.0);
  // 물속 생물은 사방에서 오는 산란광이 크다: 주변광(수중 안개색)을 넉넉히, 위쪽 면은 더 밝게
  float sky = 0.55 + 0.45 * N.y;
  vec3 light = vec3(0.34, 0.38, 0.42) * mix(0.35, 1.0, uSunIntensity) * sky + uSunColor * diff * uSunIntensity * 1.1;
  light *= mix(1.15, 0.55, smoothstep(0.0, 120.0, under));
  light += uUwFogColor * 3.2 * sky + vec3(0.04, 0.05, 0.06);
  float c = caustics((vWorld.xz + uNoiseOffset) * 0.35, uTime);
  light += uSunColor * c * uCaustics * uSunIntensity * exp(-under / 30.0) * 0.9 * clamp(N.y * 0.7 + 0.3, 0.0, 1.0);
  // 가장자리 빛(물속에서 윤곽이 읽히게)
  vec3 V = normalize(cameraPosition - vWorld);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  col = col * light + rim * (0.12 * light + uUwFogColor * 1.5);

  // 야광: 밤이거나 깊을수록 강하게(낮 얕은 곳에서는 거의 안 보임)
  float dark = max(uNight, smoothstep(30.0, 110.0, under));
  float glow = vInfo.w * (kind == 6 ? emit : 0.35 + 0.25 * sin(uTime * 2.0 + vInfo.y)) * (0.15 + 0.85 * dark);
  col += acc * glow * 1.6;

  col = sceneFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createCreatureMaterial(motion: number): ShaderMaterial {
  return new ShaderMaterial({
    defines: { CREATURE_MOTION: motion },
    uniforms: {
      uTime: shared.uTime,
      uSunDir: shared.uSunDir,
      uSunColor: shared.uSunColor,
      uSunIntensity: shared.uSunIntensity,
      uNoiseOffset: shared.uNoiseOffset,
      uCaustics: shared.uCaustics,
      uNight: shared.uNight,
      uFogColor: shared.uFogColor,
      uFogDensity: shared.uFogDensity,
      uUwFogColor: shared.uUwFogColor,
      uUwFogDensity: shared.uUwFogDensity,
      uUwFogUp: shared.uUwFogUp,
      uUwFogDown: shared.uUwFogDown,
      uUwDeep: shared.uUwDeep,
      uUwSun: shared.uUwSun,
      uUnderwater: shared.uUnderwater,
    },
    vertexShader: vertex,
    fragmentShader: fragment,
    side: DoubleSide,
  });
}
