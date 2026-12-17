/**
 * 보상(localStorage에만 저장): 화성 테슬라 레이스 최고 점수, 테슬라 수모(1000점), 테슬라 비키니(8000점).
 */
import { create } from 'zustand';
import { STORAGE_KEYS, storage } from '@/src/lib/storage';

/** 테슬라 수모를 받는 점수(이 점수 이상) */
export const TESLA_CAP_SCORE = 1000;
/** 테슬라 비키니를 받는 점수(이 점수 이상) */
export const TESLA_BIKINI_SCORE = 8000;

export interface Rewards {
  /** 테슬라 레이스 최고 점수 */
  raceBest: number;
  /** 테슬라 로고 수모를 받았는지 */
  teslaCap: boolean;
  /** 테슬라 비키니를 받았는지 */
  teslaBikini: boolean;
}

export const EMPTY_REWARDS: Rewards = { raceBest: 0, teslaCap: false, teslaBikini: false };

/** 저장값 검증(필드별로 잘못된 값은 기본값. teslaBikini가 없던 예전 저장값은 false) */
export function sanitizeRewards(v: unknown): Rewards {
  if (typeof v !== 'object' || v === null) return { ...EMPTY_REWARDS };
  const r = v as Record<string, unknown>;
  const best = typeof r.raceBest === 'number' && Number.isFinite(r.raceBest) && r.raceBest >= 0 ? Math.floor(r.raceBest) : 0;
  return { raceBest: best, teslaCap: r.teslaCap === true, teslaBikini: r.teslaBikini === true };
}

export interface RaceResult {
  newBest: boolean;
  /** 이번에 처음 수모를 받았는지 */
  newCap: boolean;
  /** 이번에 처음 비키니를 받았는지 */
  newBikini: boolean;
}

/** 레이스 결과 반영(순수). 8000점을 처음 넘으면 수모도 아직 없을 때 같이 받는다 */
export function applyRaceScore(cur: Rewards, score: number): RaceResult & { next: Rewards } {
  const s = Math.max(0, Math.floor(score));
  const newBest = s > cur.raceBest;
  const newCap = !cur.teslaCap && s >= TESLA_CAP_SCORE;
  const newBikini = !cur.teslaBikini && s >= TESLA_BIKINI_SCORE;
  return {
    next: { raceBest: Math.max(cur.raceBest, s), teslaCap: cur.teslaCap || newCap, teslaBikini: cur.teslaBikini || newBikini },
    newBest,
    newCap,
    newBikini,
  };
}

interface RewardsStore extends Rewards {
  recordRace: (score: number) => RaceResult;
}

const isAny = (v: unknown): v is unknown => v !== undefined;

export const useRewards = create<RewardsStore>()((set, get) => ({
  ...sanitizeRewards(storage.getJSON(STORAGE_KEYS.rewards, isAny)),
  recordRace: (score) => {
    const { raceBest, teslaCap, teslaBikini } = get();
    const r = applyRaceScore({ raceBest, teslaCap, teslaBikini }, score);
    if (r.newBest || r.newCap || r.newBikini) {
      storage.setJSON(STORAGE_KEYS.rewards, r.next);
      set(r.next);
    }
    return { newBest: r.newBest, newCap: r.newCap, newBikini: r.newBikini };
  },
}));
