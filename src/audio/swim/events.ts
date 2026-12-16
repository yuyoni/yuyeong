/**
 * 영법 애니메이션 위상 → 헤엄 소리 이벤트(순수 함수, 05 문서 9.6).
 * swimAnimation.ts의 포즈와 같은 위상 기준을 쓴다:
 *  - 자유형: 왼팔 shLx = π − 2πφ → φ=0에 앞으로 뻗어 입수, 0~0.5 당기기, 0.5~1 회복(물 밖).
 *    오른팔은 반 사이클 뒤. 6비트 킥(φ = k/6, 좌우 교대), 호흡은 머리 회전 최대(φ≈0.155)에 2사이클마다.
 *  - 입영: 사이클마다 한쪽 손바닥으로 미는 slosh(좌우 교대).
 *  - 잠영: φ=0 평영식 당기기("웅"), sin(4πφ) 최대(φ=0.125, 0.625)에 돌핀킥("둥").
 *  - 수중 정지: 느린 개헤엄 손 젓기(약하게).
 *  - 물살 타기: 개별 이벤트 없음(연속 레이어).
 */
import { Stroke } from '@/src/game/player/PlayerController';

export type SwimEventType = 'handEntry' | 'pull' | 'recovery' | 'kick' | 'breath' | 'tread' | 'uwPull' | 'uwKick';

export interface SwimEvent {
  type: SwimEventType;
  /** −1 왼쪽, 0 가운데, 1 오른쪽 */
  side: -1 | 0 | 1;
  /** 기본 세기 0..1 */
  strength: number;
  /** pull처럼 길이가 있는 이벤트의 길이(사이클 비율) */
  span: number;
}

interface Slot extends SwimEvent {
  /** 사이클 내 위상 0..1 */
  at: number;
  /** 이 사이클 번호 조건(호흡: 2사이클마다) */
  every?: number;
}

const ev = (at: number, type: SwimEventType, side: -1 | 0 | 1, strength: number, span = 0, every?: number): Slot => ({ at, type, side, strength, span, every });

/** 6비트 킥: 큰 것 2개(팔 입수와 맞물림) + 작은 것 4개 */
const KICKS: Slot[] = [0, 1, 2, 3, 4, 5].map((k) => ev(k / 6, 'kick', k % 2 === 0 ? -1 : 1, k % 3 === 0 ? 0.9 : 0.45));

export const SWIM_SLOTS: Record<Stroke, readonly Slot[]> = {
  [Stroke.Freestyle]: [
    ev(0.0, 'handEntry', -1, 1),
    ev(0.02, 'pull', -1, 1, 0.42),
    ev(0.5, 'recovery', -1, 1),
    ev(0.5, 'handEntry', 1, 1),
    ev(0.52, 'pull', 1, 1, 0.42),
    ev(0.0, 'recovery', 1, 1),
    ev(0.155, 'breath', 1, 1, 0, 2),
    ...KICKS,
  ],
  [Stroke.Tread]: [ev(0.25, 'tread', -1, 1, 0, 2), ev(0.25, 'tread', 1, 0.8, 0, -2)],
  [Stroke.Dive]: [ev(0.0, 'uwPull', 0, 1, 0.45), ev(0.125, 'uwKick', 0, 1), ev(0.625, 'uwKick', 0, 0.7)],
  [Stroke.Float]: [ev(0.0, 'uwPull', -1, 0.35, 0.3), ev(0.5, 'uwPull', 1, 0.35, 0.3)],
  [Stroke.Cruise]: [],
};

/** 0 ≤ a < 1 구간에 at이 (prev, cur] 안에 들어오는가(래핑 고려) */
function crossed(prev: number, cur: number, at: number): boolean {
  if (cur >= prev) return at > prev && at <= cur;
  return at > prev || at <= cur;
}

/**
 * 위상이 prev → cur(둘 다 0..1, 래핑 가능)로 진행할 때 지나간 이벤트를 out에 담는다.
 * cycle: cur 시점의 누적 사이클 번호(호흡·입영 좌우 교대 조건).
 * 한 프레임에 1사이클 이상 건너뛰는 경우는 무시한다(낮은 FPS에서 소리 폭주 방지).
 */
export function swimEventsBetween(stroke: Stroke, prev: number, cur: number, cycle: number, out: SwimEvent[]): SwimEvent[] {
  out.length = 0;
  if (prev === cur) return out;
  const slots = SWIM_SLOTS[stroke];
  for (const s of slots) {
    if (!crossed(prev, cur, s.at)) continue;
    // 래핑으로 지난 슬롯이 다음 사이클의 앞쪽이면 cycle은 이미 증가한 값
    if (s.every !== undefined) {
      const n = Math.abs(s.every);
      const want = s.every > 0 ? 0 : 1;
      if (((cycle % n) + n) % n !== want) continue;
    }
    out.push({ type: s.type, side: s.side, strength: s.strength, span: s.span });
  }
  return out;
}

/** 수면 이벤트인가(수중 세트와 구분) */
export const isSurfaceEvent = (t: SwimEventType): boolean => t !== 'uwPull' && t !== 'uwKick';
