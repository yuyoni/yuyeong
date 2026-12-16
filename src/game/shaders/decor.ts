/**
 * 해저 장식(바위·해초) 인스턴스 셰이더(05 문서 6절): 해저와 같은 조명·코스틱·수중 안개.
 * 해초는 정점 셰이더에서 높이²에 비례해 흔들린다(인스턴스 위치로 위상 분산).
 */
import { DoubleSide, FrontSide, ShaderMaterial } from 'three';
import { noiseGlsl, sceneFogGlsl, voronoiGlsl } from './common';
import { shared } from './uniforms';

const vertex = /* glsl */ `
uniform float uTime;
uniform float uSway;
attribute float aH;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColor;
varying float vH;
void main() {
  vec3 pos = position;
#ifdef USE_INSTANCING
  mat4 im = instanceMatrix;
#else
  mat4 im = mat4(1.0);
#endif
  vec4 wp = modelMatrix * im * vec4(pos, 1.0);
  if (uSway > 0.0) {
    // 해초: 위로 갈수록(aH²) 크게, 느린 물결 + 빠른 떨림
    float ph = dot(im[3].xz, vec2(0.13, 0.17));
    float h2 = aH * aH;
    wp.x += (sin(uTime * 0.9 + ph) * 0.45 + sin(uTime * 2.3 + ph * 1.7) * 0.08) * h2 * uSway;
    wp.z += (cos(uTime * 0.7 + ph * 1.3) * 0.35) * h2 * uSway;
  }
  vWorld = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * mat3(im) * normal);
#ifdef USE_INSTANCING_COLOR
  vColor = instanceColor;
#else
  vColor = vec3(1.0);
#endif
  vH = aH;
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
uniform float uSway;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColor;
varying float vH;
${noiseGlsl}
${voronoiGlsl}
${sceneFogGlsl}
void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 col = vColor;
  // 해초: 끝으로 갈수록 밝고 살짝 투광
  if (uSway > 0.0) col *= 0.7 + 0.5 * vH;
  float under = max(0.0, -vWorld.y);
  float diff = max(dot(N, uSunDir), 0.0) * (uSway > 0.0 ? 0.6 : 1.0) + (uSway > 0.0 ? 0.35 : 0.0);
  vec3 light = vec3(0.12, 0.14, 0.15) + uSunColor * diff * uSunIntensity * 1.1;
  light *= mix(1.15, 0.45, smoothstep(0.0, 120.0, under));
  light += vec3(dot(uUwFogColor, vec3(0.299, 0.587, 0.114))) * 2.4;
  float c = caustics((vWorld.xz + uNoiseOffset) * 0.35, uTime);
  light += uSunColor * c * uCaustics * uSunIntensity * exp(-under / 35.0) * 1.3 * clamp(N.y * 0.7 + 0.3, 0.0, 1.0);
  col *= light;
  col = sceneFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createDecorMaterial(kelp: boolean): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uSunDir: shared.uSunDir,
      uSunColor: shared.uSunColor,
      uSunIntensity: shared.uSunIntensity,
      uNoiseOffset: shared.uNoiseOffset,
      uCaustics: shared.uCaustics,
      uFogColor: shared.uFogColor,
      uFogDensity: shared.uFogDensity,
      uUwFogColor: shared.uUwFogColor,
      uUwFogDensity: shared.uUwFogDensity,
      uUwFogUp: shared.uUwFogUp,
      uUwFogDown: shared.uUwFogDown,
      uUwDeep: shared.uUwDeep,
      uUwSun: shared.uUwSun,
      uUnderwater: shared.uUnderwater,
      uSway: { value: kelp ? 1 : 0 },
    },
    vertexShader: vertex,
    fragmentShader: fragment,
    side: kelp ? DoubleSide : FrontSide,
  });
}
