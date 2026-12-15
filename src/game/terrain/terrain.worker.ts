/// <reference lib="webworker" />
/**
 * 청크 지오메트리 생성 워커. 타일은 워커가 직접 받아 디코딩한다(브라우저 HTTP 캐시 공유).
 */
import { RASTER, TILE } from '@/src/lib/constants';
import { WorldData } from '@/src/world/WorldData';
import { decodePngUrl, tileOf, withRetry } from '@/src/world/tiles';
import { CHUNK_DEG, buildChunk, chunkCorner } from './chunkGeometry';

type InMsg =
  | { type: 'init'; basePath: string }
  | { type: 'build'; id: number; ix: number; iz: number; buildLat: number; verts: number };

declare const self: DedicatedWorkerGlobalScope;

let basePath = '';
const world = new WorldData({
  loadTile: (c, r) => withRetry(() => decodePngUrl(`${basePath}/world/tiles/t_${c}_${r}.png`, TILE.size, TILE.size)),
  lruMax: 24,
});
let lowres: Promise<void> = Promise.resolve();

async function ensureTiles(ix: number, iz: number): Promise<void> {
  const { lon, lat } = chunkCorner(ix, iz);
  const m = 0.02;
  const pts = [
    [lon - m, lat - m],
    [lon + CHUNK_DEG + m, lat - m],
    [lon - m, lat + CHUNK_DEG + m],
    [lon + CHUNK_DEG + m, lat + CHUNK_DEG + m],
  ];
  const jobs = pts.map(([lo, la]) => {
    const t = tileOf(lo, Math.max(-89.9, Math.min(89.9, la)));
    return world.request(t.col, t.row);
  });
  await Promise.all(jobs);
}

self.onmessage = (e: MessageEvent<InMsg>) => {
  const msg = e.data;
  if (msg.type === 'init') {
    basePath = msg.basePath;
    lowres = withRetry(() => decodePngUrl(`${basePath}/world/world-lowres.png`, RASTER.lowresWidth, RASTER.lowresHeight))
      .then((d) => world.setLowres(d))
      .catch(() => undefined);
    return;
  }
  void (async () => {
    await lowres;
    await ensureTiles(msg.ix, msg.iz);
    const d = buildChunk(msg.ix, msg.iz, msg.buildLat, world, msg.verts);
    self.postMessage({ type: 'built', id: msg.id, ...d }, [
      d.positions.buffer,
      d.normals.buffer,
      d.depthM.buffer,
      d.coast.buffer,
    ]);
  })();
};
