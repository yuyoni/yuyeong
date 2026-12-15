import { describe, expect, it } from 'vitest';
import { formatLatLon, lonLatToMap } from '@/src/lib/format';
import { weatherText } from '@/src/ui/WeatherChip';

describe('format', () => {
  it('위경도 캡션', () => {
    expect(formatLatLon(35.156, 129.166)).toBe('35.16°N 129.17°E');
    expect(formatLatLon(-33.9, -70.5)).toBe('33.90°S 70.50°W');
    expect(formatLatLon(0, 190)).toBe('0.00°N 170.00°W');
  });
  it('세계 지도 좌표와 날짜변경선 wrap', () => {
    expect(lonLatToMap(0, 0, 200, 100)).toEqual({ x: 100, y: 50 });
    expect(lonLatToMap(90, -180, 200, 100)).toEqual({ x: 0, y: 0 });
    const a = lonLatToMap(10, 179.99, 200, 100).x;
    const b = lonLatToMap(10, -179.99, 200, 100).x;
    expect(a).toBeGreaterThan(199.9);
    expect(b).toBeLessThan(0.1);
    expect(lonLatToMap(10, 185, 200, 100).x).toBeCloseTo(lonLatToMap(10, -175, 200, 100).x);
  });
  it('날씨 칩 문구', () => {
    expect(weatherText('rain', 1.84, 8.2)).toBe('🌧️ 비 · 파고 1.8m · 바람 8m/s');
  });
});
