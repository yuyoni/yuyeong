import { RASTER, TILE, UNITS_PER_PX } from '@/src/lib/constants';
import { fbm, smoothstep, wrapLon } from '@/src/lib/math';
import type { Geo } from './geo';
import { LRU, latToPx, lonToPx, tileKey, tilesAround, wrapCol, type Pixels } from './tiles';

export interface WorldSample {
  /** SDF 픽셀 거리(+바다/-육지), 이중선형 보간 */
  coastPx: number;
  /** coastPx * 43.9 (위도 방향 기준 근사) */
  coastUnits: number;
  isLand: boolean;
  /** 실제 미터, 이중선형 보간 */
  depthM: number;
  /** 게임 y (04 문서 4.3) */
  seabedY: number;
  /** 최근접 샘플 */
  countryIndex: number;
}

export const createSample = (): WorldSample => ({
  coastPx: 0,
  coastUnits: 0,
  isLand: false,
  depthM: 0,
  seabedY: 0,
  countryIndex: 0,
});

export interface WorldDataOptions {
  loadTile: (col: number, row: number) => Promise<Pixels>;
  lruMax?: number;
  onTileError?: (col: number, row: number, err: unknown) => void;
  onTileLoaded?: (col: number, row: number) => void;
}

/** 아무 데이터도 없을 때: 깊은 바다(4000m), 공해 */
const DEFAULT_R = 255;
const DEFAULT_G = Math.round(255 * Math.sqrt(4000 / 11000));

export const decodeDepth = (g: number): number => (g / 255) ** 2 * 11000;
export const decodeCoast = (r: number): number => (r - 128) / 2;

/** 바다 깊이 → 게임 y (해안 완만화 포함) */
export function seaFloorY(depthM: number, coastUnits: number): number {
  // 최대 약 −116(대륙붕 밖에서도 바닥이 가시거리 근처에 남게). HUD 수심은 depthM 그대로
  let y = -(6 + 110 * (1 - Math.exp(-depthM / 2200)));
  if (coastUnits < 60) y = -1.5 + (y + 1.5) * smoothstep(0, 60, coastUnits);
  return y;
}

/** 지리 좌표 기반 결정적 노이즈 좌표(주기 40u) */
function noiseAt(lon: number, lat: number, period: number, octaves: number): number {
  const nx = (lon * 1000 * Math.cos((lat * Math.PI) / 180)) / period;
  const nz = (lat * 1000) / period;
  return fbm(nx, nz, octaves);
}

/**
 * 게임 y 계산(04 문서 4.3). 해안선에서 연속이 되도록 육지는 -1.5에서 시작한다.
 * 노이즈는 지리 좌표 기반이라 rebase와 무관하게 결정적이다.
 */
export function terrainY(coastPx: number, depthM: number, lon: number, lat: number, withNoise = true): number {
  if (coastPx >= 0) {
    const base = seaFloorY(depthM, coastPx * UNITS_PER_PX);
    if (!withNoise) return base;
    const amp = Math.min(6, 0.04 * Math.abs(base)) * smoothstep(0, 1, coastPx);
    return base + noiseAt(lon, lat, 40, 4) * amp;
  }
  const inland = -coastPx;
  const base = Math.min(45, -1.5 + inland * 7);
  if (!withNoise) return base;
  return base + noiseAt(lon, lat, 120, 4) * 6 * smoothstep(0, 1.5, inland);
}

export class WorldData {
  private tiles: LRU<Pixels>;
  private pending = new Map<string, Promise<void>>();
  private failed = new Set<string>();
  private lowres: Pixels | null = null;
  private readonly opts: WorldDataOptions;
  /** 타일 로드/실패 때마다 증가(LocalField/지형 갱신 감지용) */
  version = 0;
  // 직전 조회 타일 캐시(키 문자열 생성 회피)
  private cCol = -1;
  private cRow = -1;
  private cTile: Pixels | undefined = undefined;
  private cVersion = -1;

  constructor(opts: WorldDataOptions) {
    this.opts = opts;
    this.tiles = new LRU<Pixels>(opts.lruMax ?? TILE.lruMax);
  }

  setLowres(data: Pixels): void {
    this.lowres = data;
    this.version++;
  }

  /** 저해상도 전체 래스터(세계 지도 오버레이용). 없으면 null */
  lowresPixels(): Pixels | null {
    return this.lowres;
  }

