import { create } from 'zustand';
import type { Ground } from './spaceMath';

/** 우주 HUD 표시값(초당 5회 갱신). 매 프레임 값은 spaceFlight.ctrl에서 직접 읽는다. */
export interface SpaceHudState {
  altKm: number;
  speedKps: number;
  /** 우주선 바로 아래 지점 */
  lat: number;
  lon: number;
  nearEarth: boolean;
  cruising: boolean;
  /** 자동 돌진 목표(행성을 눌렀을 때) */
  autoTarget: Ground | null;
  /** 걷는 중인 천체(유영 중이면 null) */
  walkOn: Ground | null;
  sprinting: boolean;
  /** 가장 가까운 미발견 별자리 조각(없으면 null = 다 모음) */
  fragmentId: string | null;
  fragmentName: string;
  fragmentKm: number;
}

export const useSpaceHud = create<SpaceHudState>()(() => ({ altKm: 0, speedKps: 0, lat: 0, lon: 0, nearEarth: false, cruising: false, autoTarget: null, walkOn: null, sprinting: false, fragmentId: null, fragmentName: '', fragmentKm: 0 }));
