/**
 * 날씨 → Gerstner 파도 파라미터(순수 함수). CPU(gerstner.ts)와 GPU(water 셰이더)가 같은 값을 쓴다.
 *
 * 최종 진폭 = 날씨 파고 × 해안 계수(coastFactor) × 공간 변화 계수(setFactor)
 * 수직 1u = 1m.
 */

export const WAVE_COUNT = 8;
const G = 9.81;
const TAU = Math.PI * 2;

export interface WaveInput {
  hs: number;
  period: number;
  wind: number;
  waveDir: number;
  windDir: number;
}

/** 파도 세트(길이 WAVE_COUNT 배열 묶음, 할당 없이 재사용) */
export interface WaveSet {
  dx: Float64Array;
  dz: Float64Array;
  k: Float64Array;
  /** 각속도 ω = sqrt(g k) */
  w: Float64Array;
  /** 수직 진폭 */
  a: Float64Array;
  /** 수평 변위 배율(Gerstner steepness Q, 0..1) */
  q: Float64Array;
  /** 진폭 합(정규화용) */
  sumA: number;
}

export function createWaveSet(): WaveSet {
  return {
    dx: new Float64Array(WAVE_COUNT),
    dz: new Float64Array(WAVE_COUNT),
    k: new Float64Array(WAVE_COUNT),
    w: new Float64Array(WAVE_COUNT),
    a: new Float64Array(WAVE_COUNT),
    q: new Float64Array(WAVE_COUNT),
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

/** 너울 파장: λ = g T² / 2π × 0.35, 10~120u */
export function swellWavelength(period: number): number {
  return Math.min(120, Math.max(10, ((G * period * period) / TAU) * 0.35));
}

/** 풍랑 기본 파장(짧음, 풍속 비례) */
export function windWavelength(wind: number): number {
  return Math.min(9, Math.max(2, 1.2 + wind * 0.42));
}

// 너울 4개(파향 기준 ±25°), 풍랑 4개(풍향 기준). 중요도 순으로 섞어 배치(낮은 프리셋은 앞쪽만 씀,
// 수평선 링은 앞 2개 = 큰 너울 2개)
const SLOTS: { swell: boolean; idx: number }[] = [
  { swell: true, idx: 0 },
  { swell: true, idx: 1 },
  { swell: false, idx: 0 },
  { swell: true, idx: 2 },
  { swell: false, idx: 1 },
  { swell: false, idx: 2 },
  { swell: true, idx: 3 },
  { swell: false, idx: 3 },
];
const SWELL_LAMBDA = [1, 0.78, 0.62, 1.22];
const SWELL_DIR = [0, 18, -25, 25].map((d) => (d * Math.PI) / 180);
const SWELL_SHARE = [0.42, 0.28, 0.18, 0.12];
const WIND_LAMBDA = [1, 0.64, 0.42, 0.28];
const WIND_DIR = [0, -20, 25, 40].map((d) => (d * Math.PI) / 180);
const WIND_SHARE = [0.4, 0.3, 0.18, 0.12];

export function clampHs(hs: number): number {
  return Math.min(HS_MAX, Math.max(HS_MIN, hs));
}

/** 풍랑이 차지하는 진폭 비율(풍속 비례) */
export function windShare(wind: number): number {
  return Math.min(0.6, Math.max(0.12, 0.1 + wind / 40));
}

/** 날씨 → 파도 세트 */
export function buildWaves(inp: WaveInput, out: WaveSet): WaveSet {
  const hs = clampHs(inp.hs);
  const total = hs * AMP_PER_HS;
  const ws = windShare(inp.wind);
  const ls = swellWavelength(inp.period);
  const lw = windWavelength(inp.wind);
  let deficit = 0;
  for (let i = 0; i < WAVE_COUNT; i++) {
    const s = SLOTS[i];
    const lambda = s.swell ? ls * SWELL_LAMBDA[s.idx] : Math.max(1.2, lw * WIND_LAMBDA[s.idx]);
    const dir = s.swell ? inp.waveDir + SWELL_DIR[s.idx] : inp.windDir + WIND_DIR[s.idx];
    const k = TAU / lambda;
    let a = s.swell ? total * (1 - ws) * SWELL_SHARE[s.idx] : total * ws * WIND_SHARE[s.idx];
    // 너무 가파른 파도는 잘라내고 남는 진폭은 가장 큰 너울로 보낸다
    const cap = MAX_KA / k;
    if (a > cap) {
      deficit += a - cap;
      a = cap;
    }
    out.dx[i] = Math.cos(dir);
    out.dz[i] = -Math.sin(dir);
    out.k[i] = k;
    out.w[i] = Math.sqrt(G * k);
    out.a[i] = a;
  }
  out.a[0] = Math.min(out.a[0] + deficit, (MAX_KA * 1.6) / out.k[0]);
  let chop = 0;
  let sumA = 0;
  for (let i = 0; i < WAVE_COUNT; i++) {
    chop += out.k[i] * out.a[i];
    sumA += out.a[i];
  }
  const q = chop > MAX_CHOP ? MAX_CHOP / chop : 1;
  for (let i = 0; i < WAVE_COUNT; i++) out.q[i] = q;
  out.sumA = sumA;
  return out;
}

/** 마루 포말 임계값(Jacobian). 풍속 10 이상이면 높여서(=포말이 더 쉽게) 흰 파도가 많아진다 */
export function foamThreshold(wind: number): number {
  const t = Math.min(1, Math.max(0, (wind - 8) / 6));
  return 0.35 + 0.3 * t * t * (3 - 2 * t);
}

const smooth01 = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/**
 * 해안 계수(coastUnits: 해안까지 거리, 바다 +).
 * 외해 400u 이상 1.0 → 60u에서 0.55(만·해협 안쪽 잔잔) → 0u에서 0.75(쇄파). 육지 쪽 15u에서 0.
 */
export function coastFactor(c: number): number {
  if (c >= 400) return 1;
  if (c >= 60) return 0.55 + 0.45 * smooth01((c - 60) / 340);
  if (c >= 0) return 0.75 - 0.2 * smooth01(c / 60);
  return 0.75 * smooth01((c + 15) / 15);
}

/** 해안 쇄파: 0~60u에서 수평 변위(가파름) 배율 1 → 1.6 */
export function coastSteepness(c: number): number {
  return 1 + 0.6 * (1 - smooth01(c / 60));
}

/** 공간 변화("세트파"): 주기 약 400u 저주파 사인 3개를 시간에 따라 흘린다 */
export const SET_WAVES = [
  { len: 400, ang: 0.3, period: 70, weight: 0.5 },
  { len: 530, ang: 2.1, period: 95, weight: 0.3 },
  { len: 330, ang: 4.0, period: 55, weight: 0.2 },
].map((s) => ({
  kx: (Math.cos(s.ang) * TAU) / s.len,
  kz: (Math.sin(s.ang) * TAU) / s.len,
  w: TAU / s.period,
  weight: s.weight,
}));
export const SET_AMOUNT = 0.25;

/** 세트파 위상(CPU 배정밀도): kv·S + ω t, 2π로 감음 */
export function setPhases(shiftX: number, shiftZ: number, tSec: number, out: Float64Array): Float64Array {
  for (let j = 0; j < 3; j++) {
    const s = SET_WAVES[j];
    const v = s.kx * shiftX + s.kz * shiftZ + s.w * tSec;
    out[j] = v - Math.floor(v / TAU) * TAU;
  }
  return out;
}

/** 공간 변화 계수 0.75~1.25 (x,z: 로컬 좌표, phases: setPhases 결과) */
export function setFactor(x: number, z: number, phases: ArrayLike<number>): number {
  let s = 0;
  for (let j = 0; j < 3; j++) {
    const w = SET_WAVES[j];
    s += w.weight * Math.sin(w.kx * x + w.kz * z + phases[j]);
  }
  return 1 + SET_AMOUNT * s;
}

/** GPU용: 위 함수들과 같은 식(셰이더에 그대로 삽입) */
export const waveFactorGlsl = /* glsl */ `
float wf_smooth01(float x) { float t = clamp(x, 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float coastFactor(float c) {
  if (c >= 400.0) return 1.0;
  if (c >= 60.0) return 0.55 + 0.45 * wf_smooth01((c - 60.0) / 340.0);
  if (c >= 0.0) return 0.75 - 0.2 * wf_smooth01(c / 60.0);
  return 0.75 * wf_smooth01((c + 15.0) / 15.0);
}
float coastSteepness(float c) { return 1.0 + 0.6 * (1.0 - wf_smooth01(c / 60.0)); }
uniform vec3 uSetPhase;
float setFactor(vec2 xz) {
  float s = 0.0;
${SET_WAVES.map(
  (w, j) =>
    `  s += ${w.weight.toFixed(4)} * sin(${w.kx.toFixed(8)} * xz.x + ${w.kz.toFixed(8)} * xz.y + uSetPhase[${j}]);`,
).join('\n')}
  return 1.0 + ${SET_AMOUNT.toFixed(4)} * s;
}
`;

const wrap = (v: number) => {
  let r = v % TAU;
  if (r > Math.PI) r -= TAU;
  if (r < -Math.PI) r += TAU;
  return r;
};

/**
 * 파도 위상 추적기.
 * 셰이더 위상 f = k·(D·(xz - anchor)) + phase[i].
 * - 매 프레임 적분: phase -= ω dt, 기준점(anchor)이나 원점이 Δ 움직이면 phase += k·(D·Δ)
 *   → 파장/방향이 날씨에 따라 바뀌어도 화면 근처 파도가 튀지 않는다.
 * - 절대 시각 동기화: 파라미터가 안정적일 때 목표 k·(D·전역좌표) - ω·t_abs 로 천천히 수렴
 *   → 같은 곳의 다른 플레이어와 같은 파도.
 */
export class WavePhaseTracker {
  readonly phase = new Float64Array(WAVE_COUNT);
  private readonly lastErr = new Float64Array(WAVE_COUNT);
  private initialized = false;

  /** 기준점/원점 이동(로컬 좌표가 Δ만큼 바뀐 것과 같은 효과) */
  shift(ws: WaveSet, dx: number, dz: number): void {
    for (let i = 0; i < WAVE_COUNT; i++) {
      this.phase[i] = wrap(this.phase[i] + ws.k[i] * (ws.dx[i] * dx + ws.dz[i] * dz));
    }
  }

  /**
   * @param gx,gz 현재 anchor의 전역 평면 좌표(u)
   * @param tAbs 절대 시각(초, Date.now()/1000)
   * @param syncRate 수렴 속도(1/s)
   */
  update(ws: WaveSet, dt: number, gx: number, gz: number, tAbs: number, syncRate = 0.4): void {
    for (let i = 0; i < WAVE_COUNT; i++) {
      const target = wrap(ws.k[i] * (ws.dx[i] * gx + ws.dz[i] * gz) - ws.w[i] * tAbs);
      if (!this.initialized) {
        this.phase[i] = target;
        this.lastErr[i] = 0;
        continue;
      }
      this.phase[i] = wrap(this.phase[i] - ws.w[i] * dt);
      const err = wrap(target - this.phase[i]);
      // 오차가 거의 일정할 때(=파라미터 안정)만 보정. 날씨가 바뀌는 중에는 적분만
      const steady = Math.abs(wrap(err - this.lastErr[i])) < 0.02;
      this.lastErr[i] = err;
      if (steady) this.phase[i] = wrap(this.phase[i] + err * (1 - Math.exp(-dt * syncRate)));
    }
    this.initialized = true;
  }

  reset(): void {
    this.initialized = false;
  }
}
