/**
 * 리듬 행성 곡(순수, 결정적). 음악과 채보를 같은 악보에서 만든다(음악 파일 없음, Web Audio로 연주).
 * 128 BPM, 4/4, 32마디(약 60초): 인트로 4 · A 8 · B 8 · A' 8 · 아웃트로 4.
 *  - 악기: 킥(1·2·3·4박), 스네어(2·4박), 하이햇(8분), 베이스(마디 근음), 리드(5음계 멜로디), 패드(화음)
 *  - 채보: 리드 음높이 → 4줄(낮음 왼쪽), 인트로·아웃트로는 킥, 구간 시작엔 양손(두 줄 동시)
 * 모든 사람이 같은 곡·같은 채보라 점수를 비교할 수 있다(RHYTHM_MAX = 이론상 최고 점수).
 */

export const SONG = {
  bpm: 128,
  bars: 32,
  /** 첫 박 전 준비 시간(초) */
  leadIn: 2.4,
} as const;

export const BEAT = 60 / SONG.bpm;
export const BAR = BEAT * 4;
export const SONG_LEN = SONG.bars * BAR;

/** 화음 진행(4마디 반복): Am – F – C – G, MIDI 근음 */
const ROOTS = [57, 53, 48, 55];
/** A 단조 5음계(라도레미솔), 리드 음역 */
const LEAD = [69, 72, 74, 76, 79, 81, 84];

export type Section = 'intro' | 'A' | 'B' | 'A2' | 'outro';
export function sectionOf(bar: number): Section {
  if (bar < 4) return 'intro';
  if (bar < 12) return 'A';
  if (bar < 20) return 'B';
  if (bar < 28) return 'A2';
  return 'outro';
}

export type Instrument = 'kick' | 'snare' | 'hat' | 'bass' | 'lead' | 'pad';

export interface MusicEvent {
  /** 곡 시작 기준(초) */
  t: number;
  inst: Instrument;
  /** MIDI 음(타악기는 0) */
  note: number;
  /** 길이(초) */
  dur: number;
  vel: number;
}

/** 결정적 난수 */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 리드 멜로디 2마디 프레이즈(16개 8분음 칸, null = 쉼). 프레이즈 종류마다 고정 시드라
 * 같은 구간은 같은 멜로디(따라 부를 수 있게), A'는 A를 살짝 바꿔 쓴다.
 */
function phrase(kind: number, variant: number): (number | null)[] {
  const r = rng(1000 + kind * 17);
  const out: (number | null)[] = [];
  let i = 2 + Math.floor(r() * 3);
  for (let k = 0; k < 16; k++) {
    // 박 머리는 거의 항상, 엇박은 가끔
    const on = k % 2 === 0 ? r() < 0.85 : r() < 0.4;
    if (!on) {
      out.push(null);
      continue;
    }
    i = Math.max(0, Math.min(LEAD.length - 1, i + Math.floor(r() * 5) - 2));
    out.push(LEAD[i]);
  }
  if (variant > 0) {
    // 변주: 마지막 마디를 한 칸씩 위로
    for (let k = 8; k < 16; k++) {
      const n = out[k];
      if (n !== null) out[k] = LEAD[Math.min(LEAD.length - 1, LEAD.indexOf(n) + 1)];
    }
  }
  return out;
}

