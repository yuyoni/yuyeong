'use client';
/** 흐린 하늘 돔: 구름량 55% 이상부터 하늘을 회색 구름층으로 덮는다(번개 때 밝아짐) */
import { useEffect, useMemo, useRef } from 'react';
import { BackSide, type Mesh, ShaderMaterial, SphereGeometry } from 'three';
import { ORDER, registerSystem } from '@/src/game/systems';
import { shared } from '@/src/game/shaders/uniforms';
import { noiseGlsl } from '@/src/game/shaders/common';
import { smoothstep } from '@/src/lib/math';
import { skyState } from '@/src/game/sky/skyState';
import { weatherState } from '@/src/weather/weatherState';

export function OvercastDome() {
  const ref = useRef<Mesh>(null);
  const geom = useMemo(() => new SphereGeometry(2100, 32, 16), []);
  const mat = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: {
          uTime: shared.uTime,
          uLightning: shared.uLightning,
          uAlpha: { value: 0 },
          uLight: { value: 1 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uLight; uniform float uTime; uniform float uLightning; uniform float uAlpha;
          varying vec3 vDir;
          ${noiseGlsl}
          void main() {
            float h = clamp(vDir.y, 0.0, 1.0);
            vec2 uv = vDir.xz / max(0.08, vDir.y + 0.15) * 3.0;
            float n = fbm3(uv + uTime * 0.01);
            // 구름층: 회색만(파란 하늘이 비치지 않게), 위로 갈수록 약간 어둡게
            vec3 base = mix(vec3(0.52, 0.56, 0.60), vec3(0.36, 0.40, 0.45), pow(h, 0.6));
            vec3 c = base * uLight * (0.8 + 0.35 * n);
            c += vec3(0.75, 0.8, 1.0) * uLightning * (0.6 + 0.6 * n);
            gl_FragColor = vec4(c, uAlpha * smoothstep(-0.05, 0.08, vDir.y + 0.1));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
        side: BackSide,
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
    [],
  );
  useEffect(
    () => () => {
      geom.dispose();
      mat.dispose();
    },
    [geom, mat],
  );
  useEffect(
    () =>
      registerSystem(ORDER.ocean - 0.39, (_dt, state) => {
        const m = ref.current;
        if (!m) return;
        m.position.copy(state.camera.position);
        const a = smoothstep(0.55, 0.95, shared.uCloud.value) * 0.97;
        mat.uniforms.uAlpha.value = a;
        // 낮/밤 밝기 × 폭풍이면 더 어둡게
        const day = 0.12 + 0.88 * skyState.sunIntensity;
        mat.uniforms.uLight.value = day * (1 - 0.4 * weatherState.current.storm);
        m.visible = a > 0.002 && shared.uUnderwater.value < 0.5;
      }),
    [mat],
  );
  return <mesh ref={ref} geometry={geom} material={mat} renderOrder={-5} frustumCulled={false} />;
}
