/**
 * 리듬 행성 기록(localStorage `yuyeong.rhythm`)과 1등 계산.
 *  - 버전(보통·어려움·매우 어려움)마다 내 최고 점수와 1등 → 전광판에 버전별로
 *  - 종합 1등 = 세 버전 최고 점수 합이 가장 큰 사람 → 리듬 행성 얼굴(사진)과 큰 전광판
 *
 * 서버·DB가 없어서(0원 원칙) 전 세계 순위표는 없다. 내 최고 점수들과 사진 포즈는 Hello(rb·rb2·rb3·rp)로
 * 같은 세계 사람에게 알리고, 이 브라우저가 만나 본 가장 높은 기록을 1등으로 기억한다.
 *
 * 최고 점수는 절대 내려가지 않는다: 기록할 때마다 저장소의 최신 값과 합치고(max), 다른 탭이 저장하면 따라온다.
 * (예전엔 탭 두 개를 열어 두면 늦게 연 탭의 옛 값이 저장소를 덮어써서 10만 점 뒤 9만 점이 남았다)
 */
import { create } from 'zustand';
import { STORAGE_KEYS, storage } from '@/src/lib/storage';
import { RHYTHM_MAX, RHYTHM_TOTAL_MAX } from './judge';
import { DIFF_COUNT, type DiffIndex } from './song';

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
  /** 버전별 내 최고 점수 */
  best: number[];
  pose: number;
  /** 버전별 1등 */
  champ: (Champion | null)[];
  /** 종합 1등(세 버전 최고 점수 합) */
  total: Champion | null;
}

export const POSE_COUNT = 5;

export const validScore = (v: unknown, diff: DiffIndex = 0): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= RHYTHM_MAX[diff];
export const validTotal = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= RHYTHM_TOTAL_MAX;
export const validPose = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < POSE_COUNT;

const sum = (a: readonly number[]) => a.reduce((x, y) => x + y, 0);
export const emptySave = (): RhythmSave => ({ best: Array(DIFF_COUNT).fill(0), pose: 0, champ: Array(DIFF_COUNT).fill(null), total: null });

function sanitizeChamp(c: unknown, ok: (s: unknown) => boolean): Champion | null {
  if (!c || typeof c !== 'object') return null;
  const r = c as Record<string, unknown>;
  if (
    typeof r.who === 'string' &&
    typeof r.name === 'string' &&
    r.name.length <= 12 &&
    typeof r.ap === 'number' &&
    Number.isFinite(r.ap) &&
    typeof r.color === 'string' &&
    ok(r.score) &&
    validPose(r.pose) &&
    typeof r.at === 'number'
  )
    return { who: r.who, name: r.name, ap: r.ap, color: r.color, score: r.score as number, pose: r.pose, at: r.at };
  return null;
}

/** 저장값 검증. 예전 형식({ best: 숫자, champ: 1등 하나 })은 보통 버전 기록으로 옮긴다 */
export function sanitizeRhythm(v: unknown): RhythmSave {
  const out = emptySave();
  if (typeof v !== 'object' || v === null) return out;
  const r = v as Record<string, unknown>;
  if (validPose(r.pose)) out.pose = r.pose;
  if (Array.isArray(r.best)) {
    for (let i = 0; i < DIFF_COUNT; i++) if (validScore(r.best[i], i as DiffIndex)) out.best[i] = r.best[i];
  } else if (validScore(r.best, 0)) out.best[0] = r.best;
  if (Array.isArray(r.champ)) {
    for (let i = 0; i < DIFF_COUNT; i++) out.champ[i] = sanitizeChamp(r.champ[i], (s) => validScore(s, i as DiffIndex));
  } else out.champ[0] = sanitizeChamp(r.champ, (s) => validScore(s, 0));
  out.total = sanitizeChamp(r.total, validTotal);
  // 종합 1등이 없던 예전 값: 내 합계로 시작
  if (!out.total && sum(out.best) > 0 && out.champ.some((c) => c?.who === 'me')) {
    const me = out.champ.find((c) => c?.who === 'me') as Champion;
    out.total = { ...me, score: sum(out.best) };
  }
  return out;
}

/** 새 기록이 지금 1등보다 높으면 바꾼다(같은 점수면 먼저 세운 사람 유지). 순수 */
export function updateChampion(cur: Champion | null, cand: Champion): Champion {
  if (!cur) return cand;
  // 같은 사람이면 최신 정보(이름·외형·포즈)로, 점수는 높은 쪽
  if (cur.who === cand.who) return { ...cand, score: Math.max(cur.score, cand.score), at: cand.score > cur.score ? cand.at : cur.at };
  return cand.score > cur.score ? cand : cur;
}

const pick = (a: Champion | null, b: Champion | null): Champion | null => (a && b ? updateChampion(a, b) : (a ?? b));

/** 두 기록 합치기(순수): 최고 점수는 큰 쪽, 1등은 높은 쪽. 포즈는 a(지금 탭) 유지 */
export function mergeSave(a: RhythmSave, b: RhythmSave): RhythmSave {
  return {
    best: a.best.map((x, i) => Math.max(x, b.best[i] ?? 0)),
    pose: a.pose,
    champ: a.champ.map((c, i) => pick(c, b.champ[i] ?? null)),
    total: pick(a.total, b.total),
  };
}

