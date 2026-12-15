'use client';
/** 비 파티클: 카메라 주변 상자 안에서 떨어지는 빗줄기(셰이더로 위치 계산, CPU 0). 수면 위에서만 */
import { useEffect, useMemo, useRef } from 'react';
import { BufferAttribute, BufferGeometry, LineSegments, ShaderMaterial, Vector2, Vector3 } from 'three';
import { ORDER, registerSystem } from '@/src/game/systems';
import { shared } from '@/src/game/shaders/uniforms';
import { useQuality } from '@/src/game/quality';
import { weatherState } from '@/src/weather/weatherState';
import { skyState } from '@/src/game/sky/skyState';

const MAX = 2400;
const BOX = 26;

/** 빗줄기 시드(선분 양 끝이 같은 시드, aEnd로 구분) */
function buildRainGeometry(): BufferGeometry {
  const g = new BufferGeometry();
  const seed = new Float32Array(MAX * 2 * 3);
  const end = new Float32Array(MAX * 2);
  for (let i = 0; i < MAX; i++) {
    const x = Math.random();
    const y = Math.random();
    const z = Math.random();
    for (let j = 0; j < 2; j++) {
      seed.set([x, y, z], (i * 2 + j) * 3);
      end[i * 2 + j] = j;
    }
  }
  g.setAttribute('position', new BufferAttribute(seed, 3));
  g.setAttribute('aEnd', new BufferAttribute(end, 1));
  return g;
}

export function Rain() {
  const ref = useRef<LineSegments>(null);
  const { geom, mat } = useMemo(() => {
    const g = buildRainGeometry();
    const m = new ShaderMaterial({
      uniforms: {
        uCam: { value: new Vector3() },
        uTime: shared.uTime,
        uWind: { value: new Vector2() },
        uAmount: { value: 0 },
        uLightning: shared.uLightning,
        uLight: { value: 1 },
      },
      vertexShader: /* glsl */ `
        attribute float aEnd;
        uniform vec3 uCam; uniform float uTime; uniform vec2 uWind; uniform float uAmount;
        varying float vA;
        const float BOX = ${BOX.toFixed(1)};
        void main() {
          vec3 vel = vec3(uWind.x, -16.0 - position.x * 4.0, uWind.y);
          vec3 p = position * BOX + vel * uTime;
          // 카메라 중심 상자 안으로 감기
          p = mod(p - uCam + BOX * 0.5, BOX) - BOX * 0.5 + uCam;
          p -= vel * 0.05 * aEnd;
          vA = step(position.z * 0.999, uAmount) * (1.0 - smoothstep(BOX * 0.3, BOX * 0.5, length(p.xz - uCam.xz)));
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uLightning;
        uniform float uLight;
        varying float vA;
        void main() {
          if (vA < 0.01) discard;
          gl_FragColor = vec4(vec3(0.75, 0.82, 0.9) * (uLight + uLightning * 2.0), 0.5 * vA);
        }`,
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    return { geom: g, mat: m };
  }, []);

  useEffect(
    () => () => {
      geom.dispose();
      mat.dispose();
    },
    [geom, mat],
  );

  useEffect(
    () =>
      registerSystem(ORDER.fx, (_dt, state) => {
        const l = ref.current;
        if (!l) return;
        const w = weatherState.current;
        // 프리셋별 밀도(낮음은 절반)
        const density = useQuality.getState().preset === 'low' ? 0.5 : 1;
        const amount = w.rain * density;
        const u = mat.uniforms;
        (u.uCam.value as Vector3).copy(state.camera.position);
        (u.uWind.value as Vector2).set(Math.cos(w.windDir) * w.wind * 0.4, -Math.sin(w.windDir) * w.wind * 0.4);
        u.uAmount.value = amount;
        // 밤에는 어둡게(번개 때만 번쩍)
        u.uLight.value = 0.18 + 0.82 * skyState.sunIntensity;
        l.visible = amount > 0.02 && shared.uUnderwater.value < 0.5;
      }),
    [mat],
  );

  return <lineSegments ref={ref} geometry={geom} material={mat} frustumCulled={false} />;
}
