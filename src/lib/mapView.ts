/** 세계 지도 모달의 보기 상태(줌/중심) 계산. 순수 함수 */

export interface MapView {
  /** 1~6 */
  zoom: number;
  /** 화면 중심의 지도 정규 좌표(0..1) */
  cx: number;
  cy: number;
}

export const MAP_ZOOM = { min: 1, max: 6 };

/** 보이는 범위가 지도 밖으로 나가지 않게 중심을 고정(순수) */
export function clampView(v: MapView): MapView {
  const zoom = Math.min(MAP_ZOOM.max, Math.max(MAP_ZOOM.min, v.zoom));
  const half = 0.5 / zoom;
  return {
    zoom,
    cx: Math.min(1 - half, Math.max(half, v.cx)),
    cy: Math.min(1 - half, Math.max(half, v.cy)),
  };
}

/** 커서 위치(정규 화면 좌표 sx, sy ∈ 0..1)를 고정한 채 줌(순수) */
export function zoomAt(v: MapView, factor: number, sx: number, sy: number): MapView {
  const zoom = Math.min(MAP_ZOOM.max, Math.max(MAP_ZOOM.min, v.zoom * factor));
  const mx = v.cx + (sx - 0.5) / v.zoom;
  const my = v.cy + (sy - 0.5) / v.zoom;
  return clampView({ zoom, cx: mx - (sx - 0.5) / zoom, cy: my - (sy - 0.5) / zoom });
}
