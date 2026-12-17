/**
 * 리듬 행성 곡(순수, 결정적). 음악과 채보를 같은 악보에서 만든다(음악 파일 없음, Web Audio로 연주).
 * 같은 곡을 난이도마다 빠르기(BPM)·노트 밀도를 달리해 세 버전으로:
 *  - 보통(128 BPM): 리드 멜로디 + 인트로·아웃트로 킥 + 구간 시작 양손
 *  - 어려움(140 BPM): + 모든 킥(바깥 줄)·스네어(가운데 줄)·B 구간 베이스 엇박
 *  - 매우 어려움(160 BPM): + 하이햇 8분 연타(줄을 굴린다) + 2마디마다 16분 계단
 * 32마디: 인트로 4 · A 8 · B 8 · A' 8 · 아웃트로 4. 같은 버전은 모두 같은 채보라 점수를 비교할 수 있다.
 */

export interface Difficulty {
  id: 'normal' | 'hard' | 'extreme';
  name: string;
  emoji: string;
  bpm: number;
  /** 노트가 판정선까지 내려오는 시간(초) */
  fall: number;
  /** 같은 줄 최소 간격(초) */
  minGap: number;
  color: string;
}

export const DIFFS: readonly Difficulty[] = [
  { id: 'normal', name: '보통', emoji: '🎵', bpm: 128, fall: 1.35, minGap: 0.18, color: '#5fd4d6' },
  { id: 'hard', name: '어려움', emoji: '🔥', bpm: 140, fall: 1.1, minGap: 0.12, color: '#ff9b3d' },
  { id: 'extreme', name: '매우 어려움', emoji: '💀', bpm: 160, fall: 0.85, minGap: 0.09, color: '#ff3b6b' },
];
export type DiffIndex = 0 | 1 | 2;
export const DIFF_COUNT = DIFFS.length;

export const SONG = {
  bars: 32,
  /** 첫 박 전 준비 시간(초) */
  leadIn: 2.4,
} as const;

export const beatOf = (bpm: number): number => 60 / bpm;
export const barOf = (bpm: number): number => beatOf(bpm) * 4;
export const songLength = (bpm: number): number => SONG.bars * barOf(bpm);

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
  /** 마디 번호, 마디 안 8분음 칸(0..7) */
  bar: number;
  step: number;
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
    const on = k % 2 === 0 ? r() < 0.85 : r() < 0.4;
    if (!on) {
      out.push(null);
      continue;
    }
    i = Math.max(0, Math.min(LEAD.length - 1, i + Math.floor(r() * 5) - 2));
    out.push(LEAD[i]);
  }
  if (variant > 0) {
    for (let k = 8; k < 16; k++) {
      const n = out[k];
      if (n !== null) out[k] = LEAD[Math.min(LEAD.length - 1, LEAD.indexOf(n) + 1)];
    }
  }
  return out;
}

