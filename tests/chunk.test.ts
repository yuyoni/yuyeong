import { describe, expect, it } from 'vitest';
import { CHUNK_DEG, buildChunk, buildChunkIndex, chunkCorner, chunkOf, wrapChunkX } from '@/src/game/terrain/chunkGeometry';
import { geoToLocal } from '@/src/world/geo';

const sampler = {
  sampleField(lon: number, lat: number, out: { coastUnits: number; depthM: number }) {
    // 매끄러운 가짜 해저
    out.coastUnits = 500 + Math.sin(lon * 40) * 300;
    out.depthM = 200 + Math.cos(lat * 30) * 150 + Math.sin(lon * 17) * 50;
  },
};

describe('chunkGeometry', () => {
  it('chunkOf / wrap', () => {
    expect(chunkOf(129.165, 35.156)).toEqual({ ix: 645, iz: 175 });
    expect(chunkOf(-180, 0).ix).toBe(-900);
    expect(chunkOf(179.99, 0).ix).toBe(899);
    expect(wrapChunkX(900)).toBe(-900);
    expect(wrapChunkX(-901)).toBe(899);
  });

  it('이웃 청크의 경계 정점은 월드 좌표가 같다(이음새 없음)', () => {
    const origin = { lon: 129.1, lat: 35.1 };
    const buildLat = origin.lat;
    const n = 17;
    const a = buildChunk(645, 175, buildLat, sampler, n);
    const b = buildChunk(646, 175, buildLat, sampler, n); // 동쪽 이웃
    const c = buildChunk(645, 176, buildLat, sampler, n); // 북쪽 이웃
    const pa = { x: 0, z: 0 };
    const pb = { x: 0, z: 0 };
    const pc = { x: 0, z: 0 };
    geoToLocal(chunkCorner(645, 175), origin, pa);
    geoToLocal(chunkCorner(646, 175), origin, pb);
    geoToLocal(chunkCorner(645, 176), origin, pc);
    for (let j = 0; j < n; j++) {
      const va = j * n + (n - 1); // a의 동쪽 끝
      const vb = j * n; // b의 서쪽 끝
      expect(pa.x + a.positions[va * 3]).toBeCloseTo(pb.x + b.positions[vb * 3], 3);
      expect(pa.z + a.positions[va * 3 + 2]).toBeCloseTo(pb.z + b.positions[vb * 3 + 2], 3);
      expect(a.positions[va * 3 + 1]).toBeCloseTo(b.positions[vb * 3 + 1], 4);
      expect(a.normals[va * 3 + 1]).toBeCloseTo(b.normals[vb * 3 + 1], 4);
    }
    for (let i = 0; i < n; i++) {
      const va = (n - 1) * n + i; // a의 북쪽 끝
      const vc = i; // c의 남쪽 끝
      expect(pa.z + a.positions[va * 3 + 2]).toBeCloseTo(pc.z + c.positions[vc * 3 + 2], 3);
      expect(a.positions[va * 3 + 1]).toBeCloseTo(c.positions[vc * 3 + 1], 4);
    }
  });

  it('청크 크기와 인덱스', () => {
    const d = buildChunk(0, 0, 0, sampler, 9);
    expect(d.positions[(8 * 9 + 8) * 3]).toBeCloseTo(CHUNK_DEG * 1000, 3);
    expect(d.positions[(8 * 9 + 8) * 3 + 2]).toBeCloseTo(-CHUNK_DEG * 1000, 3);
    expect(buildChunkIndex(9).length).toBe(8 * 8 * 6);
  });
});
