import { describe, expect, it } from 'vitest';
import { RASTER, TILE } from '@/src/lib/constants';
import { WorldData, createSample, decodeCoast, seaFloorY } from '@/src/world/WorldData';
import { tileOf, tilesAround } from '@/src/world/tiles';

/** 전역 픽셀(gx,gy) → R 값이 gx에 따라 선형 증가하는 가짜 타일 */
function fakeTile(col: number): Uint8Array {
  const t = new Uint8Array(TILE.size * TILE.size * 4);
  for (let y = 0; y < TILE.size; y++) {
    for (let x = 0; x < TILE.size; x++) {
      const gx = col * TILE.size + x;
      const o = (y * TILE.size + x) * 4;
      t[o] = 130 + ((gx >> 2) % 100); // 바다, 4px마다 1씩
      t[o + 1] = 100;
      t[o + 2] = 7;
      t[o + 3] = 255;
    }
  }
  return t;
}

const pxToLon = (px: number) => -180 + ((px + 0.5) * 360) / RASTER.width;
const pyToLat = (py: number) => 90 - ((py + 0.5) * 180) / RASTER.height;

describe('tiles', () => {
  it('tileOf / tilesAround wrap', () => {
    expect(tileOf(-180, 90)).toEqual({ col: 0, row: 0 });
    expect(tileOf(179.99, -89.99)).toEqual({ col: 31, row: 15 });
    const around = tilesAround(179.9, 0, 1);
    expect(around.length).toBe(9);
    expect(around.some((t) => t.col === 0)).toBe(true);
    expect(tilesAround(0, 89, 1).length).toBe(6); // 위도 클램프
  });
});

describe('WorldData', () => {
  it('타일 경계에서 이중선형 보간이 연속이다', async () => {
    const wd = new WorldData({ loadTile: async (c) => fakeTile(c) });
    await wd.preload({ lon: pxToLon(255), lat: pyToLat(1000) }, 1);
    const s = createSample();
    const lat = pyToLat(1000);
    let prev = NaN;
    // 타일 0|1 경계(px 255.5) 양쪽을 0.05px 간격으로 훑는다
    for (let px = 250; px <= 262; px += 0.05) {
      const lon = -180 + ((px + 0.5) * 360) / RASTER.width;
      wd.sample(lon, lat, s);
      if (!Number.isNaN(prev)) expect(Math.abs(s.coastPx - prev)).toBeLessThan(0.03); // 최대 기울기 0.5/px × 0.05px = 0.025, 점프 없음
      prev = s.coastPx;
    }
    expect(s.countryIndex).toBe(7);
  });

  it('경도 wrap: 179.99와 -179.99가 이어진다', async () => {
    const tile = (c: number) => {
      const t = new Uint8Array(TILE.size * TILE.size * 4);
      for (let i = 0; i < TILE.size * TILE.size; i++) {
        const x = i % TILE.size;
        // 왼쪽 끝 타일 x=0과 오른쪽 끝 타일 x=255는 같은 값 200
        t[i * 4] = c === 0 ? 200 + x / 64 : c === 31 ? 200 + (255 - x) / 64 : 180;
        t[i * 4 + 1] = 120;
        t[i * 4 + 3] = 255;
      }
      return t;
    };
    const wd = new WorldData({ loadTile: async (c) => tile(c) });
    await wd.preload({ lon: 180, lat: 0 }, 1);
    const a = wd.sampleCoast(179.99, 0);
    const b = wd.sampleCoast(-179.99, 0);
    const c = wd.sampleCoast(-180, 0);
    expect(Math.abs(a - b)).toBeLessThan(0.1);
    expect(Math.abs(c - a)).toBeLessThan(0.1);
  });

  it('타일이 없으면 lowres로, lowres도 없으면 깊은 바다로 폴백한다(절대 실패하지 않음)', async () => {
    const s = createSample();
    const wd = new WorldData({ loadTile: () => Promise.reject(new Error('404')) });
    wd.sample(10, 10, s);
    expect(s.isLand).toBe(false);
    expect(s.depthM).toBeGreaterThan(3900);

    const low = new Uint8Array(RASTER.lowresWidth * RASTER.lowresHeight * 4);
    for (let i = 0; i < low.length; i += 4) {
      low[i] = 100; // 육지
      low[i + 2] = 3;
    }
    wd.setLowres(low);
    let errors = 0;
    const wd2 = new WorldData({ loadTile: () => Promise.reject(new Error('404')), onTileError: () => errors++ });
    wd2.setLowres(low);
    await wd2.preload({ lon: 10, lat: 10 }, 0);
    expect(errors).toBe(1);
    expect(wd2.isReady(10, 10)).toBe(true);
    wd2.sample(10, 10, s);
    expect(s.isLand).toBe(true);
    expect(s.coastPx).toBeCloseTo(decodeCoast(100));
    expect(s.countryIndex).toBe(3);
  });

  it('중복 요청은 한 번만 로드한다', async () => {
    let calls = 0;
    const wd = new WorldData({
      loadTile: async (c) => {
        calls++;
        return fakeTile(c);
      },
    });
    await Promise.all([wd.request(3, 4), wd.request(3, 4), wd.request(3, 4)]);
    expect(calls).toBe(1);
  });

  it('LRU는 최대 개수를 넘지 않는다', async () => {
    const wd = new WorldData({ loadTile: async (c) => fakeTile(c), lruMax: 4 });
    for (let c = 0; c < 10; c++) await wd.request(c, 5);
    expect(wd.loadedTileCount).toBe(4);
  });

  it('해저 높이 매핑(04 문서 4.3)', () => {
    expect(seaFloorY(0, 100)).toBeCloseTo(-6, 5);
    expect(seaFloorY(200, 100)).toBeCloseTo(-15.56, 1);
    expect(seaFloorY(1000, 100)).toBeCloseTo(-46.2, 0);
    expect(seaFloorY(4000, 100)).toBeCloseTo(-98.1, 0);
    expect(seaFloorY(11000, 100)).toBeCloseTo(-115.3, 0);
    // 어떤 수심에서도 −116보다 깊지 않다
    expect(seaFloorY(1e6, 100)).toBeGreaterThan(-116.01);
    expect(seaFloorY(200, 0)).toBeCloseTo(-1.5, 5);
  });
});