/** 곡 전체 음악 이벤트(시간순). bpm만 다르고 악보는 같다 */
export function songEvents(bpm: number = DIFFS[0].bpm): MusicEvent[] {
  const ev: MusicEvent[] = [];
  const BEAT = beatOf(bpm);
  const BAR = barOf(bpm);
  const e8 = BEAT / 2;
  for (let bar = 0; bar < SONG.bars; bar++) {
    const sec = sectionOf(bar);
    const t0 = bar * BAR;
    const root = ROOTS[bar % 4];
    for (const iv of [0, root === 53 || root === 48 ? 4 : 3, 7]) ev.push({ t: t0, inst: 'pad', note: root + 12 + iv, dur: BAR, vel: sec === 'B' ? 0.5 : 0.4, bar, step: 0 });
    for (let b = 0; b < 4; b++) {
      if (bar === SONG.bars - 1 && b > 0) break;
      ev.push({ t: t0 + b * BEAT, inst: 'kick', note: 0, dur: 0.3, vel: 1, bar, step: b * 2 });
    }
    if (sec === 'intro' && bar < 2) continue;
    for (const b of [1, 3]) ev.push({ t: t0 + b * BEAT, inst: 'snare', note: 0, dur: 0.2, vel: 0.9, bar, step: b * 2 });
    if (sec === 'B' && bar % 2 === 1) ev.push({ t: t0 + 3.5 * BEAT, inst: 'snare', note: 0, dur: 0.15, vel: 0.6, bar, step: 7 });
    for (let k = 0; k < 8; k++) ev.push({ t: t0 + k * e8, inst: 'hat', note: 0, dur: 0.05, vel: k % 2 === 0 ? 0.5 : 0.3, bar, step: k });
    for (let k = 0; k < 8; k++) {
      const n = root - 12 + (sec === 'B' && k % 2 === 1 ? 12 : 0);
      ev.push({ t: t0 + k * e8, inst: 'bass', note: n, dur: e8 * 0.9, vel: k % 2 === 0 ? 0.9 : 0.7, bar, step: k });
    }
    if (sec === 'A' || sec === 'B' || sec === 'A2') {
      const kind = sec === 'B' ? 2 + ((bar - 12) >> 2) : (bar >> 1) % 2;
      const p = phrase(kind, sec === 'A2' ? 1 : 0);
      const half = bar % 2;
      for (let k = 0; k < 8; k++) {
        const n = p[half * 8 + k];
        if (n !== null) ev.push({ t: t0 + k * e8, inst: 'lead', note: n, dur: e8 * 0.85, vel: 0.8, bar, step: k });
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

/** 하이햇 굴리기 줄 순서(매우 어려움) */
const ROLL = [0, 1, 2, 3, 2, 1, 0, 1];

/** 채보(시간순). 같은 줄은 난이도별 최소 간격, 동시에 최대 두 줄 */
export function songChart(diff: DiffIndex = 0): ChartNote[] {
  const d = DIFFS[diff];
  const BEAT = beatOf(d.bpm);
  const BAR = barOf(d.bpm);
  const e8 = BEAT / 2;
  const cand: ChartNote[] = [];
  for (const e of songEvents(d.bpm)) {
    const sec = sectionOf(e.bar);
    const playing = sec !== 'intro' || e.bar >= 2;
    if (e.inst === 'lead') cand.push({ t: e.t, lane: laneOf(e.note) });
    else if (e.inst === 'kick' && playing) {
      // 보통: 인트로·아웃트로만, 어려움 이상: 모든 킥(바깥 두 줄 번갈아)
      if (diff >= 1 || sec === 'intro' || sec === 'outro') cand.push({ t: e.t, lane: (e.step / 2) % 2 === 0 ? 0 : 3 });
    } else if (e.inst === 'snare') {
      if (diff === 0) {
        if (sec === 'B' && e.step === 7) cand.push({ t: e.t, lane: 1 });
      } else cand.push({ t: e.t, lane: e.step === 7 ? 2 : (e.bar + e.step) % 4 < 2 ? 1 : 2 });
    } else if (e.inst === 'bass' && diff >= 1 && sec === 'B' && e.step % 2 === 1) {
      cand.push({ t: e.t, lane: e.bar % 2 === 0 ? 1 : 2 });
    } else if (e.inst === 'hat' && diff === 2 && playing && sec !== 'outro') {
      cand.push({ t: e.t, lane: ROLL[(e.step + e.bar) % ROLL.length] });
    }
  }
  // 매우 어려움: 2마디마다 마지막 박에 16분 계단(오른쪽 → 왼쪽)
  if (diff === 2) {
    for (let bar = 5; bar < 28; bar += 2) {
      const t0 = bar * BAR + 3 * BEAT;
      for (let k = 0; k < 4; k++) cand.push({ t: t0 + k * (e8 / 2), lane: 3 - k });
    }
  }
  // 구간 시작(4·12·20·28마디 첫 박): 양손(1·2번 줄 동시)
  for (const bar of [4, 12, 20, 28]) for (const lane of [1, 2]) cand.push({ t: bar * BAR, lane });
  cand.sort((a, b) => a.t - b.t || a.lane - b.lane);
  const out: ChartNote[] = [];
  const lastAt = [-9, -9, -9, -9];
  for (const c of cand) {
    if (c.t - lastAt[c.lane] < d.minGap - 1e-6) continue;
    let same = 0;
    for (let i = out.length - 1; i >= 0 && Math.abs(out[i].t - c.t) < 1e-6; i--) same++;
    if (same >= 2) continue;
    // 같은 시각 같은 줄 중복 제거
    if (out.some((o) => Math.abs(o.t - c.t) < 1e-6 && o.lane === c.lane)) continue;
    lastAt[c.lane] = c.t;
    out.push(c);
  }
  return out;
}
