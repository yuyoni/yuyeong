import { describe, expect, it } from 'vitest';
import {
  displacement,
  moveAnchor,
  rebaseAnchor,
  setWaveWeather,
  waveHeight,
  waveSet,
  waveState,
} from '@/src/game/ocean/gerstner';
import { AMP_WOBBLE, MOD_MAX, modPhases } from '@/src/game/ocean/spectrum';

describe('gerstner', () => {
  it('높이는 진폭 합 × 최대 변조(1.4) × 흔들림(1.18)를 넘지 않는다', () => {
    setWaveWeather({ hs: 2, period: 9, wind: 8, waveDir: 1, windDir: 1.2 });
    for (let i = 0; i < 200; i++) {
      const h = waveHeight(i * 3.7, i * -2.1, 8);
      expect(Math.abs(h)).toBeLessThanOrEqual(waveSet.sumA * MOD_MAX * (1 + AMP_WOBBLE) + 1e-9);
    }
  });

  it('고정점 반복: 변위 후 위치가 질의 점에 가깝다', () => {
    setWaveWeather({ hs: 1.5, period: 8, wind: 6, waveDir: 0.2, windDir: 0.4 });
    const x = 12.3;
    const z = -45.6;
    let px = x;
    let pz = z;
    const d = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 2; i++) {
      displacement(px, pz, 6, 1, 1, d);
      px = x - d.x;
      pz = z - d.z;
    }
    displacement(px, pz, 6, 1, 1, d);
    expect(Math.hypot(px + d.x - x, pz + d.z - z)).toBeLessThan(0.3);
  });

  it('기준점 이동/rebase 전후로 같은 지점의 높이가 같다', () => {
    setWaveWeather({ hs: 2, period: 9, wind: 8, waveDir: 1, windDir: 1.2 });
    const before = waveHeight(1600, -300, 8);
    moveAnchor(waveState.anchorX + 123, waveState.anchorZ - 45);
    expect(waveHeight(1600, -300, 8)).toBeCloseTo(before, 6);
    // rebase: 로컬 좌표가 -Δ 이동(원점 이동량 +Δ → 변조 노이즈 위상도 같이)
    rebaseAnchor(1600, -300);
    modPhases(1600, -300, 0, waveState.modPhase);
    expect(waveHeight(0, 0, 8)).toBeCloseTo(before, 6);
  });
});
