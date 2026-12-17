/**
 * 바다생물 도감(B-2·C-1): 잡거나(catch) 만난(encounter) 종의 기록. localStorage에만 저장한다.
 * 종마다 처음 발견 시각, 횟수, 가장 큰 크기(cm)를 남긴다.
 */
import { create } from 'zustand';
import { STORAGE_KEYS, storage } from '@/src/lib/storage';

export type DexHow = 'catch' | 'encounter';

export interface DexEntry {
  id: string;
  /** 처음 발견(ms) */
  at: number;
  count: number;
  /** 가장 큰 개체(cm) */
  best: number;
  how: DexHow;
}

export function isDexList(v: unknown): v is DexEntry[] {
  return (
    Array.isArray(v) &&
    v.every((e: unknown) => {
      if (typeof e !== 'object' || e === null) return false;
      const d = e as DexEntry;
      return (
        typeof d.id === 'string' &&
        Number.isFinite(d.at) &&
        Number.isFinite(d.count) &&
        Number.isFinite(d.best) &&
        (d.how === 'catch' || d.how === 'encounter')
      );
    })
  );
}

export interface RecordResult {
  list: DexEntry[];
  /** 처음 등록 */
  isNew: boolean;
  /** 크기 기록 경신(처음 등록 제외) */
  isRecord: boolean;
}

/** 기록(순수): 처음이면 추가, 아니면 횟수 +1, 크기 최고 기록 갱신 */
export function recordDex(list: readonly DexEntry[], id: string, sizeCm: number, how: DexHow, at: number): RecordResult {
  const size = Math.round(sizeCm * 10) / 10;
  const i = list.findIndex((e) => e.id === id);
  if (i < 0) return { list: [...list, { id, at, count: 1, best: size, how }], isNew: true, isRecord: false };
  const old = list[i];
  const isRecord = size > old.best;
  const next = list.slice();
  next[i] = { ...old, count: old.count + 1, best: Math.max(old.best, size) };
  return { list: next, isNew: false, isRecord };
}

interface DexStore {
  entries: DexEntry[];
  record: (id: string, sizeCm: number, how: DexHow, at?: number) => RecordResult;
  reset: () => void;
}

export const useDex = create<DexStore>()((set, get) => ({
  entries: storage.getJSON(STORAGE_KEYS.dex, isDexList) ?? [],
  record: (id, sizeCm, how, at = Date.now()) => {
    const r = recordDex(get().entries, id, sizeCm, how, at);
    storage.setJSON(STORAGE_KEYS.dex, r.list);
    set({ entries: r.list });
    return r;
  },
  reset: () => {
    storage.setJSON(STORAGE_KEYS.dex, []);
    set({ entries: [] });
  },
}));
