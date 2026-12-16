/**
 * 달토끼 사진 포즈(순수). 팔 회전 규약(Swimmer.applyPose):
 *  - shXx: +면 팔이 앞으로, ±π면 머리 위
 *  - shXspread: 옆으로 벌림(π/2 = 수평, ~2.7 = 위로 V)
 *  - elX: +면 팔꿈치가 앞으로 굽음. shXtwist −1.5와 함께 쓰면 안쪽(머리 쪽)으로 굽는다
 * t: 셔터 단계 경과(초, 카운트다운 중엔 음수 없이 0) — 점프 포즈에서 몸을 띄운다.
 */
import { P, type Pose } from '@/src/game/player/swimAnimation';

export type PhotoPoseId = 'v' | 'manse' | 'heart' | 'bunny' | 'jump';

export const PHOTO_POSES: { id: PhotoPoseId; label: string; emoji: string }[] = [
  { id: 'v', label: '브이', emoji: '✌️' },
  { id: 'manse', label: '만세', emoji: '🙌' },
  { id: 'heart', label: '머리 위 하트', emoji: '🫶' },
  { id: 'bunny', label: '토끼 귀', emoji: '🐰' },
  { id: 'jump', label: '점프', emoji: '🦘' },
];

export const isPhotoPose = (v: unknown): v is PhotoPoseId => PHOTO_POSES.some((p) => p.id === v);

/** 셔터 직전 점프 높이(u): 점프 포즈만, 0.45초에 최고점 */
export function jumpLift(id: PhotoPoseId, t: number): number {
  if (id !== 'jump' || t <= 0) return 0;
  const k = Math.min(1, t / 0.45);
  return Math.sin(k * Math.PI * 0.5) * 0.7;
}

export function applyPhotoPose(out: Pose, id: PhotoPoseId, t: number): Pose {
  out.fill(0);
  out[P.knL] = out[P.knR] = 0.05;
  out[P.hipSpread] = 0.06;
  out[P.shLspread] = out[P.shRspread] = 0.15;
  out[P.elL] = out[P.elR] = 0.2;
  switch (id) {
    case 'v':
      // 오른손 브이(얼굴 옆으로 들어 올림), 왼손은 허리
      out[P.shRspread] = 1.25;
      out[P.shRx] = 0.9;
      out[P.elR] = 1.9;
      out[P.shLspread] = 0.55;
      out[P.elL] = 1.7;
      out[P.shLtwist] = 0.6;
      out[P.headY] = -0.12;
      out[P.bodyRoll] = 0.05;
      break;
    case 'manse':
      out[P.shLspread] = out[P.shRspread] = 2.65;
      out[P.elL] = out[P.elR] = 0.1;
      out[P.headX] = -0.15;
      break;
    case 'heart':
      // 두 팔을 머리 위로 올려 팔꿈치를 굽히면 큰 하트
      // 팔꿈치를 안쪽(트위스트 −)으로 굽혀 손끝이 정수리에서 만난다
      out[P.shLspread] = out[P.shRspread] = 2.45;
      out[P.shLtwist] = out[P.shRtwist] = -1.5;
      out[P.elL] = out[P.elR] = 1.7;
      break;
    case 'bunny':
      // 손을 머리 위에 세워 토끼 귀, 살짝 갸웃
      // 팔을 머리 위로 곧게 세우고 살짝만 안쪽으로 = 쫑긋한 귀
      out[P.shLspread] = out[P.shRspread] = 2.85;
      out[P.shLtwist] = out[P.shRtwist] = -1.5;
      out[P.elL] = out[P.elR] = 0.45;
      out[P.headY] = 0.18;
      out[P.bodyRoll] = -0.06;
      break;
    case 'jump': {
      const k = Math.min(1, Math.max(0, t / 0.45));
      out[P.shLspread] = out[P.shRspread] = 0.3 + 2.3 * k;
      out[P.hipL] = out[P.hipR] = 0.75 * k;
      out[P.knL] = out[P.knR] = 0.05 + 1.5 * k;
      out[P.rootY] = jumpLift(id, t);
      break;
    }
  }
  return out;
}
