/**
 * 우주 모드 순수 수학(렌더 의존 없음, 단위 테스트 대상).
 *
 * 좌표계: 지구 중심이 원점, 반지름 SPACE.earthR(u). 지구는 회전하지 않는다.
 * 지리 → 방향 벡터: d = (cos lat · sin lon, sin lat, cos lat · cos lon)
 *   동쪽 E = (cos lon, 0, −sin lon), 북쪽 N = (−sin lat · sin lon, cos lat, −sin lat · cos lon), 위 U = d
 *   (E × N = U, 오른손 좌표계). 지구 셰이더도 같은 식으로 위경도를 되찾는다.
 */
import type { Geo } from '@/src/world/geo';
import { resolveSun, sunDirection, type SkyMode } from '@/src/world/sun';

export const SPACE = {
  /** 지구 반지름(u). 1u ≈ 6.371km */
  earthR: 1000,
  kmPerUnit: 6.371,
  /** 발사 직후 고도(u) */
  launchAlt: 90,
  /** 이 고도(u) 아래로 내려오면 대기권 진입(지구로 복귀) */
  reenterAlt: 14,
  /** 달: 중심 거리/반지름(u). 지구에서 크게 보이도록 가깝게(표면 사이 약 3,400km). 찾기 쉽게 행성들을 키웠다(지구 1000) */
  moonDist: 1900,
  moonR: 360,
  /** 화성: 중심 거리/반지름(u). 달보다 멀지만 Q 돌진으로 6초쯤(표면 사이 약 15,500km) */
  marsDist: 4000,
  marsR: 560,
  /** 왁뿌 행성: 중심 거리/반지름(u). 달과 화성 사이 거리 */
  wakppuDist: 3000,
  wakppuR: 460,
  /** 리듬 행성: 중심 거리/반지름(u) */
  rhythmDist: 3300,
  rhythmR: 480,
  /** 별자리 조각을 둘 수 있는 가장 먼 거리(u) */
  maxFragDist: 4200,
  /** 이동 속도(u/s). cruise: Q 돌진 */
  speed: { base: 34, fast: 240, cruise: 420 },
  /** 달 걷기: 골반 높이(u), 착지 판정 거리, 속도(걷기·Shift 달리기·Q 질주), 중력, 점프, 이 높이 넘게 올라가면 다시 우주 유영 */
  walk: { stand: 1.0, landGap: 1.7, speed: 3.2, run: 7, sprint: 15, gravity: 4, jumpV: 4.4, thrust: 5.2, liftoffH: 12 },
  /** 돌진은 달 표면 이 거리(u) 안에서 자동으로 멈춘다. 감속 거리(속도/4 ≈ 105u)보다 넉넉하게 */
  cruiseMoonStop: 200,
  /** 감쇠: 입력 중 / 입력 없음(우주라서 오래 미끄러진다) */
  k: 1.6,
  stopK: 0.28,
} as const;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

const RAD = Math.PI / 180;

/** 경위도(도) → 단위 방향 벡터 */
export function geoToDir(g: Geo, out: Vec3): Vec3 {
  const lat = g.lat * RAD;
  const lon = g.lon * RAD;
  const c = Math.cos(lat);
  out.x = c * Math.sin(lon);
  out.y = Math.sin(lat);
  out.z = c * Math.cos(lon);
  return out;
}

/** 위치 벡터(길이 무관) → 경위도(도). 영벡터면 (0, 0) */
export function dirToGeo(x: number, y: number, z: number, out: Geo): Geo {
  const len = Math.hypot(x, y, z);
  if (len < 1e-9) {
    out.lat = 0;
    out.lon = 0;
    return out;
  }
  out.lat = Math.asin(Math.max(-1, Math.min(1, y / len))) / RAD;
  out.lon = Math.atan2(x, z) / RAD;
  return out;
}

