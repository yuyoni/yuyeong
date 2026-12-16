'use client';

import { easeInOut, northYaw } from '@/src/lib/compass';
import { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import { PerspectiveCamera, Vector3 } from 'three';
import { CAMERA } from '@/src/lib/constants';
import { damp } from '@/src/lib/math';
import { input } from '@/src/input/state';
import { ORDER, registerSystem } from '@/src/game/systems';
import { engine, onRebase } from '@/src/game/engine';
import { player } from './playerState';
import { useGame } from '@/src/store/game';
import { useSettings } from '@/src/store/settings';
import { Stroke } from './PlayerController';
import { localToGeo, type Geo } from '@/src/world/geo';

export const cameraState = {
  /** 카메라 위치의 수면 아래 깊이(+면 수중) */
  depth: -1,
  underwater: false,
  snap: true,
  fovAdd: 0,
  bob: 0,
  /** 나침반 클릭: input.yaw를 from → to로 0.6초 회전(t < 0이면 비활성) */
  turnT: -1,
  turnFrom: 0,
  turnTo: 0,
};

export const FACE_NORTH_SEC = 0.6;

export function requestCameraSnap(): void {
  cameraState.snap = true;
}

/** 카메라가 북쪽을 바라보도록 0.6초에 걸쳐 회전(최단 경로) */
export function requestFaceNorth(): void {
  cameraState.turnFrom = input.yaw;
  cameraState.turnTo = northYaw(input.yaw);
  cameraState.turnT = 0;
}

const target = new Vector3();
const desired = new Vector3();
const lookAt = new Vector3();
const camGeo: Geo = { lon: 0, lat: 0 };

export function CameraRig() {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const smoothed = useMemo(() => new Vector3(), []);

  useEffect(
    () =>
      onRebase((dx, dz) => {
        camera.position.x -= dx;
        camera.position.z -= dz;
        smoothed.x -= dx;
        smoothed.z -= dz;
      }),
    [camera, smoothed],
  );

  useEffect(() => {
    let prevWave = 0;
    return registerSystem(ORDER.camera, (dt) => {
      const cam = camera as PerspectiveCamera;
      const screen = useGame.getState().screen;
      const reduce = useSettings.getState().reduceMotion;
      const p = player.pos;
      if (cameraState.turnT >= 0) {
        cameraState.turnT += dt / FACE_NORTH_SEC;
        const k = easeInOut(cameraState.turnT);
        input.yaw = cameraState.turnFrom + (cameraState.turnTo - cameraState.turnFrom) * k;
        if (cameraState.turnT >= 1) cameraState.turnT = -1;
      }
      let yaw = input.yaw;
      let pitch = input.pitch;
      // 휠/핀치 목표 거리로 부드럽게
      input.camDist = damp(input.camDist, input.camDistTarget, 10, dt);
      let dist = input.camDist;
      if (screen !== 'playing') {
        // 시작 화면: 수면 근처에서 천천히 회전
        input.yaw += dt * 0.06;
        yaw = input.yaw;
        pitch = 0.1;
        dist = 12;
      }
      target.set(p.x, p.y + 0.4 + 0.25, p.z);
      // 수면 bob: 파도 높이 변화의 30%
      if (!reduce && player.depth < 0.8) {
        cameraState.bob = damp(cameraState.bob, (player.waveH - prevWave) * 0.3, 6, dt);
      } else cameraState.bob = 0;
      prevWave = player.waveH;

      const cp = Math.cos(pitch);
      desired.set(
        target.x + Math.sin(yaw) * cp * dist,
        target.y + Math.sin(pitch) * dist,
        target.z + Math.cos(yaw) * cp * dist,
      );

      // 지형 충돌: 카메라가 해저/육지 아래로 가면 거리를 줄인다
      if (!player.skyMode) {
        for (let i = 0; i < 4; i++) {
          localToGeo(desired.x, desired.z, engine.origin, camGeo);
          const floor = engine.world.sampleSeabedY(camGeo.lon, camGeo.lat) + 0.6;
          if (desired.y >= floor) break;
          desired.lerp(target, 0.35);
          if (desired.y < floor) desired.y = floor;
        }
      }

      // 수면 경계: 플레이어와 같은 쪽에 카메라를 둔다
      const camWave = engine.waveHeightAt(desired.x, desired.z);
      const playerUnder = player.depth > 0.6;
      if (playerUnder) desired.y = Math.min(desired.y, camWave - 0.3);
      else desired.y = Math.max(desired.y, camWave + 0.3);

      if (cameraState.snap) {
        smoothed.copy(desired);
        cameraState.snap = false;
      } else {
        smoothed.x = damp(smoothed.x, desired.x, 8, dt);
        smoothed.y = damp(smoothed.y, desired.y, 8, dt);
        smoothed.z = damp(smoothed.z, desired.z, 8, dt);
      }
      cam.position.copy(smoothed);
      cam.position.y += cameraState.bob;
      lookAt.copy(target);
      cam.lookAt(lookAt);

      // FOV: 빠르게 +6, 물살 타기 +12, 세로 화면 +10
      let add = 0;
      if (player.stroke === Stroke.Cruise) add = 12;
      else if (input.keys.has('ShiftLeft') || input.keys.has('ShiftRight') || input.touchFast)
        add = player.depth > 0.6 ? CAMERA.fastFovAdd : CAMERA.fastFovAdd * 0.5;
      cameraState.fovAdd = damp(cameraState.fovAdd, add, 3, dt);
      const portrait = size.height > size.width ? 10 : 0;
      const fov = CAMERA.fov + cameraState.fovAdd + portrait;
      if (Math.abs(cam.fov - fov) > 0.01) {
        cam.fov = fov;
        cam.updateProjectionMatrix();
      }

      const w = engine.waveHeightAt(cam.position.x, cam.position.z);
      cameraState.depth = w - cam.position.y;
      cameraState.underwater = cameraState.depth > 0.05;
    });
  }, [camera, smoothed, size]);

  return null;
}
