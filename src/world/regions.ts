import { REGION } from '@/src/lib/constants';
import { flagEmoji } from '@/src/lib/flags';
import { wrapLon } from '@/src/lib/math';

export interface CountryEntry {
  i: number;
  a3: string;
  a2: string;
  ko: string;
  en: string;
}

export interface MarineFeature {
  type: 'Feature';
  properties: { ko: string; en: string; bbox: [number, number, number, number]; area: number };
  geometry: { type: 'MultiPolygon'; coordinates: number[][][][] };
}
export interface MarineCollection {
  type: 'FeatureCollection';
  features: MarineFeature[];
}
export interface NameOverrides {
  marine?: Record<string, string>;
  country?: Record<string, string>;
}

export interface RegionInfo {
  countryIndex: number;
  a3: string;
  flag: string;
  /** 표시 이름(예: 대한민국). 공해면 '공해' */
  name: string;
  /** 1행 표시: "🇰🇷 대한민국 해역" / "🌐 공해" */
  label: string;
  sea: string;
}

export const OPEN_SEA: RegionInfo = {
  countryIndex: 0,
  a3: '',
  flag: '🌐',
  name: '공해',
  label: '🌐 공해',
  sea: '',
};

export function isCountryList(v: unknown): v is CountryEntry[] {
  return (
    Array.isArray(v) &&
    v.every(
      (c: unknown) =>
        typeof c === 'object' &&
        c !== null &&
        typeof (c as CountryEntry).i === 'number' &&
        typeof (c as CountryEntry).a3 === 'string' &&
        typeof (c as CountryEntry).ko === 'string',
    )
  );
}

export function isMarine(v: unknown): v is MarineCollection {
  return typeof v === 'object' && v !== null && Array.isArray((v as MarineCollection).features);
}

/** 짝홀 규칙 점-다각형 판정(경위도 평면; Natural Earth는 ±180°에서 잘려 있음) */
export function ringContains(ring: number[][], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function polygonContains(poly: number[][][], x: number, y: number): boolean {
  if (poly.length === 0 || !ringContains(poly[0], x, y)) return false;
  for (let h = 1; h < poly.length; h++) if (ringContains(poly[h], x, y)) return false;
  return true;
}

/** 대양 기본값(경위도 범위) */
export function defaultOcean(lon: number, lat: number): string {
  const x = wrapLon(lon);
  if (lat > 66) return '북극해';
  if (lat < -60) return '남극해';
  // 인도양: 대략 20°E ~ 146°E, 남쪽(아시아 남쪽)
  if (x >= 20 && x < 146 && lat < 25) {
    if (x > 100 && lat > -5) return '태평양'; // 동남아 바다
    return '인도양';
  }
  // 대서양: 아메리카 동쪽 ~ 유럽/아프리카 서쪽
  if (x >= -70 && x < 20) return '대서양';
  if (x >= -100 && x < -70 && lat > 8 && lat < 32) return '대서양'; // 카리브해/멕시코만
  return '태평양';
}

export class Regions {
  private countries: CountryEntry[] = [];
  private marine: MarineFeature[] = [];
  private overrides: NameOverrides = {};

  load(countries: CountryEntry[], marine: MarineCollection | null, overrides: NameOverrides | null): void {
    this.countries = countries;
    this.marine = marine?.features ?? [];
    this.overrides = overrides ?? {};
  }

  get countryCount(): number {
    return this.countries.length;
  }

  country(index: number): CountryEntry | null {
    if (index <= 0) return null;
    return this.countries[index - 1] ?? null;
  }

  countryByA3(a3: string): CountryEntry | null {
    return this.countries.find((c) => c.a3 === a3) ?? null;
  }

  countryName(c: CountryEntry): string {
    return this.overrides.country?.[c.a3] ?? this.overrides.country?.[c.en] ?? c.ko;
  }

  /** 면적이 가장 작은 해양 피처 이름, 없으면 대양 기본값 */
  seaName(lon: number, lat: number): string {
    const x = wrapLon(lon);
    let best: MarineFeature | null = null;
    for (const f of this.marine) {
      const [minX, minY, maxX, maxY] = f.properties.bbox;
      if (x < minX || x > maxX || lat < minY || lat > maxY) continue;
      if (best && f.properties.area >= best.properties.area) continue;
      if (f.geometry.coordinates.some((poly) => polygonContains(poly, x, lat))) best = f;
    }
    if (!best) return defaultOcean(lon, lat);
    const p = best.properties;
    return this.overrides.marine?.[p.en] ?? this.overrides.marine?.[p.ko] ?? p.ko;
  }

  info(countryIndex: number, lon: number, lat: number): RegionInfo {
    const sea = this.seaName(lon, lat);
    const c = this.country(countryIndex);
    if (!c) return { ...OPEN_SEA, sea };
    const flag = flagEmoji(c.a2);
    const name = this.countryName(c);
    return { countryIndex, a3: c.a3, flag, name, label: `${flag} ${name} 해역`, sea };
  }
}

export interface RegionChange {
  from: number;
  to: number;
}

/**
 * 해역 변경 디바운스: 새 국가가 debounceMs 동안 유지될 때만 확정한다.
 * 경계 근처를 오가도 토스트가 반복되지 않는다.
 */
export class RegionTracker {
  committed = -1;
  private candidate = -1;
  private candidateSince = 0;
  constructor(private readonly debounceMs = REGION.toastDebounceMs) {}

  reset(): void {
    this.committed = -1;
    this.candidate = -1;
  }

  /** 확정 변경이 생기면 반환. 처음 호출은 즉시 확정. */
  update(countryIndex: number, nowMs: number): RegionChange | null {
    if (this.committed === -1) {
      this.committed = countryIndex;
      this.candidate = countryIndex;
      return { from: -1, to: countryIndex };
    }
    if (countryIndex === this.committed) {
      this.candidate = countryIndex;
      return null;
    }
    if (countryIndex !== this.candidate) {
      this.candidate = countryIndex;
      this.candidateSince = nowMs;
      return null;
    }
    if (nowMs - this.candidateSince >= this.debounceMs) {
      const from = this.committed;
      this.committed = countryIndex;
      return { from, to: countryIndex };
    }
    return null;
  }
}
