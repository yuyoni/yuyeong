'use client';

import { useEffect, useMemo, useRef } from 'react';
import { AdditiveBlending, Color, CylinderGeometry, DoubleSide, InstancedMesh, Matrix4, Quaternion, ShaderMaterial, Vector3 } from 'three';
import { ORDER, registerSystem } from '@/src/game/systems';
import { PRESETS, useQuality } from '@/src/game/quality';
import { shared } from '@/src/game/shaders/uniforms';
import { skyState } from '@/src/game/sky/skyState';
import { hash2, smoothstep } from '@/src/lib/math';
import { underwaterState } from './underwaterState';

const MAX = 14;
const DAY_TINT = new Color(0.75, 0.95, 1.0);
const MOON_TINT = new Color(0.55, 0.7, 1.0);
const LEN = 42;
const BOX = 80;
const m4 = new Matrix4();
const q = new Quaternion();
const up = new Vector3(0, -1, 0);
const dir = new Vector3();
const pos = new Vector3();
const scl = new Vector3();

/** 수면 바로 아래 카메라 주변의 빛줄기(Additive 원뿔) */
export function GodRays() {
  const count = useQuality((s) => PRESETS[s.preset].godRays);
  const ref = useRef<InstancedMesh>(null);
  const geom = useMemo(() => {
    const g = new CylinderGeometry(0.5, 1.6, LEN, 10, 1, true);
    g.translate(0, -LEN / 2, 0); // 위쪽 끝이 원점(수면)
    return g;
  }, []);
  const mat = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uTime: shared.uTime, uAlpha: { value: 0 }, uTint: { value: new Color(0.75, 0.95, 1.0) } },
        vertexShader: /* glsl */ `
          varying float vT; varying float vSeed; varying vec3 vView; varying vec3 vN;
          void main() {
            vT = -position.y / ${LEN.toFixed(1)};
            vSeed = float(gl_InstanceID);
            vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
            vView = normalize(cameraPosition - wp.xyz);
            vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime; uniform float uAlpha; uniform vec3 uTint;
          varying float vT; varying float vSeed; varying vec3 vView; varying vec3 vN;
          void main() {
            float flicker = 0.55 + 0.45 * sin(uTime * (0.7 + fract(vSeed * 0.37)) + vSeed * 2.1);
            float edge = pow(1.0 - abs(dot(vView, vN)), 1.5);
            float a = (1.0 - edge) * (1.0 - smoothstep(0.1, 1.0, vT)) * smoothstep(0.0, 0.05, vT) * flicker * uAlpha * 0.24;
            gl_FragColor = vec4(uTint * a, a);
          }`,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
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
      registerSystem(ORDER.underwater + 0.1, (_dt, state) => {
        const m = ref.current;
        if (!m) return;
        const cam = state.camera.position;
        // 깊이 30 이상 페이드아웃. 밤에는 달빛 빛줄기(강도 0.15, 푸른빛), 구름이 가리면 약해진다
        const dayA = smoothstep(0.05, 0.4, skyState.sunIntensity);
        const moonA = skyState.night * (1 - shared.uCloud.value) * 0.15;
        const a = underwaterState.blend * (1 - smoothstep(10, 30, underwaterState.depth)) * Math.max(dayA, moonA);
        mat.uniforms.uAlpha.value = a;
        (mat.uniforms.uTint.value as Color).copy(DAY_TINT).lerp(MOON_TINT, dayA > moonA ? 0 : 1);
        m.visible = a > 0.01 && count > 0;
        if (!m.visible) return;
        // 태양 굴절 방향으로 기울인다(아래로 향함)
        const s = shared.uSunDir.value;
        dir.set(-s.x * 0.5, -1, -s.z * 0.5).normalize();
        q.setFromUnitVectors(up, dir);
        for (let i = 0; i < count; i++) {
          // 카메라 주변 BOX 안에서 월드 고정 위치로 wrap(카메라와 함께 미끄러지지 않게)
          const rx = hash2(i, 7) * BOX;
          const rz = hash2(i, 13) * BOX;
          const x = cam.x + ((((rx - cam.x) % BOX) + BOX) % BOX) - BOX / 2;
          const z = cam.z + ((((rz - cam.z) % BOX) + BOX) % BOX) - BOX / 2;
          pos.set(x, 0, z);
          const w = 0.7 + hash2(i, 3) * 1.2;
          scl.set(w, 0.8 + hash2(i, 5) * 0.4, w);
          m4.compose(pos, q, scl);
          m.setMatrixAt(i, m4);
        }
        m.count = count;
        m.instanceMatrix.needsUpdate = true;
      }),
    [count, mat],
  );

  return <instancedMesh ref={ref} args={[geom, mat, MAX]} frustumCulled={false} renderOrder={5} />;
}
