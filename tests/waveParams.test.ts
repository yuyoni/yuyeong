import { describe, expect, it } from 'vitest';
import {
  HS_MAX,
  MAX_CHOP,
  WAVE_COUNT,
  WavePhaseTracker,
  buildWaves,
  coastFactor,
  createWaveSet,
  foamThreshold,
  setFactor,
  setPhases,
  swellWavelength,
} from '@/src/weather/waveParams';

const calm = { hs: 0.4, period: 6, wind: 2, waveDir: 0.3, windDir: 0.5 };
const normal = { hs: 1.5, period: 8.5, wind: 7, waveDir: 1, windDir: 1.2 };
const storm = { hs: 5, period: 12, wind: 18, waveDir: 2, windDir: 2.3 };

describe('waveParams', () => {
  it('잔잔 < 보통 < 폭풍 순으로 진폭 합이 커진다', () => {
    const a = buildWaves(calm, createWaveSet()).sumA;
    const b = buildWaves(normal, createWaveSet()).sumA;
    const c = buildWaves(storm, createWaveSet()).sumA;
    expect(a).toBeLessThan(b);
    expect(b).toBeLessThan(c);
    // 골~마루(최대 2×진폭합)가 Hs와 같은 규모
    expect(a * 2).toBeGreaterThan(calm.hs * 0.6);
    expect(a * 2).toBeLessThan(calm.hs * 2);
    expect(c * 2).toBeGreaterThan(storm.hs * 0.6);
  });

  it('Hs는 0.2~6으로 클램프', () => {
    const tiny = buildWaves({ ...calm, hs: 0 }, createWaveSet()).sumA;
    const huge = buildWaves({ ...storm, hs: 50 }, createWaveSet()).sumA;
    expect(tiny).toBeGreaterThan(0);
    expect(huge).toBeLessThanOrEqual(HS_MAX * 0.6 + 1e-9);
  });

  it('너울 파장은 10~120 클램프', () => {
    expect(swellWavelength(2)).toBe(10);
    expect(swellWavelength(30)).toBe(120);
    expect(swellWavelength(8)).toBeCloseTo(((9.81 * 64) / (2 * Math.PI)) * 0.35);
  });

  it('수평 변위 합은 접힘 한계 이하, 값은 유한', () => {
    for (const inp of [calm, normal, storm]) {
      const ws = buildWaves(inp, createWaveSet());
      let chop = 0;
      for (let i = 0; i < WAVE_COUNT; i++) {
        expect(Number.isFinite(ws.a[i])).toBe(true);
        chop += ws.q[i] * ws.k[i] * ws.a[i];
      }
      expect(chop).toBeLessThanOrEqual(MAX_CHOP + 1e-9);
    }
  });

  it('풍속 10 이상이면 포말 임계값이 올라간다', () => {
    expect(foamThreshold(5)).toBeCloseTo(0.35);
    expect(foamThreshold(16)).toBeGreaterThan(0.6);
  });

  it('해안 계수: 외해 1, 60u 0.55, 해안선 0.75, 연속', () => {
    expect(coastFactor(1000)).toBe(1);
    expect(coastFactor(60)).toBeCloseTo(0.55);
    expect(coastFactor(0)).toBeCloseTo(0.75);
    expect(coastFactor(200)).toBeGreaterThan(0.55);
    expect(coastFactor(200)).toBeLessThan(1);
    for (let c = -20; c < 450; c += 0.5) expect(Math.abs(coastFactor(c + 0.5) - coastFactor(c))).toBeLessThan(0.05);
  });

  it('공간 변화 계수는 0.75~1.25', () => {
    const ph = setPhases(1234.5, -987.6, 5000, new Float64Array(3));
    for (let i = 0; i < 1000; i++) {
      const f = setFactor(i * 7.3 - 3000, i * 3.1, ph);
      expect(f).toBeGreaterThanOrEqual(0.75 - 1e-9);
      expect(f).toBeLessThanOrEqual(1.25 + 1e-9);
    }
  });

  it('위상 추적: 파라미터가 바뀌어도 프레임 간 위상 변화가 작다', () => {
    const tr = new WavePhaseTracker();
    const ws = createWaveSet();
    let t = 1.7e9;
    buildWaves(calm, ws);
    tr.update(ws, 0, 0, 0, t);
    const prev = Float64Array.from(tr.phase);
    for (let f = 0; f < 600; f++) {
      const u = f / 600;
      buildWaves({ ...calm, hs: calm.hs + (storm.hs - calm.hs) * u, period: 6 + 6 * u, wind: 2 + 16 * u }, ws);
      t += 1 / 60;
      tr.update(ws, 1 / 60, 0, 0, t);
      for (let i = 0; i < WAVE_COUNT; i++) {
        let d = Math.abs(tr.phase[i] - prev[i]);
        d = Math.min(d, Math.PI * 2 - d);
        // ω dt 정도만 움직인다(짧은 풍랑 ω≈7.4 → 0.12 rad)
        expect(d).toBeLessThan(0.2);
        prev[i] = tr.phase[i];
      }
    }
  });

  it('위상 추적: 안정 상태에서는 절대 시각 목표로 수렴(두 플레이어 동기화)', () => {
    const ws = buildWaves(normal, createWaveSet());
    const a = new WavePhaseTracker();
    const b = new WavePhaseTracker();
    let t = 1.7e9;
    a.update(ws, 0, 100, 200, t);
    // b는 다른 시점에 시작해 엉뚱한 위상으로 출발
    b.update(ws, 0, 100, 200, t - 3.3);
    b.shift(ws, 37, -11);
    for (let f = 0; f < 60 * 30; f++) {
      t += 1 / 60;
      a.update(ws, 1 / 60, 100, 200, t);
      b.update(ws, 1 / 60, 100, 200, t);
    }
    for (let i = 0; i < WAVE_COUNT; i++) {
      let d = Math.abs(a.phase[i] - b.phase[i]);
      d = Math.min(d, Math.PI * 2 - d);
      expect(d).toBeLessThan(0.05);
    }
  });
});
