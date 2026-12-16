/**
 * 원격 피어 스냅샷 보간(06 문서 7절, 순수 로직).
 * 렌더 시각 = now − 180ms. 두 스냅샷 사이 선형 보간(yaw 최단 각도, 경도 wrap),
 * 스냅샷이 모자라면 마지막 속도로 최대 400ms 외삽 후 정지. 지리 → 로컬 변환은 보간 후에 한다.
 */
import { DEG, unitsPerDegLon } from '@/src/world/geo';
import { SPEED } from '@/src/lib/constants';

export const INTERP = {
  delayMs: 180,
  maxExtrapMs: 400,
  capacity: 20,
  /** 이 거리(u)를 (속도 상한 × 시간 × 1.5)보다 크게 넘으면 순간이동으로 보고 보간하지 않는다 */
  teleportSlack: 1.5,
} as const;

export interface Snapshot {
  /** 도착 시각(ms) */
  t: number;
  lon: number;
  lat: number;
  y: number;
  yaw: number;
  pitch: number;
  vx: number;
  vy: number;
  vz: number;
  stroke: number;
  /** 직전 스냅샷에서 순간이동했는가 */
  jump: boolean;
}

export interface Sample {
  lon: number;
  lat: number;
  y: number;
  yaw: number;
  pitch: number;
  vx: number;
  vy: number;
  vz: number;
  stroke: number;
  /** 외삽 중인가 */
  extrapolated: boolean;
  /** 이번 샘플에서 순간이동이 일어났는가(거품 연출용) */
  jumped: boolean;
}

export const createSample = (): Sample => ({ lon: 0, lat: 0, y: 0, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0, stroke: 0, extrapolated: false, jumped: false });

/** 경도 차이 b − a를 (−180, 180]로 */
export function lonDelta(a: number, b: number): number {
  let d = (b - a) % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

export function wrapLon180(lon: number): number {
  let l = ((lon + 180) % 360 + 360) % 360 - 180;
  if (l === -180) l = 180;
  return l;
}

export function lerpLon(a: number, b: number, t: number): number {
  return wrapLon180(a + lonDelta(a, b) * t);
}

export function lerpAngleRad(a: number, b: number, t: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/** 두 지점 사이 수평 거리(u, 로컬 근사) */
export function geoDistU(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const dx = lonDelta(lon1, lon2) * unitsPerDegLon((lat1 + lat2) / 2);
  const dz = (lat2 - lat1) * DEG;
  return Math.hypot(dx, dz);
}

export class SnapshotBuffer {
  private buf: Snapshot[] = [];

  get size(): number {
    return this.buf.length;
  }

  get last(): Snapshot | undefined {
    return this.buf[this.buf.length - 1];
  }

  push(s: Omit<Snapshot, 'jump'>): void {
    const prev = this.last;
    if (prev && s.t < prev.t) return; // 늦게 온 것은 버린다(seq로도 걸러지지만 방어)
    let jump = false;
    if (prev) {
      const dt = Math.max(0.05, (s.t - prev.t) / 1000);
      const limit = SPEED.cruise * dt * INTERP.teleportSlack + 5;
      jump = geoDistU(prev.lon, prev.lat, s.lon, s.lat) > limit || Math.abs(s.y - prev.y) > limit;
    }
    this.buf.push({ ...s, jump });
    if (this.buf.length > INTERP.capacity) this.buf.shift();
  }

  /** renderTime(ms) 시점 샘플. 스냅샷이 없으면 false */
  sample(renderTime: number, out: Sample): boolean {
    const b = this.buf;
    if (b.length === 0) return false;
    out.jumped = false;
    // renderTime 이하 마지막 스냅샷
    let i = b.length - 1;
    while (i > 0 && b[i].t > renderTime) i--;
    const a = b[i];
    const next = b[i + 1];
    if (renderTime < a.t) {
      // 가장 오래된 것보다 이전: 첫 스냅샷 그대로
      copy(a, out);
      out.extrapolated = false;
      return true;
    }
    if (next) {
      if (next.jump) {
        // 순간이동: 보간하지 않고 다음 스냅샷 시각에 바로 옮긴다
        copy(a, out);
        out.extrapolated = false;
        return true;
      }
      const t = (renderTime - a.t) / Math.max(1, next.t - a.t);
      out.lon = lerpLon(a.lon, next.lon, t);
      out.lat = a.lat + (next.lat - a.lat) * t;
      out.y = a.y + (next.y - a.y) * t;
      out.yaw = lerpAngleRad(a.yaw, next.yaw, t);
      out.pitch = a.pitch + (next.pitch - a.pitch) * t;
      out.vx = a.vx + (next.vx - a.vx) * t;
      out.vy = a.vy + (next.vy - a.vy) * t;
      out.vz = a.vz + (next.vz - a.vz) * t;
      out.stroke = t < 0.5 ? a.stroke : next.stroke;
      out.extrapolated = false;
      if (i > 0 && a.jump && renderTime - a.t < 50) out.jumped = true;
      return true;
    }
    // 외삽: 마지막 속도로 최대 400ms, 그다음은 정지
    const dt = Math.min(INTERP.maxExtrapMs, renderTime - a.t) / 1000;
    copy(a, out);
    out.lon = wrapLon180(a.lon + (a.vx * dt) / unitsPerDegLon(a.lat));
    out.lat = a.lat - (a.vz * dt) / DEG;
    out.y = a.y + a.vy * dt;
    out.extrapolated = renderTime - a.t > 0;
    if (renderTime - a.t > INTERP.maxExtrapMs) out.vx = out.vy = out.vz = 0;
    return true;
  }

  clear(): void {
    this.buf = [];
  }
}

function copy(s: Snapshot, out: Sample): void {
  out.lon = s.lon;
  out.lat = s.lat;
  out.y = s.y;
  out.yaw = s.yaw;
  out.pitch = s.pitch;
  out.vx = s.vx;
  out.vy = s.vy;
  out.vz = s.vz;
  out.stroke = s.stroke;
}