export interface RecordResult {
  newBest: boolean;
  /** 이번 기록으로 이 버전 1등이 됨 */
  champion: boolean;
  /** 이번 기록으로 종합 1등이 됨 */
  totalChampion: boolean;
}

/** 내 게임 결과 반영(순수) */
export function applyRecord(cur: RhythmSave, diff: DiffIndex, score: number, me: Omit<Champion, 'who' | 'score' | 'pose' | 'at'>, at: number): { next: RhythmSave; r: RecordResult } {
  const s = Math.max(0, Math.min(RHYTHM_MAX[diff], Math.floor(score)));
  const best = cur.best.slice();
  const newBest = s > best[diff];
  best[diff] = Math.max(best[diff], s);
  const champ = cur.champ.slice();
  const was = champ[diff];
  if (best[diff] > 0) champ[diff] = updateChampion(was, { who: 'me', ...me, score: best[diff], pose: cur.pose, at });
  const wasTotal = cur.total;
  const total = sum(best) > 0 ? updateChampion(wasTotal, { who: 'me', ...me, score: sum(best), pose: cur.pose, at }) : wasTotal;
  return {
    next: { best, pose: cur.pose, champ, total },
    r: {
      newBest,
      champion: champ[diff]?.who === 'me' && was?.who !== 'me',
      totalChampion: total?.who === 'me' && wasTotal?.who !== 'me',
    },
  };
}

/** 다른 사람 기록을 봤다(순수): 버전별·합계 1등 갱신 */
export function applySeen(cur: RhythmSave, p: Omit<Champion, 'score'> & { scores: readonly number[] }): RhythmSave {
  const champ = cur.champ.slice();
  let changed = false;
  for (let i = 0; i < DIFF_COUNT; i++) {
    const sc = p.scores[i] ?? 0;
    if (!validScore(sc, i as DiffIndex) || sc === 0) continue;
    const c = updateChampion(champ[i], { ...p, score: sc });
    if (c !== champ[i]) {
      champ[i] = c;
      changed = true;
    }
  }
  const t = sum(p.scores.map((x, i) => (validScore(x, i as DiffIndex) ? x : 0)));
  let total = cur.total;
  if (t > 0) {
    const c = updateChampion(total, { ...p, score: t });
    if (c !== total) {
      total = c;
      changed = true;
    }
  }
  return changed ? { ...cur, champ, total } : cur;
}

interface RhythmStore extends RhythmSave {
  record: (diff: DiffIndex, score: number, me: Omit<Champion, 'who' | 'score' | 'pose' | 'at'>) => RecordResult;
  /** 금메달 사진 포즈 저장(내가 1등인 전광판에 모두 반영) */
  setPose: (pose: number) => void;
  /** 다른 사람 기록을 봤다(Hello) */
  seen: (p: Omit<Champion, 'score'> & { scores: readonly number[] }) => void;
}

const isAny = (v: unknown): v is unknown => v !== undefined;
const load = (): RhythmSave => sanitizeRhythm(storage.getJSON(STORAGE_KEYS.rhythm, isAny));
const plain = (s: RhythmSave): RhythmSave => ({ best: s.best, pose: s.pose, champ: s.champ, total: s.total });

/** 저장소 최신 값과 합친 뒤 저장(다른 탭이 더 높은 기록을 저장했어도 지우지 않는다) */
function commit(next: RhythmSave): RhythmSave {
  const merged = mergeSave(next, load());
  storage.setJSON(STORAGE_KEYS.rhythm, merged);
  return merged;
}

export const useRhythm = create<RhythmStore>()((set, get) => ({
  ...load(),
  record: (diff, score, me) => {
    const base = mergeSave(plain(get()), load());
    const { next, r } = applyRecord(base, diff, score, me, Date.now());
    set(commit(next));
    return r;
  },
  setPose: (pose) => {
    if (!validPose(pose)) return;
    const cur = mergeSave(plain(get()), load());
    const mine = (c: Champion | null) => (c && c.who === 'me' ? { ...c, pose } : c);
    set(commit({ best: cur.best, pose, champ: cur.champ.map(mine), total: mine(cur.total) }));
  },
  seen: (p) => {
    const cur = plain(get());
    const next = applySeen(cur, p);
    if (next === cur) return;
    set(commit(next));
  },
}));

// 다른 탭이 저장하면 이 탭도 따라온다(높은 기록 쪽으로)
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEYS.rhythm) return;
    const s = useRhythm.getState();
    useRhythm.setState(mergeSave(plain(s), load()));
  });
}

/** 내가 종합 1등이거나 어느 버전이든 1등인가(금메달 사진을 찍을 수 있다) */
export const iAmChampion = (s: RhythmSave): boolean => s.total?.who === 'me' || s.champ.some((c) => c?.who === 'me');
/** 내가 종합 1등인가(행성 얼굴·금메달) */
export const iAmTotalChampion = (s: RhythmSave): boolean => s.total?.who === 'me';
export const totalBest = (s: RhythmSave): number => sum(s.best);
