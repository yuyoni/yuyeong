import { describe, expect, it } from 'vitest';
import { acesForward, daylight, depthBrightness, hue, luma, PALETTE, saturation, sceneLinearForDisplay, underwaterFogRgb } from '@/src/game/underwater/palette';
import { PlanktonTrail, SPARKLE_SEC } from '@/src/game/underwater/plankton';

describe('수중/밤 팔레트', () => {
  it('밝기 공식: 0m 1.0 → 150m 0.38', () => {
    expect(depthBrightness(0)).toBe(1);
    expect(depthBrightness(150)).toBeCloseTo(0.38);
    expect(depthBrightness(400)).toBeCloseTo(0.38);
  });
  it('어떤 깊이·시각에도 하한 아래로 어두워지지 않는다(검정 금지)', () => {
    const floor = luma(PALETTE.nightDeep);
    for (const depth of [0, 30, 80, 150, 500, 3000]) {
      for (const day of [0, 0.2, 0.6, 1]) {
        const c = underwaterFogRgb(depth, day);
        expect(luma(c)).toBeGreaterThanOrEqual(floor - 1e-6);
      }
    }
    expect(luma(PALETTE.nightDeep)).toBeGreaterThan(0.08);
  });
  it('하한 색: 낮 150m = #0A3A5C, 밤 0m = #0B3354, 밤 150m = #061F38', () => {
    const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9));
    near(underwaterFogRgb(150, 1), PALETTE.dayDeep);
    near(underwaterFogRgb(0, 0), PALETTE.nightShallow);
    near(underwaterFogRgb(150, 0), PALETTE.nightDeep);
  });
  it('색상은 청록(약 185°) → 남색(약 210°) 범위에서만 움직이고 채도를 유지한다', () => {
    for (const depth of [0, 50, 100, 150]) {
      for (const day of [0, 0.5, 1]) {
        const c = underwaterFogRgb(depth, day);
        expect(hue(c)).toBeGreaterThan(180);
        expect(hue(c)).toBeLessThan(215);
        expect(saturation(c)).toBeGreaterThan(0.7);
      }
    }
  });
  it('깊어질수록, 밤일수록 어두워진다(단조)', () => {
    let prev = 1;
    for (let d = 0; d <= 150; d += 10) {
      const l = luma(underwaterFogRgb(d, 1));
      expect(l).toBeLessThanOrEqual(prev + 1e-9);
      prev = l;
    }
    expect(luma(underwaterFogRgb(50, 0))).toBeLessThan(luma(underwaterFogRgb(50, 1)));
  });
  it('구름은 낮 빛을 줄인다', () => {
    expect(daylight(1, 0)).toBe(1);
    expect(daylight(1, 1)).toBeCloseTo(0.55);
    expect(daylight(0, 1)).toBe(0);
  });
});

describe('생물발광 플랑크톤 궤적', () => {
  it('움직이면 지나간 자리가 빛나고 0.3초 뒤 사라진다', () => {
    const t = new PlanktonTrail();
    for (let i = 0; i < 10; i++) t.update(0.05, i * 0.3, 0, 0, 6);
    expect(t.glowAt(2.7, 0, 0)).toBeGreaterThan(0.3);
    expect(t.glowAt(20, 0, 0)).toBe(0);
    for (let i = 0; i < 10; i++) t.update(0.05, 3, 0, 0, 0);
    expect(t.glowAt(2.7, 0, 0)).toBe(0);
    expect(SPARKLE_SEC).toBe(0.3);
  });
  it('멈춰 있으면 빛나지 않는다', () => {
    const t = new PlanktonTrail();
    for (let i = 0; i < 10; i++) t.update(0.05, 0, 0, 0, 0.2);
    expect(t.glowAt(0, 0, 0)).toBe(0);
  });
  it('rebase 보정', () => {
    const t = new PlanktonTrail();
    t.update(0.1, 100, 0, 0, 5);
    t.rebase(100, 0);
    expect(t.glowAt(0, 0, 0)).toBeGreaterThan(0.5);
  });
});

describe('톤매핑 보정', () => {
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const toSrgb = (l: number) => (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);
  it('ACES 역함수: 화면 결과가 지정한 색과 8bit 기준 8단계 이내로 같다(아주 진한 남색의 R은 ACES 색역 한계)', () => {
    for (const c of [PALETTE.nightDeep, PALETTE.nightShallow, PALETTE.dayDeep, PALETTE.dayShallow, PALETTE.waterFloor]) {
      const f = acesForward(sceneLinearForDisplay(c));
      for (let i = 0; i < 3; i++) expect(Math.abs(toSrgb(f[i]) - c[i]) * 255).toBeLessThan(8);
    }
  });
  it('보정 없이 넣으면 ACES toe가 밤 깊은 색을 크게 어둡게 만든다(보정이 필요한 이유)', () => {
    const c = PALETTE.nightDeep;
    const raw = acesForward([lin(c[0]), lin(c[1]), lin(c[2])]);
    expect(raw[1]).toBeLessThan(lin(c[1]) * 0.6);
  });
});
