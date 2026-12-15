import { CAMERA } from '@/src/lib/constants';
import { useSettings } from '@/src/store/settings';
import { input } from './state';

const PITCH_MIN = (-70 * Math.PI) / 180;
const PITCH_MAX = (60 * Math.PI) / 180;

export function rotateCamera(dx: number, dy: number, scale = 1): void {
  const { mouseSens, invertY } = useSettings.getState();
  const s = 0.0002 * (10 + mouseSens) * scale;
  input.yaw -= dx * s;
  input.pitch += dy * s * (invertY ? -1 : 1);
  input.pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, input.pitch));
}

/**
 * 마우스: 좌클릭 드래그 = 카메라 회전(놓아도 그 방향 유지, 포인터 락 없음), 휠 = 거리 목표값.
 * 리스너는 캔버스 래퍼(el)에 붙으므로 UI 패널 위에서 시작한 드래그/휠은 들어오지 않는다.
 */
export function attachPointer(el: HTMLElement): () => void {
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  el.style.cursor = 'grab';
  const onDown = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || e.button !== 0 || !input.enabled) return;
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    el.style.cursor = 'grabbing';
  };
  const onMove = (e: PointerEvent) => {
    if (!dragging || e.pointerType === 'touch') return;
    rotateCamera(e.clientX - lastX, e.clientY - lastY);
    lastX = e.clientX;
    lastY = e.clientY;
    input.lastActivity = performance.now();
  };
  const onUp = () => {
    if (!dragging) return;
    dragging = false;
    el.style.cursor = 'grab';
  };
  const onWheel = (e: WheelEvent) => {
    if (!input.enabled) return;
    input.camDistTarget = wheelDistance(input.camDistTarget, e.deltaY, e.deltaMode);
  };
  const onContext = (e: Event) => e.preventDefault();
  el.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('blur', onUp);
  el.addEventListener('wheel', onWheel, { passive: true });
  el.addEventListener('contextmenu', onContext);
  return () => {
    el.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('blur', onUp);
    el.removeEventListener('wheel', onWheel);
    el.removeEventListener('contextmenu', onContext);
    el.style.cursor = '';
  };
}

/** 휠 한 번(deltaY) → 새 목표 거리. deltaMode 1(줄 단위)은 픽셀로 환산 */
export function wheelDistance(cur: number, deltaY: number, deltaMode = 0): number {
  const px = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
  const next = cur * Math.exp(px * 0.0015);
  return Math.max(CAMERA.minDist, Math.min(CAMERA.maxDist, next));
}