  hasLowres(): boolean {
    return this.lowres !== null;
  }

  /** 디코딩된 타일 데이터(워커 전달용) */
  getTile(col: number, row: number): Pixels | undefined {
    return this.tiles.peek(tileKey(col, row));
  }

  setTile(col: number, row: number, data: Pixels): void {
    this.tiles.set(tileKey(col, row), data);
    this.version++;
  }

  /** 한 픽셀의 채널 값. 타일 → lowres → 기본값 순으로 폴백 */
  private px(px: number, py: number, ch: 0 | 1 | 2): number {
    const x = ((px % RASTER.width) + RASTER.width) % RASTER.width;
    const y = py < 0 ? 0 : py >= RASTER.height ? RASTER.height - 1 : py;
    const col = (x / TILE.size) | 0;
    const row = (y / TILE.size) | 0;
    let t: Pixels | undefined;
    if (col === this.cCol && row === this.cRow && this.cVersion === this.version) t = this.cTile;
    else {
      t = this.tiles.peek(tileKey(col, row));
      this.cCol = col;
      this.cRow = row;
      this.cTile = t;
      this.cVersion = this.version;
    }
    if (t) {
      const lx = x - col * TILE.size;
      const ly = y - row * TILE.size;
      return t[(ly * TILE.size + lx) * 4 + ch];
    }
    if (this.lowres) {
      const lx = (x / 4) | 0;
      const ly = (y / 4) | 0;
      return this.lowres[(ly * RASTER.lowresWidth + lx) * 4 + ch];
    }
    return ch === 0 ? DEFAULT_R : ch === 1 ? DEFAULT_G : 0;
  }

  private bilinear(fx: number, fy: number, ch: 0 | 1): number {
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const a = this.px(x0, y0, ch);
    const b = this.px(x0 + 1, y0, ch);
    const c = this.px(x0, y0 + 1, ch);
    const d = this.px(x0 + 1, y0 + 1, ch);
    return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
  }

  /** 할당 없음 */
  sample(lon: number, lat: number, out: WorldSample): void {
    const fx = lonToPx(lon) - 0.5;
    const fy = latToPx(lat) - 0.5;
    const r = this.bilinear(fx, fy, 0);
    const g = this.bilinear(fx, fy, 1);
    out.coastPx = decodeCoast(r);
    out.coastUnits = out.coastPx * UNITS_PER_PX;
    out.isLand = out.coastPx < 0;
    out.depthM = out.isLand ? 0 : decodeDepth(g);
    out.seabedY = terrainY(out.coastPx, out.depthM, lon, lat);
    out.countryIndex = this.px(Math.round(fx), Math.round(fy), 2);
  }

  sampleCoast(lon: number, lat: number): number {
    return decodeCoast(this.bilinear(lonToPx(lon) - 0.5, latToPx(lat) - 0.5, 0));
  }

  sampleSeabedY(lon: number, lat: number): number {
    const fx = lonToPx(lon) - 0.5;
    const fy = latToPx(lat) - 0.5;
    const coastPx = decodeCoast(this.bilinear(fx, fy, 0));
    const depthM = coastPx < 0 ? 0 : decodeDepth(this.bilinear(fx, fy, 1));
    return terrainY(coastPx, depthM, lon, lat);
  }

  /** 셰이더 필드용 빠른 샘플(노이즈 없음) */
  sampleField(lon: number, lat: number, out: { coastUnits: number; depthM: number }): void {
    const fx = lonToPx(lon) - 0.5;
    const fy = latToPx(lat) - 0.5;
    const coastPx = decodeCoast(this.bilinear(fx, fy, 0));
    out.coastUnits = coastPx * UNITS_PER_PX;
    out.depthM = coastPx < 0 ? 0 : decodeDepth(this.bilinear(fx, fy, 1));
  }

  isReady(lon: number, lat: number): boolean {
    const fx = Math.floor(lonToPx(lon));
    const fy = Math.min(RASTER.height - 1, Math.floor(latToPx(lat)));
    const k = tileKey(wrapCol(Math.floor(fx / TILE.size)), Math.floor(fy / TILE.size));
    return this.tiles.has(k) || this.failed.has(k);
  }

  isTileSettled(col: number, row: number): boolean {
    const k = tileKey(col, row);
    return this.tiles.has(k) || this.failed.has(k);
  }

