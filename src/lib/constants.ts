export const DEG = 1000;
export const REBASE_DIST = 1500;
export const LAT_LIMIT = 78;
/** 이동 속도(u/s). underwaterMul: 수중(깊이 0~2에서 smoothstep) 기본/빠르게 배율 */
export const SPEED = { base: 6, fast: 16, cruise: 140, buoyancy: 0.8, underwaterMul: 1.3 };
export const ACCEL = { k: 3, stopK: 2 };
export const CRUISE = { maxDepth: 3, coastStopUnits: 30 };
export const PLAYER = { radius: 0.6, maxAboveSurface: 2, jumpAboveSurface: 4, seabedClearance: 1.2 };
export const CAMERA = { minDist: 3, maxDist: 14, defaultDist: 7, fov: 60, fastFovAdd: 6 };
export const NET = {
  cellDeg: 10,
  sendHzMoving: 6,
  sendHzIdle: 1,
  interpDelayMs: 180,
  maxVisible: 24,
  tagHideDist: 80,
  cullDist: 400,
};
/** radius: 받은 채팅을 보여 주는 거리(m = u), spaceRadius: 우주에서(u, 우주는 넓어서 더 멀리). 말풍선 6초 + 페이드 0.8초, 사람당 2개까지 */
export const CHAT = { maxLen: 80, bubbleMs: 6000, bubbleFadeMs: 800, bubbleStack: 2, rateMs: 1000, logSize: 30, radius: 60, spaceRadius: 400 };
export const REGION = { toastDebounceMs: 5000, checkIntervalMs: 500 };
export const TILE = { size: 256, cols: 32, rows: 16, degPerTile: 11.25, lruMax: 64 };

/** 전체 래스터 크기(04 문서 2절) */
export const RASTER = { width: 8192, height: 4096, lowresWidth: 2048, lowresHeight: 1024 };
/** 1px(위도 방향) ≈ 43.9u */
export const UNITS_PER_PX = (180 / RASTER.height) * DEG;

export const CAP_COLORS = [
  '#FF7A6B',
  '#FFD27A',
  '#5BD68A',
  '#5FD4D6',
  '#6B8CFF',
  '#B88CFF',
  '#FF8CC6',
  '#F4F4F4',
] as const;

export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
