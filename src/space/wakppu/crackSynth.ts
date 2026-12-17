/**
 * 왁뿌 껍질 소리를 샘플 단위로 직접 그린다(순수, 테스트 대상). 결과는 −1..1 Float32Array.
 * 노이즈를 좁은 필터에 통과시키면 딸깍이 뭉개져 물소리(찰박)처럼 들려서, 파형을 직접 만든다.
 *  - snap  "빠삭!": 1~3ms 날카로운 "빠"(미분 노이즈 + 3~5kHz 짧은 공명) + 8ms 뒤 마른 "삭"(고역 쉬익, 25ms)
 *  - crackle "빠자작": 0.15~0.5초 동안 아주 짧은(0.3~1.5ms) 딸깍 수십 개 + 굵은 금 2~4개, 앞쪽이 촘촘
 *  - crunch "뽀드득"(눈 밟는 소리): 1~4ms 알갱이 수백 개(1.5~5kHz 공명)를 2~3덩어리(뽀-드-득)로 밀도 있게
 *  - shell "바사삭"(마른 달걀껍질 부수기): 첫 "크릭"(5~8kHz 날카로운 딱 2~3번) → 얇은 조각이 3~10kHz로
 *    잘게 부서지는 소리가 빠르게 쏟아지다 줄고 → 떨어진 조각 몇 개가 톡톡
 *  - tinkle "딸랑": 반짝이·오로라 계열에 섞는 유리 같은 맑은 핑 몇 개(5~11kHz, 공명 높게)
 *  - tok "톡": 두꺼운 껍질(초코·수박)의 짧고 마른 울림(150~320Hz 사인, 40ms 안에 끝, 물기 없음)
 * 물기(저역 출렁임) 없이 마른 소리만 낸다. 왁뿌 종류마다 SoundProfile로 섞는 비율·높낮이가 다르다.
 */

/** 왁뿌 종류별 소리 성격. vol 값은 기본 구성에 곱하는 배율(1 = 기본) */
export interface SoundProfile {
  /** 재생 속도 배율(높을수록 높고 가볍게, 낮을수록 두껍고 낮게) */
  pitch: number;
  shell: number;
  snap: number;
  crackle: number;
  crunch: number;
  /** 0이면 없음 */
  tinkle: number;
  tok: number;
}

export const DEFAULT_PROFILE: SoundProfile = { pitch: 1, shell: 1, snap: 1, crackle: 1, crunch: 1, tinkle: 0, tok: 0 };

export type CrackVoice = 'snap' | 'crackle' | 'crunch' | 'shell' | 'tinkle' | 'tok';

/** 첫 미분(고역 강조): 연속 노이즈 차이 */
function hiNoise(rng: () => number, prev: { v: number }): number {
  const n = rng() * 2 - 1;
  const d = n - prev.v;
  prev.v = n;
  return d * 0.5;
}

/** 마지막에 최댓값을 peak로 맞춘다 */
function normalize(out: Float32Array, peak: number): Float32Array {
  let m = 0;
  for (let i = 0; i < out.length; i++) m = Math.max(m, Math.abs(out[i]));
  if (m > 0) {
    const k = peak / m;
    for (let i = 0; i < out.length; i++) out[i] *= k;
  }
  return out;
}

/** 공명 알갱이 하나를 out[start..]에 더한다(2극 공진기 + 노이즈 자극, 지수 감쇠) */
function grain(out: Float32Array, sr: number, start: number, lenSec: number, freq: number, bw: number, amp: number, rng: () => number): void {
  const len = Math.max(4, Math.floor(lenSec * sr));
  const r = Math.exp((-Math.PI * bw) / sr);
  const a1 = 2 * r * Math.cos((2 * Math.PI * freq) / sr);
  const a2 = -r * r;
  let y1 = 0;
  let y2 = 0;
  const tau = len / 3;
  // 공진기 이득 보정(대역폭이 좁을수록 커지므로)
  const g = (1 - r) * 2;
  // 자극도 미분 노이즈(저역이 없어 마른 소리)
  const prev = { v: 0 };
  for (let i = 0; i < len && start + i < out.length; i++) {
    const x = hiNoise(rng, prev) * 2 * Math.exp(-i / tau);
    const y = g * x + a1 * y1 + a2 * y2;
    y2 = y1;
    y1 = y;
    out[start + i] += y * amp;
  }
}

