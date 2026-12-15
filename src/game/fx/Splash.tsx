'use client';
/** 물보라 파티클: 입수/출수/점프 착수 폭발 + 물살 타기·자유형 중 연속 분사 */
import { useEffect, useMemo } from 'react';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial } from 'three';
import { ORDER, registerSystem } from '@/src/game/systems';
import { engine, onRebase } from '@/src/game/engine';
import { onPlayerEvent, player } from '@/src/game/player/playerState';
import { Stroke } from '@/src/game/player/PlayerController';

const POOL = 400;
const GRAVITY = 9.8;

const vert = /* glsl */ `
attribute float aLife;
attribute float aSize;
varying float vLife;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  // 카메라 바로 앞 입자는 흐리게(화면을 덮지 않게)
  vLife = aLife * smoothstep(1.0, 3.0, -mv.z);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(aSize * (300.0 / max(0.5, -mv.z)), 20.0) * step(0.001, aLife);
}
`;
const frag = /* glsl */ `
varying float vLife;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = smoothstep(0.5, 0.2, d) * clamp(vLife * 2.0, 0.0, 1.0) * 0.7;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vec3(0.85, 0.95, 1.0), a);
}
`;

/** 원격 플레이어 등 외부에서 물보라를 낼 때 사용 */
export const splashApi = {
  burst: (_x: number, _y: number, _z: number, _n: number, _power: number): void => {},
};

export function Splash() {
  const { points, geom, mat } = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(POOL * 3), 3));
    g.setAttribute('aLife', new BufferAttribute(new Float32Array(POOL), 1));
    g.setAttribute('aSize', new BufferAttribute(new Float32Array(POOL), 1));
    const m = new ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const p = new Points(g, m);
    p.frustumCulled = false;
    return { points: p, geom: g, mat: m };
  }, []);

  useEffect(
    () => () => {
      geom.dispose();
      mat.dispose();
    },
    [geom, mat],
  );

  useEffect(() => {
    const pos = geom.getAttribute('position') as BufferAttribute;
    const life = geom.getAttribute('aLife') as BufferAttribute;
    const size = geom.getAttribute('aSize') as BufferAttribute;
    const P = pos.array as Float32Array;
    const L = life.array as Float32Array;
    const S = size.array as Float32Array;
    const V = new Float32Array(POOL * 3);
    let cursor = 0;
    let acc = 0;

    const emit = (x: number, y: number, z: number, vx: number, vy: number, vz: number, life0: number, s: number) => {
      const i = cursor;
      cursor = (cursor + 1) % POOL;
      P[i * 3] = x;
      P[i * 3 + 1] = y;
      P[i * 3 + 2] = z;
      V[i * 3] = vx;
      V[i * 3 + 1] = vy;
      V[i * 3 + 2] = vz;
      L[i] = life0;
      S[i] = s;
    };
    const burst = (x: number, y: number, z: number, n: number, power: number) => {
      for (let k = 0; k < n; k++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random();
        const h = (1.5 + Math.random() * 3) * power;
        emit(
          x + Math.cos(a) * r * 0.5,
          y,
          z + Math.sin(a) * r * 0.5,
          Math.cos(a) * (0.5 + r * 2) * power,
          h,
          Math.sin(a) * (0.5 + r * 2) * power,
          0.6 + Math.random() * 0.5,
          0.08 + Math.random() * 0.1,
        );
      }
    };
    splashApi.burst = burst;

    const offEvt = onPlayerEvent((e) => {
      const p = player.pos;
      const w = player.waveH;
      if (e === 'enterWater') burst(p.x, w, p.z, 30, 1);
      else if (e === 'exitWater') burst(p.x, w, p.z, 14, 0.6);
      else if (e === 'splash') burst(p.x, w, p.z, 50, 1.3);
      else if (e === 'jump') burst(p.x, w, p.z, 20, 0.7);
    });
    const offRebase = onRebase((dx, dz) => {
      for (let i = 0; i < POOL; i++) {
        P[i * 3] -= dx;
        P[i * 3 + 2] -= dz;
      }
    });

    const offSys = registerSystem(ORDER.fx, (dt) => {
      // 연속 분사: 물살 타기(뒤/옆으로 강하게), 수면 자유형(약하게)
      let rate = 0;
      let power = 0;
      if (player.stroke === Stroke.Cruise) {
        rate = 120;
        power = 1;
      } else if (player.stroke === Stroke.Freestyle && player.depth < 0.6) {
        rate = 14;
        power = 0.35;
      }
      if (rate > 0) {
        acc += dt * rate;
        const v = player.vel;
        const hs = Math.hypot(v.x, v.z) || 1;
        const fx = v.x / hs;
        const fz = v.z / hs;
        const wave = engine.waveHeightAt(player.pos.x, player.pos.z);
        while (acc >= 1) {
          acc -= 1;
          const side = Math.random() < 0.5 ? -1 : 1;
          const along = (Math.random() - 0.3) * 1.2;
          const x = player.pos.x + fx * along - fz * side * 0.35;
          const z = player.pos.z + fz * along + fx * side * 0.35;
          const out = (1.5 + Math.random() * 2.5) * power;
          emit(
            x,
            wave,
            z,
            -fz * side * out + v.x * 0.55 - fx * out * 0.5,
            (1.2 + Math.random() * 2.2) * power,
            fx * side * out + v.z * 0.55 - fz * out * 0.5,
            0.4 + Math.random() * 0.4,
            (0.06 + Math.random() * 0.12) * (0.6 + power * 0.6),
          );
        }
      } else acc = 0;

      let alive = 0;
      for (let i = 0; i < POOL; i++) {
        if (L[i] <= 0) continue;
        alive++;
        L[i] -= dt;
        V[i * 3 + 1] -= GRAVITY * dt;
        P[i * 3] += V[i * 3] * dt;
        P[i * 3 + 1] += V[i * 3 + 1] * dt;
        P[i * 3 + 2] += V[i * 3 + 2] * dt;
        if (L[i] <= 0) L[i] = 0;
      }
      points.visible = alive > 0;
      pos.needsUpdate = true;
      life.needsUpdate = true;
      size.needsUpdate = true;
    });
    return () => {
      offEvt();
      offRebase();
      offSys();
      splashApi.burst = () => {};
    };
  }, [geom, points]);

  return <primitive object={points} />;
}
