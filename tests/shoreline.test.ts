import { describe, expect, it } from 'vitest';
import { breakU, hash12, SHORE, ShoreBreakDetector, shoreStrengthTs, shoreWave, shoreWaveState, vnoise } from '@/src/game/shaders/shoreline';

describe('해안 위상 함수(shoreline.ts)', () => {
  it('노이즈는 [0,1) 범위이고 연속적이다', () => {
    for (let i = 0; i < 500; i++) {
      const x = i * 3.7 - 600;
      const y = i * 1.3 + 40;
      expect(hash12(x, y)).toBeGreaterThanOrEqual(0);
      expect(hash12(x, y)).toBeLessThan(1);
      expect(Math.abs(vnoise(x * 0.01, y * 0.01) - vnoise(x * 0.01 + 0.001, y * 0.01))).toBeLessThan(0.01);
    }
  });

  it('주기는 7.3 / 9.1 / 11.7초', () => {
    expect([...SHORE.periods]).toEqual([7.3, 9.1, 11.7]);
  });

  it('30초 동안 같은 패턴이 반복되지 않는다(평온·폭풍 모두)', () => {
    for (const strength of [0.35, 1.25]) {
      const dt = 0.1;
      const series: number[] = [];
      for (let t = 0; t <= 30; t += dt) {
        const s = shoreWave(120.5, -340.2, 18, t, strength);
        series.push(s.h + s.foam);
      }
      // 3~15초 어떤 시차로 밀어도 시계열이 거의 같아지지 않는다
      for (let lag = 30; lag <= 150; lag++) {
        let diff = 0;
        for (let i = 0; i + lag < series.length; i++) diff += Math.abs(series[i] - series[i + lag]);
        expect(diff / (series.length - lag)).toBeGreaterThan(0.005);
      }
    }
  });

  it('해안을 따라 위상이 달라 같은 순간에도 장소마다 파면 위치가 다르다', () => {
    const t = 12.3;
    const us = [0, 150, 300, 450].map((x) => shoreWaveState(0, x, 0, t, 1).u);
    const spread = Math.max(...us) - Math.min(...us);
    expect(spread).toBeGreaterThan(0.05);
  });

  it('단계: 쇄파점 바깥은 거품이 거의 없고, 부서진 뒤에는 거품, 해변은 물막이 덮었다 마른다', () => {
    let farFoam = 0;
    let nearFoam = 0;
    let covered = 0;
    let wetMax = 0;
    let dryAfter = 0;
    for (let t = 0; t < 60; t += 0.05) {
      farFoam = Math.max(farFoam, shoreWave(40, 40, 58, t, 0.8).foam);
      nearFoam = Math.max(nearFoam, shoreWave(40, 40, 6, t, 0.8).foam);
      const sand = shoreWave(40, 40, -4, t, 0.8);
      if (sand.cover > 0) covered++;
      wetMax = Math.max(wetMax, sand.wet);
    }
    for (let t = 0; t < 60; t += 0.05) {
      const sand = shoreWave(40, 40, -4, t, 0.8);
      if (sand.cover === 0 && sand.wet < 0.9) dryAfter++;
    }
    expect(farFoam).toBeLessThan(0.15);
    expect(nearFoam).toBeGreaterThan(0.5);
    expect(covered).toBeGreaterThan(0);
    expect(wetMax).toBeGreaterThan(0.9);
    expect(dryAfter).toBeGreaterThan(0);
  });

  it('도메인 워프는 ±8u 이내(해안선이 반듯하지 않다)', () => {
    // 같은 c라도 장소마다 물막이 닿는 깊이가 다르다
    const runup = (x: number) => {
      let r = 0;
      for (let c = 0; c > -40; c -= 0.5) {
        let wet = false;
        for (let t = 0; t < 40; t += 0.1) if (shoreWave(x, 0, c, t, 1).cover > 0) wet = true;
        if (wet) r = c;
      }
      return r;
    };
    const a = runup(10);
    const b = runup(260);
    expect(a).not.toBe(b);
    expect(Math.abs(a - b)).toBeLessThan(2 * SHORE.warp + 18);
  });

  it('폭풍이면 더 멀리서 부서지고 더 높이 밀려 올라온다', () => {
    const calm = shoreWaveState(1, 0, 0, 5, shoreStrengthTs(1, 0.2));
    const storm = shoreWaveState(1, 0, 0, 5, shoreStrengthTs(1, 3));
    expect(storm.breakD).toBeGreaterThan(calm.breakD);
    expect(breakU(storm.breakD)).toBeLessThan(breakU(calm.breakD));
  });

  it('사운드: 쇄파 순간 검출 수가 세 파면 주기와 맞는다', () => {
    const det = new ShoreBreakDetector();
    let hits = 0;
    for (let t = 0; t < 120; t += 0.05) if (det.update(77, -12, t, 1) > 0) hits++;
    const expected = 120 / 7.3 + 120 / 9.1 + 120 / 11.7;
    expect(Math.abs(hits - expected)).toBeLessThan(4);
  });
});
