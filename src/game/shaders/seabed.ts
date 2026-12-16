/**
 * 해저와 육지 셰이더(05 문서 6절): 색 램프, 모래 물결 노멀, 코스틱, 수중 안개.
 */
import { ShaderMaterial, Vector2 } from 'three';
import { waveFactorGlsl } from '@/src/weather/waveParams';
import { noiseGlsl, sceneFogGlsl, voronoiGlsl } from './common';
import { shorelineGlsl } from './shoreline';
import { shared } from './uniforms';

const vertex = /* glsl */ `
attribute float depthM;
attribute float coast;
uniform vec2 uPlayerXZ;
uniform vec2 uChunkSize;
uniform float uHideChunks;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vDepthM;
varying float vCoast;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
#ifdef FAR
  // 근거리 청크가 덮는 영역에서는 아래로 숨긴다
  vec2 d = abs(wp.xz - uPlayerXZ) / uChunkSize;
  float m = max(d.x, d.y);
  wp.y -= 80.0 * (1.0 - smoothstep(uHideChunks - 0.7, uHideChunks - 0.15, m));
#endif
  vWorld = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vDepthM = depthM;
  vCoast = coast;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const fragment = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunIntensity;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec2 uNoiseOffset;
uniform float uCaustics;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vDepthM;
varying float vCoast;
uniform float uMaxHeight;
${noiseGlsl}
${voronoiGlsl}
${waveFactorGlsl}
${shorelineGlsl}
${sceneFogGlsl}

vec3 srgb(vec3 c) { return pow(c, vec3(2.2)); }

void main() {
  vec2 p = vWorld.xz + uNoiseOffset;
  vec3 N = normalize(vNormal);
  float dist = length(cameraPosition - vWorld);
  bool land = vCoast < 0.0;
  vec3 col;
  float n = vnoise(p * 0.05);
  if (land) {
    vec3 sand = srgb(vec3(0.847, 0.780, 0.604));
    vec3 grass = srgb(vec3(0.306, 0.420, 0.227));
    vec3 rock = srgb(vec3(0.357, 0.357, 0.322));
    // vCoast는 음수(내륙으로 갈수록 작아짐): 해안에서 약 15u까지 모래
    float beach = smoothstep(-18.0, -10.0, vCoast);
    col = mix(grass * (0.8 + 0.4 * n), sand, beach);
    float steep = 1.0 - smoothstep(0.6, 0.85, N.y);
    float high = smoothstep(22.0, 32.0, vWorld.y + n * 6.0);
    col = mix(col, rock * (0.85 + 0.3 * n), clamp(max(steep, high), 0.0, 1.0));
    // 해변 스워시(shoreline.ts, 수면과 같은 위상): 물막이 모래를 덮었다 물러나고, 젖은 모래가 마른다
    if (vCoast > -30.0) {
      vec4 sw = shoreWave(p, vCoast, uTime, shoreStrength(vWorld.xz, uMaxHeight));
      col *= mix(1.0, 0.55, sw.w);
      vec3 film = srgb(vec3(0.45, 0.78, 0.76));
      col = mix(col, film, 0.4 * sw.z);
      // 물막 위 레이스 거품(물러날수록 성기게)
      float lace = shoreFoamMask(0.55 * sw.z, shoreFoamPattern(p * 1.3, uTime, vec2(0.0)));
      col = mix(col, vec3(0.8, 0.86, 0.86), lace * 0.85);
    }
  } else {
    vec3 c0 = srgb(vec3(0.788, 0.725, 0.541)); // 모래 < 30m
    vec3 c1 = srgb(vec3(0.549, 0.541, 0.439)); // < 200m
    vec3 c2 = srgb(vec3(0.227, 0.290, 0.290)); // 진흙 < 2000m
    vec3 c3 = srgb(vec3(0.106, 0.141, 0.161));
    float d = vDepthM;
    col = mix(c0, c1, smoothstep(15.0, 60.0, d));
    col = mix(col, c2, smoothstep(150.0, 600.0, d));
    col = mix(col, c3, smoothstep(1500.0, 3000.0, d));
    // 저주파 밝고 어두운 패치(모래·자갈·해초 그늘처럼)
    float patchN = fbm3(p * 0.012);
    col *= 0.72 + 0.5 * smoothstep(0.25, 0.75, patchN) + 0.15 * (n - 0.5);
    // 모래 물결: 노이즈로 휜 줄무늬 2방향 노멀(얕은 곳, 가까운 곳)
    float warp = vnoise(p * 0.2) * 6.0;
    float ph1 = p.x * 0.9 + p.y * 0.35 + warp;
    float ph2 = p.x * -0.3 + p.y * 1.3 + warp * 0.7;
    float rippleAmt = (1.0 - smoothstep(20.0, 80.0, d)) * (1.0 - smoothstep(40.0, 160.0, dist));
    vec2 slope = vec2(0.9, 0.35) * cos(ph1) * 0.55 + vec2(-0.3, 1.3) * cos(ph2) * 0.18;
    N = normalize(N + vec3(slope.x, 0.0, slope.y) * rippleAmt);
    col *= 1.0 + (sin(ph1) * 0.07 + sin(ph2) * 0.03) * rippleAmt;
  }

  // 조명: 태양 램버트 + 하늘/지면 반구광
  float sunAmt = uSunIntensity;
  float diff = max(dot(N, uSunDir), 0.0);
  vec3 amb = mix(srgb(vec3(0.043, 0.133, 0.188)), mix(uSkyHorizon, uSkyZenith, 0.5), N.y * 0.5 + 0.5) * 0.55;
  vec3 light = amb + uSunColor * diff * sunAmt * 1.1;
  // 수면 아래는 깊이에 따라 빛이 줄어든다
  float under = max(0.0, -vWorld.y);
  float wet = step(0.0, -vWorld.y) * (land ? 0.0 : 1.0);
  // 깊이 감광은 팔레트 공식(1 → 0.38, 0~150m)으로, 물이 산란한 빛(수중 안개색)을 바닥 조명 하한으로 더한다
  light *= mix(1.0, mix(1.15, 0.45, smoothstep(0.0, 120.0, under)), wet);
  // 산란광은 무채색(밝기만) → 모래는 수중에서도 따뜻한 베이지, 청록 틴트는 거리 안개가 맡는다
  float scatter = dot(uUwFogColor, vec3(0.299, 0.587, 0.114));
  light += vec3(scatter) * 2.4 * wet;

  // 코스틱(5절): 지리 좌표 기반, 얕을수록 강함(깊이 0~25에서 확실히 보이게, 감쇠 35)
  if (!land) {
    float c = caustics(p * 0.35, uTime);
    light += uSunColor * c * uCaustics * sunAmt * exp(-under / 35.0) * 1.3;
  }

  col *= light;
  // 깊은 곳(30m~)에서만 약한 물빛 베일: 바닥이 검게 꺼지지 않게
  col += uUwFogColor * wet * 0.4 * smoothstep(30.0, 120.0, under);
  col = sceneFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createSeabedMaterial(far = false): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uSunDir: shared.uSunDir,
      uSunColor: shared.uSunColor,
      uSunIntensity: shared.uSunIntensity,
      uSkyZenith: shared.uSkyZenith,
      uSkyHorizon: shared.uSkyHorizon,
      uNoiseOffset: shared.uNoiseOffset,
      uFogColor: shared.uFogColor,
      uFogDensity: shared.uFogDensity,
      uUwFogColor: shared.uUwFogColor,
      uUwFogDensity: shared.uUwFogDensity,
      uUwFogUp: shared.uUwFogUp,
      uUwFogDown: shared.uUwFogDown,
      uUwDeep: shared.uUwDeep,
      uUwSun: shared.uUwSun,
      uUnderwater: shared.uUnderwater,
      uCaustics: shared.uCaustics,
      uSetPhase: shared.uSetPhase,
      uMaxHeight: shared.uMaxHeight,
      uPlayerXZ: { value: new Vector2() },
      uChunkSize: { value: new Vector2(160, 200) },
      uHideChunks: { value: 3 },
    },
    vertexShader: vertex,
    fragmentShader: fragment,
    defines: far ? { FAR: '' } : {},
  });
}
