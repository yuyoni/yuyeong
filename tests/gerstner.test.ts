import { describe, expect, it } from 'vitest';
import { MAX_HEIGHT, accumulatePhase, displacement, waveHeight, waveState, coastDamping } from '@/src/game/ocean/gerstner';

describe('gerstner', () => {
  it('높이는 최대 파고를 넘지 않는다', () => {
    for (let i = 0; i < 200; i++) {
      const h = waveHeight(i * 3.7, i * -2.1, i * 0.13, 8);
      expect(Math.abs(h)).toBeLessThanOrEqual(MAX_HEIGHT + 1e-9);
    }
  });
  it('고정점 반복: 변위 후 위치가 질의 점에 가깝다', () => {
    const x = 12.3;
    const z = -45.6;
    const t = 3.2;
    // 수동으로 기준점을 찾아 변위 적용
    let px = x;
    let pz = z;
    const d = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 2; i++) {
      displacement(px, pz, t, 6, 1, d);
      px = x - d.x;
      pz = z - d.z;
    }
    displacement(px, pz, t, 6, 1, d);
    expect(Math.hypot(px + d.x - x, pz + d.z - z)).toBeLessThan(0.6);
  });
  it('rebase 위상 누적: 같은 지점의 높이가 rebase 전후에 같다', () => {
    waveState.phase.fill(0);
    const t = 7.7;
    const before = waveHeight(1600, -300, t, 8);
    accumulatePhase(1600, -300);
    const after = waveHeight(0, 0, t, 8);
    expect(after).toBeCloseTo(before, 3);
    waveState.phase.fill(0);
  });
  it('해안 감쇠', () => {
    expect(coastDamping(0)).toBe(0);
    expect(coastDamping(40)).toBe(1);
    expect(coastDamping(20)).toBeCloseTo(0.5);
  });
});
