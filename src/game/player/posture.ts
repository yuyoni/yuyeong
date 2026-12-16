/**
 * 몸 자세(순수 로직, 05 문서 7절). 본인·원격 플레이어 공용.
 * - 수중 이동(잠영): 몸 전체를 진행 방향으로 눕힌다. 피치 = 이동 방향 피치(수평 기준 최대 ±80°)
 * - 수중 정지(float): 수직에서 30° 기울인 채 천천히 손발 젓기(포즈 쪽)
 * - 수면 이동(자유형)은 수평, 수면 정지(입영)만 수직
 * - 방향 전환은 0.4초 slerp(Swimmer.setBody)
 */
import { Stroke } from './PlayerController';

export const POSTURE = {
  /** 수평 기준 최대 몸 기울기(라디안) */
  maxTilt: (80 * Math.PI) / 180,
  /** 수중 정지 시 수직에서 기울기 */
  floatTilt: (30 * Math.PI) / 180,
  /** 자세 전환 시간(초) */
  slerpSec: 0.4,
  /** 이동으로 보는 최소 속도(u/s) */
  moveSpeed: 0.6,
} as const;

/** 이동 방향 피치(+ 위로), 수평 기준 ±maxTilt로 제한. 거의 멈춰 있으면 0 */
export function travelPitch(vx: number, vy: number, vz: number, moving: boolean): number {
  if (!moving) return 0;
  const hs = Math.hypot(vx, vz);
  const a = Math.atan2(vy, Math.max(hs, 1e-4));
  return Math.max(-POSTURE.maxTilt, Math.min(POSTURE.maxTilt, a));
}

/**
 * 포즈의 bodyPitch에 더할 추가 피치. 수평 영법(잠영·자유형·물살 타기·점프)의 가중치만큼 이동 피치를 따른다.
 * weights: 영법별 크로스페이드 가중치(SwimAnimator.weights)
 */
export function pitchAdd(weights: ArrayLike<number>, travel: number, airborne: boolean): number {
  const horiz = Math.min(1, weights[Stroke.Dive] + weights[Stroke.Freestyle] + weights[Stroke.Cruise] + (airborne ? 1 : 0));
  return travel * horiz;
}

/** 최종 몸 피치(0 = 수직, −π/2 = 앞으로 엎드린 수평): 테스트·문서용 */
export function bodyPitchFor(stroke: Stroke, travel: number): number {
  switch (stroke) {
    case Stroke.Dive:
    case Stroke.Freestyle:
    case Stroke.Cruise:
      return -Math.PI / 2 + travel;
    case Stroke.Float:
      return -POSTURE.floatTilt;
    case Stroke.Tread:
    default:
      return -0.12;
  }
}