/** 지표면 위 고도(u) */
export function altitudeOf(p: Vec3): number {
  return Math.hypot(p.x, p.y, p.z) - SPACE.earthR;
}

/** 고도(u) → km */
export const unitsToKm = (u: number): number => u * SPACE.kmPerUnit;

/** 지리 좌표 위 고도 alt(u) 지점의 위치 */
export function positionAbove(g: Geo, alt: number, out: Vec3): Vec3 {
  geoToDir(g, out);
  const r = SPACE.earthR + alt;
  out.x *= r;
  out.y *= r;
  out.z *= r;
  return out;
}

/**
 * 태양 방향(지구 고정 좌표). 발사 지점의 지역 태양 고도/방위(sun.ts)를 동·북·위 기저로 옮긴다.
 * 그래서 우주에서 보는 낮/밤 경계가 방금 떠나온 바다의 시각과 일치한다.
 */
export function sunDirectionAt(mode: SkyMode, now: Date, g: Geo, hourOverride: number | null, out: Vec3): Vec3 {
  const local = { x: 0, y: 0, z: 0 };
  sunDirection(resolveSun(mode, now, g.lat, g.lon, hourOverride), local);
  const lat = g.lat * RAD;
  const lon = g.lon * RAD;
  const ex = Math.cos(lon);
  const ez = -Math.sin(lon);
  const nx = -Math.sin(lat) * Math.sin(lon);
  const ny = Math.cos(lat);
  const nz = -Math.sin(lat) * Math.cos(lon);
  const d = geoToDir(g, { x: 0, y: 0, z: 0 });
  // 로컬: +X 동, +Y 위, −Z 북
  const north = -local.z;
  out.x = local.x * ex + north * nx + local.y * d.x;
  out.y = north * ny + local.y * d.y;
  out.z = local.x * ez + north * nz + local.y * d.z;
  return out;
}

/**
 * 달 중심(지구 고정 좌표). 모든 사람이 같은 달(과 달토끼)을 보도록 고정된 방향에 둔다
 * (북위 18°, 동경 135° 상공: 한국·일본에서 발사하면 동쪽 하늘에 보인다). 위상은 실제 태양 방향에 따라 바뀐다.
 */
export const MOON_GEO: Geo = { lat: 18, lon: 135 };

export function moonCenter(out: Vec3): Vec3 {
  return positionAbove(MOON_GEO, SPACE.moonDist - SPACE.earthR, out);
}

/**
 * 화성 중심(지구 고정 좌표). 달 반대쪽 하늘(남위 12°, 서경 60° 상공: 남아메리카 위)에 고정해
 * 달과 겹쳐 보이지 않고, 모두 같은 자리에서 일론 머스크를 만난다.
 */
export const MARS_GEO: Geo = { lat: -12, lon: -60 };

export function marsCenter(out: Vec3): Vec3 {
  return positionAbove(MARS_GEO, SPACE.marsDist - SPACE.earthR, out);
}

/**
 * 왁뿌 행성 중심. 북태평양 상공(북위 40°, 서경 150°)에 고정: 달(동쪽 하늘)·화성(남아메리카 위)과 떨어진 북쪽 하늘.
 * 표면 전체가 왁뿌볼(얇은 왁스 껍질 + 말랑한 속)이라 밟으면 빠지직 갈라진다.
 */
export const WAKPPU_GEO: Geo = { lat: 40, lon: -150 };

export function wakppuCenter(out: Vec3): Vec3 {
  return positionAbove(WAKPPU_GEO, SPACE.wakppuDist - SPACE.earthR, out);
}

/** 리듬 행성 중심: 인도양 남쪽 상공(남위 40°, 동경 60°). 지구 쪽 면에 리듬 게임 무대와 1등 전광판 */
export const RHYTHM_GEO: Geo = { lat: -40, lon: 60 };

export function rhythmCenter(out: Vec3): Vec3 {
  return positionAbove(RHYTHM_GEO, SPACE.rhythmDist - SPACE.earthR, out);
}

