/**
 * 실제 생성된 public/world 타일을 pngjs로 읽어 런타임 샘플러로 04 문서 3절 9의 좌표표를 검증한다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { RASTER } from '@/src/lib/constants';
import { WorldData, createSample } from '@/src/world/WorldData';
import { isCountryList, type CountryEntry } from '@/src/world/regions';

const WORLD = path.resolve(__dirname, '../public/world');

function readRgba(file: string): Uint8Array {
  const png = PNG.sync.read(fs.readFileSync(file));
  return new Uint8Array(png.data.buffer, png.data.byteOffset, png.data.byteLength);
}

const loadTile = async (c: number, r: number) => readRgba(path.join(WORLD, 'tiles', `t_${c}_${r}.png`));

const countriesRaw: unknown = JSON.parse(fs.readFileSync(path.join(WORLD, 'countries.json'), 'utf8'));
const countries: CountryEntry[] = isCountryList(countriesRaw) ? countriesRaw : [];
const a3 = (i: number) => (i > 0 ? countries[i - 1]?.a3 : null);

async function sampleAt(lat: number, lon: number) {
  const wd = new WorldData({ loadTile });
  await wd.preload({ lon, lat }, 1);
  const s = createSample();
  wd.sample(lon, lat, s);
  return { ...s, a3: a3(s.countryIndex) };
}

describe('world data (실제 타일)', () => {
  it('countries.json 필수 국가와 한국어 이름', () => {
    const want: Record<string, string> = {
      KOR: '대한민국',
      JPN: '일본',
      CHN: '중국',
      USA: '미국',
      FRA: '프랑스',
      AUS: '오스트레일리아',
      BRA: '브라질',
      ZAF: '남아프리카 공화국',
      MDV: '몰디브',
    };
    for (const code of Object.keys(want)) {
      const c = countries.find((x) => x.a3 === code);
      expect(c, code).toBeTruthy();
      expect(c?.ko).toMatch(/[가-힣]/);
    }
    expect(countries.find((c) => c.a3 === 'FRA')?.a2).toBe('FR');
    expect(countries.length).toBeLessThanOrEqual(254);
  });

  it('서울: 육지, KOR', async () => {
    const s = await sampleAt(37.56, 126.97);
    expect(s.isLand).toBe(true);
    expect(s.a3).toBe('KOR');
  });
  it('부산 앞바다: 바다, KOR, < 300m', async () => {
    const s = await sampleAt(35.1, 129.3);
    expect(s.isLand).toBe(false);
    expect(s.a3).toBe('KOR');
    expect(s.depthM).toBeLessThan(300);
  });
  it('대한해협 남동: KOR 또는 JPN', async () => {
    const s = await sampleAt(34.2, 129.6);
    expect(s.isLand).toBe(false);
    expect(['KOR', 'JPN']).toContain(s.a3);
  });
  it('규슈 동쪽 바다: JPN', async () => {
    const s = await sampleAt(33.0, 132.2);
    expect(s.isLand).toBe(false);
    expect(s.a3).toBe('JPN');
  });
  it('태평양 한가운데: > 3000m', async () => {
    const s = await sampleAt(0, -150);
    expect(s.isLand).toBe(false);
    expect(s.depthM).toBeGreaterThan(3000);
    expect([null, 'KIR']).toContain(s.a3);
  });
  it('마리아나: > 7000m', async () => {
    const s = await sampleAt(11.35, 142.2);
    expect(s.depthM).toBeGreaterThan(7000);
  });
  it('파리: 육지, FRA', async () => {
    const s = await sampleAt(48.85, 2.35);
    expect(s.isLand).toBe(true);
    expect(s.a3).toBe('FRA');
  });
  it('날짜변경선 양쪽 SDF 연속', async () => {
    const a = await sampleAt(30, 179.95);
    const b = await sampleAt(30, -179.95);
    expect(a.isLand || b.isLand).toBe(false);
    expect(Math.abs(a.coastPx - b.coastPx)).toBeLessThan(2);
  });

  it('lowres 폴백 값이 고해상도와 대략 일치한다', async () => {
    const low = readRgba(path.join(WORLD, 'world-lowres.png'));
    expect(low.length).toBe(RASTER.lowresWidth * RASTER.lowresHeight * 4);
    const wd = new WorldData({ loadTile: () => Promise.reject(new Error('offline')) });
    wd.setLowres(low);
    const s = createSample();
    wd.sample(-150, 0, s);
    expect(s.depthM).toBeGreaterThan(3000);
    wd.sample(126.97, 37.56, s);
    expect(s.isLand).toBe(true);
  });

  it('spawns.json: 10곳 모두 바다', async () => {
    const spawns = JSON.parse(fs.readFileSync(path.join(WORLD, 'spawns.json'), 'utf8')) as {
      id: string;
      lat: number;
      lon: number;
    }[];
    expect(spawns.length).toBeGreaterThanOrEqual(10);
    for (const sp of spawns) {
      const s = await sampleAt(sp.lat, sp.lon);
      expect(s.isLand, sp.id).toBe(false);
      expect(s.coastPx, sp.id).toBeGreaterThan(2);
    }
  });

  it('육지 좌표(서울)는 가장 가까운 바다로 보정된다', async () => {
    const wd = new WorldData({ loadTile });
    await wd.preload({ lon: 126.97, lat: 37.56 }, 1);
    const g = wd.findNearestSea(126.97, 37.56);
    expect(wd.sampleCoast(g.lon, g.lat)).toBeGreaterThan(1);
    expect(Math.abs(g.lon - 126.97) + Math.abs(g.lat - 37.56)).toBeLessThan(2);
  });
});
