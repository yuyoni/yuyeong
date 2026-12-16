/**
 * 방향 스펙트럼 기반 파도 구성(순수 함수). 날씨(파고, 주기, 풍속, 파향, 풍향) → Gerstner 파 16개.
 *
 * - 슬롯 16개는 모듈 로드 때 고정 seed로 한 번 만든다(모든 플레이어가 같은 바다).
 *   · 파장비 r = λ/λp: 0.15~2.5 로그 분포 + 지터, 어떤 두 파장도 정수비 근처(±0.04)가 되지 않게 보정
 *   · 방향 오프셋: cos² 분포(층화 샘플). 긴 파(너울)는 좁게, 짧은 파(풍랑)는 넓게
 *   · 공간 변조 계수(modA, modB): 저주파 노이즈 2개(≈250u, ≈900u)에 대한 각 파의 반응
 * - 진폭: 너울 JONSWAP(피크 λp=주기에서) + 풍랑 PM(피크 λw=풍속에서)을 풍속 비율로 섞고,
 *   에너지 → 진폭(√), 진폭 합 = Hs × AMP_PER_HS.
 * - 가파름: 파마다 k·a ≤ MAX_KA(넘치면 긴 파로 이월), 전체 Σ Q·k·a ≤ MAX_CHOP.
 * - order: 진폭 내림차순 인덱스. GPU 업로드는 이 순서(낮은 프리셋은 앞쪽만, 수평선 링은 앞 2개),
 *   CPU 파도 높이는 앞 CPU_WAVES(6)개만.
 *
 * 수직 1u = 1m.
 */

export const WAVE_COUNT = 16;
/** CPU 높이 계산에 쓰는 큰 파 수 */
export const CPU_WAVES = 6;
export const G = 9.81;
const TAU = Math.PI * 2;

export interface WaveInput {
  hs: number;
  period: number;
  wind: number;
  waveDir: number;
  windDir: number;
}

/** 파도 세트(길이 WAVE_COUNT 배열 묶음, 할당 없이 재사용). 인덱스 = 슬롯(위상 추적이 슬롯 단위) */
export interface WaveSet {
  dx: Float64Array;
  dz: Float64Array;
  k: Float64Array;
  /** 각속도 ω = sqrt(g k) */
  w: Float64Array;
  /** 수직 진폭(공간 변조 전) */
  a: Float64Array;
  /** 수평 변위 배율(Gerstner steepness Q, 0..1) */
  q: Float64Array;
  /** 진폭 내림차순 슬롯 인덱스 */
  order: Int32Array;
  /** 진폭 합(정규화용) */
  sumA: number;
}

export function createWaveSet(): WaveSet {
  const order = new Int32Array(WAVE_COUNT);
  for (let i = 0; i < WAVE_COUNT; i++) order[i] = i;
  return {
    dx: new Float64Array(WAVE_COUNT),
    dz: new Float64Array(WAVE_COUNT),
    k: new Float64Array(WAVE_COUNT),
    w: new Float64Array(WAVE_COUNT),
    a: new Float64Array(WAVE_COUNT),
    q: new Float64Array(WAVE_COUNT),
    order,
    sumA: 0,
  };
}

export const HS_MIN = 0.2;
export const HS_MAX = 6;
/** 진폭 합 = Hs × 이 값(무작위 위상 합성에서 골~마루가 대략 Hs가 되게) */
export const AMP_PER_HS = 0.6;
/** 파도 하나의 최대 기울기 k·a */
export const MAX_KA = 0.13;
/** 전체 수평 변위 상한 Σ Q·k·a(1을 넘으면 고리 모양으로 접힘) */
export const MAX_CHOP = 0.85;
/** 파장비 범위(피크 대비) */
export const RATIO_MIN = 0.15;
export const RATIO_MAX = 2.5;
/** 정수비 회피 허용 오차 */
export const RATIO_INT_TOL = 0.04;
/** 공간 변조 범위 */
/** 파군(groupiness): 저주파 지리 노이즈 2개로 파별 진폭 0.5~1.4배 */
export const MOD_MIN = 0.5;
export const MOD_MAX = 1.4;
export const MOD_AMOUNT = 0.42;
/** 시간 흔들림: 파별 진폭 ±18%, 위상 ±0.6rad를 수십 초 주기로(절대 시각 기반이라 피어끼리 같다) */
export const AMP_WOBBLE = 0.18;
export const PHASE_WOBBLE = 0.6;
const SEED = 0x0cea4;

/** 너울(피크) 파장: λ = g T² / 2π × 0.35, 10~120u */
export function swellWavelength(period: number): number {
  return Math.min(120, Math.max(10, ((G * period * period) / TAU) * 0.35));
}

