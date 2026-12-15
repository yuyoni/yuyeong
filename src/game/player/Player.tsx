'use client';

import { useEffect, useRef } from 'react';
import type { Group } from 'three';
import { controls } from '@/src/input/state';
import { debugState } from '@/src/lib/debug';
import { useGame } from '@/src/store/game';
import { engine, maybeRebase } from '@/src/game/engine';
import { ORDER, registerSystem } from '@/src/game/systems';
import { player } from './playerState';

export function Player() {
  const ref = useRef<Group>(null);

  useEffect(() => {
    const offs = [
      registerSystem(ORDER.player, (dt) => {
        if (useGame.getState().screen !== 'playing') {
          // 시작/로딩 화면: 수면에 떠 있기만
          player.waveH = engine.waveHeightAt(player.pos.x, player.pos.z);
          player.pos.y = player.waveH - 0.25;
          return;
        }
        player.speedMul = debugState.speedMul;
        player.update(dt, controls, engine.world, engine.waveHeightAt);
      }),
      registerSystem(ORDER.rebase, () => {
        maybeRebase(player.pos);
      }),
      registerSystem(ORDER.tiles, () => {
        const g = player.geo;
        if (player.cruising) {
          const v = player.vel;
          const len = Math.hypot(v.x, v.z) || 1;
          engine.world.stream(g.lon, g.lat, v.x / len, -v.z / len);
        } else engine.world.stream(g.lon, g.lat);
      }),
      registerSystem(ORDER.fx, () => {
        const m = ref.current;
        if (!m) return;
        m.position.set(player.pos.x, player.pos.y, player.pos.z);
        m.rotation.y = player.heading;
      }),
    ];
    return () => offs.forEach((f) => f());
  }, []);

  // 임시 캡슐(Phase 6에서 Swimmer로 교체)
  return (
    <group ref={ref}>
      <mesh rotation-x={Math.PI / 2}>
        <capsuleGeometry args={[0.3, 1.2, 6, 12]} />
        <meshStandardMaterial color="#5FD4D6" roughness={0.6} />
      </mesh>
    </group>
  );
}
