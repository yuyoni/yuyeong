import { describe, expect, it } from 'vitest';
import { JOYSTICK_RADIUS, joystickVector, pinchDistance } from '@/src/input/touch';
import { CAMERA } from '@/src/lib/constants';

describe('touch', () => {
  it('데드존 안은 0', () => {
    expect(joystickVector(3, 3)).toEqual({ x: 0, y: 0 });
  });
  it('반경 끝은 길이 1, 밖은 클램프', () => {
    const v = joystickVector(JOYSTICK_RADIUS, 0);
    expect(v.x).toBeCloseTo(1);
    const w = joystickVector(0, -JOYSTICK_RADIUS * 3);
    expect(w.y).toBeCloseTo(-1);
    expect(Math.hypot(w.x, w.y)).toBeCloseTo(1);
  });
  it('대각선도 길이 1을 넘지 않는다', () => {
    const v = joystickVector(100, 100);
    expect(Math.hypot(v.x, v.y)).toBeLessThanOrEqual(1.0001);
  });
  it('핀치: 벌리면 가까워지고 범위로 클램프', () => {
    expect(pinchDistance(8, 100, 200)).toBeCloseTo(4);
    expect(pinchDistance(8, 100, 20)).toBe(CAMERA.maxDist);
    expect(pinchDistance(8, 100, 1000)).toBe(CAMERA.minDist);
  });
});
