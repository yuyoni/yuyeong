import { describe, expect, it } from 'vitest';
import { SYNODIC_DAYS, isFullMoon, moonAge, moonIllumination, moonName } from '@/src/world/moon';

// 실제 천문 기록(UTC): 2024-01-25 17:54 망, 2024-02-09 22:59 삭, 2026-12-24 01:28 망(근사)
const FULL_2024 = Date.UTC(2024, 0, 25, 17, 54);
const NEW_2024 = Date.UTC(2024, 1, 9, 22, 59);

describe('moon', () => {
  it('알려진 보름은 보름(±1일), 삭은 아님', () => {
    expect(isFullMoon(FULL_2024)).toBe(true);
    expect(isFullMoon(FULL_2024 + 0.9 * 86400000)).toBe(true);
    expect(isFullMoon(FULL_2024 + 2 * 86400000)).toBe(false);
    expect(isFullMoon(NEW_2024)).toBe(false);
  });

  it('삭의 월령은 0 근처, 망은 14.8 근처(±0.7일)', () => {
    const a = moonAge(NEW_2024);
    expect(Math.min(a, SYNODIC_DAYS - a)).toBeLessThan(0.7);
    expect(Math.abs(moonAge(FULL_2024) - SYNODIC_DAYS / 2)).toBeLessThan(0.7);
  });

  it('밝기: 삭 ≈ 0, 망 ≈ 1, 이름', () => {
    expect(moonIllumination(NEW_2024)).toBeLessThan(0.02);
    expect(moonIllumination(FULL_2024)).toBeGreaterThan(0.98);
    expect(moonName(FULL_2024)).toBe('보름달');
    expect(moonName(NEW_2024)).toBe('삭');
  });

  it('월령은 항상 0..삭망월, 과거 시각도', () => {
    for (let t = Date.UTC(1990, 0, 1); t < Date.UTC(2040, 0, 1); t += 37 * 86400000 + 12345) {
      const a = moonAge(t);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(SYNODIC_DAYS);
    }
  });
});
