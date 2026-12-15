'use client';

import { useEffect, useMemo, useRef } from 'react';
import { PlaneGeometry, type Mesh } from 'three';
import { ORDER, registerSystem } from '@/src/game/systems';
import { PRESETS, useQuality } from '@/src/game/quality';
import { createWaterMaterial } from '@/src/game/shaders/water';
import { player } from '@/src/game/player/playerState';
import { MAX_HEIGHT } from './gerstner';
import { installOcean, updateOcean } from './oceanRuntime';

export const OCEAN_SIZE = 300;

/** 근거리 고해상도 수면: 카메라 xz에 그리드 간격 단위로 스냅 */
export function OceanSurface() {
  const preset = useQuality((s) => s.preset);
  const grid = PRESETS[preset].oceanGrid;
  const ref = useRef<Mesh>(null);
  const geom = useMemo(() => {
    const g = new PlaneGeometry(OCEAN_SIZE, OCEAN_SIZE, grid, grid);
    g.rotateX(-Math.PI / 2);
    return g;
  }, [grid]);
  const mat = useMemo(() => createWaterMaterial('near', OCEAN_SIZE / 2, MAX_HEIGHT), []);

  useEffect(() => () => geom.dispose(), [geom]);
  useEffect(() => () => mat.dispose(), [mat]);
  useEffect(() => installOcean(), []);

  useEffect(
    () =>
      registerSystem(ORDER.ocean, (dt, state) => {
        const spec = PRESETS[useQuality.getState().preset];
        updateOcean(dt, player.pos.x, player.pos.z, spec.waveCount);
        const m = ref.current;
        if (!m) return;
        // 스냅은 수평선 링 정렬을 위해 링의 원주 간격과 맞춘 큰 단위(그리드 4칸)로
        const step = (OCEAN_SIZE / grid) * 4;
        const cam = state.camera.position;
        m.position.set(Math.round(cam.x / step) * step, 0, Math.round(cam.z / step) * step);
        oceanCenter.x = m.position.x;
        oceanCenter.z = m.position.z;
      }),
    [grid],
  );

  return <mesh ref={ref} geometry={geom} material={mat} frustumCulled={false} renderOrder={-1} />;
}

/** 수평선 링이 따라갈 중심 */
export const oceanCenter = { x: 0, z: 0 };
