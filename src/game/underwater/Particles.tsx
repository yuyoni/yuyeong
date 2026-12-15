'use client';

import { useEffect, useMemo } from 'react';
import { AdditiveBlending, BufferAttribute, BufferGeometry, ShaderMaterial, Vector4 } from 'three';
import { PRESETS, useQuality } from '@/src/game/quality';
import { shared } from '@/src/game/shaders/uniforms';
import { onRebase } from '@/src/game/engine';
import { ORDER, registerSystem } from '@/src/game/systems';
import { player } from '@/src/game/player/playerState';
import { hash2 } from '@/src/lib/math';
import { PlanktonTrail, TRAIL_LEN } from './plankton';

const BOX = 40;

const trail = new PlanktonTrail();
const trailU = Array.from({ length: TRAIL_LEN }, () => new Vector4(999, 999, 999, 0));

/**
 * 부유 입자: 카메라 중심 40u 박스 안에서 셰이더로 wrap, 느리게 떠다님, 수중에서만.
 * 밤에는 플레이어가 지나간 자리(0.3초)의 입자가 청록으로 반짝인다(생물발광).
 */
export function Particles() {
  const count = useQuality((s) => PRESETS[s.preset].particles);
  const geom = useMemo(() => {
    const g = new BufferGeometry();
    const p = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      p[i * 3] = hash2(i, 1) * BOX;
      p[i * 3 + 1] = hash2(i, 2) * BOX;
      p[i * 3 + 2] = hash2(i, 3) * BOX;
    }
    g.setAttribute('position', new BufferAttribute(p, 3));
    return g;
  }, [count]);
  const mat = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: {
          uTime: shared.uTime,
          uUnderwater: shared.uUnderwater,
          uColor: shared.uUwFogColor,
          uNight: shared.uNight,
          uTrail: { value: trailU },
        },
        vertexShader: /* glsl */ `
          uniform float uTime; uniform float uNight; uniform vec4 uTrail[${TRAIL_LEN}];
          varying float vFade; varying float vGlow;
          void main() {
            vec3 drift = vec3(sin(uTime * 0.07 + position.y), sin(uTime * 0.05 + position.x) * 0.3 + uTime * 0.08, cos(uTime * 0.06 + position.z));
            vec3 p = mod(position + drift - cameraPosition + ${(BOX / 2).toFixed(1)}, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)} + cameraPosition;
            vec4 mv = viewMatrix * vec4(p, 1.0);
            float d = -mv.z;
            vFade = (1.0 - smoothstep(8.0, ${(BOX / 2).toFixed(1)}, length(p - cameraPosition))) * step(0.2, d);
            // 생물발광: 궤적 점과의 거리 × 남은 세기, 입자마다 반짝임 위상이 다르다
            float g = 0.0;
            for (int i = 0; i < ${TRAIL_LEN}; i++) {
              g += uTrail[i].w * max(0.0, 1.0 - length(p - uTrail[i].xyz) / 2.5);
            }
            float tw = 0.6 + 0.4 * sin(uTime * 25.0 + position.x * 7.0 + position.z * 3.0);
            vGlow = min(1.0, g) * uNight * tw;
            gl_PointSize = clamp(60.0 / d, 1.0, 6.0) * (1.0 + vGlow * 0.8);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uUnderwater; uniform vec3 uColor; varying float vFade; varying float vGlow;
          void main() {
            vec2 c = gl_PointCoord - 0.5;
            float a = smoothstep(0.5, 0.1, length(c)) * vFade * uUnderwater * (0.55 + vGlow * 0.45);
            if (a < 0.01) discard;
            vec3 base = uColor * 1.8 + 0.25;
            vec3 glow = vec3(0.25, 1.0, 0.85) * 1.6;
            gl_FragColor = vec4(mix(base, glow, vGlow) * a, a);
          }`,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    [],
  );
  useEffect(() => {
    const offSys = registerSystem(ORDER.fx, (dt) => {
      const v = player.vel;
      trail.update(dt, player.pos.x, player.pos.y, player.pos.z, Math.hypot(v.x, v.y, v.z));
      for (let i = 0; i < TRAIL_LEN; i++) {
        const o = i * 4;
        trailU[i].set(trail.pts[o], trail.pts[o + 1], trail.pts[o + 2], trail.strength(i));
      }
    });
    const offRebase = onRebase((dx, dz) => trail.rebase(dx, dz));
    return () => {
      offSys();
      offRebase();
    };
  }, []);
  useEffect(() => () => geom.dispose(), [geom]);
  useEffect(() => () => mat.dispose(), [mat]);
  return <points geometry={geom} material={mat} frustumCulled={false} renderOrder={6} />;
}
