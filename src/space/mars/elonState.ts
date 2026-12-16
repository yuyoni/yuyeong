/**
 * 화성의 일론 머스크(모듈 싱글톤 + UI용 zustand).
 * 화성의 지구 쪽 면 한가운데(달토끼와 같은 방식의 자리)에 사이버트럭·스타십과 함께 서 있다.
 * - 말 걸기(E): 돌아서서 손 흔들며 "화성 갈끄니까~"(브라우저 음성 합성) → 테슬라 레이스 초대
 * - 레이스 1000점 이상: 테슬라 로고 수모(store/rewards)
 */
import { create } from 'zustand';
import type { MoonSpot } from '../moonRabbits/rabbitState';

export const ELON = {
  name: '일론 머스크',
  line: '화성 갈끄니까~',
  /** 말 걸기가 가능한 거리(u) */
  talkDist: 45,
  /** 처음 다가올 때 안내 토스트(u) */
  noticeDist: 220,
  /** 말풍선·손 흔들기 시간(초) */
  talkSec: 3,
  /** 인사 후 레이스 초대 창까지(초) */
  offerDelay: 1.6,
} as const;

/** 장면 배치(자리 로컬, 미터): 일론은 가운데, 사이버트럭은 오른쪽 뒤, 스타십은 왼쪽 뒤 */
export const ELON_LAYOUT = {
  elon: { x: 0, z: 0.4 },
  truck: { x: 3.4, z: -1.6 },
  ship: { x: -9, z: -8 },
} as const;

interface ElonUi {
  /** 말 걸 수 있는 거리인가 */
  near: boolean;
  /** 일론까지 거리(km, HUD) */
  km: number;
  /** 레이스 초대 창 */
  offer: boolean;
  /** 레이스 화면 */
  race: boolean;
}

export const useElon = create<ElonUi>()(() => ({ near: false, km: 0, offer: false, race: false }));

/** 렌더 루프가 읽는 런타임 값 */
export const elonRt = {
  spot: { p: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, right: { x: 1, y: 0, z: 0 }, fwd: { x: 0, y: 0, z: 1 } } as MoonSpot,
  /** 마지막 말 걸기 시각(engine.time) */
  talkAt: -1e9,
  /** 마지막 대사(말풍선) */
  bubble: ELON.line as string,
  noticed: false,
};

/** 레이스 중(우주 조작·R 키를 막는다) */
export const raceActive = (): boolean => useElon.getState().race;
