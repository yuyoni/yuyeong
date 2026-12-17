/**
 * 왁뿌 껍질 소리를 샘플 단위로 직접 그린다(순수, 테스트 대상). 결과는 −1..1 Float32Array.
 *
 * 바삭한 소리의 원리(참고: Vickers의 바삭함 음향 이론, 과자·채소 음향 방출 연구, 젓가락·스파게티 파괴 음향):
 *  - 바삭함 = 넓은 주파수에 퍼진 아주 짧은 파열음들. 특정 '음높이'가 없고, 크기가 들쭉날쭉하고, 5kHz 위가 강하다
 *  - 와사삭 = 겹겹의 층이 차례로 깨지며 파열이 이어져 길어진다
 *  - 파열 하나 뒤에는 작은 파열이 우르르(오모리 법칙), 크기는 거듭제곱 분포(큰 것은 드물고 작은 것이 많다)
 * 반대로 공명 필터로 '핑' 울리는 알갱이는 물방울 소리를 만드는 방법(PhISEM의 물방울)이라 찰박·똑똑하게 들린다.
 * 그래서 껍질·빠삭·빠자작·뽀드득·톡에는 공명(높은 Q 필터·사인)을 쓰지 않고, 마른 딸깍(감쇠하는 백색 잡음,
 * 미분으로 고역을 키운 것)만 쌓는다. 공명은 일부러 유리처럼 맑게 내는 '딸랑'에만 쓴다.
 *
 *  - shell "바삭"(마른 달걀껍질·과자): 층 1~3개가 6~22ms 간격으로 깨지고, 층마다 잔금이 우르르, 끝에 부스러기 몇 개
 *  - snap  "빠삭!": 크고 밝은 파열 하나 + 8~14ms 뒤 잔금이 촘촘한 "삭"
 *  - crackle "빠자작": 층 4~10개가 10~45ms 간격으로(와사삭 길게)
 *  - crunch "뽀드득"(눈 밟는 소리): 조금 굵은(1~3ms) 마른 알갱이를 2~3덩어리로 촘촘히
 *  - tinkle "딸랑": 반짝이·오로라 계열에 섞는 유리 같은 맑은 핑(이것만 공명)
 *  - tok "톡": 두꺼운 껍질의 짧고 마른 두드림(2~4ms 잡음을 한 번 낮게 깎은 것, 울림 없음)
 *  - crumble "사박사박": 잘게 부순 비스킷 위를 걷는 소리(눈 밟듯). 굵은 부스러기(1~4ms)를 0.7~5kHz로 촘촘히,
 *    발이 눌리며 커지는 "사-악"(앞이 부드럽게 커진다)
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
  /** 사박사박(부순 비스킷). 없으면 0 */
  crumble?: number;
}

export const DEFAULT_PROFILE: SoundProfile = { pitch: 1, shell: 1, snap: 1, crackle: 1, crunch: 1, tinkle: 0, tok: 0 };

export type CrackVoice = 'snap' | 'crackle' | 'crunch' | 'shell' | 'tinkle' | 'tok' | 'crumble';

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

/** 공명 알갱이(유리 같은 핑). 딸랑에만 쓴다: 다른 소리에 쓰면 물방울처럼 들린다 */
function grain(out: Float32Array, sr: number, start: number, lenSec: number, freq: number, bw: number, amp: number, rng: () => number): void {
  const len = Math.max(4, Math.floor(lenSec * sr));
  const r = Math.exp((-Math.PI * bw) / sr);
  const a1 = 2 * r * Math.cos((2 * Math.PI * freq) / sr);
  const a2 = -r * r;
  let y1 = 0;
  let y2 = 0;
  const tau = len / 3;
  const g = (1 - r) * 2;
  const prev = { v: 0 };
  for (let i = 0; i < len && start + i < out.length; i++) {
    const x = hiNoise(rng, prev) * 2 * Math.exp(-i / tau);
    const y = g * x + a1 * y1 + a2 * y2;
    y2 = y1;
    y1 = y;
    out[start + i] += y * amp;
  }
}

/** 딸깍의 주파수 대역(낮은 쪽 hp, 높은 쪽 lp, Hz). 1차 필터라 공명(음높이)이 생기지 않는다 */
interface Band {
  hp: number;
  lp: number;
}
/** 바삭·빠삭: 3~10kHz(바삭함 = 높고 넓은 파열음), 중간: 1.5~7kHz, 뽀드득: 1.2~6.5kHz, 두드림: 0.15~1.8kHz */
export const BANDS = {
  bright: { hp: 3000, lp: 10000 },
  mid: { hp: 1500, lp: 7000 },
  snow: { hp: 1200, lp: 6500 },
  crumb: { hp: 700, lp: 5000 },
  body: { hp: 150, lp: 1800 },
} as const satisfies Record<string, Band>;

/**
 * 마른 딸깍: 길이 lenSec의 감쇠 백색 잡음을 band로 거른다(1차 고역 1번 + 1차 저역 2번, 모두 완만해서 울림이 없다).
 */
