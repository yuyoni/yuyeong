'use client';
/** 우주 카메라: 우주선을 따라가는 3인칭. 위치는 몸에 고정(지연 없음)이고 FOV만 속도에 따라 넓어진다 */
import { useEffect } from 'react';
import { type PerspectiveCamera, Vector3 } from 'three';
import { CAMERA } from '@/src/lib/constants';
import { damp, smoothstep } from '@/src/lib/math';
import { input } from '@/src/input/state';
import { ORDER, registerSystem } from '@/src/game/systems';
import { useSettings } from '@/src/store/settings';
import { GROUNDS, SPACE, createFrame, dirToView, groundRadius, localFrame, viewDir } from './spaceMath';
import { spaceFlight } from './flightState';
import { LAYOUT, photoActive, rabbitRt, spotToWorld } from './moonRabbits/rabbitState';

const target = new Vector3();
const photoCam = { x: 0, y: 0, z: 0 };
const photoLook = { x: 0, y: 0, z: 0 };
const camFrame = createFrame();
const offDir = { x: 0, y: 0, z: 0 };
const view = { yaw: 0, pitch: 0 };

export function SpaceCamera() {
  useEffect(() => {
    let cam: PerspectiveCamera | null = null;
    let prevNear = 0.1;
    let prevFar = 6000;
    let fovAdd = 0;
    let wasWalk = false;
    const off = registerSystem(ORDER.camera, (dt, state) => {
      if (!cam) {
        cam = state.camera as PerspectiveCamera;
        prevNear = cam.near;
        prevFar = cam.far;
        // 지구 지름(2000u)과 별 구(30000u)를 한 장면에 담는다
        cam.near = 0.3;
        cam.far = 70000;
        cam.updateProjectionMatrix();
      }
      // 달토끼 사진 구도: 토끼 자리 앞에서 정면으로, 위쪽은 달 표면 법선
      if (photoActive()) {
        const sp = rabbitRt.spot;
        spotToWorld(sp, LAYOUT.cam.x, LAYOUT.cam.y, LAYOUT.cam.z, photoCam);
        spotToWorld(sp, LAYOUT.look.x, LAYOUT.look.y, LAYOUT.look.z, photoLook);
        const k = 1 - Math.exp(-5 * dt);
        cam.position.x += (photoCam.x - cam.position.x) * k;
        cam.position.y += (photoCam.y - cam.position.y) * k;
        cam.position.z += (photoCam.z - cam.position.z) * k;
        cam.up.set(sp.up.x, sp.up.y, sp.up.z);
        cam.lookAt(photoLook.x, photoLook.y, photoLook.z);
        if (Math.abs(cam.fov - CAMERA.fov) > 0.01) {
          cam.fov = CAMERA.fov;
          cam.updateProjectionMatrix();
        }
        fovAdd = 0;
        return;
      }
      const ctrl = spaceFlight.ctrl;
      const p = ctrl.pos;
      const walk = ctrl.walking;
      const m = ctrl.groundCenter();
      if (walk) localFrame(p.x - m.x, p.y - m.y, p.z - m.z, camFrame);
      // 걷기 ↔ 유영 전환: 지금 카메라 방향을 새 기준(달 표면 / 월드)의 yaw·pitch로 바꿔 화면이 튀지 않게
      if (walk !== wasWalk) {
        viewDir(input.yaw, input.pitch, walk ? null : camFrame, offDir);
        dirToView(offDir, walk ? camFrame : null, view);
        input.yaw = view.yaw;
        input.pitch = walk ? Math.max(0.05, view.pitch) : view.pitch;
        // 자동 돌진으로 내려앉으면 바로 위에서 내려다보는 각도가 되므로, 살짝 뒤에서 비스듬히 보게
        if (walk && ctrl.landedByAuto) {
          ctrl.landedByAuto = false;
          input.pitch = 0.32;
          input.camDistTarget = Math.max(input.camDistTarget, 9);
        }
        wasWalk = walk;
      }
      input.camDist = damp(input.camDist, input.camDistTarget, 10, dt);
      const dist = input.camDist;
      viewDir(input.yaw, input.pitch, walk ? camFrame : null, offDir);
      const upx = walk ? camFrame.n.x : 0;
      const upy = walk ? camFrame.n.y : 1;
      const upz = walk ? camFrame.n.z : 0;
      target.set(p.x + upx * 0.5, p.y + upy * 0.5, p.z + upz * 0.5);
      cam.position.set(target.x + offDir.x * dist, target.y + offDir.y * dist, target.z + offDir.z * dist);
      // 지구 표면 아래로 파고들지 않게(낮게 날 때 카메라가 지구 속으로 들어가는 것 방지)
      const len = cam.position.length();
      const min = SPACE.earthR + 1.5;
      if (len < min) cam.position.multiplyScalar(min / len);
      // 달·화성 지면 아래로도 들어가지 않게
      for (const g of GROUNDS) {
        const b = ctrl.groundCenter(g);
        const cdx = cam.position.x - b.x;
        const cdy = cam.position.y - b.y;
        const cdz = cam.position.z - b.z;
        const cd = Math.hypot(cdx, cdy, cdz);
        const cmin = groundRadius(g) + 0.4;
        if (cd < cmin) cam.position.set(b.x + (cdx / cd) * cmin, b.y + (cdy / cd) * cmin, b.z + (cdz / cd) * cmin);
      }
      cam.up.set(upx, upy, upz);
      cam.lookAt(target);
      const reduce = useSettings.getState().reduceMotion;
      // 부스트 +16°, 돌진 최고 +24°(바다의 물살 타기처럼 넓어진다)
      const sp = spaceFlight.ctrl.speed;
      const add = reduce ? 0 : 16 * smoothstep(SPACE.speed.base * 1.5, SPACE.speed.fast * 0.9, sp) + 8 * smoothstep(SPACE.speed.fast, SPACE.speed.cruise, sp);
      fovAdd = damp(fovAdd, add, 3, dt);
      const portrait = state.size.height > state.size.width ? 10 : 0;
      const fov = CAMERA.fov + fovAdd + portrait;
      if (Math.abs(cam.fov - fov) > 0.01) {
        cam.fov = fov;
        cam.updateProjectionMatrix();
      }
    });
    return () => {
      off();
      if (cam) {
        cam.up.set(0, 1, 0);
        cam.near = prevNear;
        cam.far = prevFar;
        cam.updateProjectionMatrix();
      }
    };
  }, []);
  return null;
}
