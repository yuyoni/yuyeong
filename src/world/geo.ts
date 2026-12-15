import { DEG } from '@/src/lib/constants';
import { wrapLon } from '@/src/lib/math';

export { DEG, wrapLon };

export interface Geo {
  lon: number;
  lat: number;
}

const RAD = Math.PI / 180;

export function unitsPerDegLon(lat: number): number {
  return DEG * Math.cos(lat * RAD);
}

/** 지리 → 로컬(three.js). +X 동쪽, -Z 북쪽 */
export function geoToLocal(g: Geo, origin: Geo, out: { x: number; z: number }): void {
  out.x = wrapLon(g.lon - origin.lon) * unitsPerDegLon(origin.lat);
  out.z = -(g.lat - origin.lat) * DEG;
}

export function localToGeo(x: number, z: number, origin: Geo, out: Geo): void {
  out.lon = wrapLon(origin.lon + x / unitsPerDegLon(origin.lat));
  out.lat = origin.lat - z / DEG;
}

export function haversineKm(a: Geo, b: Geo): number {
  const R = 6371;
  const dLat = (b.lat - a.lat) * RAD;
  const dLon = wrapLon(b.lon - a.lon) * RAD;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** 로컬 좌표계에서 두 지리 좌표 사이의 근사 거리(u) */
export function localDistance(a: Geo, b: Geo): number {
  const dx = wrapLon(b.lon - a.lon) * unitsPerDegLon((a.lat + b.lat) / 2);
  const dz = (b.lat - a.lat) * DEG;
  return Math.hypot(dx, dz);
}
