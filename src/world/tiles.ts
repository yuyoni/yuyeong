import { BASE_PATH, RASTER, TILE } from '@/src/lib/constants';
import { wrapLon } from '@/src/lib/math';

/** RGBA 바이트(256*256*4 또는 lowres w*h*4) */
export type Pixels = Uint8ClampedArray | Uint8Array;

export interface TileKey {
  col: number;
  row: number;
}

export const tileKey = (col: number, row: number): string => `${col}_${row}`;

/** 경위도 → 전체 래스터 픽셀(연속 좌표, 픽셀 중심이 .5) */
export function lonToPx(lon: number): number {
  return ((wrapLon(lon) + 180) / 360) * RASTER.width;
}
export function latToPx(lat: number): number {
  return ((90 - lat) / 180) * RASTER.height;
}

export function wrapCol(col: number): number {
  return ((col % TILE.cols) + TILE.cols) % TILE.cols;
}

export function tileOf(lon: number, lat: number): TileKey {
  const col = wrapCol(Math.floor(lonToPx(lon) / TILE.size));
  const row = Math.min(TILE.rows - 1, Math.max(0, Math.floor(latToPx(lat) / TILE.size)));
  return { col, row };
}

/** 중심 타일 + 반경 r 이웃(경도 wrap, 위도 클램프, 중복 제거) */
export function tilesAround(lon: number, lat: number, r: number): TileKey[] {
  const c = tileOf(lon, lat);
  const out: TileKey[] = [];
  const seen = new Set<string>();
  for (let dr = -r; dr <= r; dr++) {
    const row = c.row + dr;
    if (row < 0 || row >= TILE.rows) continue;
    for (let dc = -r; dc <= r; dc++) {
      const col = wrapCol(c.col + dc);
      const k = tileKey(col, row);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ col, row });
    }
  }
  return out;
}

/** 최근 사용 순 LRU 캐시 */
export class LRU<V> {
  private map = new Map<string, V>();
  constructor(private readonly max: number) {}
  get(k: string): V | undefined {
    const v = this.map.get(k);
    if (v !== undefined) {
      this.map.delete(k);
      this.map.set(k, v);
    }
    return v;
  }
  peek(k: string): V | undefined {
    return this.map.get(k);
  }
  has(k: string): boolean {
    return this.map.has(k);
  }
  set(k: string, v: V): void {
    if (this.map.has(k)) this.map.delete(k);
    this.map.set(k, v);
    while (this.map.size > this.max) {
      const first = this.map.keys().next().value;
      if (first === undefined) break;
      this.map.delete(first);
    }
  }
  get size(): number {
    return this.map.size;
  }
  keys(): IterableIterator<string> {
    return this.map.keys();
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 지수 백오프 재시도(0.5s, 1s, 2s) */
export async function withRetry<T>(fn: () => Promise<T>, retries = 3, baseMs = 500): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      if (i < retries) await sleep(baseMs * 2 ** i);
    }
  }
  throw lastErr;
}

/** PNG URL → RGBA 바이트(브라우저). 색 관리/프리멀티플라이 없이 원본 값 그대로. */
export async function decodePngUrl(url: string, width: number, height: number): Promise<Uint8ClampedArray> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  const blob = await res.blob();
  const bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  let ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
  if (typeof OffscreenCanvas !== 'undefined') {
    ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  } else {
    const cv = document.createElement('canvas');
    cv.width = width;
    cv.height = height;
    ctx = cv.getContext('2d', { willReadFrequently: true });
  }
  if (!ctx) throw new Error('2D 컨텍스트를 만들 수 없음');
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return ctx.getImageData(0, 0, width, height).data;
}

export const worldUrl = (file: string): string => `${BASE_PATH}/world/${file}`;

export function loadTileBrowser(col: number, row: number): Promise<Uint8ClampedArray> {
  return withRetry(() => decodePngUrl(worldUrl(`tiles/t_${col}_${row}.png`), TILE.size, TILE.size));
}

export function loadLowresBrowser(): Promise<Uint8ClampedArray> {
  return withRetry(() => decodePngUrl(worldUrl('world-lowres.png'), RASTER.lowresWidth, RASTER.lowresHeight));
}
