'use client';

import { useEffect, useMemo, useRef } from 'react';
import { BackSide, type Mesh, ShaderMaterial, SphereGeometry } from 'three';
import { ORDER, registerSystem } from '@/src/game/systems';
import { shared } from '@/src/game/shaders/uniforms';
import { smoothstep } from '@/src/lib/math';
import { skyState } from './skyState';

const DEG = Math.PI / 180;

/**
 * 박명/밤 그라데이션 돔: three Sky 위에 알파로 겹쳐 박명의 단색 청록을 누르고
 * 밤하늘(별 뒤)을 만든다. 낮에는 알파 0.
 */
export function NightDome() {
  const ref = useRef<Mesh>(null);
  const geom = useMemo(() => new SphereGeometry(2200, 32, 16), []);
  const mat = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: {
          uSkyZenith: shared.uSkyZenith,
          uSkyHorizon: shared.uSkyHorizon,
          uSunDir: shared.uSunDir,
          uAlpha: { value: 0 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uSkyZenith; uniform vec3 uSkyHorizon; uniform vec3 uSunDir; uniform float uAlpha;
          varying vec3 vDir;
          void main() {
            float h = clamp(vDir.y, 0.0, 1.0);
            vec3 c = mix(uSkyHorizon, uSkyZenith, pow(h, 0.45));
            // 태양 쪽 지평선 잔광
            float glow = pow(max(dot(normalize(vec3(vDir.x, 0.0, vDir.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0), 6.0) * (1.0 - h);
            c += vec3(0.35, 0.18, 0.08) * glow * smoothstep(-0.35, -0.05, uSunDir.y);
            gl_FragColor = vec4(c, uAlpha);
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
      registerSystem(ORDER.ocean - 0.4, (_dt, state) => {
        const m = ref.current;
        if (!m) return;
        m.position.copy(state.camera.position);
        const a = 1 - smoothstep(-5 * DEG, 1.5 * DEG, skyState.elevation);
        mat.uniforms.uAlpha.value = a;
        m.visible = a > 0.001 && shared.uUnderwater.value < 0.5;
      }),
    [mat],
  );
  return <mesh ref={ref} geometry={geom} material={mat} renderOrder={-2} frustumCulled={false} />;
}
