/**
 * 모바일 터치 입력: 캔버스 위 한 손가락 드래그 = 시점 회전, 두 손가락 핀치 = 카메라 거리.
 * 조이스틱은 MobileControls의 별도 요소가 처리하고 joystickVector()로 값을 만든다.
 */
import { CAMERA } from '@/src/lib/constants';
import { rotateCamera } from './pointer';
import { input } from './state';

export const JOYSTICK_RADIUS = 56;
export const JOYSTICK_DEADZONE = 0.12;

/** 조이스틱 중심에서의 픽셀 오프셋 → -1..1 벡터(반경 밖은 단위원으로 클램프, 데드존 적용) */
export function joystickVector(dx: number, dy: number, radius = JOYSTICK_RADIUS, out = { x: 0, y: 0 }) {
  let x = dx / radius;
  let y = dy / radius;
  const len = Math.hypot(x, y);
  if (len > 1) {
    x /= len;
    y /= len;
  }
  const l2 = Math.min(1, len);
  if (l2 < JOYSTICK_DEADZONE) {
    out.x = 0;
    out.y = 0;
    return out;
  }
  // 데드존 이후를 0..1로 다시 매핑
  const k = (l2 - JOYSTICK_DEADZONE) / (1 - JOYSTICK_DEADZONE) / l2;
  out.x = x * k;
  out.y = y * k;
  return out;
}

/** 두 손가락 간격 변화(px) → 카메라 거리 */
export function pinchDistance(startDist: number, startPx: number, curPx: number): number {
  const ratio = startPx / Math.max(1, curPx);
  return Math.max(CAMERA.minDist, Math.min(CAMERA.maxDist, startDist * ratio));
}

export function attachTouch(el: HTMLElement): () => void {
  const pts = new Map<number, { x: number; y: number }>();
  let pinchStartPx = 0;
  let pinchStartDist = 0;

  const spread = () => {
    const [a, b] = [...pts.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const onDown = (e: PointerEvent) => {
    if (e.pointerType !== 'touch' || !input.enabled) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    el.setPointerCapture?.(e.pointerId);
    if (pts.size === 2) {
      pinchStartPx = spread();
      pinchStartDist = input.camDistTarget;
    }
  };
  const onMove = (e: PointerEvent) => {
    const p = pts.get(e.pointerId);
    if (!p || !input.enabled) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (pts.size === 1) rotateCamera(dx, dy, 1.6);
    else if (pts.size === 2) input.camDistTarget = pinchDistance(pinchStartDist, pinchStartPx, spread());
    input.lastActivity = performance.now();
  };
  const onUp = (e: PointerEvent) => {
    pts.delete(e.pointerId);
  };
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);
  return () => {
    el.removeEventListener('pointerdown', onDown);
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onUp);
  };
}

/** 터치 UI 표시 여부: 터치 기기, coarse 포인터, 또는 ?touch=1 */
export function wantsTouchUi(): boolean {
  if (typeof window === 'undefined') return false;
  if (new URLSearchParams(window.location.search).get('touch') === '1') return true;
  return window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
}
