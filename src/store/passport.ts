/**
 * 여권: 처음 진입한 국가 해역 도장 + 누적 유영 거리(km). localStorage에만 저장한다.
 */
import { create } from 'zustand';
import { STORAGE_KEYS, storage } from '@/src/lib/storage';

export interface Stamp {
  a3: string;
  /** 첫 방문 시각(ms) */
  at: number;
}

export function isStampList(v: unknown): v is Stamp[] {
  return (
    Array.isArray(v) &&
    v.every(
      (s: unknown) =>
        typeof s === 'object' &&
        s !== null &&
        typeof (s as Stamp).a3 === 'string' &&
        typeof (s as Stamp).at === 'number' &&
        Number.isFinite((s as Stamp).at),
    )
  );
}

/** 도장 추가(순수). 이미 있으면 같은 배열을 돌려준다 */
export function addStamp(list: Stamp[], a3: string, at: number): Stamp[] {
  if (!a3 || list.some((s) => s.a3 === a3)) return list;
  return [...list, { a3, at }];
}

/** 최근 방문 순 */
export function sortRecent(list: Stamp[]): Stamp[] {
  return [...list].sort((a, b) => b.at - a.at);
}

/** 2026.12.16 */
export function formatStampDate(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
}

/** 1,284km */
export function formatKm(km: number): string {
  return `${Math.floor(km).toLocaleString('en-US')}km`;
}

/**
 * 한 번에 더할 거리(km) 검증: 순간이동(/tp, 공유 링크)과 물살 타기 폭주를 거리로 세지 않는다.
 * 물살 타기 최대 140u/s ≈ 15.6km/s이므로 한 샘플(0.5초) 20km를 넘으면 순간이동으로 본다.
 */
export function distanceStep(km: number): number {
  if (!Number.isFinite(km) || km <= 0 || km > 20) return 0;
  return km;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

interface PassportStore {
  stamps: Stamp[];
  distanceKm: number;
  /** 새 도장이면 true */
  stamp: (a3: string, at?: number) => boolean;
  addDistance: (km: number) => void;
  reset: () => void;
}

export const usePassport = create<PassportStore>()((set, get) => ({
  stamps: storage.getJSON(STORAGE_KEYS.passport, isStampList) ?? [],
  distanceKm: storage.getJSON(STORAGE_KEYS.distance, isNum) ?? 0,
  stamp: (a3, at = Date.now()) => {
    const cur = get().stamps;
    const next = addStamp(cur, a3, at);
    if (next === cur) return false;
    storage.setJSON(STORAGE_KEYS.passport, next);
    set({ stamps: next });
    return true;
  },
  addDistance: (km) => {
    const d = distanceStep(km);
    if (d === 0) return;
    const distanceKm = get().distanceKm + d;
    set({ distanceKm });
    // 저장은 0.1km 단위로만(쓰기 빈도 제한)
    if (Math.floor(distanceKm * 10) !== Math.floor((distanceKm - d) * 10)) storage.setJSON(STORAGE_KEYS.distance, distanceKm);
  },
  reset: () => {
    storage.setJSON(STORAGE_KEYS.passport, []);
    storage.setJSON(STORAGE_KEYS.distance, 0);
    set({ stamps: [], distanceKm: 0 });
  },
}));
