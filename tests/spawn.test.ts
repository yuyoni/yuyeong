import { describe, expect, it } from 'vitest';
import { CREATURE_BY_ID, type Creature } from '@/src/data/creatures';
import {
  MAX_SPAWNS,
  RARITY_WEIGHTS,
  SPAWN_RADIUS_U,
  cellDensity,
  eligible,
  pickSpecies,
  rollRarity,
  sampleSize,
  seasonalMonth,
  spawnsNear,
  type Conditions,
  type SpawnEnv,
} from '@/src/game/creatures/spawn';
import { mulberry32 } from '@/src/weather/randomWeather';
import { solarPosition } from '@/src/world/sun';

/** 모든 곳이 같은 수심·해안 거리인 가짜 바다 */
const flat = (seafloor: number, coast: number): SpawnEnv => ({ seafloorDepth: () => seafloor, coastDist: () => coast });
const noStorm = { stormRecent: () => false };
const base = (o: Partial<Conditions>): Conditions => ({
  lat: 0,
  lon: 0,
  seafloor: 30,
  coast: 50,
  sunElev: 1,
  month: 6,
  fullMoon: false,
  afterStorm: false,
  ...o,
});
const sp = (id: string): Creature => CREATURE_BY_ID.get(id)!;

describe('spawn: 결정성과 범위', () => {
  it('같은 위치·시각이면 같은 결과', () => {
    const t = Date.UTC(2026, 6, 1, 3, 0);
    const a = spawnsNear(33.25, 126.3, t, flat(30, 40), noStorm);
    const b = spawnsNear(33.25, 126.3, t, flat(30, 40), noStorm);
    expect(a.length).toBeGreaterThan(0);
    expect(b).toEqual(a);
  });

  it('반경 150u 안, 최대 40개, 가까운 순', () => {
    const t = Date.UTC(2026, 6, 1, 3, 0);
    const r = spawnsNear(-18, 147, t, flat(20, 30), { ...noStorm, max: MAX_SPAWNS });
    expect(r.length).toBeLessThanOrEqual(MAX_SPAWNS);
    for (let i = 0; i < r.length; i++) {
      expect(r[i].dist).toBeLessThanOrEqual(SPAWN_RADIUS_U);
      if (i > 0) expect(r[i].dist).toBeGreaterThanOrEqual(r[i - 1].dist);
      expect(r[i].depth).toBeGreaterThanOrEqual(0);
      expect(r[i].depth).toBeLessThanOrEqual(20);
    }
  });

  it('육지(수심 0)에서는 아무것도 없다', () => {
    expect(spawnsNear(37.5, 127, Date.UTC(2026, 0, 1), flat(0, -50), noStorm)).toEqual([]);
  });

  it('10분 슬롯이 지나면 구성이 바뀐다(셀마다 경계는 어긋남)', () => {
    const t = Date.UTC(2026, 6, 1, 3, 0);
    const a = spawnsNear(33.25, 126.3, t, flat(30, 40), noStorm).map((s) => s.id);
    const b = spawnsNear(33.25, 126.3, t + 11 * 60000, flat(30, 40), noStorm).map((s) => s.id);
    expect(a.join()).not.toBe(b.join());
  });
});