/** 아주 짧은 딸깍(마른 소리): 미분 노이즈를 0.3~1.5ms 동안 지수 감쇠 */
function tick(out: Float32Array, sr: number, start: number, lenSec: number, amp: number, rng: () => number): void {
  const len = Math.max(3, Math.floor(lenSec * sr));
  const prev = { v: 0 };
  const tau = len / 2.5;
  for (let i = 0; i < len && start + i < out.length; i++) out[start + i] += hiNoise(rng, prev) * Math.exp(-i / tau) * amp;
}

/** 빠삭! */
function snap(sr: number, k: number, rng: () => number): Float32Array {
  const out = new Float32Array(Math.floor(sr * (0.07 + 0.04 * k)));
  const prev = { v: 0 };
  // 빠: 처음 2~3ms 강한 미분 노이즈 + 짧은 공명 "딱"
  const f = 3800 + rng() * 2200;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const e = Math.exp(-t / 0.0018);
    out[i] += hiNoise(rng, prev) * e * 1.4;
    out[i] += Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.003) * 0.4;
  }
  // 바로 뒤 잔금 3~6개(0~10ms): "빠" 를 거칠게
  const n = 3 + Math.floor(rng() * 4);
  for (let j = 0; j < n; j++) tick(out, sr, Math.floor(sr * rng() * 0.01), 0.0004 + rng() * 0.0008, 0.5 + rng() * 0.5, rng);
  // 삭: 8~14ms 뒤 마른 쉬익(두 번 미분 = 더 고역), 2ms 어택 · 20~30ms 감쇠
  const s0 = 0.008 + rng() * 0.006;
  const sDec = 0.018 + 0.012 * k;
  const p2 = { v: 0 };
  let last = 0;
  for (let i = Math.floor(s0 * sr); i < out.length; i++) {
    const t = i / sr - s0;
    const env = Math.min(1, t / 0.002) * Math.exp(-t / sDec);
    const h = hiNoise(rng, p2);
    const hh = h - last;
    last = h;
    out[i] += hh * env * 0.55;
  }
  return normalize(out, 1);
}

/** 빠자작 */
function crackle(sr: number, k: number, rng: () => number): Float32Array {
  const span = 0.15 + 0.35 * k;
  const out = new Float32Array(Math.floor(sr * (span + 0.03)));
  // 작은 딸깍: 포아송, 앞쪽이 촘촘(밀도가 지수로 줄어든다)
  const rate0 = 260 + 340 * k;
  let t = 0;
  while (t < span) {
    const dens = rate0 * Math.exp(-t / (span * 0.45)) + 25;
    t += -Math.log(1 - rng() * 0.999) / dens;
    if (t >= span) break;
    // 세기는 꼬리가 긴 분포(가끔 큰 딸깍)
    const a = Math.pow(rng(), 2.2) * (1 - (t / span) * 0.5);
    tick(out, sr, Math.floor(t * sr), 0.0003 + rng() * 0.0012, a, rng);
  }
  // 굵은 금 2~4개: 공명 있는 큰 딱(1.5~3.5kHz)
  const big = 2 + Math.floor(rng() * (2 + 2 * k));
  for (let j = 0; j < big; j++) {
    const at = Math.floor(sr * span * Math.pow(rng(), 1.6) * 0.8);
    tick(out, sr, at, 0.0015, 1.3, rng);
    grain(out, sr, at, 0.007 + rng() * 0.006, 1500 + rng() * 2000, 500, 1.2, rng);
  }
  return normalize(out, 1);
}

/** 뽀드득(눈 밟는 소리) */
function crunch(sr: number, k: number, rng: () => number): Float32Array {
  const dur = 0.13 + 0.12 * k;
  const out = new Float32Array(Math.floor(sr * (dur + 0.02)));
  // 2~3덩어리(뽀-드-득): 덩어리마다 짧게 커졌다 줄어드는 밀도
  const parts = 2 + (rng() < 0.6 ? 1 : 0);
  const starts: number[] = [];
  for (let p = 0; p < parts; p++) starts.push((p / parts) * dur + rng() * 0.012);
  const plen = dur / parts;
  for (let p = 0; p < parts; p++) {
    const s0 = starts[p];
    const peakRate = (900 + 900 * k) * (p === 0 ? 1.1 : 0.85);
    const loud = p === 0 ? 1 : 0.75 + rng() * 0.2;
    let t = 0;
    while (t < plen) {
      // 밀도 봉우리: 앞 25%에서 최대
      const x = t / plen;
      const env = x < 0.25 ? x / 0.25 : Math.exp(-(x - 0.25) * 3.2);
      const dens = peakRate * env + 40;
      t += -Math.log(1 - rng() * 0.999) / dens;
      if (t >= plen) break;
      const at = Math.floor((s0 + t) * sr);
      const a = (0.25 + Math.pow(rng(), 1.5) * 0.75) * loud * (0.4 + env * 0.6);
      // 얼음 알갱이: 대부분 1.2~5kHz 공명, 가끔 마른 딸깍
      if (rng() < 0.75) grain(out, sr, at, 0.001 + rng() * 0.003, 1500 + rng() * 3800, 700 + rng() * 900, a, rng);
      else tick(out, sr, at, 0.0004 + rng() * 0.0008, a * 0.8, rng);
    }
  }
  return normalize(out, 1);
}

