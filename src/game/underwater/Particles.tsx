'use client';

import { useEffect, useMemo } from 'react';
import { AdditiveBlending, BufferAttribute, BufferGeometry, ShaderMaterial } from 'three';
import { PRESETS, useQuality } from '@/src/game/quality';
import { shared } from '@/src/game/shaders/uniforms';
import { hash2 } from '@/src/lib/math';

const BOX = 40;

/** 부유 입자: 카메라 중심 40u 박스 안에서 셰이더로 wrap, 느리게 떠다님, 수중에서만 */
export function Particles() {
  const count = useQuality((s) => PRESETS[s.preset].particles);
  const geom = useMemo(() => {
    const g = new BufferGeometry();
    const p = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      p[i * 3] = hash2(i, 1) * BOX;
      p[i * 3 + 1] = hash2(i, 2) * BOX;
      p[i * 3 + 2] = hash2(i, 3) * BOX;
    }
    g.setAttribute('position', new BufferAttribute(p, 3));
    return g;
  }, [count]);
  const mat = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uTime: shared.uTime, uUnderwater: shared.uUnderwater, uColor: shared.uUwFogColor },
        vertexShader: /* glsl */ `
          uniform float uTime; varying float vFade;
          void main() {
            vec3 drift = vec3(sin(uTime * 0.07 + position.y), sin(uTime * 0.05 + position.x) * 0.3 + uTime * 0.08, cos(uTime * 0.06 + position.z));
            vec3 p = mod(position + drift - cameraPosition + ${(BOX / 2).toFixed(1)}, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)} + cameraPosition;
            vec4 mv = viewMatrix * vec4(p, 1.0);
            float d = -mv.z;
            vFade = (1.0 - smoothstep(8.0, ${(BOX / 2).toFixed(1)}, length(p - cameraPosition))) * step(0.2, d);
            gl_PointSize = clamp(60.0 / d, 1.0, 6.0);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uUnderwater; uniform vec3 uColor; varying float vFade;
          void main() {
            vec2 c = gl_PointCoord - 0.5;
            float a = smoothstep(0.5, 0.1, length(c)) * vFade * uUnderwater * 0.55;
            if (a < 0.01) discard;
            gl_FragColor = vec4((uColor * 1.8 + 0.25) * a, a);
          }`,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    [],
  );
  useEffect(() => () => geom.dispose(), [geom]);
  useEffect(() => () => mat.dispose(), [mat]);
  return <points geometry={geom} material={mat} frustumCulled={false} renderOrder={6} />;
}
