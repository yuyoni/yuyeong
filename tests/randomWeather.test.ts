import { describe, expect, it } from 'vitest';
import {
  WEATHER_BLOCK_MS,
  WEATHER_KINDS,
  WEATHER_TABLE,
  cellWeather,
  createWeather,
  kindProbabilities,
  presetWeather,
  weatherAt,
} from '@/src/weather/randomWeather';

const T0 = Date.UTC(2026, 11, 16, 0, 0, 0) + 30 * 60 * 1000;

describe('randomWeather', () => {
  it('결정성: 같은 입력 → 같은 날씨', () => {
    const a = weatherAt(35.1, 129.2, T0);
    const b = weatherAt(35.1, 129.2, T0);
    expect(a).toEqual(b);
    expect(cellWeather(10, 20, 12345)).toEqual(cellWeather(10, 20, 12345));
  });

  it('수치는 상태별 범위 안', () => {
    for (let i = 0; i < 400; i++) {
      const w = cellWeather(i % 72, (i * 7) % 36, 1000 + i);
      const t = WEATHER_TABLE[w.kind];
      expect(w.hs).toBeGreaterThanOrEqual(t.hs[0]);
      expect(w.hs).toBeLessThanOrEqual(t.hs[1]);
      expect(w.wind).toBeGreaterThanOrEqual(t.wind[0]);
      expect(w.wind).toBeLessThanOrEqual(t.wind[1]);
      expect(Math.abs(Math.atan2(Math.sin(w.windDir - w.waveDir), Math.cos(w.windDir - w.waveDir)))).toBeLessThanOrEqual(
        Math.PI / 6 + 1e-9,
      );
    }
  });

  it('분포가 확률표와 대략 맞다(중위도)', () => {
    const counts: Record<string, number> = {};
    const N = 20000;
    for (let i = 0; i < N; i++) {
      const w = cellWeather(i % 72, 25, i); // 위도 37.5 근처 셀
      counts[w.kind] = (counts[w.kind] ?? 0) + 1;
    }
    for (const k of WEATHER_KINDS) expect(counts[k] / N).toBeCloseTo(WEATHER_TABLE[k].p, 1);
  });

  it('위도 보정: 고위도는 거친 날씨가 늘고, 합은 1', () => {
    const mid = kindProbabilities(30);
    const high = kindProbabilities(60);
    expect(high.storm).toBeGreaterThan(mid.storm);
    expect(high.rain).toBeGreaterThan(mid.rain);
    const s = Object.values(high).reduce((x, y) => x + y, 0);
    expect(s).toBeCloseTo(1);
    const eq = kindProbabilities(0);
    expect(eq.clear + eq.rain).toBeGreaterThan(mid.clear + mid.rain);
  });

  it('공간 연속성: 셀 경계를 지나도 수치가 튀지 않는다', () => {
    let prev = weatherAt(34.0, 124.0, T0);
    for (let i = 1; i <= 2000; i++) {
      const lon = 124 + i * 0.005; // 10° 이동, 셀 경계 2번
      const w = weatherAt(34.0, lon, T0);
      expect(Math.abs(w.hs - prev.hs)).toBeLessThan(0.05);
      expect(Math.abs(w.wind - prev.wind)).toBeLessThan(0.3);
      prev = w;
    }
  });

  it('날짜변경선에서도 연속', () => {
    const a = weatherAt(10, 179.999, T0);
    const b = weatherAt(10, -179.999, T0);
    expect(Math.abs(a.hs - b.hs)).toBeLessThan(0.01);
  });

  it('시간 연속성: 블록 경계에서 90초 동안 보간', () => {
    const edge = Math.ceil(T0 / WEATHER_BLOCK_MS) * WEATHER_BLOCK_MS;
    const before = weatherAt(20, 150, edge - 1);
    const at = weatherAt(20, 150, edge);
    expect(Math.abs(at.hs - before.hs)).toBeLessThan(0.01);
    let prev = at;
    for (let s = 1; s <= 100; s++) {
      const w = weatherAt(20, 150, edge + s * 1000);
      expect(Math.abs(w.hs - prev.hs)).toBeLessThan(0.15);
      prev = w;
    }
  });

  it('고정 날씨 프리셋', () => {
    const s = presetWeather('storm', 35, 129, createWeather());
    expect(s.kind).toBe('storm');
    expect(s.hs).toBeGreaterThan(3);
    expect(s.rain).toBeGreaterThan(0.9);
    expect(presetWeather('clear', 35, 129).rain).toBe(0);
  });
});
