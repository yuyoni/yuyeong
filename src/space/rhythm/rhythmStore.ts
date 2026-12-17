/**
 * 리듬 행성 기록(localStorage `yuyeong.rhythm`)과 1등(전광판) 계산.
 *
 * 서버·DB가 없어서(0원 원칙) 전 세계 순위표는 없다. 대신
 *  - 내 최고 점수와 금메달 사진 포즈는 내 브라우저에 저장하고, Hello(rb·rp)로 주변·우주 사람에게 알린다.
 *  - 지금까지 이 브라우저에서 본 가장 높은 기록(다른 사람 포함)을 "1등"으로 기억해 전광판에 띄운다.
 * 그래서 1등은 "내가 만나 본 사람 중 최고 기록"이다. 받은 점수는 RHYTHM_MAX 이하만 믿는다.
 */
import { create } from 'zustand';
import { STORAGE_KEYS, storage } from '@/src/lib/storage';
import { RHYTHM_MAX } from './judge';

/** 전광판에 띄우는 1등 */
export interface Champion {
  /** 'me' = 나(프로필이 바뀌면 바로 반영), 그 외 = 상대 sessionId */
  who: 'me' | string;
  name: string;
  /** 외형 키(appearance.lookKey / apWithLogo) */
  ap: number;
  color: string;
  score: number;
  /** 금메달 사진 포즈(PHOTO_POSES 인덱스) */
  pose: number;
  at: number;
}

export interface RhythmSave {
  best: number;
  pose: number;
  champ: Champion | null;
}

export const POSE_COUNT = 5;

export const validScore = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= RHYTHM_MAX;
export const validPose = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < POSE_COUNT;

export function sanitizeRhythm(v: unknown): RhythmSave {
  const out: RhythmSave = { best: 0, pose: 0, champ: null };
  if (typeof v !== 'object' || v === null) return out;
  const r = v as Record<string, unknown>;
  if (validScore(r.best)) out.best = r.best;
  if (validPose(r.pose)) out.pose = r.pose;
  const c = r.champ as Record<string, unknown> | null;
  if (
    c &&
    typeof c === 'object' &&
    typeof c.who === 'string' &&
    typeof c.name === 'string' &&
    c.name.length <= 12 &&
    typeof c.ap === 'number' &&
    Number.isFinite(c.ap) &&
    typeof c.color === 'string' &&
    validScore(c.score) &&
    validPose(c.pose) &&
    typeof c.at === 'number'
  )
    out.champ = { who: c.who, name: c.name, ap: c.ap, color: c.color, score: c.score, pose: c.pose, at: c.at };
  return out;
}

/** 새 기록이 지금 1등보다 높으면 바꾼다(같은 점수면 먼저 세운 사람 유지). 순수 */
export function updateChampion(cur: Champion | null, cand: Champion): Champion {
  if (!cur) return cand;
  // 같은 사람이면 최신 정보(이름·외형·포즈)로, 점수는 높은 쪽
  if (cur.who === cand.who) return { ...cand, score: Math.max(cur.score, cand.score), at: cand.score > cur.score ? cand.at : cur.at };
  return cand.score > cur.score ? cand : cur;
}

interface RhythmStore extends RhythmSave {
  /** 게임 결과. newBest = 내 최고 기록 갱신, champion = 이번 기록으로 1등이 됨 */
  record: (score: number, me: Omit<Champion, 'who' | 'score' | 'pose' | 'at'>) => { newBest: boolean; champion: boolean };
  /** 금메달 사진 포즈 저장(1등이면 전광판에도) */
  setPose: (pose: number) => void;
  /** 다른 사람 기록을 봤다(Hello) */
  seen: (c: Champion) => void;
}

function save(s: RhythmSave): void {
  storage.setJSON(STORAGE_KEYS.rhythm, { best: s.best, pose: s.pose, champ: s.champ });
}

const isAny = (v: unknown): v is unknown => v !== undefined;

export const useRhythm = create<RhythmStore>()((set, get) => ({
  ...sanitizeRhythm(storage.getJSON(STORAGE_KEYS.rhythm, isAny)),
  record: (score, me) => {
    const s = Math.max(0, Math.min(RHYTHM_MAX, Math.floor(score)));
    const cur = get();
    const newBest = s > cur.best;
    const best = Math.max(cur.best, s);
    const was = cur.champ;
    const champ = updateChampion(was, { who: 'me', ...me, score: best, pose: cur.pose, at: Date.now() });
    const champion = champ.who === 'me' && (!was || was.who !== 'me') && best > 0;
    const next = { best, pose: cur.pose, champ };
    save(next);
    set(next);
    return { newBest, champion };
  },
  setPose: (pose) => {
    if (!validPose(pose)) return;
    const cur = get();
    const champ = cur.champ && cur.champ.who === 'me' ? { ...cur.champ, pose } : cur.champ;
    const next = { best: cur.best, pose, champ };
    save(next);
    set(next);
  },
  seen: (c) => {
    if (!validScore(c.score) || c.score === 0) return;
    const cur = get();
    const champ = updateChampion(cur.champ, c);
    if (champ === cur.champ) return;
    const next = { best: cur.best, pose: cur.pose, champ };
    save(next);
    set(next);
  },
}));

/** 내가 지금 1등인가 */
export const iAmChampion = (s: RhythmSave): boolean => s.champ?.who === 'me' && s.best > 0;