/** 걸을 수 있는 천체 */
export type Ground = 'moon' | 'mars' | 'wakppu' | 'rhythm';
export const GROUNDS: readonly Ground[] = ['moon', 'mars', 'wakppu', 'rhythm'];
const GROUND_R: Record<Ground, number> = { moon: SPACE.moonR, mars: SPACE.marsR, wakppu: SPACE.wakppuR, rhythm: SPACE.rhythmR };
export const groundRadius = (g: Ground): number => GROUND_R[g];

/**
 * 구 표면 위 지역 좌표계(오른쪽 R, 위 n, 뒤 B = R × n). 카메라 yaw/pitch를 이 기준으로 해석하면
 * 바다 카메라와 같은 규약(오프셋 = R·sin yaw·cos p + n·sin p + B·cos yaw·cos p)이 된다.
 * R = normalize(Y × n), 극에서는 X 기준. moonSpot(rabbitState)과 같은 축이다.
 */
export interface Frame {
  r: Vec3;
  n: Vec3;
  b: Vec3;
}

export function localFrame(nx: number, ny: number, nz: number, out: Frame): Frame {
  const nl = Math.hypot(nx, ny, nz) || 1;
  const n = out.n;
  n.x = nx / nl;
  n.y = ny / nl;
  n.z = nz / nl;
  let rx = n.z;
  let ry = 0;
  let rz = -n.x;
  let rl = Math.hypot(rx, ry, rz);
  if (rl < 1e-4) {
    rx = 0;
    ry = -n.z;
    rz = n.y;
    rl = Math.hypot(rx, ry, rz) || 1;
  }
  out.r.x = rx / rl;
  out.r.y = ry / rl;
  out.r.z = rz / rl;
  const r = out.r;
  out.b.x = r.y * n.z - r.z * n.y;
  out.b.y = r.z * n.x - r.x * n.z;
  out.b.z = r.x * n.y - r.y * n.x;
  return out;
}

export const createFrame = (): Frame => ({ r: { x: 1, y: 0, z: 0 }, n: { x: 0, y: 1, z: 0 }, b: { x: 0, y: 0, z: 1 } });

/** 월드 기준 카메라 오프셋 방향(yaw, pitch) → 단위 벡터 */
export function viewDir(yaw: number, pitch: number, f: Frame | null, out: Vec3): Vec3 {
  const cp = Math.cos(pitch);
  const lx = Math.sin(yaw) * cp;
  const ly = Math.sin(pitch);
  const lz = Math.cos(yaw) * cp;
  if (!f) {
    out.x = lx;
    out.y = ly;
    out.z = lz;
    return out;
  }
  out.x = f.r.x * lx + f.n.x * ly + f.b.x * lz;
  out.y = f.r.y * lx + f.n.y * ly + f.b.y * lz;
  out.z = f.r.z * lx + f.n.z * ly + f.b.z * lz;
  return out;
}

/** 방향 벡터 → (yaw, pitch). f가 있으면 그 지역 좌표계 기준. 걷기 ↔ 유영 전환 때 카메라가 튀지 않게 쓴다 */
export function dirToView(d: Vec3, f: Frame | null, out: { yaw: number; pitch: number }): { yaw: number; pitch: number } {
  let lx = d.x;
  let ly = d.y;
  let lz = d.z;
  if (f) {
    lx = d.x * f.r.x + d.y * f.r.y + d.z * f.r.z;
    ly = d.x * f.n.x + d.y * f.n.y + d.z * f.n.z;
    lz = d.x * f.b.x + d.y * f.b.y + d.z * f.b.z;
  }
  const l = Math.hypot(lx, ly, lz) || 1;
  out.pitch = Math.asin(Math.max(-1, Math.min(1, ly / l)));
  out.yaw = Math.atan2(lx, lz);
  return out;
}