describe('spawn: 조건', () => {
  it('남극에는 열대어가 없다', () => {
    const tropical = new Set(['clownfish', 'blue-tang', 'moorish-idol', 'mandarinfish', 'lionfish', 'whale-shark', 'hawaiian-green-turtle']);
    for (let h = 0; h < 48; h++) {
      const r = spawnsNear(-66, 10 + h * 7, Date.UTC(2026, 0, 1) + h * 3600000, flat(300, 200), noStorm);
      for (const s of r) {
        expect(tropical.has(s.species), s.species).toBe(false);
        const c = sp(s.species);
        expect(c.latBand[0]).toBeLessThanOrEqual(-66);
      }
    }
  });

  it('낮에는 야행성이 나오지 않는다', () => {
    // 제주 정오(UTC 03시) 여러 날
    for (let d = 0; d < 30; d++) {
      const t = Date.UTC(2026, 5, 1 + d, 3, 0);
      expect(solarPosition(new Date(t), 33.3, 126.5).elevation).toBeGreaterThan(0.5);
      for (const s of spawnsNear(33.3, 126.5, t, flat(30, 40), noStorm)) expect(sp(s.species).time, s.species).not.toBe('night');
    }
  });

  it('eligible: 낮/밤, 달, 계절(남반구 반전), 폭풍, 수심, 연안/외해', () => {
    const squid = sp('japanese-flying-squid');
    const k = base({ lat: 37.5, lon: 130, seafloor: 200, coast: 150 });
    expect(eligible(squid, { ...k, sunElev: 0.8 })).toBe(false);
    expect(eligible(squid, { ...k, sunElev: -0.3 })).toBe(true);

    const hump = sp('humpback-hawaii');
    const hk = base({ lat: 21, lon: -157.5, seafloor: 100, coast: 120 });
    expect(eligible(hump, { ...hk, month: 2 })).toBe(true);
    expect(eligible(hump, { ...hk, month: 7 })).toBe(false);

    // 남반구: 정어리 대이동은 실제 6~7월(데이터는 북반구 기준 12~1월)
    expect(seasonalMonth(6, -30)).toBe(12);
    expect(seasonalMonth(7, -30)).toBe(1);
    const sard = sp('sardine-run');
    const sk = base({ lat: -31, lon: 30.5, seafloor: 30, coast: 40 });
    expect(eligible(sard, { ...sk, month: 6 })).toBe(true);
    expect(eligible(sard, { ...sk, month: 12 })).toBe(false);

    const grunion = sp('grunion');
    const gk = base({ lat: 33.6, lon: -118, seafloor: 8, coast: 5, sunElev: -0.5, month: 4 });
    expect(eligible(grunion, gk)).toBe(false);
    expect(eligible(grunion, { ...gk, fullMoon: true })).toBe(true);

    const oar = sp('oarfish');
    const ok = base({ lat: 30, lon: 140, seafloor: 1000, coast: 400 });
    expect(eligible(oar, ok)).toBe(false);
    expect(eligible(oar, { ...ok, afterStorm: true })).toBe(true);

    const angler = sp('humpback-anglerfish');
    expect(eligible(angler, base({ seafloor: 100, coast: 500 }))).toBe(false);
    expect(eligible(angler, base({ seafloor: 3000, coast: 500 }))).toBe(true);

    const clown = sp('clownfish');
    expect(eligible(clown, base({ lat: -18, lon: 147, seafloor: 10, coast: 20 }))).toBe(true);
    expect(eligible(clown, base({ lat: -18, lon: 147, seafloor: 10, coast: 900 }))).toBe(false);
  });

  it('조건 종이 없으면 한 단계 아래 희귀도로', () => {
    // 제주 얕은 연안 낮: 전설은 없음 → 희귀 이하에서 고른다
    const k = base({ lat: 33.3, lon: 126.5, seafloor: 20, coast: 30, month: 6 });
    const c = pickSpecies('legendary', k, 0.5);
    expect(c).not.toBeNull();
    expect(c!.rarity).not.toBe('legendary');
    expect(eligible(c!, k)).toBe(true);
  });

  it('지역다운 생물: 제주 낮 연안 샘플에 제주·남해 종이 나온다', () => {
    const seen = new Set<string>();
    for (let d = 0; d < 20; d++) {
      for (const s of spawnsNear(33.25 + d * 0.01, 126.3, Date.UTC(2026, 6, 1 + d, 3, 0), flat(30, 40), noStorm)) seen.add(s.species);
    }
    expect([...seen].some((id) => ['damselfish-pearl', 'striped-beakperch', 'horned-turban', 'red-seabream', 'anchovy'].includes(id))).toBe(true);
    for (const id of seen) expect(sp(id).areas.some((a) => ['jeju', 'kr_south', 'japan', 'tropics', 'world', 'temperate_n', 'taiwan_ph', 'red_sea', 'kr_east', 'kr_west', 'sea_reef', 'gbr', 'maldives', 's_africa', 'caribbean', 'hawaii', 'mediterranean', 'n_atlantic', 'indian', 'california'].includes(a))).toBe(true);
  });
});

describe('spawn: 확률', () => {
  it('희귀도 비율 60/28/10/2 (10만 샘플, ±0.6%p)', () => {
    const rnd = mulberry32(12345);
    const n = 100000;
    const cnt: Record<string, number> = { common: 0, uncommon: 0, rare: 0, legendary: 0 };
    for (let i = 0; i < n; i++) cnt[rollRarity(rnd())]++;
    for (const r of Object.keys(RARITY_WEIGHTS) as (keyof typeof RARITY_WEIGHTS)[]) {
      expect(Math.abs(cnt[r] / n - RARITY_WEIGHTS[r])).toBeLessThan(0.006);
    }
  });

  it('크기는 정규분포(평균·표준편차 근사), 0.4~1.8배로 자름', () => {
    const rnd = mulberry32(7);
    let s = 0;
    let s2 = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) {
      const v = sampleSize(35, 5, rnd(), rnd());
      expect(v).toBeGreaterThanOrEqual(14);
      expect(v).toBeLessThanOrEqual(63);
      s += v;
      s2 += v * v;
    }
    const mean = s / n;
    expect(mean).toBeCloseTo(35, 0);
    expect(Math.sqrt(s2 / n - mean * mean)).toBeCloseTo(5, 0);
  });

  it('밀도: 얕은 연안 > 외해 > 심해 > 육지', () => {
    expect(cellDensity(20, 30)).toBeGreaterThan(cellDensity(150, 500));
    expect(cellDensity(150, 500)).toBeGreaterThan(cellDensity(3000, 800));
    expect(cellDensity(0, -5)).toBe(0);
  });
});