function click(out: Float32Array, sr: number, start: number, lenSec: number, amp: number, band: Band, rng: () => number): void {
  const len = Math.max(3, Math.floor(lenSec * sr));
  const tau = len / 3;
  const ah = Math.exp((-2 * Math.PI * band.hp) / sr);
  const al = Math.exp((-2 * Math.PI * band.lp) / sr);
  let xp = 0;
  let h = 0;
  let l1 = 0;
  let l2 = 0;
  // 필터가 자리 잡게 앞에 몇 샘플 돌린 뒤 쓴다(첫 샘플 튐 방지)
  for (let i = -8; i < len && start + i < out.length; i++) {
    const x = (rng() * 2 - 1) * (i < 0 ? 0 : Math.exp(-i / tau));
    h = ah * (h + x - xp);
    xp = x;
    l1 = al * l1 + (1 - al) * h;
    l2 = al * l2 + (1 - al) * l1;
    if (i >= 0 && start + i >= 0) out[start + i] += l2 * amp * 4;
  }
}

/** 거듭제곱 분포 크기(큰 것은 드물고 작은 것이 많다): 0..1 */
const powerAmp = (rng: () => number, k = 2.2): number => Math.pow(rng(), k);

/**
 * 파열 하나: 큰 딸깍(0.5~1.1ms) + 1.5ms 안의 갈라짐 2~3개 + 잔금(오모리 법칙: 처음에 몰리고 점점 드물게, spread 안).
 * after = 잔금 수, band = 주파수 대역
 */
function fracture(out: Float32Array, sr: number, t0: number, A: number, after: number, spread: number, band: Band, rng: () => number): void {
  const s0 = Math.floor(t0 * sr);
  click(out, sr, s0, 0.0005 + rng() * 0.0006, A, band, rng);
  const sub = 2 + Math.floor(rng() * 2);
  for (let j = 0; j < sub; j++) click(out, sr, s0 + Math.floor(sr * rng() * 0.0015), 0.0002 + rng() * 0.0004, A * (0.3 + rng() * 0.5), band, rng);
  // 오모리: t = c·((1−u)^(−1/(p−1)) − 1), p = 1.6, c = 0.6ms
  for (let j = 0; j < after; j++) {
    const u = rng();
    const t = Math.min(spread, 0.0006 * (Math.pow(1 - u * 0.999, -1 / 0.6) - 1));
    click(out, sr, s0 + Math.floor(t * sr), 0.00015 + rng() * 0.0005, A * 0.7 * powerAmp(rng), band, rng);
  }
}

/** 빠삭!: 크고 밝은 파열 + "삭"(촘촘한 잔금) */
function snap(sr: number, k: number, rng: () => number): Float32Array {
  const out = new Float32Array(Math.floor(sr * (0.06 + 0.03 * k)));
  fracture(out, sr, 0, 1, 8 + Math.floor(k * 10), 0.012, BANDS.bright, rng);
  const t2 = 0.008 + rng() * 0.006;
  fracture(out, sr, t2, 0.55 + rng() * 0.2, 18 + Math.floor(k * 22), 0.03 + 0.015 * k, BANDS.bright, rng);
  return normalize(out, 1);
}

/** 빠자작: 층이 차례로 깨진다(와사삭 길게) */
function crackle(sr: number, k: number, rng: () => number): Float32Array {
  const layers = 4 + Math.floor(k * 6 + rng() * 2);
  // 층 시각을 먼저 정하고 버퍼를 소리 끝(+잔금 20ms)에 맞춘다
  const times: number[] = [];
  let t = 0;
  for (let j = 0; j < layers; j++) {
    times.push(t);
    t += 0.01 + rng() * 0.035;
  }
  const out = new Float32Array(Math.floor(sr * (times[layers - 1] + 0.025)));
  times.forEach((t0, j) => {
    const A = (j === 0 ? 1 : 0.35 + rng() * 0.6) * (1 - (j / layers) * 0.4);
    fracture(out, sr, t0, A, 5 + Math.floor(rng() * 10), 0.02, rng() < 0.6 ? BANDS.bright : BANDS.mid, rng);
  });
  return normalize(out, 1);
}

/** 뽀드득(눈 밟는 소리): 굵은 마른 알갱이를 2~3덩어리로 촘촘히 */
function crunch(sr: number, k: number, rng: () => number): Float32Array {
  const dur = 0.13 + 0.12 * k;
  const out = new Float32Array(Math.floor(sr * (dur + 0.02)));
  const parts = 2 + (rng() < 0.6 ? 1 : 0);
  const plen = dur / parts;
  for (let p = 0; p < parts; p++) {
    const s0 = (p / parts) * dur + rng() * 0.012;
    const peakRate = (1000 + 1000 * k) * (p === 0 ? 1.1 : 0.85);
    const loud = p === 0 ? 1 : 0.75 + rng() * 0.2;
    let t = 0;
    while (t < plen) {
      const x = t / plen;
      const env = x < 0.25 ? x / 0.25 : Math.exp(-(x - 0.25) * 3.2);
      t += -Math.log(1 - rng() * 0.999) / (peakRate * env + 40);
      if (t >= plen) break;
      const a = (0.25 + powerAmp(rng, 1.5) * 0.75) * loud * (0.4 + env * 0.6);
      click(out, sr, Math.floor((s0 + t) * sr), 0.0008 + rng() * 0.0022, a, BANDS.snow, rng);
    }
  }
  return normalize(out, 1);
}

