'use client';

import { useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { pollInput } from '@/src/input/state';
import { engine } from './engine';
import { ORDER, registerSystem, runSystems } from './systems';

/** 단일 useFrame 오케스트레이터: 등록된 시스템을 순서대로 호출 */
export function GameLoop() {
  useEffect(() => registerSystem(ORDER.input, () => pollInput()), []);

  useFrame((state, delta) => {
    // 후처리 패스까지 한 프레임 전체를 세기 위해 수동 리셋
    const info = state.gl.info;
    engine.stats.calls = info.render.calls;
    engine.stats.triangles = info.render.triangles;
    info.autoReset = false;
    info.reset();
    const dt = Math.min(delta, 0.05);
    engine.time += dt;
    runSystems(dt, state);
    // 통계(디버그 오버레이)
    engine.stats.geometries = info.memory.geometries;
    engine.stats.textures = info.memory.textures;
    engine.stats.fps = engine.stats.fps * 0.95 + (delta > 0 ? 1 / delta : 60) * 0.05;
  });
  return null;
}
