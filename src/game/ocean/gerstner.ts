/**
 * Gerstner 파도: CPU와 GPU(shaders/water.ts)가 같은 파라미터와 같은 식을 쓴다.
 * 파도 세트는 날씨(src/weather/waveParams.ts)에서 매 프레임 만들어지고,
 * 위상은 f = k·(D·(xz - anchor)) + phase[i] (WavePhaseTracker가 적분/동기화).
 *
 * 최종 진폭 = 날씨 파고 × coastFactor(해안 거리) × setFactor(공간 변화) × modFactor(파별 저주파 변조)
 * CPU는 진폭이 큰 앞 CPU_WAVES(6)개만, GPU는 프리셋 개수(8/12/16) 전부를 쓴다.
 */
import {
  WAVE_COUNT,
  WavePhaseTracker,
  buildWaves,
  coastFactor,
  coastSteepness,
  createWaveSet,
  setFactor,
  type WaveInput,
} from '@/src/weather/waveParams';
import { AMP_WOBBLE, CPU_WAVES, MOD_MAX, WAVE_COUNT as SLOT_COUNT, modFactor, modNoise } from './spectrum';

export const MAX_WAVES = WAVE_COUNT;

/** 현재 파도 세트(날씨에서 갱신) */
export const waveSet = createWaveSet();
buildWaves({ hs: 0.6, period: 6, wind: 3, waveDir: 0.35, windDir: 0.5 }, waveSet);

export const phaseTracker = new WavePhaseTracker();

export const waveState = {
  /** 사용 중인 파도 수(프리셋) */
  count: 6,
  /** 위상 기준점(로컬 좌표). 보통 플레이어 근처 */
  anchorX: 0,
  anchorZ: 0,
  /** 세트파 위상 3개 */
  setPhase: new Float64Array(3),
  /** 파별 공간 변조 노이즈 위상 4개(spectrum.modPhases) */
  modPhase: new Float64Array(4),
  /** 파별 시간 흔들림(spectrum.waveWobble): 진폭 배율, 위상 오프셋 — CPU/GPU 공통 */
  ampWob: new Float64Array(SLOT_COUNT).fill(1),
  phaseWob: new Float64Array(SLOT_COUNT),
  /** 수평 변위 배율 상한: 해안 가파름×공간 변화(최대 1.25)×파별 변조(최대 1.4)×흔들림(최대 1.18)까지 곱해도 Σ Q·k·a ≤ 0.95 */
  chopCap: 1,
};

function updateChopCap(): void {
  let ka = 0;
  for (let i = 0; i < MAX_WAVES; i++) ka += waveSet.k[i] * waveSet.a[i];
  waveState.chopCap = ka > 0 ? 0.95 / (ka * 1.25 * MOD_MAX * (1 + AMP_WOBBLE)) : 1;
}
updateChopCap();

export function setWaveWeather(inp: WaveInput): void {
  buildWaves(inp, waveSet);
  updateChopCap();
}

/** 기준점 이동(플레이어 추적, rebase): 위상을 누적해 파도가 튀지 않게 */
export function moveAnchor(x: number, z: number): void {
  const dx = x - waveState.anchorX;
  const dz = z - waveState.anchorZ;
  if (dx === 0 && dz === 0) return;
  phaseTracker.shift(waveSet, dx, dz);
  waveState.anchorX = x;
  waveState.anchorZ = z;
}

/** rebase: 로컬 좌표가 -Δ 이동하므로 기준점도 같이 옮긴다(위상 불변) */
export function rebaseAnchor(dx: number, dz: number): void {
  waveState.anchorX -= dx;
  waveState.anchorZ -= dz;
}

/** 위치별 진폭/가파름 배율 */
export function ampAt(x: number, z: number, coastUnits: number): number {
  return coastFactor(coastUnits) * setFactor(x, z, waveState.setPhase);
}

const tmp = { x: 0, y: 0, z: 0 };
const nz = { n1: 0, n2: 0 };

/** 기준점 (x,z)에서의 변위. amp: 진폭 배율, steep: 수평 변위 배율 */
export function displacement(
  x: number,
  z: number,
  count: number,
  amp: number,
  steep: number,
  out: { x: number; y: number; z: number },
): void {
  out.x = 0;
  out.y = 0;
  out.z = 0;
  const ws = waveSet;
  const ax = waveState.anchorX;
  const az = waveState.anchorZ;
  const ph = phaseTracker.phase;
  const aw = waveState.ampWob;
  const pw = waveState.phaseWob;
  modNoise(x, z, waveState.modPhase, nz);
  const n = Math.min(count, CPU_WAVES);
  for (let j = 0; j < n; j++) {
    const i = ws.order[j];
    const f = ws.k[i] * (ws.dx[i] * (x - ax) + ws.dz[i] * (z - az)) + ph[i] + pw[i];
    const a = ws.a[i] * aw[i] * amp * modFactor(i, nz.n1, nz.n2);
    const h = Math.min(waveState.chopCap, ws.q[i] * steep) * a * Math.cos(f);
    out.x += ws.dx[i] * h;
    out.y += a * Math.sin(f);
    out.z += ws.dz[i] * h;
  }
}

/**
 * 수면 높이(x,z). Gerstner는 수평 변위가 있으므로 고정점 반복 2회로
 * "변위 후 (x,z)에 오는 기준점"을 찾는다.
 */
export function waveHeight(x: number, z: number, count = waveState.count, amp = 1, steep = 1): number {
  let px = x;
  let pz = z;
  for (let it = 0; it < 2; it++) {
    displacement(px, pz, count, amp, steep, tmp);
    px = x - tmp.x;
    pz = z - tmp.z;
  }
  displacement(px, pz, count, amp, steep, tmp);
  return tmp.y;
}

export { coastSteepness };
