/** 표시용 포맷(순수 함수) */

/** 35.156, 129.165 → "35.16°N 129.17°E" */
export function formatLatLon(lat: number, lon: number, digits = 2): string {
  // 범위 안이면 그대로(부동소수 반올림 오차 방지)
  const l = lon >= -180 && lon <= 180 ? lon : ((((lon + 180) % 360) + 360) % 360) - 180;
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = l >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(digits)}°${ns} ${Math.abs(l).toFixed(digits)}°${ew}`;
}

/** 경위도 → 세계 지도(Equirectangular) 픽셀 좌표 */
export function lonLatToMap(lat: number, lon: number, w: number, h: number, out = { x: 0, y: 0 }) {
  const l = ((((lon + 180) % 360) + 360) % 360) - 180;
  out.x = ((l + 180) / 360) * w;
  out.y = ((90 - lat) / 180) * h;
  return out;
}
