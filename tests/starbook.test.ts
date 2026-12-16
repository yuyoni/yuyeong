import { describe, expect, it } from 'vitest';
import {
  CONSTELLATIONS,
  FRAGMENT_RADIUS,
  constellationCenter,
  fragmentDistOk,
  fragmentPosition,
  fragmentsInReach,
  nearestFragment,
  projectStars,
  skyDir,
} from '@/src/space/constellations';
import { addStar, isStarList } from '@/src/store/starbook';
import { SPACE, moonCenter } from '@/src/space/spaceMath';

const v = () => ({ x: 0, y: 0, z: 0 });
const deg = (r: number) => (r * 180) / Math.PI;

describe('별자리 데이터', () => {
  it('id는 겹치지 않고, 선은 있는 별만 잇고, 조각은 지구 밖·달 궤도 안', () => {
    const ids = new Set(CONSTELLATIONS.map((c) => c.id));
    expect(ids.size).toBe(CONSTELLATIONS.length);
    for (const c of CONSTELLATIONS) {
      expect(c.stars.length).toBeGreaterThanOrEqual(4);
      for (const [i, j] of c.lines) {
        expect(c.stars[i]).toBeDefined();
        expect(c.stars[j]).toBeDefined();
        expect(i).not.toBe(j);
      }
      for (const s of c.stars) {
        expect(s.ra).toBeGreaterThanOrEqual(0);
        expect(s.ra).toBeLessThan(24);
        expect(Math.abs(s.dec)).toBeLessThanOrEqual(90);
      }
      expect(fragmentDistOk(c)).toBe(true);
    }
  });

  it('하늘 좌표: 북극성은 +Y(자전축), 적경 0h·적위 0°는 +Z, 6h는 +X', () => {
    const polaris = CONSTELLATIONS.find((c) => c.id === 'umi')!.stars[0];
    expect(skyDir(polaris.ra, polaris.dec, v()).y).toBeGreaterThan(0.999);
    const o = skyDir(0, 0, v());
    expect(o.z).toBeCloseTo(1);
    expect(skyDir(6, 0, v()).x).toBeCloseTo(1);
    expect(skyDir(23.999, 0, v()).z).toBeCloseTo(1, 3);
  });

  it('실제 하늘과 맞다: 북두칠성 끝 두 별의 각거리 ≈ 5.4°, 오리온 허리띠 세 별은 거의 일직선', () => {
    const uma = CONSTELLATIONS.find((c) => c.id === 'uma')!;
    const a = skyDir(uma.stars[0].ra, uma.stars[0].dec, v());
    const b = skyDir(uma.stars[1].ra, uma.stars[1].dec, v());
    expect(deg(Math.acos(a.x * b.x + a.y * b.y + a.z * b.z))).toBeCloseTo(5.4, 0);
    const ori = CONSTELLATIONS.find((c) => c.id === 'ori')!;
    const p = projectStars(ori);
    const [z, e, d] = [p[2], p[3], p[4]];
    const cross = (e.x - z.x) * (d.y - z.y) - (e.y - z.y) * (d.x - z.x);
    expect(Math.abs(cross)).toBeLessThan(0.01);
  });

  it('도감 그림: 0..1 안, 북쪽이 위(오리온은 베텔게우스가 리겔보다 위)', () => {
    for (const c of CONSTELLATIONS) {
      for (const p of projectStars(c)) {
        expect(p.x).toBeGreaterThanOrEqual(-1e-9);
        expect(p.x).toBeLessThanOrEqual(1 + 1e-9);
        expect(p.y).toBeGreaterThanOrEqual(-1e-9);
        expect(p.y).toBeLessThanOrEqual(1 + 1e-9);
      }
    }
    const p = projectStars(CONSTELLATIONS.find((c) => c.id === 'ori')!);
    expect(p[0].y).toBeLessThan(p[6].y);
    // 천구 안쪽에서 보면 동쪽(적경 +)이 왼쪽: 베텔게우스(5.92h)가 벨라트릭스(5.42h)보다 왼쪽
    expect(p[0].x).toBeLessThan(p[1].x);
  });
});

describe('별자리 조각', () => {
  it('달 속에 묻히거나 달 표면에 붙은 조각은 없다', () => {
    const m = moonCenter(v());
    for (const c of CONSTELLATIONS) {
      const p = fragmentPosition(c, v());
      expect(Math.hypot(p.x - m.x, p.y - m.y, p.z - m.z), c.id).toBeGreaterThan(SPACE.moonR + FRAGMENT_RADIUS + 60);
    }
  });

  it('조각은 그 별자리 방향, 중심에서 dist만큼', () => {
    for (const c of CONSTELLATIONS) {
      const p = fragmentPosition(c, v());
      const n = constellationCenter(c, v());
      expect(Math.hypot(p.x, p.y, p.z)).toBeCloseTo(c.dist, 6);
      expect((p.x * n.x + p.y * n.y + p.z * n.z) / c.dist).toBeCloseTo(1, 6);
    }
  });

  it('닿으면 줍고, 이미 모은 건 다시 줍지 않으며, 가장 가까운 걸 알려 준다', () => {
    const ori = CONSTELLATIONS.find((c) => c.id === 'ori')!;
    const p = fragmentPosition(ori, v());
    const near = { x: p.x + FRAGMENT_RADIUS * 0.5, y: p.y, z: p.z };
    expect(fragmentsInReach(near, new Set()).map((c) => c.id)).toEqual(['ori']);
    expect(fragmentsInReach(near, new Set(['ori']))).toEqual([]);
    expect(fragmentsInReach({ x: p.x + FRAGMENT_RADIUS * 2, y: p.y, z: p.z }, new Set())).toEqual([]);
    expect(nearestFragment(near, new Set())?.c.id).toBe('ori');
    expect(nearestFragment(near, new Set(CONSTELLATIONS.map((c) => c.id)))).toBeNull();
  });
});

describe('도감 저장', () => {
  const known = new Set(['ori', 'uma']);
  it('같은 별자리는 한 번만, 모르는 id는 무시', () => {
    const a = addStar([], 'ori', 1, known);
    expect(a).toEqual([{ id: 'ori', at: 1 }]);
    expect(addStar(a, 'ori', 2, known)).toBe(a);
    expect(addStar(a, 'xxx', 2, known)).toBe(a);
    expect(addStar(a, 'uma', 3, known).map((s) => s.id)).toEqual(['ori', 'uma']);
  });
  it('저장값 검증', () => {
    expect(isStarList([{ id: 'ori', at: 1 }])).toBe(true);
    expect(isStarList([{ id: 'ori' }])).toBe(false);
    expect(isStarList({})).toBe(false);
  });
});
