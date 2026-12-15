'use client';
/** 물살 타기 스피드 라인(화면 가장자리에서 바깥으로 흐르는 줄) */
import { useEffect, useMemo, useRef } from 'react';
import { type Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { damp } from '@/src/lib/math';
import { ORDER, registerSystem } from '@/src/game/systems';
import { player } from '@/src/game/player/playerState';
import { Stroke } from '@/src/game/player/PlayerController';
import { speedLinesFragment, speedLinesVertex } from '@/src/game/shaders/fx';
import { useSettings } from '@/src/store/settings';

export function SpeedLines() {
  const ref = useRef<Mesh>(null);
  const geom = useMemo(() => new PlaneGeometry(2, 2), []);
  const mat = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: speedLinesVertex,
        fragmentShader: speedLinesFragment,
        uniforms: { uAmount: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1 } },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        fog: false,
      }),
    [],
  );
  useEffect(
    () => () => {
      geom.dispose();
      mat.dispose();
    },
    [geom, mat],
  );

  useEffect(
    () =>
      registerSystem(ORDER.fx, (dt, state) => {
        const target = player.stroke === Stroke.Cruise && !useSettings.getState().reduceMotion ? 1 : 0;
        const u = mat.uniforms;
        u.uAmount.value = damp(u.uAmount.value as number, target, 4, dt);
        u.uTime.value = (u.uTime.value as number) + dt;
        u.uAspect.value = state.size.width / Math.max(1, state.size.height);
        const m = ref.current;
        if (m) m.visible = (u.uAmount.value as number) > 0.01;
      }),
    [mat],
  );

  return <mesh ref={ref} geometry={geom} material={mat} frustumCulled={false} renderOrder={1000} visible={false} />;
}
