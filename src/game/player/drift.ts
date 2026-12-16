/**
 * 바람 표류(순수 로직, 05 문서 4.5 / 01 문서). 가만히 있어도 바람이 불어가는 쪽으로 천천히 떠밀린다.
 *
 * - 세기 = 풍속(m/s) × 0.09 × exp(−깊이/5), 최대 1.8u/s. 실제 해양 표류(풍속의 약 3%)는
 *   게임 축척(1u = 1m, 카메라 7u)에서 거의 안 보여 의도적으로 3배 과장했다(DECISIONS).
 * - 방향 = 풍향(불어오는 쪽) + 180°. 이 프로젝트의 날씨 windDir/waveDir은 이미 "진행(불어가는) 방향"이라
 *   그대로 쓰고, 파향과 7:3(바람:너울)으로 섞는다.
 * - 지리 좌표 기반 저주파 노이즈로 방향 ±20°, 세기 ±30% 흔들림(컨베이어벨트 느낌 금지).
 * - 파도 마루에서 빠르고 골에서 느리게: Gerstner 입자의 수평 궤도 속도는 파 진행 방향으로 ω·η
 *   (η = 수면 높이)이므로 그 30%를 더한다.
 * - 해안 15u 안에서는 0으로 페이드(육지에 밀착되지 않게). 충돌 로직은 PlayerController 그대로.
 */
import { clamp, fbm, lerpAngle, smoothstep } from '@/src/lib/math';

export const DRIFT = {
  /** u/s per (m/s) */
  perWind: 0.09,
  max: 1.8,
  /** 깊이 감쇠 길이(u) */
  depthScale: 5,
  /** 해안 페이드 거리(u) */
  coastFade: 15,
  /** 바람:너울 = 7:3 */
  windShare: 0.7,
  /** 방향 흔들림 ±20° */
  dirJitter: (20 * Math.PI) / 180,
  /** 세기 흔들림 ±30% */
  strengthJitter: 0.3,
  /** Gerstner 수평 궤도 속도 반영 비율 */
  orbitalShare: 0.3,
  /** 헤엄치는 중 적용 비율 */
  swimShare: 0.4,
  /** 이 시간(초) 이상 입력 없이 표류하면 캡션 */
  captionSec: 2,
  /** 캡션을 띄울 최소 표류 속도(u/s) */
  captionMinSpeed: 0.15,
  /** 몸 yaw를 바람 쪽으로 돌리는 감쇠 계수(1/s): 약 4초에 걸쳐 돈다 */
  yawLambda: 0.8,
} as const;

/** 깊이 감쇠: 수면(깊이 ≤ 0) 1, 깊이 10이면 약 0.14, 20이면 0.02 */
export const depthAttenuation = (depth: number): number => Math.exp(-Math.max(0, depth) / DRIFT.depthScale);

/** 해안 페이드: 해안 거리 0 → 0, 15u 이상 → 1 */
export const coastFadeFactor = (coastUnits: number): number => smoothstep(0, DRIFT.coastFade, coastUnits);

/** 기본 표류 속도(u/s): 노이즈·해안 제외 */
export function driftSpeed(windMs: number, depth: number): number {
  return Math.min(DRIFT.max, Math.max(0, windMs) * DRIFT.perWind * depthAttenuation(depth));
}

/** 기상 관례 풍향(바람이 불어오는 방향) → 표류 방향(불어가는 방향) */
export const downwindFromWindFrom = (windFrom: number): number => windFrom + Math.PI;

/** 표류 방향(라디안, +X에서 −Z(북)쪽으로 반시계): 바람 진행 방향과 파향을 7:3으로 */
export const driftHeading = (windTo: number, waveDir: number): number => lerpAngle(waveDir, windTo, DRIFT.windShare);

/** 날씨 각도 → 로컬 xz 단위 벡터(북 = −Z) */
export function dirToXZ(angle: number, out: { x: number; z: number }): { x: number; z: number } {
  out.x = Math.cos(angle);
  out.z = -Math.sin(angle);
  return out;
}

