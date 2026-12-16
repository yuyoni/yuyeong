/**
 * 나침반 계산(순수). 방위각은 북쪽 0°, 시계 방향(동 90°).
 * 로컬 좌표: 동 = +X, 북 = −Z. 카메라·플레이어의 전방은 (−sin yaw, −cos yaw)이므로 방위각 = −yaw.
 */
const TAU = Math.PI * 2;
export const OCTANTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
export type Octant = (typeof OCTANTS)[number];

/** 각도(도)를 [0, 360)으로 */
export function norm360(deg: number): number {
  const d = deg % 360;
  const r = d < 0 ? d + 360 : d;
  return r === 360 || Object.is(r, -0) ? 0 : r;
}

/** 각도(도)를 (−180, 180]으로 */
export function norm180(deg: number): number {
  const d = norm360(deg);
  return d > 180 ? d - 360 : d;
}

/** yaw(라디안, 카메라 input.yaw 또는 player.heading) → 방위각(도) */
export function bearingFromYaw(yaw: number): number {
  return norm360((-yaw * 180) / Math.PI);
}

/** 로컬 방향 벡터(x 동, z 남) → 방위각(도) */
export function bearingFromXZ(x: number, z: number): number {
  return norm360((Math.atan2(x, -z) * 180) / Math.PI);
}

export function octant(bearing: number): Octant {
  return OCTANTS[Math.round(norm360(bearing) / 45) % 8];
}

/** "NE 42°" */
export function formatBearing(bearing: number): string {
  const b = Math.round(norm360(bearing)) % 360;
  return `${octant(b)} ${b}°`;
}

/** 기준 방위(카메라) 대비 상대 각도(도, (−180, 180], +면 오른쪽) */
export function relativeBearing(target: number, ref: number): number {
  return norm180(target - ref);
}

/** 두 지리 좌표 사이 방위각(도, 짧은 거리 평면 근사, 경도 wrap) */
export function bearingBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  let dLon = (lon2 - lon1) % 360;
  if (dLon > 180) dLon -= 360;
  if (dLon <= -180) dLon += 360;
  const east = dLon * Math.cos((((lat1 + lat2) / 2) * Math.PI) / 180);
  const north = lat2 - lat1;
  return norm360((Math.atan2(east, north) * 180) / Math.PI);
}

/** 북쪽을 바라보는 가장 가까운 yaw(현재 yaw에서 최단 회전) */
export function northYaw(yaw: number): number {
  return Math.round(yaw / TAU) * TAU;
}

/** 0.6초 회전용 easeInOut(0..1) */
export function easeInOut(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
}

/**
 * 방위 스트립 눈금: 기준 방위 ±range 안의 step° 눈금을 out에 (상대각, 방위) 쌍으로 채운다.
 * 반환: 눈금 개수
 */
export function stripTicks(ref: number, range: number, step: number, out: { rel: number; deg: number }[]): number {
  let n = 0;
  const start = Math.ceil((ref - range) / step) * step;
  for (let d = start; d <= ref + range + 1e-9; d += step) {
    const slot = out[n] ?? (out[n] = { rel: 0, deg: 0 });
    slot.rel = d - ref;
    slot.deg = norm360(d);
    n++;
  }
  return n;
}

/**
 * 나침반·방위 스트립 공통 모델(둘이 어긋나지 않게 같은 카메라 방위 하나에서 계산).
 * - 기준 방위 = 카메라가 보는 방향(input.yaw → bearingFromYaw). three.js −Z = 북.
 * - 다이얼 회전 = −cam(화면 위 = 카메라 방향), 바늘 = 몸 방향 − cam, 캡션 = 카메라 방위.
 * - 스트립 중앙 = cam, 눈금 상대각 = 방위 − cam.
 */
export interface CompassView {
  /** 카메라 방위(도) */
  cam: number;
  /** 다이얼 회전(도, SVG rotate) */
  dialRot: number;
  /** 바늘 회전(도): 진행 방향의 화면 기준 각도 */
  needleRot: number;
  /** 캡션 "NE 42°" (카메라 방위) */
  caption: string;
}

export function compassView(camYaw: number, headYaw: number, out: CompassView): CompassView {
  const cam = bearingFromYaw(camYaw);
  out.cam = cam;
  out.dialRot = -cam;
  out.needleRot = norm180(bearingFromYaw(headYaw) - cam);
  out.caption = formatBearing(cam);
  return out;
}

/** 방위 deg의 글자가 화면에서 놓이는 각도(도, 0 = 위/스트립 중앙, +면 오른쪽). 다이얼과 스트립이 같은 값을 쓴다 */
export function screenAngle(deg: number, camYaw: number): number {
  return relativeBearing(deg, bearingFromYaw(camYaw));
}

/** 화면 위(다이얼)·스트립 중앙에 오는 8방위 글자 */
export function facingOctant(camYaw: number): Octant {
  return octant(bearingFromYaw(camYaw));
}
