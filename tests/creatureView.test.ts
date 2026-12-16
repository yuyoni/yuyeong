import { describe, expect, it } from 'vitest';
import { CREATURES, CREATURE_BY_ID, SHAPES } from '@/src/data/creatures';
import { beatHz, cruiseUps, displaySizeU, leashU, MIN_DISPLAY_U, schoolCount, temperOf } from '@/src/game/creatures/creatureView';
import { MOTION, SHAPE_SPECS, shapeGeometry } from '@/src/game/creatures/shapes';
import { PATTERN_INDEX } from '@/src/game/shaders/creature';

describe('바다생물 렌더링 파라미터', () => {
  it('크기: cm → u, 작은 생물은 최소 크기', () => {
    expect(displaySizeU(250)).toBeCloseTo(2.5, 6);
    expect(displaySizeU(2)).toBe(MIN_DISPLAY_U);
  });

  it('무리: 작을수록 크게, 프리셋 상한 이하, 무리 아닌 종은 1', () => {
    const anchovy = CREATURE_BY_ID.get('anchovy');
    const tuna = CREATURE_BY_ID.get('pacific-bluefin');
    const seabream = CREATURE_BY_ID.get('red-seabream');
    expect(anchovy && tuna && seabream).toBeTruthy();
    if (!anchovy || !tuna || !seabream) return;
    const a = schoolCount(anchovy, displaySizeU(10), 40);
    const t = schoolCount(tuna, displaySizeU(180), 40);
    expect(a).toBeGreaterThan(t);
    expect(a).toBeLessThanOrEqual(40);
    expect(t).toBeGreaterThanOrEqual(3);
    expect(schoolCount(seabream, 0.45, 40)).toBe(1);
    // 낮은 프리셋(0)에서도 무리는 최소 3마리
    expect(schoolCount(anchovy, 0.15, 0)).toBeGreaterThanOrEqual(3);
  });

  it('반응: 포유류는 호기심, 해파리·거북·대형은 무시, 작은 물고기는 도망', () => {
    const dolphin = CREATURE_BY_ID.get('indo-pacific-bottlenose');
    const jelly = CREATURE_BY_ID.get('moon-jelly');
    const anchovy = CREATURE_BY_ID.get('anchovy');
    if (!dolphin || !jelly || !anchovy) throw new Error('데이터 없음');
    expect(temperOf(dolphin, 2.4)).toBe(-1);
    expect(temperOf(jelly, 0.2)).toBe(0);
    expect(temperOf(anchovy, 0.15)).toBe(1);
    const turtle = CREATURES.find((c) => c.taxon === 'reptile');
    if (turtle) expect(temperOf(turtle, 1)).toBe(0);
  });

  it('큰 몸일수록 박동이 느리고 범위 안', () => {
    const fish = { shape: 'fusiform' as const };
    expect(beatHz(fish, 0.2)).toBeGreaterThan(beatHz(fish, 2));
    for (const c of CREATURES) {
      const s = displaySizeU(c.size.mean);
      expect(beatHz(c, s)).toBeGreaterThanOrEqual(0.08);
      expect(beatHz(c, s)).toBeLessThanOrEqual(6);
      expect(cruiseUps(c, s)).toBeGreaterThan(0);
      expect(leashU(c, s)).toBeGreaterThan(1);
    }
  });

  it('16개 형태 모두 지오메트리·움직임·무늬 정의가 있다', () => {
    expect(SHAPES).toHaveLength(16);
    const motions = new Set<number>(Object.values(MOTION));
    for (const s of SHAPES) {
      const g = shapeGeometry(s);
      const pos = g.getAttribute('position');
      expect(pos.count).toBeGreaterThan(30);
      expect(g.getAttribute('aBody').count).toBe(pos.count);
      expect(g.getAttribute('aPart').count).toBe(pos.count);
      // 몸길이 ≈ 1 안팎(지느러미·촉수 포함 최대 1.8)
      g.computeBoundingBox();
      const bb = g.boundingBox;
      if (!bb) throw new Error('bbox');
      const extent = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z);
      expect(extent).toBeGreaterThan(0.5);
      expect(extent).toBeLessThan(1.9);
      for (let i = 0; i < pos.count * 3; i++) expect(Number.isFinite((pos.array as Float32Array)[i])).toBe(true);
      expect(motions.has(SHAPE_SPECS[s].motion)).toBe(true);
    }
    for (const c of CREATURES) expect(PATTERN_INDEX[c.color.kind]).toBeGreaterThanOrEqual(0);
  });
});