/** 표류 노이즈 n1(방향), n2(세기) ∈ 약 [−1, 1]. 지리 좌표(약 300m 주기) + 느린 시간 변화 */
export function driftNoise(lon: number, lat: number, tSec: number, out: { dir: number; str: number }): { dir: number; str: number } {
  const x = lon * 3.3;
  const y = lat * 3.3;
  out.dir = fbm(x + tSec * 0.031, y - tSec * 0.017, 2);
  out.str = fbm(y + 17.3 - tSec * 0.023, x + 41.7 + tSec * 0.013, 2);
  return out;
}

export interface DriftInput {
  /** 풍속(m/s) */
  wind: number;
  /** 바람 진행(불어가는) 방향 */
  windDir: number;
  /** 파도 진행 방향 */
  waveDir: number;
  /** 파도 주기(s) */
  period: number;
  /** 플레이어 위치의 수면 높이 η(u) */
  eta: number;
  /** 수면 아래 깊이(u, 양수 = 수중) */
  depth: number;
  /** 해안 거리(u) */
  coastUnits: number;
  /** driftNoise 결과 */
  noiseDir: number;
  noiseStr: number;
}

const tmpDir = { x: 0, z: 0 };

/** 표류 속도 벡터(u/s). out.speed는 수평 크기 */
export function computeDrift(inp: DriftInput, out: { x: number; z: number; speed: number }): { x: number; z: number; speed: number } {
  const att = depthAttenuation(inp.depth);
  const fade = coastFadeFactor(inp.coastUnits);
  const base = Math.max(0, inp.wind) * DRIFT.perWind * att;
  const s = clamp(base * (1 + DRIFT.strengthJitter * clamp(inp.noiseStr, -1, 1)), 0, DRIFT.max) * fade;
  const h = driftHeading(inp.windDir, inp.waveDir) + DRIFT.dirJitter * clamp(inp.noiseDir, -1, 1);
  dirToXZ(h, tmpDir);
  let x = tmpDir.x * s;
  let z = tmpDir.z * s;
  // 파도 마루(η>0)에서 진행 방향으로 빨라지고 골(η<0)에서 느려진다
  if (inp.period > 0.1 && base > 0) {
    const omega = (2 * Math.PI) / inp.period;
    const orb = DRIFT.orbitalShare * omega * inp.eta * att * fade;
    dirToXZ(inp.waveDir, tmpDir);
    x += tmpDir.x * orb;
    z += tmpDir.z * orb;
  }
  // 궤도 속도를 더해도 최대치를 넘지 않게
  const len = Math.hypot(x, z);
  if (len > DRIFT.max) {
    x *= DRIFT.max / len;
    z *= DRIFT.max / len;
  }
  out.x = x;
  out.z = z;
  out.speed = Math.min(len, DRIFT.max);
  return out;
}

/** 입력 상태별 적용 비율: 입력 없음 1, 헤엄 중 0.4, 물살 타기·꺼짐 0 */
export function driftApply(enabled: boolean, hasInput: boolean, cruising: boolean): number {
  if (!enabled || cruising) return 0;
  return hasInput ? DRIFT.swimShare : 1;
}

/** 바람 진행 방향 → 그쪽을 바라보는 아바타 yaw(heading = atan2(−vx, −vz)) */
export function yawToward(angle: number): number {
  dirToXZ(angle, tmpDir);
  return Math.atan2(-tmpDir.x, -tmpDir.z);
}

/** 날씨 칩 화살표의 화면 회전(라디안, CSS rotate 시계방향 +): 화면 위 = 카메라 전방 */
export function screenArrowAngle(windTo: number, camYaw: number): number {
  // 카메라 전방 = (−sin yaw, −cos yaw), 오른쪽 = (cos yaw, −sin yaw)
  dirToXZ(windTo, tmpDir);
  const fwd = -Math.sin(camYaw) * tmpDir.x - Math.cos(camYaw) * tmpDir.z;
  const right = Math.cos(camYaw) * tmpDir.x - Math.sin(camYaw) * tmpDir.z;
  return Math.atan2(right, fwd);
}
