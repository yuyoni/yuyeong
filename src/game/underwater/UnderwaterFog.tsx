'use client';

import { useEffect } from 'react';
import { Color, FogExp2 } from 'three';
import { smoothstep } from '@/src/lib/math';
import { ORDER, registerSystem } from '@/src/game/systems';
import { shared } from '@/src/game/shaders/uniforms';
import { cameraState } from '@/src/game/player/CameraRig';
import { skyState } from '@/src/game/sky/skyState';
import { underwaterState } from './underwaterState';

const SHALLOW = new Color('#1A8A9A');
const DEEP = new Color('#02121F');
const uw = new Color();
const mixed = new Color();

/** 수중 판정 + 0.25초 블렌드 + 깊이별 수중 안개/배경색 */
export function UnderwaterFog() {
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

        // 수중 안개: 색 = mix(얕음, 깊음) × 태양 고도 계수(밤 0.25)
        // 흐림·비·폭풍이면 수중도 더 어둡게
        const sunF = (0.25 + 0.75 * skyState.sunIntensity) * (1 - 0.45 * shared.uCloud.value);
        uw.copy(SHALLOW).lerp(DEEP, smoothstep(0, 120, depth)).multiplyScalar(sunF);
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
      }),
    [],
  );
  return null;
}
