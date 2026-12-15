/**
 * 지형 청크 지오메트리(04 문서 5절). 메인 스레드와 워커가 같이 쓰는 순수 함수.
 * 정점마다 지리 좌표 → 샘플 → 청크 남서 모서리 기준 로컬 좌표.
 * 이웃 청크와 경계 정점이 같은 지리 좌표를 공유하므로 이음새가 생기지 않는다.
 */
import { DEG, UNITS_PER_PX } from '@/src/lib/constants';
import { wrapLon } from '@/src/lib/math';
import { terrainY } from '@/src/world/WorldData';

export const CHUNK_DEG = 0.2;
export const CHUNK_VERTS = 65;
/** 경도 방향 청크 수(360/0.2) */
export const CHUNK_COLS = Math.round(360 / CHUNK_DEG);

export interface FieldSample {
  coastUnits: number;
  depthM: number;
}
export interface TerrainSampler {
  sampleField(lon: number, lat: number, out: FieldSample): void;
}

export interface ChunkData {
  ix: number;
  iz: number;
  buildLat: number;
  positions: Float32Array;
  normals: Float32Array;
  depthM: Float32Array;
  coast: Float32Array;
}

export const chunkKey = (ix: number, iz: number): string => `${ix}:${iz}`;

export function wrapChunkX(ix: number): number {
  const half = CHUNK_COLS / 2;
  return ((((ix + half) % CHUNK_COLS) + CHUNK_COLS) % CHUNK_COLS) - half;
}

export function chunkOf(lon: number, lat: number): { ix: number; iz: number } {
  return { ix: wrapChunkX(Math.floor(wrapLon(lon) / CHUNK_DEG)), iz: Math.floor(lat / CHUNK_DEG) };
}

/** 청크 남서 모서리의 지리 좌표 */
export function chunkCorner(ix: number, iz: number): { lon: number; lat: number } {
  return { lon: ix * CHUNK_DEG, lat: iz * CHUNK_DEG };
}

/** 공유 인덱스 버퍼(위에서 볼 때 반시계 = +Y 앞면) */
export function buildChunkIndex(n = CHUNK_VERTS): Uint32Array {
  const idx = new Uint32Array((n - 1) * (n - 1) * 6);
  let k = 0;
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      idx[k++] = a;
      idx[k++] = b;
      idx[k++] = c;
      idx[k++] = b;
      idx[k++] = d;
      idx[k++] = c;
    }
  }
  return idx;
}

/**
 * 청크 생성. buildLat은 경도 축척 cos(lat)에 쓰는 origin 위도.
 */
export function buildChunk(ix: number, iz: number, buildLat: number, sampler: TerrainSampler, n = CHUNK_VERTS): ChunkData {
  const { lon: lon0, lat: lat0 } = chunkCorner(ix, iz);
  const step = CHUNK_DEG / (n - 1);
  const upd = DEG * Math.cos((buildLat * Math.PI) / 180);
  const dx = step * upd;
  const dz = step * DEG;
  // 테두리 1칸 포함 (n+2)² 높이(노멀 계산용)
  const m = n + 2;
  const h = new Float32Array(m * m);
  const s: FieldSample = { coastUnits: 0, depthM: 0 };
  const depthM = new Float32Array(n * n);
  const coast = new Float32Array(n * n);
  for (let j = -1; j <= n; j++) {
    const lat = lat0 + j * step;
    for (let i = -1; i <= n; i++) {
      const lon = lon0 + i * step;
      sampler.sampleField(lon, lat, s);
      const coastPx = s.coastUnits / UNITS_PER_PX;
      h[(j + 1) * m + (i + 1)] = terrainY(coastPx, s.depthM, wrapLon(lon), lat);
      if (i >= 0 && i < n && j >= 0 && j < n) {
        depthM[j * n + i] = s.depthM;
        coast[j * n + i] = s.coastUnits;
      }
    }
  }
  const positions = new Float32Array(n * n * 3);
  const normals = new Float32Array(n * n * 3);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const v = j * n + i;
      const hc = h[(j + 1) * m + (i + 1)];
      positions[v * 3] = i * dx;
      positions[v * 3 + 1] = hc;
      positions[v * 3 + 2] = -j * dz;
      const hl = h[(j + 1) * m + i];
      const hr = h[(j + 1) * m + (i + 2)];
      const hs = h[j * m + (i + 1)]; // 남쪽(+z)
      const hn = h[(j + 2) * m + (i + 1)]; // 북쪽(-z)
      const ddx = (hr - hl) / (2 * dx);
      const ddz = (hs - hn) / (2 * dz);
      const nx = -ddx;
      const nz = -ddz;
      const len = Math.hypot(nx, 1, nz);
      normals[v * 3] = nx / len;
      normals[v * 3 + 1] = 1 / len;
      normals[v * 3 + 2] = nz / len;
    }
  }
  return { ix, iz, buildLat, positions, normals, depthM, coast };
}
