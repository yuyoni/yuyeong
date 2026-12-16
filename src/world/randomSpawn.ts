/**
 * 랜덤 출발지(순수 로직).
 * 1) world-lowres.png에서 "바다 쪽, 해안 SDF 3~40px, |위도| < 60°" 픽셀을 후보로 모은다.
 * 2) 후보 하나를 고른다(50% 확률로 spawns.json 해변을 섞는다).
 * 3) 호출 측이 고해상도 타일을 받아 isGoodSpawn으로 다시 검증한다(실패 시 다음 후보).
 */
import { RASTER } from '@/src/lib/constants';
import type { Geo } from './geo';
import type { Pixels } from './tiles';

export const RANDOM_SPAWN = {
  minCoastPx: 3,
  maxCoastPx: 40,
  maxAbsLat: 60,
  /** spawns.json 해변을 섞을 확률 */
  beachMix: 0.5,
  /** 고해상도 재검증 실패 시 다시 뽑는 횟수 */
  retries: 8,
} as const;

/** SDF(원본 px, +바다)와 위도가 랜덤 출발 조건을 만족하는가 */
export function isGoodSpawn(coastPx: number, lat: number): boolean {
  return (
    Number.isFinite(coastPx) &&
    coastPx >= RANDOM_SPAWN.minCoastPx &&
    coastPx <= RANDOM_SPAWN.maxCoastPx &&
    Math.abs(lat) < RANDOM_SPAWN.maxAbsLat
  );
}

/** lowres 픽셀 (x, y)의 중심 위경도 */
export function lowresPixelGeo(x: number, y: number, w = RASTER.lowresWidth, h = RASTER.lowresHeight): Geo {
  return { lon: -180 + ((x + 0.5) * 360) / w, lat: 90 - ((y + 0.5) * 180) / h };
}

/** 후보 픽셀 인덱스(y*w + x) 목록. R 채널 = 128 + SDF*2 */
export function buildSpawnCandidates(pixels: Pixels, w = RASTER.lowresWidth, h = RASTER.lowresHeight): Uint32Array {
  const yMin = Math.ceil(((90 - RANDOM_SPAWN.maxAbsLat) / 180) * h);
  const yMax = Math.floor(((90 + RANDOM_SPAWN.maxAbsLat) / 180) * h) - 1;
  const out: number[] = [];
  for (let y = yMin; y <= yMax; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const coast = (pixels[i * 4] - 128) / 2;
      if (coast < RANDOM_SPAWN.minCoastPx || coast > RANDOM_SPAWN.maxCoastPx) continue;
      if (!isGoodSpawn(coast, lowresPixelGeo(x, y, w, h).lat)) continue;
      out.push(i);
    }
  }
  return Uint32Array.from(out);
}

export interface SpawnPick {
  geo: Geo;
  /** spawns.json 해변을 고른 경우 그 id */
  beachId: string | null;
}

/**
 * 후보 중 하나를 고른다. 픽셀 안에서 균등하게 흩어 같은 픽셀이어도 위치가 조금씩 다르다.
 * rng는 [0, 1) 균등 난수(테스트에서 시드 고정).
 */
export function pickRandomSpawn(
  candidates: Uint32Array,
  beaches: readonly { id: string; lat: number; lon: number }[],
  rng: () => number,
  w = RASTER.lowresWidth,
  h = RASTER.lowresHeight,
): SpawnPick | null {
  const useBeach = beaches.length > 0 && (candidates.length === 0 || rng() < RANDOM_SPAWN.beachMix);
  if (useBeach) {
    const b = beaches[Math.min(beaches.length - 1, Math.floor(rng() * beaches.length))];
    return { geo: { lat: b.lat, lon: b.lon }, beachId: b.id };
  }
  if (candidates.length === 0) return null;
  const i = candidates[Math.min(candidates.length - 1, Math.floor(rng() * candidates.length))];
  const x = i % w;
  const y = Math.floor(i / w);
  const jx = rng() - 0.5;
  const jy = rng() - 0.5;
  return {
    geo: { lon: -180 + ((x + 0.5 + jx) * 360) / w, lat: 90 - ((y + 0.5 + jy) * 180) / h },
    beachId: null,
  };
}
/** 주어진 지점에서 가장 가까운 후보(경도 wrap, 위도에 따른 경도 축소 반영). 후보가 없으면 null */
export function nearestCandidate(
  candidates: Uint32Array,
  from: Geo,
  w = RASTER.lowresWidth,
  h = RASTER.lowresHeight,
): Geo | null {
  if (candidates.length === 0) return null;
  const cosLat = Math.max(0.2, Math.cos((from.lat * Math.PI) / 180));
  let best = -1;
  let bestD = Infinity;
  for (let k = 0; k < candidates.length; k++) {
    const i = candidates[k];
    const g = lowresPixelGeo(i % w, Math.floor(i / w), w, h);
    let dLon = Math.abs(g.lon - from.lon);
    if (dLon > 180) dLon = 360 - dLon;
    const dx = dLon * cosLat;
    const dy = g.lat - from.lat;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return lowresPixelGeo(best % w, Math.floor(best / w), w, h);
}
