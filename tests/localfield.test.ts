import { describe, expect, it } from 'vitest';
import { DataUtils } from 'three';
import { LocalField } from '@/src/world/LocalField';

describe('LocalField', () => {
  const sampler = {
    // 경도 0이 해안선, 동쪽이 바다
    sampleField(lon: number, _lat: number, out: { coastUnits: number; depthM: number }) {
      out.coastUnits = lon * 1000;
      out.depthM = Math.max(0, lon * 1000);
    },
  };
  it('텍셀 값은 해당 위치의 샘플과 같다', () => {
    const f = new LocalField(16, 160);
    f.buildNow(sampler, 0, 0, { lon: 0, lat: 0 }, 1);
    // i=8 텍셀 중심 x = -80 + 8.5*10 = 5 → lon 0.005 → coast 5
    const o = (0 * 16 + 8) * 2;
    expect(DataUtils.fromHalfFloat(f.data[o])).toBeCloseTo(5, 1);
    expect(f.originX).toBe(-80);
  });
  it('여러 프레임에 나눠 생성하고 rebase 시 중심을 옮긴다', () => {
    const f = new LocalField(16, 160);
    f.maybeStart(0, 0, { lon: 0, lat: 0 }, 1, 0.016);
    expect(f.step(sampler, 4)).toBe(false);
    expect(f.step(sampler, 4)).toBe(false);
    expect(f.step(sampler, 4)).toBe(false);
    expect(f.step(sampler, 4)).toBe(true);
    expect(f.hasData).toBe(true);
    f.shift(100, -50);
    expect(f.center).toEqual({ x: -100, z: 50 });
  });
});
