'use client';

import { useEffect, useMemo } from 'react';
import { BufferAttribute, BufferGeometry, Group, Mesh } from 'three';
import { BASE_PATH } from '@/src/lib/constants';
import { engine, onRebase } from '@/src/game/engine';
import { ORDER, registerSystem } from '@/src/game/systems';
import { PRESETS, useQuality } from '@/src/game/quality';
import { createSeabedMaterial } from '@/src/game/shaders/seabed';
import { player } from '@/src/game/player/playerState';
import { geoToLocal } from '@/src/world/geo';
import {
  CHUNK_VERTS,
  buildChunkIndex,
  chunkCorner,
  chunkKey,
  chunkOf,
  wrapChunkX,
  type ChunkData,
} from './chunkGeometry';

interface Chunk {
  ix: number;
  iz: number;
  mesh: Mesh | null;
  buildLat: number;
  pending: boolean;
}

const MAX_IN_FLIGHT = 4;
const APPLY_PER_FRAME = 2;

/** 지형 청크 매니저: 생성 큐 → 워커 → 프레임당 2개 반영 → 반경 밖 dispose */
export function Seabed() {
  const group = useMemo(() => new Group(), []);
  const material = useMemo(() => createSeabedMaterial(false), []);
  const index = useMemo(() => new BufferAttribute(buildChunkIndex(CHUNK_VERTS), 1), []);

  useEffect(() => {
    const worker = new Worker(new URL('./terrain.worker.ts', import.meta.url), { type: 'module' });
    worker.postMessage({ type: 'init', basePath: BASE_PATH });
    const chunks = new Map<string, Chunk>();
    const ready: ChunkData[] = [];
    let inFlight = 0;
    let lastKey = '';
    let lastRadius = -1;
    let wanted: { ix: number; iz: number; d: number }[] = [];
    const tmp = { x: 0, z: 0 };
    const idToKey = new Map<number, string>();
    let seq = 1;

    worker.onmessage = (e: MessageEvent<ChunkData & { type: string; id: number }>) => {
      inFlight--;
      const key = idToKey.get(e.data.id);
      idToKey.delete(e.data.id);
      if (!key || !chunks.has(key)) return; // 이미 반경 밖으로 나감
      ready.push(e.data);
    };

    const place = (c: Chunk) => {
      if (!c.mesh) return;
      geoToLocal(chunkCorner(c.ix, c.iz), engine.origin, tmp);
      c.mesh.position.set(tmp.x, 0, tmp.z);
    };

    const disposeChunk = (key: string, c: Chunk) => {
      if (c.mesh) {
        group.remove(c.mesh);
        c.mesh.geometry.dispose();
      }
      chunks.delete(key);
    };

    const request = (c: Chunk) => {
      const id = seq++;
      idToKey.set(id, chunkKey(c.ix, c.iz));
      c.pending = true;
      c.buildLat = engine.origin.lat;
      inFlight++;
      worker.postMessage({ type: 'build', id, ix: c.ix, iz: c.iz, buildLat: c.buildLat, verts: CHUNK_VERTS });
    };

    const offRebase = onRebase(() => {
      for (const c of chunks.values()) {
        place(c);
        // origin 위도가 2° 이상 달라지면 경도 축척이 어긋나므로 재생성
        if (!c.pending && Math.abs(engine.origin.lat - c.buildLat) > 2) request(c);
      }
    });

    const offSys = registerSystem(ORDER.terrain, () => {
      const r = PRESETS[useQuality.getState().preset].chunkRadius;
      material.uniforms.uHideChunks.value = r;
      const g = player.geo;
      const center = chunkOf(g.lon, g.lat);
      const key = chunkKey(center.ix, center.iz);
      if (key !== lastKey || r !== lastRadius) {
        lastKey = key;
        lastRadius = r;
        const keep = new Set<string>();
        wanted = [];
        for (let dz = -r; dz <= r; dz++) {
          const iz = center.iz + dz;
          if (iz < -400 || iz > 399) continue;
          for (let dx = -r; dx <= r; dx++) {
            const ix = wrapChunkX(center.ix + dx);
            const k = chunkKey(ix, iz);
            keep.add(k);
            if (!chunks.has(k)) {
              chunks.set(k, { ix, iz, mesh: null, buildLat: 0, pending: false });
            }
            wanted.push({ ix, iz, d: Math.max(Math.abs(dx), Math.abs(dz)) });
          }
        }
        wanted.sort((a, b) => a.d - b.d);
        // 반경 + 1 밖은 해제(경계 왕복 시 깜빡임 방지)
        for (const [k, c] of chunks) {
          if (keep.has(k)) continue;
          let ddx = Math.abs(wrapChunkX(c.ix - center.ix));
          if (ddx > 450) ddx = 900 - ddx;
          if (ddx > r + 1 || Math.abs(c.iz - center.iz) > r + 1) disposeChunk(k, c);
        }
      }
      // 생성 요청(가까운 순)
      for (const w of wanted) {
        if (inFlight >= MAX_IN_FLIGHT) break;
        const c = chunks.get(chunkKey(w.ix, w.iz));
        if (c && !c.mesh && !c.pending) request(c);
      }
      // 프레임당 최대 2개 반영
      for (let n = 0; n < APPLY_PER_FRAME && ready.length > 0; n++) {
        const d = ready.shift();
        if (!d) break;
        const k = chunkKey(d.ix, d.iz);
        const c = chunks.get(k);
        if (!c) continue;
        c.pending = false;
        c.buildLat = d.buildLat;
        const geom = new BufferGeometry();
        geom.setAttribute('position', new BufferAttribute(d.positions, 3));
        geom.setAttribute('normal', new BufferAttribute(d.normals, 3));
        geom.setAttribute('depthM', new BufferAttribute(d.depthM, 1));
        geom.setAttribute('coast', new BufferAttribute(d.coast, 1));
        geom.setIndex(index);
        geom.computeBoundingSphere();
        if (c.mesh) {
          c.mesh.geometry.dispose();
          c.mesh.geometry = geom;
        } else {
          c.mesh = new Mesh(geom, material);
          c.mesh.matrixAutoUpdate = true;
          group.add(c.mesh);
        }
        place(c);
      }
      terrainStats.chunks = group.children.length;
    });

    return () => {
      offRebase();
      offSys();
      worker.terminate();
      for (const [k, c] of chunks) disposeChunk(k, c);
    };
  }, [group, material, index]);

  useEffect(() => () => material.dispose(), [material]);

  return <primitive object={group} />;
}

export const terrainStats = { chunks: 0 };
