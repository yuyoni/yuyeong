/**
 * 바다/우주 상태 싱글톤(가벼운 모듈: 네트워크·UI·장면이 순환 없이 함께 import).
 * 전환 동작은 realm.ts에 있다.
 */
import { create } from 'zustand';
import { SpaceController } from './SpaceController';
import type { Vec3 } from './spaceMath';

export type Realm = 'ocean' | 'space';

interface RealmState {
  realm: Realm;
  /** 화면을 검게 가리는 중 */
  fading: boolean;
}

export const useRealm = create<RealmState>()(() => ({ realm: 'ocean', fading: false }));

/** 우주 장면이 읽는 런타임 상태(React state 아님) */
export const spaceFlight = {
  ctrl: new SpaceController(),
  /** 태양 방향(지구 고정 좌표, 단위 벡터) */
  sun: { x: 0, y: 0, z: 1 } as Vec3,
  /** 아바타 몸 방향(SpacePlayer가 채움, 네트워크 송신용) */
  yaw: 0,
  pitch: 0,
  /** 영법 번호(Stroke): 정지 Float(3), 이동 Dive(2) */
  stroke: 3,
  /** 전환 중복 방지 */
  busy: false,
};
