/**
 * 달토끼 상태(모듈 싱글톤 + 사진 UI용 zustand).
 * 토끼 두 마리는 달의 지구 쪽 면(지구에서 날아오면 바로 보이는 곳)에서 떡방아를 찧는다.
 * - 말 걸기(E): 플레이어 쪽으로 돌아서 깡총 뛰며 "줴줴이야~"
 * - 같이 사진(F): 카운트다운 → 다 같이 "줴줴이야~!" → 찰칵(캔버스 + 말풍선·캡션 합성)
 */
import { create } from 'zustand';
import { useSettings } from '@/src/store/settings';
import { SPACE, type Vec3 } from '../spaceMath';
import { engine } from '@/src/game/engine';
import type { PhotoPoseId } from './photoPoses';

export const RABBITS = {
  /** 말 걸기·사진이 가능한 거리(u) */
  talkDist: 45,
  /** 처음 다가올 때 안내 토스트를 띄우는 거리(u) */
  noticeDist: 160,
  /** 말풍선·깡총 시간(초) */
  talkSec: 2.6,
  countdownSec: 3,
  /** "줴줴이야!"를 외치고 셔터까지(초): 입이 벌어지고 깡총 뛴 순간을 찍는다 */
  shutterDelay: 0.45,
  line: '줴줴이야~',
} as const;

/** 달 표면 위 토끼 자리(지구 쪽 면의 중심)와 접평면 축. 달 중심 m에서 계산 */
export interface MoonSpot {
  /** 표면 위 점 */
  p: Vec3;
  /** 위(표면 법선 = 지구 쪽) */
  up: Vec3;
  /** 오른쪽 */
  right: Vec3;
  /** 앞(토끼가 바라보는 쪽, 사진 카메라 쪽) */
  fwd: Vec3;
}

export function moonSpot(m: Vec3, out: MoonSpot): MoonSpot {
  return bodySpot(m, SPACE.moonR, out);
}

/** 반지름 radius인 천체(중심 m)의 지구 쪽 면 중심 자리. 화성의 일론 머스크 자리도 같은 식 */
export function bodySpot(m: Vec3, radius: number, out: MoonSpot): MoonSpot {
  const len = Math.hypot(m.x, m.y, m.z) || 1;
  const up = out.up;
  up.x = -m.x / len;
  up.y = -m.y / len;
  up.z = -m.z / len;
  out.p.x = m.x + up.x * radius;
  out.p.y = m.y + up.y * radius;
  out.p.z = m.z + up.z * radius;
  // right = normalize(worldY × up) (지구 북쪽을 위로 둔 접평면), 극에서는 X 기준
  let rx = up.z;
  let ry = 0;
  let rz = -up.x;
  let rl = Math.hypot(rx, ry, rz);
  if (rl < 1e-4) {
    rx = 0;
    ry = -up.z;
    rz = up.y;
    rl = Math.hypot(rx, ry, rz) || 1;
  }
  out.right.x = rx / rl;
  out.right.y = ry / rl;
  out.right.z = rz / rl;
  // fwd = right × up
  const r = out.right;
  out.fwd.x = r.y * up.z - r.z * up.y;
  out.fwd.y = r.z * up.x - r.x * up.z;
  out.fwd.z = r.x * up.y - r.y * up.x;
  return out;
}

/** 토끼 자리 로컬 좌표(오른쪽 x, 위 y, 앞 z) → 우주 좌표 */
export function spotToWorld(s: MoonSpot, x: number, y: number, z: number, out: Vec3): Vec3 {
  out.x = s.p.x + s.right.x * x + s.up.x * y + s.fwd.x * z;
  out.y = s.p.y + s.right.y * x + s.up.y * y + s.fwd.y * z;
  out.z = s.p.z + s.right.z * x + s.up.z * y + s.fwd.z * z;
  return out;
}

/** 장면 배치(토끼 자리 로컬, 미터): 왼쪽 토끼는 떡방아, 오른쪽 토끼는 손 흔들기, 플레이어는 가운데 */
export const LAYOUT = {
  left: { x: -1.45, z: 0 },
  right: { x: 1.15, z: 0 },
  mortar: { x: -0.75, z: 0.3 },
  /** 사진 찍을 때 플레이어 골반 위치 */
  player: { x: 0.0, y: 1.05, z: 0.45 },
  /** 사진 카메라 / 바라볼 점 */
  cam: { x: -0.15, y: 1.35, z: 4.3 },
  look: { x: -0.15, y: 0.85, z: 0 },
} as const;

/** pick: 포즈 고르기 → countdown → shoot(외치기·셔터) → review */
export type PhotoPhase = 'idle' | 'pick' | 'countdown' | 'shoot' | 'review';

interface PhotoState {
  phase: PhotoPhase;
  /** countdown: 남은 숫자 3·2·1, shoot: 0 */
  count: number;
  image: string | null;
  /** 토끼 근처인가(HUD 버튼 표시) */
  near: boolean;
  /** 토끼 자리까지 거리(km, HUD) */
  km: number;
  pose: PhotoPoseId;
}

export const usePhoto = create<PhotoState>()(() => ({ phase: 'idle', count: 0, image: null, near: false, km: 0, pose: 'v' }));

/** 렌더 루프가 읽는 런타임 값 */
export const rabbitRt = {
  spot: { p: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, right: { x: 1, y: 0, z: 0 }, fwd: { x: 0, y: 0, z: 1 } } as MoonSpot,
  /** 마지막 말 걸기 시각(engine.time) */
  talkAt: -1e9,
  /** 사진 단계 시작 시각(engine.time) */
  phaseAt: 0,
  /** 셔터 요청(다음 렌더 직후 캡처) */
  capture: false,
  noticed: false,
};

/** 브라우저 음성 합성으로 "줴줴이야~"(무료, 오프라인 가능). 없으면 조용히 넘어간다 */
export function speakJwe(pitch: number, delayMs = 0, text: string = RABBITS.line): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const st = useSettings.getState();
  const vol = (st.volMaster / 100) * (st.volSfx / 100);
  if (vol <= 0.01) return;
  window.setTimeout(() => {
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ko-KR';
      u.pitch = pitch;
      u.rate = 1.08;
      u.volume = Math.min(1, vol);
      const ko = window.speechSynthesis.getVoices().find((v) => v.lang.startsWith('ko'));
      if (ko) u.voice = ko;
      window.speechSynthesis.speak(u);
    } catch {
      /* 음성 합성 실패는 무시 */
    }
  }, delayMs);
}

/** 사진 단계 전환 */
export function setPhase(phase: PhotoPhase, now: number, patch: Partial<PhotoState> = {}): void {
  rabbitRt.phaseAt = now;
  usePhoto.setState({ phase, ...patch });
}

/** shoot 단계 경과(초), 그 외 0 */
export function photoT(): number {
  return usePhoto.getState().phase === 'shoot' || usePhoto.getState().phase === 'review' ? engine.time - rabbitRt.phaseAt : 0;
}

/** 사진 촬영 중(카메라·플레이어를 사진 구도로 고정) */
export const photoActive = (): boolean => usePhoto.getState().phase !== 'idle';
