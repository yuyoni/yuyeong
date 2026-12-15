'use client';

import { useEffect, useRef } from 'react';
import { DoubleSide, type Mesh } from 'three';
import { ORDER, registerSystem } from '@/src/game/systems';
import { player } from '@/src/game/player/playerState';

/** 임시 수면: 평평한 반투명 평면(Phase 3에서 Gerstner 셰이더로 교체) */
export function OceanSurface() {
  const ref = useRef<Mesh>(null);
  useEffect(
    () =>
      registerSystem(ORDER.ocean, () => {
        const m = ref.current;
        if (m) m.position.set(Math.round(player.pos.x / 50) * 50, 0, Math.round(player.pos.z / 50) * 50);
      }),
    [],
  );
  return (
    <mesh ref={ref} rotation-x={-Math.PI / 2} renderOrder={1}>
      <planeGeometry args={[8000, 8000, 1, 1]} />
      <meshStandardMaterial color="#0F6E86" transparent opacity={0.6} side={DoubleSide} depthWrite={false} roughness={0.2} />
    </mesh>
  );
}
