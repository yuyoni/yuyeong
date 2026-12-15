import { describe, expect, it } from 'vitest';
import { geoToLocal, haversineKm, localToGeo, unitsPerDegLon, type Geo } from '@/src/world/geo';

describe('geo', () => {
  it('왕복 변환 오차 < 1e-9', () => {
    const origin = { lon: 129.165, lat: 35.156 };
    const p = { x: 0, z: 0 };
    const g: Geo = { lon: 0, lat: 0 };
    for (const [lon, lat] of [
      [129.2, 35.1],
      [129.165, 35.156],
      [128.9, 35.5],
    ]) {
      geoToLocal({ lon, lat }, origin, p);
      localToGeo(p.x, p.z, origin, g);
      expect(Math.abs(g.lon - lon)).toBeLessThan(1e-9);
      expect(Math.abs(g.lat - lat)).toBeLessThan(1e-9);
    }
  });
  it('+X 동쪽, -Z 북쪽', () => {
    const o = { lon: 0, lat: 0 };
    const p = { x: 0, z: 0 };
    geoToLocal({ lon: 0.001, lat: 0.001 }, o, p);
    expect(p.x).toBeCloseTo(1, 6);
    expect(p.z).toBeCloseTo(-1, 6);
  });
  it('날짜변경선 근처 연속성(179.99 ↔ -179.99)', () => {
    const origin = { lon: 179.99, lat: 30 };
    const p = { x: 0, z: 0 };
    geoToLocal({ lon: -179.99, lat: 30 }, origin, p);
    expect(p.x).toBeCloseTo(0.02 * unitsPerDegLon(30), 6);
    const g: Geo = { lon: 0, lat: 0 };
    localToGeo(p.x, p.z, origin, g);
    expect(g.lon).toBeCloseTo(-179.99, 9);
  });
  it('rebase 전후 지리 좌표 불변', () => {
    const origin1 = { lon: 129, lat: 35 };
    const player = { x: 1600, z: -900 };
    const g: Geo = { lon: 0, lat: 0 };
    localToGeo(player.x, player.z, origin1, g);
    const origin2 = { ...g };
    const p2 = { x: 0, z: 0 };
    geoToLocal(g, origin2, p2);
    expect(p2.x).toBeCloseTo(0, 9);
    expect(p2.z).toBeCloseTo(0, 9);
  });
  it('haversine: 부산-후쿠오카 약 200km', () => {
    const d = haversineKm({ lon: 129.04, lat: 35.1 }, { lon: 130.4, lat: 33.59 });
    expect(d).toBeGreaterThan(190);
    expect(d).toBeLessThan(220);
  });
});
