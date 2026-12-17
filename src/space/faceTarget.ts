/** 카메라를 우주의 한 점 쪽으로 돌린다(걷는 중이면 지역 좌표계 기준). 지도·행성 클릭이 쓴다 */
import { input } from '@/src/input/state';
import { spaceFlight } from './flightState';
import { dirToView, type Vec3 } from './spaceMath';

export function faceTarget(p: Vec3): void {
  const c = spaceFlight.ctrl;
  const d = { x: c.pos.x - p.x, y: c.pos.y - p.y, z: c.pos.z - p.z };
  const l = Math.hypot(d.x, d.y, d.z) || 1;
  // 카메라 오프셋 방향 = 목표 반대쪽(그래야 시선이 목표를 향한다)
  const view = dirToView({ x: d.x / l, y: d.y / l, z: d.z / l }, c.walking ? c.frame : null, { yaw: 0, pitch: 0 });
  input.yaw = view.yaw;
  input.pitch = c.walking ? Math.max(0.05, view.pitch) : view.pitch;
}
