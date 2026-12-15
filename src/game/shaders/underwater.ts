/**
 * 수중 화면 효과(05 문서 5절): UV 왜곡, 깊이별 채도 감소/청록 틴트/어두워짐, 비네트, (높음) 색수차.
 * 수면 위로 나올 때 물방울이 흘러내리는 오버레이(0.8초)도 같은 패스에서 처리한다.
 */
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';
import { Uniform } from 'three';

const fragment = /* glsl */ `
uniform float uUnderwater;
uniform float uDepth;
uniform float uTime;
uniform float uDistort;
uniform float uChromatic;
uniform float uDroplets;
uniform float uAspect;

float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// 흘러내리는 물방울: 세로 줄 단위로 떨어지는 방울 + 꼬리
// 셀 안에 작은 렌즈 방울 하나(셀 경계에서 잘리지 않도록 반경 < 0.25). xy=굴절 오프셋, z=하이라이트
vec3 droplets(vec2 uv, float t) {
  vec2 g = vec2(uv.x * 9.0 * uAspect, uv.y * 9.0 + t * 0.15);
  vec2 id = floor(g);
  float r = h21(id);
  vec2 c = vec2(0.3 + 0.4 * h21(id + 7.3), 0.3 + 0.4 * h21(id + 3.1));
  vec2 f = fract(g) - c;
  float rad = 0.08 + 0.12 * h21(id + 11.7);
  float d = length(f * vec2(1.0, 0.85)) / rad;
  float drop = smoothstep(1.0, 0.7, d) * step(0.45, r);
  vec2 offs = -f * drop * 0.025;
  float hl = smoothstep(0.35, 0.0, length(f / rad - vec2(-0.3, 0.35))) * drop;
  return vec3(offs, hl);
}

void mainImage(const in vec4 inputColor, const in vec2 uv0, out vec4 outputColor) {
  // UV 왜곡은 inputBuffer를 직접 다시 샘플링(UV 변환 효과와 컨볼루션 효과는 함께 쓸 수 없음)
  vec2 uv = uv0;
  if (uUnderwater > 0.001) {
    uv += vec2(sin(uv.y * 24.0 + uTime * 1.6), cos(uv.x * 18.0 + uTime * 1.3)) * 0.0025 * uDistort * uUnderwater;
  }
  vec3 drop = vec3(0.0);
  if (uDroplets > 0.001) {
    drop = droplets(uv0, uTime) * uDroplets;
    uv += drop.xy;
  }
  vec3 col = (uv == uv0) ? inputColor.rgb : texture2D(inputBuffer, uv).rgb;
  if (uChromatic > 0.0 && uUnderwater > 0.001) {
    vec2 dir = (uv - 0.5) * 0.0015 * uUnderwater * uChromatic;
    col.r = texture2D(inputBuffer, uv + dir).r;
    col.b = texture2D(inputBuffer, uv - dir).b;
  }
  if (uUnderwater > 0.001) {
    // 깊이에 따른 밝기/색은 수중 안개 팔레트(palette.ts)가 이미 담당한다.
    // 여기서는 색조만 청록 → 남색으로 살짝 옮기고, 채도와 밝기는 거의 그대로 둔다(이중 감광 방지).
    float deep = smoothstep(0.0, 150.0, uDepth);
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 desat = mix(col, vec3(l), 0.1);
    vec3 tint = desat * mix(vec3(0.94, 1.0, 1.02), vec3(0.92, 0.98, 1.06), deep);
    vec2 v = uv0 - 0.5;
    float vig = 1.0 - 0.18 * smoothstep(0.2, 0.75, length(v * vec2(uAspect, 1.0)) / max(1.0, uAspect * 0.8));
    col = mix(col, tint * vig, uUnderwater);
  }
  if (uDroplets > 0.001) {
    col += vec3(0.9, 0.97, 1.0) * drop.z * 0.35;
  }
  outputColor = vec4(col, inputColor.a);
}
`;

export class UnderwaterEffect extends Effect {
  constructor() {
    super('UnderwaterEffect', fragment, {
      blendFunction: BlendFunction.SET,
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map<string, Uniform>([
        ['uUnderwater', new Uniform(0)],
        ['uDepth', new Uniform(0)],
        ['uTime', new Uniform(0)],
        ['uDistort', new Uniform(1)],
        ['uChromatic', new Uniform(0)],
        ['uDroplets', new Uniform(0)],
        ['uAspect', new Uniform(1)],
      ]),
    });
  }
  set(key: 'uUnderwater' | 'uDepth' | 'uTime' | 'uDistort' | 'uChromatic' | 'uDroplets' | 'uAspect', v: number): void {
    const u = this.uniforms.get(key);
    if (u) u.value = v;
  }
}
