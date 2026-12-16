'use client';

import { useEffect, useMemo, useRef } from 'react';
import { BufferAttribute, BufferGeometry, type Mesh } from 'three';
import { ORDER, registerSystem } from '@/src/game/systems';
import { createWaterMaterial } from '@/src/game/shaders/water';
import { OCEAN_SIZE, oceanCenter } from './OceanSurface';

const RADIAL = 64;
const AROUND = 256;
const OUTER = 5500;

/** 근거리 정사각형(300u) 바깥 ~ 5500u 링. 안쪽 경계는 정사각형과 정확히 일치 */
function buildRing(): BufferGeometry {
  const half = OCEAN_SIZE / 2;
  const pos = new Float32Array((RADIAL + 1) * AROUND * 3);
  for (let j = 0; j < AROUND; j++) {
    const a = (j / AROUND) * Math.PI * 2;
    const cx = Math.cos(a);
    const sz = Math.sin(a);
    const s = half / Math.max(Math.abs(cx), Math.abs(sz));
    const ix = cx * s;
    const iz = sz * s;
    for (let k = 0; k <= RADIAL; k++) {
      const t = (k / RADIAL) ** 2.2;
      const o = (k * AROUND + j) * 3;
      pos[o] = ix + (cx * OUTER - ix) * t;
      pos[o + 1] = 0;
      pos[o + 2] = iz + (sz * OUTER - iz) * t;
    }
  }
  const idx: number[] = [];
  for (let k = 0; k < RADIAL; k++) {
    for (let j = 0; j < AROUND; j++) {
      const a = k * AROUND + j;
      const b = k * AROUND + ((j + 1) % AROUND);
      const c = (k + 1) * AROUND + j;
      const d = (k + 1) * AROUND + ((j + 1) % AROUND);
      // 앞면 +Y(위에서 볼 때 반시계): (b−a)×(c−a)가 +Y. 예전 순서(a, c, b)는 노멀이 −Y라
      // 수중에서 링이 "앞면"으로 그려져 수면 위 셰이딩(하늘 반사) = 하얀 벽이 됐다
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export function OceanHorizon() {
  const ref = useRef<Mesh>(null);
  const geom = useMemo(() => buildRing(), []);
  const mat = useMemo(() => createWaterMaterial('horizon', OCEAN_SIZE / 2), []);
  useEffect(
    () => () => {
      geom.dispose();
      mat.dispose();
    },
    [geom, mat],
  );
  useEffect(
    () =>
      registerSystem(ORDER.ocean + 0.1, () => {
        ref.current?.position.set(oceanCenter.x, 0, oceanCenter.z);
      }),
    [],
  );
  return <mesh ref={ref} geometry={geom} material={mat} frustumCulled={false} renderOrder={-1} />;
}
