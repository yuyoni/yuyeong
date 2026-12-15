'use client';

import { useEffect, useMemo } from 'react';
import { BufferAttribute, Mesh, PlaneGeometry } from 'three';
import { UNITS_PER_PX } from '@/src/lib/constants';
import { engine, onRebase } from '@/src/game/engine';
import { ORDER, registerSystem } from '@/src/game/systems';
import { PRESETS, useQuality } from '@/src/game/quality';
import { createSeabedMaterial } from '@/src/game/shaders/seabed';
import { player } from '@/src/game/player/playerState';
import { localToGeo, unitsPerDegLon, type Geo } from '@/src/world/geo';
import { terrainY } from '@/src/world/WorldData';
import { CHUNK_DEG } from './chunkGeometry';

const SIZE = 10000;
const SEG = 128;

/** 원거리 배경 지형(언덕/절벽 실루엣). 근거리 청크 영역은 셰이더에서 아래로 숨긴다 */
export function FarTerrain() {
  const material = useMemo(() => createSeabedMaterial(true), []);
  const mesh = useMemo(() => {
    const g = new PlaneGeometry(SIZE, SIZE, SEG, SEG);
    g.rotateX(-Math.PI / 2);
    const n = g.attributes.position.count;
    g.setAttribute('depthM', new BufferAttribute(new Float32Array(n), 1));
    g.setAttribute('coast', new BufferAttribute(new Float32Array(n), 1));
    const m = new Mesh(g, material);
    m.frustumCulled = false;
    return m;
  }, [material]);

  useEffect(() => {
    let dirty = true;
    let lastVersion = -1;
    let acc = 0;
    const geo: Geo = { lon: 0, lat: 0 };
    const s = { coastUnits: 0, depthM: 0 };
    const g = mesh.geometry;
    const rebuild = () => {
      const pos = g.attributes.position as BufferAttribute;
      const dep = g.attributes.depthM as BufferAttribute;
      const co = g.attributes.coast as BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        localToGeo(pos.getX(i), pos.getZ(i), engine.origin, geo);
        engine.world.sampleField(geo.lon, geo.lat, s);
        pos.setY(i, terrainY(s.coastUnits / UNITS_PER_PX, s.depthM, geo.lon, geo.lat));
        dep.setX(i, s.depthM);
        co.setX(i, s.coastUnits);
      }
      pos.needsUpdate = true;
      dep.needsUpdate = true;
      co.needsUpdate = true;
      g.computeVertexNormals();
    };
    const offRebase = onRebase(() => {
      dirty = true;
    });
    const offSys = registerSystem(ORDER.terrain + 0.1, (dt) => {
      const u = material.uniforms;
      u.uPlayerXZ.value.set(player.pos.x, player.pos.z);
      u.uChunkSize.value.set(CHUNK_DEG * unitsPerDegLon(player.geo.lat), CHUNK_DEG * 1000);
      u.uHideChunks.value = PRESETS[useQuality.getState().preset].chunkRadius;
      acc += dt;
      if (engine.world.version !== lastVersion && acc > 2) dirty = true;
      if (!dirty) return;
      dirty = false;
      acc = 0;
      lastVersion = engine.world.version;
      rebuild();
    });
    return () => {
      offRebase();
      offSys();
      mesh.geometry.dispose();
      material.dispose();
    };
  }, [mesh, material]);

  return <primitive object={mesh} />;
}
