/**
 * 별자리 도감: 우주에서 주운 별자리 조각(id + 처음 찾은 시각). localStorage에만 저장한다.
 */
import { create } from 'zustand';
import { STORAGE_KEYS, storage } from '@/src/lib/storage';

export interface StarEntry {
  id: string;
  at: number;
}

export function isStarList(v: unknown): v is StarEntry[] {
  return (
    Array.isArray(v) &&
    v.every(
      (s: unknown) =>
        typeof s === 'object' &&
        s !== null &&
        typeof (s as StarEntry).id === 'string' &&
        typeof (s as StarEntry).at === 'number' &&
        Number.isFinite((s as StarEntry).at),
    )
  );
}

/** 등록(순수). 이미 있거나 모르는 id면 같은 배열 */
export function addStar(list: StarEntry[], id: string, at: number, known: ReadonlySet<string>): StarEntry[] {
  if (!known.has(id) || list.some((s) => s.id === id)) return list;
  return [...list, { id, at }];
}

interface StarbookStore {
  found: StarEntry[];
  /** 새로 등록했으면 true */
  collect: (id: string, known: ReadonlySet<string>, at?: number) => boolean;
  reset: () => void;
}

export const useStarbook = create<StarbookStore>()((set, get) => ({
  found: storage.getJSON(STORAGE_KEYS.starbook, isStarList) ?? [],
  collect: (id, known, at = Date.now()) => {
    const cur = get().found;
    const next = addStar(cur, id, at, known);
    if (next === cur) return false;
    storage.setJSON(STORAGE_KEYS.starbook, next);
    set({ found: next });
    return true;
  },
  reset: () => {
    storage.setJSON(STORAGE_KEYS.starbook, []);
    set({ found: [] });
  },
}));
