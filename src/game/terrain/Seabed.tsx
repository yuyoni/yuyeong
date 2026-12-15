'use client';

import { useEffect, useMemo } from 'react';
import { BufferAttribute, PlaneGeometry } from 'three';
import { engine, onRebase } from '@/src/game/engine';
import { ORDER, registerSystem } from '@/src/game/systems';
import { localToGeo, type Geo } from '@/src/world/geo';

/** 임시 해저: WorldData로 높이를 샘플링한 저해상도 단일 메시(Phase 4에서 청크로 교체) */
const SIZE = 4400;
const SEG = 176;

export function Seabed() {
  const geom = useMemo(() => {
    const g = new PlaneGeometry(SIZE, SIZE, SEG, SEG);
    g.rotateX(-Math.PI / 2);
    g.setAttribute('color', new BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
    return g;
  }, []);

  useEffect(() => {
    let dirty = true;
    let lastVersion = -1;
    let acc = 0;
    const geo: Geo = { lon: 0, lat: 0 };
    const rebuild = () => {
      const pos = geom.attributes.position as BufferAttribute;
      const col = geom.attributes.color as BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        localToGeo(x, z, engine.origin, geo);
        const y = engine.world.sampleSeabedY(geo.lon, geo.lat);
        pos.setY(i, y);
        if (y > 0) col.setXYZ(i, 0.3, 0.42, 0.23);
        else {
          const t = Math.min(1, -y / 120);
          col.setXYZ(i, 0.79 - 0.6 * t, 0.72 - 0.55 * t, 0.54 - 0.38 * t);
        }
      }
      pos.needsUpdate = true;
      col.needsUpdate = true;
      geom.computeVertexNormals();
      geom.computeBoundingSphere();
    };
    const offRebase = onRebase(() => {
      dirty = true;
    });
    const offSys = registerSystem(ORDER.terrain, (dt) => {
      acc += dt;
      if (engine.world.version !== lastVersion && acc > 0.5) dirty = true;
      if (!dirty) return;
      dirty = false;
      acc = 0;
      lastVersion = engine.world.version;
      rebuild();
    });
    return () => {
      offRebase();
      offSys();
      geom.dispose();
    };
  }, [geom]);

  return (
    <mesh geometry={geom}>
      <meshStandardMaterial vertexColors roughness={0.95} />
    </mesh>
  );
}
