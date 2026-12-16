/**
 * 날씨 → Gerstner 파도 파라미터(순수 함수). CPU(gerstner.ts)와 GPU(water 셰이더)가 같은 값을 쓴다.
 *
 * 최종 진폭 = 날씨 파고 × 해안 계수(coastFactor) × 공간 변화 계수(setFactor) × 파별 변조(spectrum.modFactor)
 * 수직 1u = 1m.
 */

import { WAVE_COUNT, buildSpectrum, type WaveSet, type WaveInput } from '@/src/game/ocean/spectrum';

export {
  AMP_PER_HS,
  HS_MAX,
  HS_MIN,
  MAX_CHOP,
  MAX_KA,
  WAVE_COUNT,
  clampHs,
  createWaveSet,
  swellWavelength,
  windShare,
  windWavelength,
  type WaveInput,
  type WaveSet,
} from '@/src/game/ocean/spectrum';

const TAU = Math.PI * 2;

/** 날씨 → 파도 세트(방향 스펙트럼 샘플링, src/game/ocean/spectrum.ts) */
export function buildWaves(inp: WaveInput, out: WaveSet): WaveSet {
  return buildSpectrum(inp, out);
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