/** 곡 전체 음악 이벤트(시간순) */
export function songEvents(): MusicEvent[] {
  const ev: MusicEvent[] = [];
  const e8 = BEAT / 2;
  for (let bar = 0; bar < SONG.bars; bar++) {
    const sec = sectionOf(bar);
    const t0 = bar * BAR;
    const root = ROOTS[bar % 4];
    // 패드(화음: 근음 + 3도 + 5도), 인트로부터
    for (const iv of [0, root === 53 || root === 48 ? 4 : 3, 7]) ev.push({ t: t0, inst: 'pad', note: root + 12 + iv, dur: BAR, vel: sec === 'B' ? 0.5 : 0.4 });
    // 킥: 4박(아웃트로 마지막 마디는 첫 박만)
    for (let b = 0; b < 4; b++) {
      if (bar === SONG.bars - 1 && b > 0) break;
      ev.push({ t: t0 + b * BEAT, inst: 'kick', note: 0, dur: 0.3, vel: 1 });
    }
    if (sec === 'intro' && bar < 2) continue;
    // 스네어 2·4박, B 구간은 마디 끝에 필인
    for (const b of [1, 3]) ev.push({ t: t0 + b * BEAT, inst: 'snare', note: 0, dur: 0.2, vel: 0.9 });
    if (sec === 'B' && bar % 2 === 1) ev.push({ t: t0 + 3.5 * BEAT, inst: 'snare', note: 0, dur: 0.15, vel: 0.6 });
    // 하이햇 8분
    for (let k = 0; k < 8; k++) ev.push({ t: t0 + k * e8, inst: 'hat', note: 0, dur: 0.05, vel: k % 2 === 0 ? 0.5 : 0.3 });
    // 베이스: 근음 8분(B 구간은 옥타브 왕복)
    for (let k = 0; k < 8; k++) {
      const n = root - 12 + (sec === 'B' && k % 2 === 1 ? 12 : 0);
      ev.push({ t: t0 + k * e8, inst: 'bass', note: n, dur: e8 * 0.9, vel: k % 2 === 0 ? 0.9 : 0.7 });
    }
    // 리드: A · B · A' 구간
    if (sec === 'A' || sec === 'B' || sec === 'A2') {
      const kind = sec === 'B' ? 2 + ((bar - 12) >> 2) : (bar >> 1) % 2;
      const p = phrase(kind, sec === 'A2' ? 1 : 0);
      const half = bar % 2;
      for (let k = 0; k < 8; k++) {
        const n = p[half * 8 + k];
        if (n !== null) ev.push({ t: t0 + k * e8, inst: 'lead', note: n, dur: e8 * 0.85, vel: 0.8 });
      }
    }
  }
  return ev.sort((a, b) => a.t - b.t);
}

export interface ChartNote {
  /** 곡 시작 기준(초) */
  t: number;
  lane: number;
}

/** 리드 음 → 줄(0..3): 낮은 음이 왼쪽 */
export const laneOf = (midi: number): number => Math.max(0, Math.min(3, Math.floor(((midi - 69) / (84 - 69 + 0.01)) * 4)));

/** 채보(시간순). 같은 줄은 최소 간격 0.18초, 동시에 최대 두 줄 */
export function songChart(events: readonly MusicEvent[] = songEvents()): ChartNote[] {
  // 후보를 모은 뒤 시간순으로 걸러낸다
  const cand: ChartNote[] = [];
  for (const e of events) {
    const bar = Math.floor(e.t / BAR + 1e-6);
    const sec = sectionOf(bar);
    if (e.inst === 'lead') cand.push({ t: e.t, lane: laneOf(e.note) });
    else if (e.inst === 'kick' && (sec === 'intro' || sec === 'outro') && bar >= 2) {
      // 인트로·아웃트로: 킥을 바깥 두 줄 번갈아
      const b = Math.round((e.t - bar * BAR) / BEAT);
      cand.push({ t: e.t, lane: b % 2 === 0 ? 0 : 3 });
    } else if (e.inst === 'snare' && sec === 'B' && Math.abs(((e.t / BEAT) % 4) - 3.5) < 1e-3) cand.push({ t: e.t, lane: 1 });
  }
  // 구간 시작(4·12·20·28마디 첫 박): 양손(1·2번 줄 동시)
  for (const bar of [4, 12, 20, 28]) for (const lane of [1, 2]) cand.push({ t: bar * BAR, lane });
  cand.sort((a, b) => a.t - b.t || a.lane - b.lane);
  const out: ChartNote[] = [];
  const lastAt = [-9, -9, -9, -9];
  for (const c of cand) {
    if (c.t - lastAt[c.lane] < 0.18 - 1e-6) continue;
    let same = 0;
    for (let i = out.length - 1; i >= 0 && Math.abs(out[i].t - c.t) < 1e-6; i--) same++;
    if (same >= 2) continue;
    lastAt[c.lane] = c.t;
    out.push(c);
  }
  return out;
}
