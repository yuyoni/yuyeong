/**
 * 기포 셰이더(05 문서 5절): 중심은 거의 투명, 가장자리 프레넬 림 + 밝은 하이라이트 점.
 * 조명을 받지 않으므로(수중 햇빛 100%로 흰 구가 되던 원인 제거) 깊이·시각과 무관하게 유리알처럼 보인다.
 */
import { AdditiveBlending, ShaderMaterial } from 'three';
import { shared } from './uniforms';

const vertex = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

const fragment = /* glsl */ `
uniform vec3 uUwFogUp;
uniform float uUwSun;
varying vec3 vN;
varying vec3 vV;
void main() {
  vec3 N = normalize(vN);
  float ndv = clamp(dot(N, vV), 0.0, 1.0);
  float rim = pow(1.0 - ndv, 2.0);
  // 위쪽(화면 위 왼쪽)에서 오는 빛의 반짝임 점 + 아래쪽 맞은편의 약한 투과광
  vec3 L = normalize(vec3(-0.35, 0.75, 0.55));
  float spec = pow(max(dot(reflect(-L, N), vV), 0.0), 70.0);
  float back = pow(max(dot(N, normalize(vec3(0.3, -0.7, 0.6))), 0.0), 6.0) * 0.25;
  vec3 tint = mix(vec3(0.75, 0.95, 1.0), uUwFogUp * 3.0, 0.25);
  float light = mix(0.55, 1.0, uUwSun);
  vec3 col = tint * (rim * 0.9 + back) * light + vec3(1.0) * spec * 1.6 * light;
  float a = clamp(0.04 + rim * 0.85 + spec + back, 0.0, 1.0);
  gl_FragColor = vec4(col * a, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createBubbleMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uUwFogUp: shared.uUwFogUp, uUwSun: shared.uUwSun },
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    // 미리 곱한 알파를 더하는 방식(뒤 배경이 그대로 비침)
    blending: AdditiveBlending,
  });
}
