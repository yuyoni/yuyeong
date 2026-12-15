/**
 * Gerstner 파도: CPU와 GPU(shaders/water.ts)가 같은 파라미터를 쓴다.
 * 위상은 rebase 때 phase += k*(D·Δ)로 누적해 uniform uPhase[i]로 넘긴다.
 */
export interface Wave {
  dirDeg: number;
  wavelength: number;
  steepness: number;
  speedMul: number;
}

export const WAVES: Wave[] = [
  { dirDeg: 20, wavelength: 60, steepness: 0.18, speedMul: 1.0 },
  { dirDeg: -15, wavelength: 31, steepness: 0.16, speedMul: 1.0 },
  { dirDeg: 65, wavelength: 18, steepness: 0.14, speedMul: 1.0 },
  { dirDeg: -50, wavelength: 11, steepness: 0.12, speedMul: 1.0 },
  { dirDeg: 35, wavelength: 6.5, steepness: 0.1, speedMul: 1.0 },
  { dirDeg: -80, wavelength: 4.1, steepness: 0.08, speedMul: 1.0 },
  { dirDeg: 10, wavelength: 2.6, steepness: 0.06, speedMul: 1.0 },
  { dirDeg: 100, wavelength: 1.7, steepness: 0.05, speedMul: 1.0 },
];

export const MAX_WAVES = WAVES.length;

/** 전체 진폭 배율: 명세 파라미터 그대로면 합성 진폭이 약 3.3m라 너무 거칠다(docs/DECISIONS.md) */
export const WAVE_AMP = 0.5;

export interface WaveParams {
  dx: number;
  dz: number;
  k: number;
  c: number;
  a: number;
}

/** 파도 방향: dirDeg는 +X(동)에서 -Z(북) 쪽으로 반시계 */
export const WAVE_PARAMS: WaveParams[] = WAVES.map((w) => {
  const r = (w.dirDeg * Math.PI) / 180;
  const k = (2 * Math.PI) / w.wavelength;
  return { dx: Math.cos(r), dz: -Math.sin(r), k, c: Math.sqrt(9.8 / k) * w.speedMul, a: (w.steepness / k) * WAVE_AMP };
});

/** 최대 파고(모든 파도 진폭 합) */
export const MAX_HEIGHT = WAVE_PARAMS.reduce((s, w) => s + w.a, 0);

/** 해안 감쇠 계수 */
export function coastDamping(coastUnits: number): number {
  const t = Math.min(1, Math.max(0, coastUnits / 40));
  return t * t * (3 - 2 * t);
}

export const waveState = {
  /** 누적 위상(라디안) */
  phase: new Float32Array(MAX_WAVES),
  count: 6,
};

/** rebase: 로컬 좌표가 -Δ 이동하므로 위상에 k*(D·Δ)를 더한다 */
export function accumulatePhase(dx: number, dz: number): void {
  for (let i = 0; i < MAX_WAVES; i++) {
    const w = WAVE_PARAMS[i];
    const v = waveState.phase[i] + w.k * (w.dx * dx + w.dz * dz);
    waveState.phase[i] = v % (Math.PI * 2);
  }
}

const tmp = { x: 0, y: 0, z: 0 };

/** 기준점 (x,z)에서의 변위 */
export function displacement(
  x: number,
  z: number,
  t: number,
  count: number,
  amp: number,
  out: { x: number; y: number; z: number },
): void {
  out.x = 0;
  out.y = 0;
  out.z = 0;
  for (let i = 0; i < count; i++) {
    const w = WAVE_PARAMS[i];
    const f = w.k * (w.dx * x + w.dz * z) - w.c * t + waveState.phase[i];
    const a = w.a * amp;
    const cf = Math.cos(f);
    out.x += w.dx * a * cf;
    out.y += a * Math.sin(f);
    out.z += w.dz * a * cf;
  }
}

/**
 * 수면 높이(x,z). Gerstner는 수평 변위가 있으므로 고정점 반복 2회로
 * "변위 후 (x,z)에 오는 기준점"을 찾는다.
 */
export function waveHeight(x: number, z: number, t: number, count = waveState.count, amp = 1): number {
  let px = x;
  let pz = z;
  for (let it = 0; it < 2; it++) {
    displacement(px, pz, t, count, amp, tmp);
    px = x - tmp.x;
    pz = z - tmp.z;
  }
  displacement(px, pz, t, count, amp, tmp);
  return tmp.y;
}
