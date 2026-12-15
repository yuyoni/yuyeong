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

/** 마우스 드래그 회전 + 휠 거리 + (설정) 포인터 락 */
export function attachPointer(el: HTMLElement): () => void {
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  const onDown = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || !input.enabled) return;
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    if (useSettings.getState().pointerLock && document.pointerLockElement !== el) {
      el.requestPointerLock?.();
    }
  };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || !input.enabled) return;
    if (document.pointerLockElement === el) {
      rotateCamera(e.movementX, e.movementY);
      input.lastActivity = performance.now();
      return;
    }
    if (!dragging) return;
    rotateCamera(e.clientX - lastX, e.clientY - lastY);
    lastX = e.clientX;
    lastY = e.clientY;
    input.lastActivity = performance.now();
  };
  const onUp = () => {
    dragging = false;
  };
  const onWheel = (e: WheelEvent) => {
    if (!input.enabled) return;
    input.camDist = Math.max(CAMERA.minDist, Math.min(CAMERA.maxDist, input.camDist + e.deltaY * 0.01));
  };
  el.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  el.addEventListener('wheel', onWheel, { passive: true });
  return () => {
    el.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    el.removeEventListener('wheel', onWheel);
  };
}