/** 바사삭(마른 달걀껍질) */
function shell(sr: number, k: number, rng: () => number): Float32Array {
  const span = 0.11 + 0.2 * k;
  const tail = 0.12 + 0.12 * k;
  const out = new Float32Array(Math.floor(sr * (span + tail + 0.02)));
  // 크릭: 4ms 안에 아주 높은 딱 2~3번
  const n0 = 2 + (rng() < 0.5 ? 1 : 0);
  for (let j = 0; j < n0; j++) {
    const at = Math.floor(sr * rng() * 0.004);
    tick(out, sr, at, 0.0004, 1.1, rng);
    grain(out, sr, at, 0.0015, 5000 + rng() * 3000, 350, 1.4, rng);
  }
  // 부서짐: 얇은 조각 핑(높은 공명, 짧게). 밀도는 빠르게 올라갔다가 지수로 줄어든다
  const rate0 = 1300 + 1200 * k;
  let t = 0.002;
  while (t < span) {
    const x = t / span;
    const dens = rate0 * Math.min(1, x / 0.08) * Math.exp(-x * 2.6) + 60;
    t += -Math.log(1 - rng() * 0.999) / dens;
    if (t >= span) break;
    const at = Math.floor(t * sr);
    const a = Math.pow(rng(), 2.4) * (1 - x * 0.55);
    if (rng() < 0.8) grain(out, sr, at, 0.0006 + rng() * 0.0016, 3000 + rng() * 7000, 300 + rng() * 700, a * 1.2, rng);
    else tick(out, sr, at, 0.0003 + rng() * 0.0005, a, rng);
  }
  // 떨어진 조각: 드문드문 톡
  const late = 2 + Math.floor(rng() * (3 + 3 * k));
  for (let j = 0; j < late; j++) {
    const at = Math.floor(sr * (span + rng() * tail));
    grain(out, sr, at, 0.001, 4000 + rng() * 5000, 400, 0.15 + rng() * 0.25, rng);
  }
  return normalize(out, 1);
}

/** 딸랑(유리 같은 맑은 핑 3~6개) */
function tinkle(sr: number, k: number, rng: () => number): Float32Array {
  const out = new Float32Array(Math.floor(sr * (0.18 + 0.12 * k)));
  const n = 3 + Math.floor(rng() * (2 + 2 * k));
  for (let j = 0; j < n; j++) {
    const at = Math.floor(sr * (j === 0 ? 0 : rng() * (0.06 + 0.08 * k)));
    grain(out, sr, at, 0.02 + rng() * 0.03, 5000 + rng() * 6000, 60 + rng() * 60, 0.6 + rng() * 0.4, rng);
  }
  return normalize(out, 1);
}

/** 톡(짧고 마른 울림): 낮은 사인이 아주 빨리 꺼지고, 첫 딱 하나 */
function tok(sr: number, k: number, rng: () => number): Float32Array {
  const out = new Float32Array(Math.floor(sr * 0.06));
  const f = 150 + rng() * 170 - k * 40;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    out[i] = Math.sin(2 * Math.PI * f * t * (1 - t * 2)) * Math.exp(-t / 0.009);
  }
  tick(out, sr, 0, 0.0008, 0.8, rng);
  return normalize(out, 1);
}

export function renderCrack(voice: CrackVoice, intensity: number, sampleRate: number, rng: () => number): Float32Array {
  const k = Math.max(0, Math.min(1, intensity));
  if (voice === 'snap') return snap(sampleRate, k, rng);
  if (voice === 'crackle') return crackle(sampleRate, k, rng);
  if (voice === 'shell') return shell(sampleRate, k, rng);
  if (voice === 'tinkle') return tinkle(sampleRate, k, rng);
  if (voice === 'tok') return tok(sampleRate, k, rng);
  return crunch(sampleRate, k, rng);
}