/** 풍랑 피크 파장: 완전 발달 풍랑 λ ≈ 0.83 U²(m)를 세계 축척으로 줄인 0.12 U², 2.5u 이상 */
export function windWavelength(wind: number): number {
  return Math.min(60, Math.max(2.5, 0.12 * wind * wind));
}

export function clampHs(hs: number): number {
  return Math.min(HS_MAX, Math.max(HS_MIN, hs));
}

/** 풍랑이 차지하는 에너지 비율(풍속 비례) */
export function windShare(wind: number): number {
  return Math.min(0.6, Math.max(0.12, 0.1 + wind / 40));
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** cos² 분포(−π/2..π/2)의 역CDF: CDF(θ) = (θ + π/2 + sin 2θ / 2) / π */
export function cos2Quantile(u: number): number {
  const target = Math.min(1, Math.max(0, u)) * Math.PI;
  let lo = -Math.PI / 2;
  let hi = Math.PI / 2;
  for (let it = 0; it < 40; it++) {
    const m = (lo + hi) / 2;
    if (m + Math.PI / 2 + Math.sin(2 * m) / 2 < target) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

/** 두 파장비가 정수비 근처인가(큰/작은 < 8 범위만 검사: 그 이상은 맥놀이가 안 보인다) */
export function nearIntegerRatio(a: number, b: number, tol = RATIO_INT_TOL): boolean {
  const r = Math.max(a, b) / Math.min(a, b);
  if (r >= 8) return false;
  return Math.abs(r - Math.round(r)) < tol;
}

export interface SpectrumSlot {
  /** λ / λp */
  ratio: number;
  /** cos² 분포 방향 오프셋(rad, 확산 배율 적용 전) */
  spread: number;
  /** 저주파 노이즈 2개에 대한 반응 계수(단위 벡터) */
  modA: number;
  modB: number;
}

function makeSlots(seed: number): SpectrumSlot[] {
  const rnd = mulberry32(seed);
  const lo = Math.log(RATIO_MIN);
  const hi = Math.log(RATIO_MAX);
  const ratios: number[] = [];
  for (let i = 0; i < WAVE_COUNT; i++) {
    const t = (i + 0.5 + (rnd() - 0.5) * 0.6) / WAVE_COUNT;
    let r = Math.exp(lo + t * (hi - lo));
    // 앞 파장들과 정수비가 되면 조금씩(무리수 배율) 밀어낸다
    for (let guard = 0; guard < 200 && ratios.some((p) => nearIntegerRatio(p, r)); guard++) r *= 1.0137;
    ratios.push(r);
  }
  // 방향: 층화 샘플을 섞어 배정(이웃 파장이 같은 쪽으로 몰리지 않게)
  const us = Array.from({ length: WAVE_COUNT }, (_, i) => (i + 0.15 + rnd() * 0.7) / WAVE_COUNT);
  for (let i = us.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [us[i], us[j]] = [us[j], us[i]];
  }
  return ratios.map((ratio, i) => {
    const phi = rnd() * TAU;
    return { ratio, spread: cos2Quantile(us[i]), modA: Math.cos(phi), modB: Math.sin(phi) };
  });
}

export const SLOTS: readonly SpectrumSlot[] = makeSlots(SEED);

/** 긴 파일수록 좁은 방향 확산(너울 0.4 → 풍랑 1.0) */
export function spreadScale(ratio: number): number {
  const t = Math.min(1, Math.max(0, (ratio - 0.3) / 0.9));
  return 1 - 0.6 * t * t * (3 - 2 * t);
}

/**
 * 주파수 스펙트럼 형태(정규화 안 함). x = ω/ωp.
 * gamma = 1 이면 Pierson-Moskowitz, 3.3 이면 JONSWAP.
 */
export function spectrumShape(x: number, gamma: number): number {
  if (x <= 0) return 0;
  const x4 = x * x * x * x;
  const pm = Math.exp(-1.25 / x4) / (x4 * x);
  if (gamma === 1) return pm;
  const s = x <= 1 ? 0.07 : 0.09;
  return pm * Math.pow(gamma, Math.exp(-((x - 1) * (x - 1)) / (2 * s * s)));
}

const swellE = new Float64Array(WAVE_COUNT);
const windE = new Float64Array(WAVE_COUNT);

function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return a + d * t;
}

/** 풍속 → Gerstner Q 기본값: 잔잔 0.55 → 15m/s 이상 1.0 */
export function windChop(wind: number): number {
  const t = Math.min(1, Math.max(0, (wind - 2) / 13));
  return 0.55 + 0.45 * t * t * (3 - 2 * t);
}

/** 슬롯별 흔들림 주기(초): 진폭 23~71s, 위상 37~97s — 서로 정수비가 아니게 무리수 간격 */
export const WOBBLE_PERIODS = Array.from({ length: WAVE_COUNT }, (_, i) => {
  const fa = (i * 0.618034) % 1;
  const fp = (i * 0.414214 + 0.27) % 1;
  return { amp: 23 + 48 * fa, phase: 37 + 60 * fp, off: (i * 2.399963) % TAU };
});

/** 절대 시각 tSec → 파별 진폭 배율·위상 오프셋(할당 없음) */
export function waveWobble(tSec: number, ampOut: Float64Array, phaseOut: Float64Array): void {
  for (let i = 0; i < WAVE_COUNT; i++) {
    const p = WOBBLE_PERIODS[i];
    const ta = (tSec % (p.amp * 1000)) / p.amp;
    const tp = (tSec % (p.phase * 1000)) / p.phase;
    ampOut[i] = 1 + AMP_WOBBLE * Math.sin(TAU * ta + p.off);
    phaseOut[i] = PHASE_WOBBLE * Math.sin(TAU * tp + p.off * 1.7);
  }
}

/** 날씨 → 파도 세트(할당 없음) */
export function buildSpectrum(inp: WaveInput, out: WaveSet): WaveSet {
  const total = clampHs(inp.hs) * AMP_PER_HS;
  const ws = windShare(inp.wind);
  const lp = swellWavelength(inp.period);
  const lw = Math.min(lp * 0.8, windWavelength(inp.wind));

  // 슬롯은 λ 로그 등간격 → Δω ∝ ω 이므로 에너지 ∝ S(ω)·ω
  let sumS = 0;
  let sumW = 0;
  for (let i = 0; i < WAVE_COUNT; i++) {
    const lambda = Math.max(1.2, lp * SLOTS[i].ratio);
    const xs = Math.sqrt(lp / lambda);
    const xw = Math.sqrt(lw / lambda);
    swellE[i] = spectrumShape(xs, 3.3) * xs;
    windE[i] = spectrumShape(xw, 1) * xw;
    sumS += swellE[i];
    sumW += windE[i];
  }
  let sumSqrt = 0;
  for (let i = 0; i < WAVE_COUNT; i++) {
    const es = sumS > 0 ? ((1 - ws) * swellE[i]) / sumS : 0;
    const ew = sumW > 0 ? (ws * windE[i]) / sumW : 0;
    const e = es + ew;
    const slot = SLOTS[i];
    const lambda = Math.max(1.2, lp * slot.ratio);
    const k = TAU / lambda;
    // 주 방향: 너울 에너지가 큰 파는 파향, 풍랑 에너지가 큰 파는 풍향 ± cos² 확산
    const windFrac = e > 0 ? ew / e : 0;
    const dir = lerpAngle(inp.waveDir, inp.windDir, windFrac) + slot.spread * spreadScale(slot.ratio);
    out.dx[i] = Math.cos(dir);
    out.dz[i] = -Math.sin(dir);
    out.k[i] = k;
    out.w[i] = Math.sqrt(G * k);
    out.a[i] = Math.sqrt(e);
    sumSqrt += out.a[i];
  }
  const norm = sumSqrt > 0 ? total / sumSqrt : 0;
  let deficit = 0;
  for (let i = 0; i < WAVE_COUNT; i++) {
    let a = out.a[i] * norm;
    const cap = MAX_KA / out.k[i];
    if (a > cap) {
      deficit += a - cap;
      a = cap;
    }
    out.a[i] = a;
  }
  // 넘친 진폭은 긴 파부터 여유만큼 이월(진폭 합 유지)
  if (deficit > 0) {
    sortByWavelength(out);
    for (let j = 0; j < WAVE_COUNT && deficit > 1e-12; j++) {
      const i = out.order[j];
      const room = MAX_KA / out.k[i] - out.a[i];
      if (room <= 0) continue;
      const add = Math.min(room, deficit);
      out.a[i] += add;
      deficit -= add;
    }
  }
  let chop = 0;
  let sumA = 0;
  for (let i = 0; i < WAVE_COUNT; i++) {
    chop += out.k[i] * out.a[i];
    sumA += out.a[i];
  }
  // 바람이 셀수록 마루가 뾰족(Q↑). 합이 MAX_CHOP을 넘으면 비율로 깎아 접힘 방지
  const q = Math.min(windChop(inp.wind), chop > MAX_CHOP ? MAX_CHOP / chop : 1);
  for (let i = 0; i < WAVE_COUNT; i++) out.q[i] = q;
  out.sumA = sumA;
  sortByAmplitude(out);
  return out;
}

/** order = 파장 내림차순(이월용) */
function sortByWavelength(ws: WaveSet): void {
  const o = ws.order;
  for (let i = 0; i < WAVE_COUNT; i++) o[i] = i;
  for (let i = 1; i < WAVE_COUNT; i++) {
    const v = o[i];
    let j = i - 1;
    while (j >= 0 && ws.k[o[j]] > ws.k[v]) {
      o[j + 1] = o[j];
      j--;
    }
    o[j + 1] = v;
  }
}

/** order = 진폭 내림차순(동률이면 슬롯 번호 순: 결정적) */
function sortByAmplitude(ws: WaveSet): void {
  const o = ws.order;
  for (let i = 0; i < WAVE_COUNT; i++) o[i] = i;
  for (let i = 1; i < WAVE_COUNT; i++) {
    const v = o[i];
    let j = i - 1;
    while (j >= 0 && ws.a[o[j]] < ws.a[v]) {
      o[j + 1] = o[j];
      j--;
    }
    o[j + 1] = v;
  }
}

/**
 * 공간 변조용 저주파 노이즈 2개(각 사인 2개 합, ≈250u / ≈900u, 아주 천천히 흐름).
 * 지리 좌표 기반: 위상은 CPU가 원점 이동량(배정밀도)으로 계산한다.
 */
export const MOD_WAVES = [
  { len: 247, ang: 0.71, period: 310, weight: 0.6 },
  { len: 263, ang: 2.53, period: 420, weight: 0.4 },
  { len: 887, ang: 1.37, period: 900, weight: 0.6 },
  { len: 941, ang: 4.12, period: 1300, weight: 0.4 },
].map((s) => ({
  kx: (Math.cos(s.ang) * TAU) / s.len,
  kz: (Math.sin(s.ang) * TAU) / s.len,
  w: TAU / s.period,
  weight: s.weight,
}));

/** 변조 위상: kv·S + ω t, 2π로 감음 */
export function modPhases(shiftX: number, shiftZ: number, tSec: number, out: Float64Array): Float64Array {
  for (let j = 0; j < 4; j++) {
    const s = MOD_WAVES[j];
    const v = s.kx * shiftX + s.kz * shiftZ + s.w * tSec;
    out[j] = v - Math.floor(v / TAU) * TAU;
  }
  return out;
}

/** 노이즈 2개(각 −1..1) */
export function modNoise(x: number, z: number, phases: ArrayLike<number>, out: { n1: number; n2: number }): void {
  const m = MOD_WAVES;
  out.n1 = m[0].weight * Math.sin(m[0].kx * x + m[0].kz * z + phases[0]) + m[1].weight * Math.sin(m[1].kx * x + m[1].kz * z + phases[1]);
  out.n2 = m[2].weight * Math.sin(m[2].kx * x + m[2].kz * z + phases[2]) + m[3].weight * Math.sin(m[3].kx * x + m[3].kz * z + phases[3]);
}

/** 슬롯 i의 진폭 배율(0.5~1.4) */
export function modFactor(i: number, n1: number, n2: number): number {
  const s = SLOTS[i];
  return Math.min(MOD_MAX, Math.max(MOD_MIN, 1 + MOD_AMOUNT * (s.modA * n1 + s.modB * n2)));
}

/** GPU용 같은 식(uModPhase: vec4, 파마다 uWaveMod[i] = (modA, modB)) */
export const modGlsl = /* glsl */ `
uniform vec4 uModPhase;
vec2 modNoise(vec2 xz) {
  float n1 = ${MOD_WAVES[0].weight.toFixed(4)} * sin(${MOD_WAVES[0].kx.toFixed(8)} * xz.x + ${MOD_WAVES[0].kz.toFixed(8)} * xz.y + uModPhase.x)
           + ${MOD_WAVES[1].weight.toFixed(4)} * sin(${MOD_WAVES[1].kx.toFixed(8)} * xz.x + ${MOD_WAVES[1].kz.toFixed(8)} * xz.y + uModPhase.y);
  float n2 = ${MOD_WAVES[2].weight.toFixed(4)} * sin(${MOD_WAVES[2].kx.toFixed(8)} * xz.x + ${MOD_WAVES[2].kz.toFixed(8)} * xz.y + uModPhase.z)
           + ${MOD_WAVES[3].weight.toFixed(4)} * sin(${MOD_WAVES[3].kx.toFixed(8)} * xz.x + ${MOD_WAVES[3].kz.toFixed(8)} * xz.y + uModPhase.w);
  return vec2(n1, n2);
}
float modFactor(vec2 m, vec2 n) {
  return clamp(1.0 + ${MOD_AMOUNT.toFixed(4)} * dot(m, n), ${MOD_MIN.toFixed(2)}, ${MOD_MAX.toFixed(2)});
}
`;
