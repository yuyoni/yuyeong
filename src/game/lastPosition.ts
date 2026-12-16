/**
 * 마지막 위치(localStorage). 메인 메뉴로 나갈 때와 페이지를 떠날 때 저장하고,
 * 시작 화면 출발지의 "📍 마지막 위치에서 이어서" 옵션이 읽는다.
 */
import { LAT_LIMIT } from '@/src/lib/constants';
import { STORAGE_KEYS, storage } from '@/src/lib/storage';
import type { Geo } from '@/src/world/geo';

export interface LastPosition {
  lat: number;
  lon: number;
  /** 저장 시각(ms) */
  t: number;
}

/** 순수: 저장값 검증 */
export function isLastPosition(v: unknown): v is LastPosition {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  const fin = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
  return fin(o.lat) && fin(o.lon) && fin(o.t) && Math.abs(o.lat) <= LAT_LIMIT && Math.abs(o.lon) <= 180;
}

export function makeLastPosition(g: Geo, now: number): LastPosition {
  const r = (v: number) => Math.round(v * 1e5) / 1e5;
  return { lat: r(Math.max(-LAT_LIMIT, Math.min(LAT_LIMIT, g.lat))), lon: r(((((g.lon + 180) % 360) + 360) % 360) - 180), t: now };
}

export function loadLastPosition(): LastPosition | null {
  return storage.getJSON(STORAGE_KEYS.lastPos, isLastPosition);
}

export function saveLastPosition(g: Geo, now = Date.now()): void {
  storage.setJSON(STORAGE_KEYS.lastPos, makeLastPosition(g, now));
}
