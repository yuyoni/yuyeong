import { describe, expect, it } from 'vitest';
import { camPitchFromDeg, parseDebugView } from '@/src/lib/debugParams';

describe('디버그 시각 검증 파라미터', () => {
  it('debug=1이 아니면 전부 무시', () => {
    const v = parseDebugView('?scene=avatar&depth=20&pitch=60');
    expect(v.scene).toBeNull();
    expect(v.depth).toBeNull();
    expect(v.pitchDeg).toBeNull();
  });
  it('턴테이블·깊이·피치·시각·자동 입수', () => {
    const v = parseDebugView('?debug=1&scene=avatar&depth=20&pitch=60&yaw=90&time=12&autostart=1&seed=42');
    expect(v).toEqual({ scene: 'avatar', depth: 20, pitchDeg: 60, yawDeg: 90, time: 12, autostart: true, seed: 42 });
  });
  it('bottom, 범위 제한, 잘못된 값', () => {
    expect(parseDebugView('?debug=1&depth=bottom').depth).toBe('bottom');
    expect(parseDebugView('?debug=1&depth=9999').depth).toBe(400);
    expect(parseDebugView('?debug=1&pitch=-120').pitchDeg).toBe(-85);
    expect(parseDebugView('?debug=1&pitch=abc').pitchDeg).toBeNull();
    expect(parseDebugView('?debug=1&scene=sea').scene).toBeNull();
  });
  it('피치: 위 보기 +면 카메라 리그 pitch는 −(카메라가 아래에서 올려다봄)', () => {
    expect(camPitchFromDeg(60)).toBeCloseTo((-60 * Math.PI) / 180);
    expect(camPitchFromDeg(-40)).toBeGreaterThan(0);
  });
});