/** 사박사박(부순 비스킷 밟기): 눌리며 커졌다가 잦아드는 촘촘한 부스러기 */
function crumble(sr: number, k: number, rng: () => number): Float32Array {
  const dur = 0.18 + 0.12 * k;
  const out = new Float32Array(Math.floor(sr * (dur + 0.02)));
  const rate = 1400 + 1200 * k;
  let t = 0;
  while (t < dur) {
    const x = t / dur;
    // 앞 35%에서 천천히 커지고(눌림) 뒤로 잦아든다
    const env = x < 0.35 ? Math.pow(x / 0.35, 1.5) : Math.exp(-(x - 0.35) * 3);
    t += -Math.log(1 - rng() * 0.999) / (rate * env + 60);
    if (t >= dur) break;
    const a = (0.2 + powerAmp(rng, 1.3) * 0.8) * (0.25 + env * 0.75);
    click(out, sr, Math.floor(t * sr), 0.001 + rng() * 0.003, a, BANDS.crumb, rng);
  }
  return normalize(out, 1);
}

/** 바삭(마른 달걀껍질·과자): 층 1~3개 + 층마다 잔금 + 끝에 부스러기 */
function shell(sr: number, k: number, rng: () => number): Float32Array {
  const layers = 1 + Math.floor(k * 2 + rng() * 0.9);
  const out = new Float32Array(Math.floor(sr * (0.08 + layers * 0.022 + 0.12 * k)));
  let t = 0;
  for (let j = 0; j < layers; j++) {
    fracture(out, sr, t, j === 0 ? 1 : 0.45 + rng() * 0.4, 10 + Math.floor(k * 16 + rng() * 8), 0.025, BANDS.bright, rng);
    t += 0.006 + rng() * 0.016;
  }
  // 부스러기: 드문드문 작은 딸깍
  const crumbs = 2 + Math.floor(rng() * (3 + 4 * k));
  for (let j = 0; j < crumbs; j++) click(out, sr, Math.floor(sr * (t + 0.02 + rng() * (0.05 + 0.1 * k))), 0.0002 + rng() * 0.0004, 0.12 + powerAmp(rng) * 0.25, BANDS.bright, rng);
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

/** 톡(두꺼운 껍질의 마른 두드림): 2~4ms 잡음을 낮게 깎아 두껍게 + 위에 작은 딸깍. 울림(사인·공명) 없음 */
function tok(sr: number, k: number, rng: () => number): Float32Array {
  const out = new Float32Array(Math.floor(sr * 0.05));
  click(out, sr, 0, 0.002 + rng() * 0.002 + k * 0.001, 1, BANDS.body, rng);
  click(out, sr, 0, 0.0006, 0.5, BANDS.bright, rng);
  return normalize(out, 1);
}

export function renderCrack(voice: CrackVoice, intensity: number, sampleRate: number, rng: () => number): Float32Array {
  const k = Math.max(0, Math.min(1, intensity));
  if (voice === 'snap') return snap(sampleRate, k, rng);
  if (voice === 'crackle') return crackle(sampleRate, k, rng);
  if (voice === 'shell') return shell(sampleRate, k, rng);
  if (voice === 'tinkle') return tinkle(sampleRate, k, rng);
  if (voice === 'tok') return tok(sampleRate, k, rng);
  if (voice === 'crumble') return crumble(sampleRate, k, rng);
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
      // 빠삭은 첫 파열과 거의 같이(늦게 겹치면 소리가 번져 젖은 느낌이 난다)
      if (rng() < 0.4 || v > 0.6) out.push({ voice: 'snap', intensity: v, delay: rng() * 0.004, vol: 0.3 + v * 0.4 });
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
  const mul: Record<CrackVoice, number> = { shell: prof.shell, snap: prof.snap, crackle: prof.crackle, crunch: prof.crunch, tinkle: 1, tok: 1, crumble: 1 };
  const out: CrackLayer[] = basePlan(kind, loud, rng)
    .map((l) => ({ ...l, vol: Math.min(1, l.vol * mul[l.voice]), rate: l.voice === 'crunch' ? 1 + (prof.pitch - 1) * 0.5 : prof.pitch }))
    .filter((l) => l.vol > 0.01);
  if (prof.tinkle > 0) out.push({ voice: 'tinkle', intensity: v, delay: 0.01 + rng() * 0.03, vol: Math.min(1, prof.tinkle * (0.35 + v * 0.4)), rate: 1 });
  if (prof.crumble) out.push({ voice: 'crumble', intensity: 0.3 + v * 0.6, delay: 0, vol: Math.min(1, prof.crumble * (0.45 + v * 0.35)), rate: 1 + (prof.pitch - 1) * 0.5 });
  if (prof.tok > 0) out.push({ voice: 'tok', intensity: v, delay: 0.002, vol: Math.min(1, prof.tok * (0.4 + v * 0.5)), rate: prof.pitch });
  return out;
}
