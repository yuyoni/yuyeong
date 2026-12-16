/**
 * 보상(localStorage에만 저장): 화성 테슬라 레이스 최고 점수와 테슬라 수모.
 */
import { create } from 'zustand';
import { STORAGE_KEYS, storage } from '@/src/lib/storage';

/** 테슬라 수모를 받는 점수(이 점수 이상) */
export const TESLA_CAP_SCORE = 1000;

export interface Rewards {
  /** 테슬라 레이스 최고 점수 */
  raceBest: number;
  /** 테슬라 로고 수모를 받았는지 */
  teslaCap: boolean;
}

export const EMPTY_REWARDS: Rewards = { raceBest: 0, teslaCap: false };

/** 저장값 검증(필드별로 잘못된 값은 기본값) */
export function sanitizeRewards(v: unknown): Rewards {
  if (typeof v !== 'object' || v === null) return { ...EMPTY_REWARDS };
  const r = v as Record<string, unknown>;
  const best = typeof r.raceBest === 'number' && Number.isFinite(r.raceBest) && r.raceBest >= 0 ? Math.floor(r.raceBest) : 0;
  return { raceBest: best, teslaCap: r.teslaCap === true };
}

/** 레이스 결과 반영(순수). newCap = 이번에 처음 수모를 받았는지 */
export function applyRaceScore(cur: Rewards, score: number): { next: Rewards; newBest: boolean; newCap: boolean } {
  const s = Math.max(0, Math.floor(score));
  const newBest = s > cur.raceBest;
  const newCap = !cur.teslaCap && s >= TESLA_CAP_SCORE;
  return { next: { raceBest: Math.max(cur.raceBest, s), teslaCap: cur.teslaCap || newCap }, newBest, newCap };
}

interface RewardsStore extends Rewards {
  recordRace: (score: number) => { newBest: boolean; newCap: boolean };
}

const isAny = (v: unknown): v is unknown => v !== undefined;

export const useRewards = create<RewardsStore>()((set, get) => ({
  ...sanitizeRewards(storage.getJSON(STORAGE_KEYS.rewards, isAny)),
  recordRace: (score) => {
    const { raceBest, teslaCap } = get();
    const r = applyRaceScore({ raceBest, teslaCap }, score);
    if (r.newBest || r.newCap) {
      storage.setJSON(STORAGE_KEYS.rewards, r.next);
      set(r.next);
    }
    return { newBest: r.newBest, newCap: r.newCap };
  },
}));
