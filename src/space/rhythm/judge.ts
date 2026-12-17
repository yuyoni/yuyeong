/**
 * 리듬 게임 판정·점수(순수, 테스트 대상).
 *  - 판정 창: PERFECT ±50ms, GREAT ±95ms, GOOD ±140ms, 그보다 늦으면 MISS
 *  - 점수: 판정 점수 × (1 + 콤보 보너스: 콤보 10마다 +10%, 최대 +50%)
 *  - RHYTHM_MAX[난이도]: 전부 PERFECT·풀콤보일 때 점수(네트워크로 받은 기록 검증에 쓴다)
 */
import { DIFFS, songChart, type ChartNote, type DiffIndex } from './song';

export const WINDOW = { perfect: 0.05, great: 0.095, good: 0.14 } as const;
export const POINTS = { perfect: 300, great: 200, good: 100, miss: 0 } as const;
export type Judgement = keyof typeof POINTS;

export const comboMul = (combo: number): number => 1 + Math.min(5, Math.floor(combo / 10)) * 0.1;

export function judgeOffset(dt: number): Judgement | null {
  const a = Math.abs(dt);
  if (a <= WINDOW.perfect) return 'perfect';
  if (a <= WINDOW.great) return 'great';
  if (a <= WINDOW.good) return 'good';
  return null;
}

export interface RhythmNote extends ChartNote {
  /** 판정 결과(아직이면 null) */
  j: Judgement | null;
}

export interface RhythmState {
  notes: RhythmNote[];
  score: number;
  combo: number;
  maxCombo: number;
  counts: Record<Judgement, number>;
  /** 다음에 판정할 가능성이 있는 첫 음표 번호(앞쪽은 다 끝남) */
  head: number;
  /** 이번 step에서 생긴 판정(화면 표시용) */
  events: { lane: number; j: Judgement; dt: number }[];
}

export function createRhythm(chart: readonly ChartNote[] = songChart(0)): RhythmState {
  return {
    notes: chart.map((n) => ({ ...n, j: null })),
    score: 0,
    combo: 0,
    maxCombo: 0,
    counts: { perfect: 0, great: 0, good: 0, miss: 0 },
    head: 0,
    events: [],
  };
}

function apply(s: RhythmState, n: RhythmNote, j: Judgement, dt: number): void {
  n.j = j;
  s.counts[j]++;
  if (j === 'miss') s.combo = 0;
  else {
    s.combo++;
    s.maxCombo = Math.max(s.maxCombo, s.combo);
    s.score += Math.round(POINTS[j] * comboMul(s.combo));
  }
  s.events.push({ lane: n.lane, j, dt });
}

/** 줄을 눌렀다: 그 줄에서 판정 창 안의 가장 가까운 음표. 없으면 아무 일 없음(헛누름 감점 없음) */
export function hit(s: RhythmState, lane: number, t: number): Judgement | null {
  let best: RhythmNote | null = null;
  let bestDt = Infinity;
  for (let i = s.head; i < s.notes.length; i++) {
    const n = s.notes[i];
    if (n.t - t > WINDOW.good) break;
    if (n.j || n.lane !== lane) continue;
    const dt = t - n.t;
    if (Math.abs(dt) < Math.abs(bestDt)) {
      best = n;
      bestDt = dt;
    }
  }
  if (!best) return null;
  const j = judgeOffset(bestDt);
  if (!j) return null;
  apply(s, best, j, bestDt);
  return j;
}

/** 시간이 흘렀다: 판정 창을 지나간 음표는 MISS. 이벤트 목록은 여기서 비운다 */
export function advance(s: RhythmState, t: number): void {
  s.events.length = 0;
  for (let i = s.head; i < s.notes.length; i++) {
    const n = s.notes[i];
    if (n.t + WINDOW.good >= t) break;
    if (!n.j) apply(s, n, 'miss', t - n.t);
  }
  while (s.head < s.notes.length && s.notes[s.head].j) s.head++;
}

export const finished = (s: RhythmState): boolean => s.head >= s.notes.length;

/** 정확도(0..1): 판정 점수 합 / 전부 PERFECT */
export function accuracy(s: RhythmState): number {
  const done = s.counts.perfect + s.counts.great + s.counts.good + s.counts.miss;
  if (done === 0) return 0;
  return (s.counts.perfect * 300 + s.counts.great * 200 + s.counts.good * 100) / (done * 300);
}

export function rank(acc: number, missCount: number): 'S' | 'A' | 'B' | 'C' | 'D' {
  if (acc >= 0.95 && missCount === 0) return 'S';
  if (acc >= 0.9) return 'A';
  if (acc >= 0.8) return 'B';
  if (acc >= 0.65) return 'C';
  return 'D';
}

/** 이론상 최고 점수(전부 PERFECT, 콤보 끊김 없음) */
export function maxScore(noteCount: number): number {
  let s = 0;
  for (let c = 1; c <= noteCount; c++) s += Math.round(POINTS.perfect * comboMul(c));
  return s;
}

/** 난이도별 노트 수·이론상 최고 점수 */
export const RHYTHM_NOTES: readonly number[] = DIFFS.map((_, i) => songChart(i as DiffIndex).length);
export const RHYTHM_MAX: readonly number[] = RHYTHM_NOTES.map(maxScore);
/** 세 버전 최고점 합의 상한(종합 1등 검증) */
export const RHYTHM_TOTAL_MAX = RHYTHM_MAX.reduce((a, b) => a + b, 0);
