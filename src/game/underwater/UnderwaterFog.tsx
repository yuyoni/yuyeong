'use client';

import { useEffect, useMemo, useRef } from 'react';
import { BackSide, Color, FogExp2, type Mesh, ShaderMaterial, SphereGeometry } from 'three';
import { ORDER, registerSystem } from '@/src/game/systems';
import { shared } from '@/src/game/shaders/uniforms';
import { cameraState } from '@/src/game/player/CameraRig';
import { skyState } from '@/src/game/sky/skyState';
import { underwaterState } from './underwaterState';
import { daylight, deepSeaFactor, sceneLinearForDisplay, underwaterFogGradient, uwFogDensity, type RGB } from './palette';
import { uwFogFnGlsl } from '@/src/game/shaders/common';
import { player } from '@/src/game/player/playerState';
import { useGame } from '@/src/store/game';

const uw = new Color();
const up: RGB = [0, 0, 0];
const hor: RGB = [0, 0, 0];
const down: RGB = [0, 0, 0];
const mixed = new Color();

/**
 * 수중 배경(카메라를 따라다니는 BackSide 구): 안개와 같은 uwFogDir(시선 방향 3색 그라데이션)이라
 * 안개 끝과 배경 색이 정확히 일치한다.
 */
function createBackdropMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uUwFogColor: shared.uUwFogColor,
      uUwFogUp: shared.uUwFogUp,
      uUwFogDown: shared.uUwFogDown,
      uUwDeep: shared.uUwDeep,
      uUwSun: shared.uUwSun,
      uSunDir: shared.uSunDir,
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uUwFogColor;
      uniform vec3 uSunDir;
      ${uwFogFnGlsl}
      varying vec3 vDir;
      void main() {
        vec3 col = uwFogDir(normalize(vDir));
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
        const day = daylight(skyState.sunIntensity, shared.uCloud.value);
        underwaterFogGradient(depth, day, shared.uLightning.value, up, hor, down);
        sceneLinearForDisplay(up, undefined, up);
        sceneLinearForDisplay(hor, undefined, hor);
        sceneLinearForDisplay(down, undefined, down);
        uw.setRGB(hor[0], hor[1], hor[2]);
        shared.uUwFogColor.value.copy(uw);
        shared.uUwFogUp.value.setRGB(up[0], up[1], up[2]);
        shared.uUwFogDown.value.setRGB(down[0], down[1], down[2]);
        shared.uUwSun.value = day;
        // three 기본 fog(일반 머티리얼: 아바타·기포)는 카메라 깊이의 밀도로 근사
        shared.uUwFogDensity.value = uwFogDensity(depth);
        // 깊은 바다: 아래 해저까지 거리가 가시거리보다 멀면 아래쪽 안개를 더 어둡게 + 안내 문구
        const floorDist = player.pos.y - player.sample.seabedY;
        const deep = cameraState.underwater ? deepSeaFactor(floorDist, Math.max(0, player.depth)) : 0;
        shared.uUwDeep.value += (deep - shared.uUwDeep.value) * Math.min(1, dt * 1.5);
        const g = useGame.getState();
        // 히스테리시스(0.4/0.6): 경계에서 문구가 깜빡이지 않게
        const noFloor = cameraState.underwater && (g.hud.noFloor ? deep > 0.4 : deep > 0.6);
        if (g.hud.noFloor !== noFloor) g.setHud({ noFloor });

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
