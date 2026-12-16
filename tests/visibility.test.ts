import { describe, expect, it } from 'vitest';
import { deepSeaFactor, luma, underwaterFogGradient, uwFogDensity, uwVisibility, type RGB } from '@/src/game/underwater/palette';
import { DECOR, decorForCell, decorSeed, kelpAllowed, type DecorSampler } from '@/src/game/terrain/decorLayout';

describe('수중 가시거리', () => {
  it('얕은 곳 약 110u, 수심 100m 약 60u에서 안개 90%', () => {
    expect(uwVisibility(5)).toBeCloseTo(110, 0);
    expect(uwVisibility(100)).toBeCloseTo(60, 0);
    // 90% 지점: 1 - exp(-(d·D)²) = 0.9
    const d = uwFogDensity(5);
    expect(1 - Math.exp(-((d * 110) ** 2))).toBeCloseTo(0.9, 3);
  });
  it('깊어질수록 가시거리는 줄어들기만 한다', () => {
    let prev = Infinity;
    for (let depth = 0; depth <= 300; depth += 10) {
      const v = uwVisibility(depth);
      expect(v).toBeLessThanOrEqual(prev + 1e-9);
      prev = v;
    }
  });
  it('바닥이 가시거리보다 멀면 깊은 바다 계수 1, 가까우면 0', () => {
    expect(deepSeaFactor(20, 10)).toBe(0);
    expect(deepSeaFactor(200, 10)).toBe(1);
  });
  it('안개 색: 위가 가장 밝고 아래가 가장 어둡다', () => {
    const up: RGB = [0, 0, 0];
    const hor: RGB = [0, 0, 0];
    const down: RGB = [0, 0, 0];
    for (const depth of [0, 30, 120]) {
      for (const day of [0, 0.5, 1]) {
        underwaterFogGradient(depth, day, 0, up, hor, down);
        expect(luma(up)).toBeGreaterThan(luma(hor));
        expect(luma(hor)).toBeGreaterThan(luma(down));
      }
    }
  });
});

describe('해저 장식 배치', () => {
  const sea = (depthM: number): DecorSampler => ({
    field: (_lon, _lat, out) => {
      out.depthM = depthM;
      out.coastUnits = 500;
    },
  });
  it('같은 셀은 항상 같은 결과(지리 좌표 시드)', () => {
    const a = decorForCell(2520, 668, sea(10)).map((i) => ({ ...i }));
    const b = decorForCell(2520, 668, sea(10)).map((i) => ({ ...i }));
    expect(a).toEqual(b);
    expect(decorSeed(1, 2)).not.toBe(decorSeed(2, 1));
  });
  it('셀당 바위 0~12개, 해초 다발 0~6개', () => {
    for (let i = 0; i < 200; i++) {
      const items = decorForCell(i * 7 - 300, i * 3 - 100, sea(10));
      expect(items.filter((x) => x.kind === 'rock').length).toBeLessThanOrEqual(DECOR.rocksMax);
      expect(items.filter((x) => x.kind === 'kelp').length).toBeLessThanOrEqual(DECOR.kelpMax);
    }
  });
  it('해초는 40m 이상 깊은 곳과 육지에는 없다', () => {
    let deepKelp = 0;
    let shallowKelp = 0;
    let land = 0;
    const landSampler: DecorSampler = {
      field: (_lon, _lat, out) => {
        out.depthM = 0;
        out.coastUnits = -10;
      },
    };
    for (let i = 0; i < 200; i++) {
      deepKelp += decorForCell(i, i, sea(60)).filter((x) => x.kind === 'kelp').length;
      shallowKelp += decorForCell(i, i, sea(15)).filter((x) => x.kind === 'kelp').length;
      land += decorForCell(i, i, landSampler).length;
    }
    expect(deepKelp).toBe(0);
    expect(shallowKelp).toBeGreaterThan(100);
    expect(land).toBe(0);
  });
  it('해안 띠(150u)에서는 래스터 과대평가를 감안해 80m까지 허용', () => {
    expect(kelpAllowed(60, 100)).toBe(true);
    expect(kelpAllowed(60, 400)).toBe(false);
    expect(kelpAllowed(90, 100)).toBe(false);
    expect(kelpAllowed(1, 100)).toBe(false);
  });
});
