import { CAMERA } from '@/src/lib/constants';

/** 통합 입력 상태(모듈 싱글톤 ref). React state가 아니다. */
export const input = {
  enabled: false,
  /** 현재 눌린 키(KeyboardEvent.code) */
  keys: new Set<string>(),
  /** 이번 프레임에 새로 눌린 키(엣지). poll()에서 소비 */
  pressed: new Set<string>(),
  /** 카메라 */
  yaw: 0,
  pitch: 0.18,
  /** 실제 카메라 거리(CameraRig가 목표값으로 damp) */
  camDist: CAMERA.defaultDist,
  /** 휠/핀치가 바꾸는 목표 거리 */
  camDistTarget: CAMERA.defaultDist,
  /** 터치 조이스틱(-1..1), 버튼 */
  touchMove: { x: 0, y: 0 },
  touchUp: false,
  touchDown: false,
  touchFast: false,
  /** 마지막 입력 시각(조작 안내 닫기, 자동 회전 등) */
  lastActivity: 0,
};

export interface ControlFrame {
  forward: number;
  strafe: number;
  up: number;
  fast: boolean;
  jump: boolean;
  groundToggle?: boolean;
  cruiseToggle: boolean;
  emote: 0 | 1 | 2 | 3 | 4;
  camYaw: number;
  camPitch: number;
}

export const controls: ControlFrame = {
  forward: 0,
  strafe: 0,
  up: 0,
  fast: false,
  jump: false,
  groundToggle: false,
  cruiseToggle: false,
  emote: 0,
  camYaw: 0,
  camPitch: 0,
};

const k = (c: string) => input.keys.has(c);

/** 게임 루프 1단계: 키 상태 → controls. 엣지 입력은 여기서 소비된다. */
export function pollInput(): void {
  const on = input.enabled;
  let fwd = 0;
  let str = 0;
  let up = 0;
  if (on) {
    if (k('KeyW') || k('ArrowUp')) fwd += 1;
    if (k('KeyS') || k('ArrowDown')) fwd -= 1;
    if (k('KeyD') || k('ArrowRight')) str += 1;
    if (k('KeyA') || k('ArrowLeft')) str -= 1;
    if (k('Space') || input.touchUp) up += 1;
    if (k('KeyC') || input.touchDown) up -= 1;
    fwd += -input.touchMove.y;
    str += input.touchMove.x;
  }
  controls.forward = Math.max(-1, Math.min(1, fwd));
  controls.strafe = Math.max(-1, Math.min(1, str));
  controls.up = up;
  controls.fast = on && (k('ShiftLeft') || k('ShiftRight') || input.touchFast);
  controls.jump = on && input.pressed.has('Space');
  controls.groundToggle = on && (input.pressed.has('ControlLeft') || input.pressed.has('ControlRight'));
  controls.cruiseToggle = on && input.pressed.has('KeyQ');
  controls.emote = 0;
  if (on) {
    if (input.pressed.has('Digit1')) controls.emote = 1;
    else if (input.pressed.has('Digit2')) controls.emote = 2;
    else if (input.pressed.has('Digit3')) controls.emote = 3;
    else if (input.pressed.has('Digit4')) controls.emote = 4;
  }
  controls.camYaw = input.yaw;
  controls.camPitch = input.pitch;
  input.pressed.clear();
}

/** 외부(UI 버튼)에서 엣지 입력 주입 */
export function pressVirtual(code: string): void {
  input.pressed.add(code);
  input.lastActivity = performance.now();
}
