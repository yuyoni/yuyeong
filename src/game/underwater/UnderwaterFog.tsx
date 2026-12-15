'use client';

import { useEffect, useMemo, useRef } from 'react';
import { BackSide, Color, FogExp2, type Mesh, ShaderMaterial, SphereGeometry } from 'three';
import { ORDER, registerSystem } from '@/src/game/systems';
import { shared } from '@/src/game/shaders/uniforms';
import { cameraState } from '@/src/game/player/CameraRig';
import { skyState } from '@/src/game/sky/skyState';
import { underwaterState } from './underwaterState';
import { daylight, sceneLinearForDisplay, underwaterFogRgb, type RGB } from './palette';

const uw = new Color();
const rgb: RGB = [0, 0, 0];
const mixed = new Color();

/** 수중 배경: 시선 방향 y 그라데이션(올려다보면 밝은 남청, 내려다보면 어두운 남색). 카메라를 따라다닌다 */
function createBackdropMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uUwFogColor: shared.uUwFogColor, uUnderwater: shared.uUnderwater },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uUwFogColor;
      varying vec3 vDir;
      void main() {
        vec3 col = uUwFogColor * mix(1.0, 1.4, smoothstep(-0.6, 0.9, normalize(vDir).y));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
}

/** 수중 판정 + 0.25초 블렌드 + 깊이별 수중 안개/배경색 */
export function UnderwaterFog() {
  const backdrop = useRef<Mesh>(null);
  const geom = useMemo(() => new SphereGeometry(2000, 24, 12), []);
  const mat = useMemo(() => createBackdropMaterial(), []);
  useEffect(
    () => () => {
      geom.dispose();
      mat.dispose();
    },
    [geom, mat],
  );
  useEffect(
    () =>
      registerSystem(ORDER.underwater, (dt, state) => {
        const depth = Math.max(0, cameraState.depth);
        underwaterState.depth = depth;
        const target = cameraState.underwater ? 1 : 0;
        const b = underwaterState.blend;
        const wasUnder = b > 0.5;
        underwaterState.blend = target > b ? Math.min(1, b + dt / 0.25) : Math.max(0, b - dt / 0.25);
        // 수면 위로 나오는 순간 물방울 오버레이 0.8초
        if (wasUnder && underwaterState.blend <= 0.5) underwaterState.droplets = 1;
        underwaterState.droplets = Math.max(0, underwaterState.droplets - dt / 0.8);
        shared.uUnderwater.value = underwaterState.blend;
        shared.uCamDepth.value = cameraState.depth;

        // 수중 안개: 낮/밤 팔레트(palette.ts). 깊어도, 밤이어도 남색 하한 아래로 내려가지 않는다
        // 팔레트 색은 "화면에 보일 색" → ACES 역함수로 씬 선형 값
        underwaterFogRgb(depth, daylight(skyState.sunIntensity, shared.uCloud.value), shared.uLightning.value, rgb);
        sceneLinearForDisplay(rgb, undefined, rgb);
        uw.setRGB(rgb[0], rgb[1], rgb[2]);
        shared.uUwFogColor.value.copy(uw);
        shared.uUwFogDensity.value = Math.min(0.04, 0.018 + depth * 0.00012);

        // three 기본 fog/배경(일반 머티리얼용): 수면 위 값과 블렌드
        const scene = state.scene;
        const t = underwaterState.blend;
        mixed.copy(shared.uFogColor.value).lerp(uw, t);
        if (scene.fog instanceof FogExp2) {
          scene.fog.color.copy(mixed);
          scene.fog.density = shared.uFogDensity.value + (shared.uUwFogDensity.value - shared.uFogDensity.value) * t;
        }
        if (scene.background instanceof Color) scene.background.copy(mixed);
        const bd = backdrop.current;
        if (bd) {
          bd.visible = t > 0.5;
          bd.position.copy(state.camera.position);
        }
      }),
    [],
  );
  return <mesh ref={backdrop} geometry={geom} material={mat} renderOrder={-10} frustumCulled={false} visible={false} />;
}
