import { describe, expect, it } from 'vitest';
import { resolveSun, solarPosition, sunDirection } from '@/src/world/sun';

const deg = (r: number) => (r * 180) / Math.PI;

describe('sun', () => {
  it('서울 하지 정오(태양 남중) 고도 ≈ 76° (±2°)', () => {
    // 2026-06-21 12:30 KST = 03:30 UTC (서울 경도 127°E → 남중 약 12:32)
    const p = solarPosition(new Date(Date.UTC(2026, 5, 21, 3, 30)), 37.5665, 126.978);
    expect(Math.abs(deg(p.elevation) - 76)).toBeLessThan(2);
    expect(Math.abs(deg(p.azimuth) - 180)).toBeLessThan(15); // 남쪽
  });
  it('서울 동지 정오는 낮다(≈29°), 자정은 지평선 아래', () => {
    const noon = solarPosition(new Date(Date.UTC(2026, 11, 21, 3, 30)), 37.5665, 126.978);
    expect(Math.abs(deg(noon.elevation) - 29)).toBeLessThan(2);
    const night = solarPosition(new Date(Date.UTC(2026, 11, 21, 15, 0)), 37.5665, 126.978);
    expect(night.elevation).toBeLessThan(0);
  });
  it('아침에는 동쪽, 저녁에는 서쪽', () => {
    const am = resolveSun('real', new Date(Date.UTC(2026, 2, 20)), 0, 0, 8);
    const pm = resolveSun('real', new Date(Date.UTC(2026, 2, 20)), 0, 0, 16);
    const d = { x: 0, y: 0, z: 0 };
    sunDirection(am, d);
    expect(d.x).toBeGreaterThan(0.5);
    sunDirection(pm, d);
    expect(d.x).toBeLessThan(-0.5);
  });
  it('고정 모드', () => {
    expect(deg(resolveSun('day', new Date(), 0, 0, null).elevation)).toBeCloseTo(45);
    expect(deg(resolveSun('night', new Date(), 0, 0, null).elevation)).toBeCloseTo(-20);
  });
});
