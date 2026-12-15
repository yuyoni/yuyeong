import { describe, expect, it } from 'vitest';
import { flagEmoji } from '@/src/lib/flags';
import { RegionTracker, Regions, defaultOcean, polygonContains, type MarineCollection } from '@/src/world/regions';

const square = (x0: number, y0: number, x1: number, y1: number) => [
  [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
    [x0, y0],
  ],
];

describe('regions', () => {
  it('flagEmoji', () => {
    expect(flagEmoji('KR')).toBe('🇰🇷');
    expect(flagEmoji('')).toBe('🌐');
  });
  it('구멍 있는 폴리곤 판정', () => {
    const poly = [...square(0, 0, 10, 10), ...square(4, 4, 6, 6)];
    expect(polygonContains(poly, 2, 2)).toBe(true);
    expect(polygonContains(poly, 5, 5)).toBe(false);
  });
  it('겹치면 면적이 가장 작은 해양을 고른다 + 덮어쓰기', () => {
    const marine: MarineCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { ko: '태평양', en: 'Pacific', bbox: [100, 0, 180, 60], area: 1000 },
          geometry: { type: 'MultiPolygon', coordinates: [square(100, 0, 180, 60)] },
        },
        {
          type: 'Feature',
          properties: { ko: '대한해협', en: 'Korea Strait', bbox: [128, 33, 131, 36], area: 5 },
          geometry: { type: 'MultiPolygon', coordinates: [square(128, 33, 131, 36)] },
        },
      ],
    };
    const r = new Regions();
    r.load([{ i: 1, a3: 'KOR', a2: 'KR', ko: '대한민국', en: 'South Korea' }], marine, null);
    expect(r.seaName(129.5, 34.5)).toBe('대한해협');
    expect(r.seaName(150, 30)).toBe('태평양');
    expect(r.info(1, 129.5, 34.5).label).toBe('🇰🇷 대한민국 해역');
    expect(r.info(0, 129.5, 34.5).label).toBe('🌐 공해');
    r.load([], marine, { marine: { 'Korea Strait': '대한해협(덮어씀)' } });
    expect(r.seaName(129.5, 34.5)).toBe('대한해협(덮어씀)');
  });
  it('대양 기본값', () => {
    expect(defaultOcean(-150, 0)).toBe('태평양');
    expect(defaultOcean(-30, 20)).toBe('대서양');
    expect(defaultOcean(75, -10)).toBe('인도양');
    expect(defaultOcean(0, 80)).toBe('북극해');
    expect(defaultOcean(0, -70)).toBe('남극해');
  });
  it('RegionTracker: 5초 유지될 때만 확정, 왔다 갔다 하면 반복되지 않음', () => {
    const t = new RegionTracker(5000);
    expect(t.update(1, 0)).toEqual({ from: -1, to: 1 });
    expect(t.update(2, 1000)).toBeNull();
    expect(t.update(1, 2000)).toBeNull();
    expect(t.update(2, 3000)).toBeNull();
    expect(t.update(2, 7000)).toBeNull(); // 3000부터 4초
    expect(t.update(2, 8000)).toEqual({ from: 1, to: 2 });
    // 경계 왕복
    for (let i = 0; i < 10; i++) expect(t.update(i % 2 ? 1 : 2, 8000 + i * 400)).toBeNull();
  });
});
