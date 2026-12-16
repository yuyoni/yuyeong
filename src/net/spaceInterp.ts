/**
 * 우주 피어 스냅샷 보간(순수 로직). 바다용 SnapshotBuffer와 같은 규칙:
 * 렌더 시각 = now − 180ms, 두 스냅샷 사이 선형 보간(yaw 최단 각도), 모자라면 마지막 속도로 최대 400ms 외삽.
 * 좌표가 지구 중심 3D라 경도 wrap이 없다.
 */
import { INTERP, lerpAngleRad } from './interpolation';

export interface SpaceSnapshot {
  t: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  vx: number;
  vy: number;
  vz: number;
  stroke: number;
}

export type SpaceSample = Omit<SpaceSnapshot, 't'>;

export const createSpaceSample = (): SpaceSample => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0, stroke: 3 });

function copy(s: SpaceSnapshot, out: SpaceSample): void {
  out.x = s.x;
  out.y = s.y;
  out.z = s.z;
  out.yaw = s.yaw;
  out.pitch = s.pitch;
  out.vx = s.vx;
  out.vy = s.vy;
  out.vz = s.vz;
  out.stroke = s.stroke;
}

export class SpaceSnapshotBuffer {
  private buf: SpaceSnapshot[] = [];

  get size(): number {
    return this.buf.length;
  }

  get last(): SpaceSnapshot | undefined {
    return this.buf[this.buf.length - 1];
  }

  push(s: SpaceSnapshot): void {
    const prev = this.last;
    if (prev && s.t < prev.t) return;
    this.buf.push({ ...s });
    if (this.buf.length > INTERP.capacity) this.buf.shift();
  }

  sample(renderTime: number, out: SpaceSample): boolean {
    const b = this.buf;
    if (b.length === 0) return false;
    let i = b.length - 1;
    while (i > 0 && b[i].t > renderTime) i--;
    const a = b[i];
    const next = b[i + 1];
    if (renderTime < a.t) {
      copy(a, out);
      return true;
    }
    if (next) {
      const t = (renderTime - a.t) / Math.max(1, next.t - a.t);
      out.x = a.x + (next.x - a.x) * t;
      out.y = a.y + (next.y - a.y) * t;
      out.z = a.z + (next.z - a.z) * t;
      out.yaw = lerpAngleRad(a.yaw, next.yaw, t);
      out.pitch = a.pitch + (next.pitch - a.pitch) * t;
      out.vx = a.vx + (next.vx - a.vx) * t;
      out.vy = a.vy + (next.vy - a.vy) * t;
      out.vz = a.vz + (next.vz - a.vz) * t;
      out.stroke = t < 0.5 ? a.stroke : next.stroke;
      return true;
    }
    const dt = Math.min(INTERP.maxExtrapMs, renderTime - a.t) / 1000;
    copy(a, out);
    out.x += a.vx * dt;
    out.y += a.vy * dt;
    out.z += a.vz * dt;
    if (renderTime - a.t > INTERP.maxExtrapMs) out.vx = out.vy = out.vz = 0;
    return true;
  }

  clear(): void {
    this.buf = [];
  }
}