/** 한 번의 소리 = 여러 목소리를 겹친다 */
export interface CrackLayer {
  voice: CrackVoice;
  intensity: number;
  /** 시작 지연(초) */
  delay: number;
  /** 0..1 */
  vol: number;
  /** 재생 속도(높낮이) 배율 */
  rate: number;
}

/**
 * 상황별 소리 구성(순수). 바탕은 마른 달걀껍질 "바사삭"(shell).
 *  - step: 바사삭 + 옅은 뽀드득, 40%는 빠삭이 섞이고, 빨리 달릴수록 더 크게·빠자작 꼬리
 *  - big(점프 착지·내려앉기): 빠삭! + 큰 바사삭 + 빠자작 + 뽀드득
 *  - snap(커다란 왁뿌볼에 금): 빠삭! + 바사삭
 *  - pop(왁뿌볼 와장창): 빠삭! + 긴 바사삭 + 빠자작 + 한 번 더 빠삭
 */
type BaseLayer = Omit<CrackLayer, 'rate'>;

function basePlan(kind: 'step' | 'big' | 'snap' | 'pop', loud: number, rng: () => number): BaseLayer[] {
  const v = Math.max(0, Math.min(1, loud));
  switch (kind) {
    case 'step': {
      const out: BaseLayer[] = [
        { voice: 'shell', intensity: 0.25 + v * 0.6, delay: 0, vol: 0.6 + v * 0.35 },
        { voice: 'crunch', intensity: 0.3 + v * 0.4, delay: 0.004, vol: 0.22 + v * 0.15 },
      ];
      if (rng() < 0.4 || v > 0.6) out.push({ voice: 'snap', intensity: v, delay: rng() * 0.02, vol: 0.3 + v * 0.4 });
      if (v > 0.5 && rng() < 0.3 + v * 0.4) out.push({ voice: 'crackle', intensity: v * 0.5, delay: 0.02 + rng() * 0.03, vol: 0.22 + v * 0.2 });
      return out;
    }
    case 'big':
      return [
        { voice: 'snap', intensity: 1, delay: 0, vol: 1 },
        { voice: 'shell', intensity: 1, delay: 0.004, vol: 1 },
        { voice: 'crackle', intensity: 0.7 + v * 0.3, delay: 0.015, vol: 0.55 },
        { voice: 'crunch', intensity: 1, delay: 0.03, vol: 0.35 },
      ];
    case 'snap':
      return [
        { voice: 'snap', intensity: 0.7 + v * 0.3, delay: 0, vol: 0.9 },
        { voice: 'shell', intensity: 0.5 + v * 0.3, delay: 0.006, vol: 0.75 },
      ];
    case 'pop':
      return [
        { voice: 'snap', intensity: 1, delay: 0, vol: 1 },
        { voice: 'shell', intensity: 1, delay: 0.005, vol: 1 },
        { voice: 'crackle', intensity: 1, delay: 0.012, vol: 0.6 },
        { voice: 'snap', intensity: 0.8, delay: 0.09 + rng() * 0.05, vol: 0.6 },
      ];
  }
}

/**
 * 종류별 소리(SoundProfile)를 입힌다: 목소리마다 음량 배율, 높낮이(pitch, 껍질은 그대로·뽀드득은 덜 바꿔 자연스럽게),
 * 딸랑·톡은 profile 값이 있을 때만 더한다. 음량 0인 층은 뺀다.
 */
export function crackPlan(kind: 'step' | 'big' | 'snap' | 'pop', loud: number, rng: () => number, prof: SoundProfile = DEFAULT_PROFILE): CrackLayer[] {
  const v = Math.max(0, Math.min(1, loud));
  const mul: Record<CrackVoice, number> = { shell: prof.shell, snap: prof.snap, crackle: prof.crackle, crunch: prof.crunch, tinkle: 1, tok: 1 };
  const out: CrackLayer[] = basePlan(kind, loud, rng)
    .map((l) => ({ ...l, vol: Math.min(1, l.vol * mul[l.voice]), rate: l.voice === 'crunch' ? 1 + (prof.pitch - 1) * 0.5 : prof.pitch }))
    .filter((l) => l.vol > 0.01);
  if (prof.tinkle > 0) out.push({ voice: 'tinkle', intensity: v, delay: 0.01 + rng() * 0.03, vol: Math.min(1, prof.tinkle * (0.35 + v * 0.4)), rate: 1 });
  if (prof.tok > 0) out.push({ voice: 'tok', intensity: v, delay: 0.002, vol: Math.min(1, prof.tok * (0.4 + v * 0.5)), rate: prof.pitch });
  return out;
}