  /** 타일 요청(중복 요청은 같은 Promise). 실패해도 reject하지 않는다. */
  request(col: number, row: number): Promise<void> {
    const k = tileKey(col, row);
    if (this.tiles.has(k)) {
      this.tiles.get(k); // LRU 갱신
      return Promise.resolve();
    }
    if (this.failed.has(k)) return Promise.resolve();
    const p = this.pending.get(k);
    if (p) return p;
    const job = this.opts
      .loadTile(col, row)
      .then((data) => {
        this.setTile(col, row, data);
        this.opts.onTileLoaded?.(col, row);
      })
      .catch((err: unknown) => {
        // 실패한 타일은 lowres(없으면 깊은 바다)로 폴백
        this.failed.add(k);
        this.version++;
        this.opts.onTileError?.(col, row, err);
      })
      .finally(() => {
        this.pending.delete(k);
      });
    this.pending.set(k, job);
    return job;
  }

  preload(center: Geo, radiusTiles: number, onProgress?: (done: number, total: number) => void): Promise<void> {
    const list = tilesAround(center.lon, center.lat, radiusTiles);
    let done = 0;
    return Promise.all(
      list.map((t) =>
        this.request(t.col, t.row).then(() => {
          done++;
          onProgress?.(done, list.length);
        }),
      ),
    ).then(() => undefined);
  }

  /** 매 프레임 호출: 3×3 보장 + (선택) 진행 방향으로 2칸 앞 선로딩 */
  stream(lon: number, lat: number, aheadLon = 0, aheadLat = 0): void {
    for (const t of tilesAround(lon, lat, 1)) {
      if (!this.isTileSettled(t.col, t.row)) void this.request(t.col, t.row);
    }
    if (aheadLon !== 0 || aheadLat !== 0) {
      for (let s = 1; s <= 2; s++) {
        const lo = wrapLon(lon + aheadLon * TILE.degPerTile * s);
        const la = Math.max(-85, Math.min(85, lat + aheadLat * TILE.degPerTile * s));
        for (const t of tilesAround(lo, la, 0)) {
          if (!this.isTileSettled(t.col, t.row)) void this.request(t.col, t.row);
        }
      }
    }
  }

  /**
   * 가장 가까운 바다 좌표(coastPx >= minCoastPx). 이미 바다면 그대로.
   * 픽셀 단위 나선 탐색, 최대 maxRadiusPx.
   */
  findNearestSea(lon: number, lat: number, minCoastPx = 1.5, maxRadiusPx = 200): Geo {
    if (this.sampleCoast(lon, lat) >= minCoastPx) return { lon, lat };
    const cx = Math.floor(lonToPx(lon));
    const cy = Math.floor(latToPx(lat));
    for (let r = 1; r <= maxRadiusPx; r++) {
      let best: [number, number] | null = null;
      let bestD = Infinity;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const y = cy + dy;
          if (y < 0 || y >= RASTER.height) continue;
          const coast = decodeCoast(this.px(cx + dx, y, 0));
          if (coast < minCoastPx + 0.5) continue;
          const d = dx * dx + dy * dy;
          if (d < bestD) {
            bestD = d;
            best = [cx + dx, y];
          }
        }
      }
      if (best) {
        return {
          lon: wrapLon(-180 + ((best[0] + 0.5) * 360) / RASTER.width),
          lat: 90 - ((best[1] + 0.5) * 180) / RASTER.height,
        };
      }
    }
    return { lon, lat };
  }

  /** 해안 SDF 기울기(경위도 기준 단위벡터, 바다 방향 +). 육지 밀어내기에 사용 */
  coastGradient(lon: number, lat: number, out: { x: number; z: number }): void {
    const e = 0.5 * (360 / RASTER.width);
    const cosLat = Math.max(0.05, Math.cos((lat * Math.PI) / 180));
    const ddx = (this.sampleCoast(lon + e / cosLat, lat) - this.sampleCoast(lon - e / cosLat, lat)) / 2;
    // 로컬 -Z = 북쪽
    const ddz = (this.sampleCoast(lon, lat - e) - this.sampleCoast(lon, lat + e)) / 2;
    const len = Math.hypot(ddx, ddz);
    if (len < 1e-6) {
      out.x = 0;
      out.z = 0;
      return;
    }
    out.x = ddx / len;
    out.z = ddz / len;
  }

  get loadedTileCount(): number {
    return this.tiles.size;
  }
}
