/**
 * 태양 위치(NOAA 간이식: 적위, 균시차, 시간각).
 * 결과 방향은 로컬 좌표계(+X 동, +Y 위, -Z 북) 단위 벡터.
 */
export interface SunPos {
  /** 고도(라디안) */
  elevation: number;
  /** 방위(라디안, 북=0, 동=π/2) */
  azimuth: number;
}

const RAD = Math.PI / 180;

export function solarPosition(date: Date, lat: number, lon: number): SunPos {
  const start = Date.UTC(date.getUTCFullYear(), 0, 1);
  const dayOfYear = Math.floor((date.getTime() - start) / 86400000) + 1;
  const hours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  const g = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (hours - 12) / 24);
  const eqTime =
    229.18 *
    (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  const trueSolarMin = hours * 60 + eqTime + 4 * lon;
  const ha = (trueSolarMin / 4 - 180) * RAD;
  const phi = lat * RAD;
  const cosZen = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(ha);
  const zen = Math.acos(Math.max(-1, Math.min(1, cosZen)));
  const elevation = Math.PI / 2 - zen;
  // 방위: 북 기준 시계방향
  const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi));
  const azimuth = (az + Math.PI) % (2 * Math.PI);
  return { elevation, azimuth };
}

export function sunDirection(p: SunPos, out: { x: number; y: number; z: number }): void {
  const c = Math.cos(p.elevation);
  out.x = Math.sin(p.azimuth) * c;
  out.y = Math.sin(p.elevation);
  out.z = -Math.cos(p.azimuth) * c;
}

export type SkyMode = 'real' | 'day' | 'sunset' | 'night';

/** 설정/디버그를 반영한 태양 위치. hourOverride는 현지 태양시(0~24) */
export function resolveSun(mode: SkyMode, now: Date, lat: number, lon: number, hourOverride: number | null): SunPos {
  if (hourOverride != null) {
    const utcH = hourOverride - lon / 15;
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) + utcH * 3600000);
    return solarPosition(d, lat, lon);
  }
  switch (mode) {
    case 'day':
      return { elevation: 45 * RAD, azimuth: 160 * RAD };
    case 'sunset':
      return { elevation: 4 * RAD, azimuth: 255 * RAD };
    case 'night':
      return { elevation: -20 * RAD, azimuth: 300 * RAD };
    default:
      return solarPosition(now, lat, lon);
  }
}
