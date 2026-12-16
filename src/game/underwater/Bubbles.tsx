'use client';

import { useEffect, useMemo, useRef } from 'react';
import { type InstancedMesh, Matrix4, SphereGeometry, Vector3, Quaternion } from 'three';
import { createBubbleMaterial } from '@/src/game/shaders/bubble';
import { engine, onRebase } from '@/src/game/engine';
import { ORDER, registerSystem } from '@/src/game/systems';
import { player } from '@/src/game/player/playerState';
import { onPlayerEvent } from '@/src/game/player/playerState';
import { controls } from '@/src/input/state';

const POOL = 60;

interface Bubble {
  alive: boolean;
  x: number;
  y: number;
  z: number;
  vy: number;
  r: number;
  /** 방출 시 반지름(상승하며 최대 1.4배까지 커짐) */
  r0: number;
  phase: number;
}

/** 거품 방출 API(이모트 등에서 사용) */
export const bubbleApi = {
  burst: (_x: number, _y: number, _z: number, _n: number): void => {},
};

const m4 = new Matrix4();
const q = new Quaternion();
const v = new Vector3();
const s = new Vector3();

export function Bubbles() {
  const ref = useRef<InstancedMesh>(null);
  const geom = useMemo(() => new SphereGeometry(1, 14, 10), []);
  const mat = useMemo(() => createBubbleMaterial(), []);
  useEffect(
    () => () => {
      geom.dispose();
      mat.dispose();
    },
    [geom, mat],
  );

  useEffect(() => {
    const pool: Bubble[] = Array.from({ length: POOL }, () => ({ alive: false, x: 0, y: 0, z: 0, vy: 0, r: 0.05, r0: 0.05, phase: 0 }));
    let cursor = 0;
    let acc = 0;
    let idleAcc = 0;
    const emit = (x: number, y: number, z: number) => {
      const b = pool[cursor];
      cursor = (cursor + 1) % POOL;
      b.alive = true;
      b.x = x + (Math.random() - 0.5) * 0.4;
      b.y = y + (Math.random() - 0.5) * 0.3;
      b.z = z + (Math.random() - 0.5) * 0.4;
      b.vy = 0.3 + Math.random() * 0.4;
      // 0.02~0.12, 작은 기포가 대부분
      b.r0 = 0.02 + Math.random() ** 2 * 0.1;
      b.r = b.r0;
      b.phase = Math.random() * 6.28;
    };
    bubbleApi.burst = (x, y, z, n) => {
      for (let i = 0; i < n; i++) emit(x, y, z);
    };
    const offEvt = onPlayerEvent((e) => {
      if (e === 'enterWater') bubbleApi.burst(player.pos.x, player.pos.y + 0.3, player.pos.z, 14);
    });
    const offRebase = onRebase((dx, dz) => {
      for (const b of pool) {
        b.x -= dx;
        b.z -= dz;
      }
    });
    const offSys = registerSystem(ORDER.fx, (dt) => {
      const m = ref.current;
      if (!m) return;
      // 방출: 빠르게 헤엄, 하강, 가끔 호흡
      if (player.depth > 0.8) {
        let rate = 0;
        if (controls.fast && player.speed > 3) rate += 14;
        if (player.vel.y < -1) rate += 6;
        acc += dt * rate;
        idleAcc += dt;
        if (idleAcc > 1.6) {
          idleAcc = 0;
          acc += 3;
        }
        // 머리(입) 근처
        const hx = player.pos.x - Math.sin(player.heading) * 0.8;
        const hz = player.pos.z - Math.cos(player.heading) * 0.8;
        while (acc >= 1) {
          acc -= 1;
          emit(hx, player.pos.y + 0.2, hz);
        }
      } else {
        acc = 0;
      }
      let n = 0;
      for (const b of pool) {
        if (!b.alive) continue;
        // 큰 기포가 더 빨리 오른다. 수압이 줄며 살짝 커진다
        b.vy = Math.min(1.2 + b.r0 * 12, b.vy + dt * 2.2);
        b.r = Math.min(b.r0 * 1.4, b.r + b.r0 * 0.12 * dt);
        b.y += b.vy * dt;
        b.phase += dt * 9;
        b.x += Math.sin(b.phase) * 0.25 * dt;
        b.z += Math.cos(b.phase * 0.8) * 0.25 * dt;
        if (b.y > engine.waveHeightAt(b.x, b.z) - 0.05) {
          b.alive = false;
          continue;
        }
        v.set(b.x, b.y, b.z);
        // 흔들림: 납작해졌다 길어졌다(부피 유지 근사)
        const w = 0.14 * Math.sin(b.phase * 1.7);
        s.set(b.r * (1 + w), b.r * (1 - w), b.r * (1 + w));
        m4.compose(v, q, s);
        m.setMatrixAt(n++, m4);
      }
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
    });
    return () => {
      offEvt();
      offRebase();
      offSys();
    };
  }, []);

  return <instancedMesh ref={ref} args={[geom, mat, POOL]} frustumCulled={false} renderOrder={7} />;
}
