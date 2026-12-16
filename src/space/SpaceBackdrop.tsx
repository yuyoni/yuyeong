'use client';
/** 배경과 주변 연출: 성운 하늘, 별, 우주 먼지(속도감), 소행성대 */
import { useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  type Group,
  IcosahedronGeometry,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  type Points,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { ORDER, registerSystem } from '@/src/game/systems';
import { engine } from '@/src/game/engine';
import { spaceFlight } from './realm';
import { dustFrag, dustVert, skyFrag, skyVert, starFrag, starVert } from './shaders';

/** 결정적 난수(mulberry32) */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 하늘/별을 카메라에 붙여 무한히 멀게 보이게 한다 */
function useFollowCamera(ref: React.RefObject<{ position: Vector3 } | null>): void {
  useEffect(
    () =>
      registerSystem(ORDER.camera + 0.5, (_dt, state) => {
        ref.current?.position.copy(state.camera.position);
      }),
    [ref],
  );
}

export function SkyBox() {
  const ref = useRef<Object3D>(null);
  const geo = useMemo(() => new SphereGeometry(40000, 32, 16), []);
  const mat = useMemo(
    () => new ShaderMaterial({ vertexShader: skyVert, fragmentShader: skyFrag, side: BackSide, depthWrite: false, fog: false }),
    [],
  );
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  useFollowCamera(ref);
  return <mesh ref={ref} geometry={geo} material={mat} renderOrder={-4} frustumCulled={false} />;
}

const STAR_COUNT = 7000;

export function Stars() {
  const ref = useRef<Points>(null);
  const dpr = useThree((s) => s.viewport.dpr);
  const geo = useMemo(() => {
    const r = rng(20240611);
    const pos = new Float32Array(STAR_COUNT * 3);
    const size = new Float32Array(STAR_COUNT);
    const col = new Float32Array(STAR_COUNT * 3);
    const c = new Color();
    for (let i = 0; i < STAR_COUNT; i++) {
      // 구면 균일 분포
      const z = r() * 2 - 1;
      const a = r() * Math.PI * 2;
      const s = Math.sqrt(1 - z * z);
      pos[i * 3] = Math.cos(a) * s * 30000;
      pos[i * 3 + 1] = z * 30000;
      pos[i * 3 + 2] = Math.sin(a) * s * 30000;
      // 대부분 작고 어두운 별, 소수만 밝다
      const m = Math.pow(r(), 5);
      size[i] = 1.1 + m * 3.2;
      // 색온도: 푸른 흰색 ~ 노랑 ~ 주황
      const t = r();
      if (t < 0.25) c.setRGB(0.65, 0.78, 1.0);
      else if (t < 0.75) c.setRGB(1.0, 0.97, 0.92);
      else if (t < 0.92) c.setRGB(1.0, 0.86, 0.6);
      else c.setRGB(1.0, 0.65, 0.45);
      const k = 0.35 + m * 1.4;
      col[i * 3] = c.r * k;
      col[i * 3 + 1] = c.g * k;
      col[i * 3 + 2] = c.b * k;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('aSize', new BufferAttribute(size, 1));
    g.setAttribute('aColor', new BufferAttribute(col, 3));
    return g;
  }, []);
  const mat = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uScale: { value: dpr } },
        vertexShader: starVert,
        fragmentShader: starFrag,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    [dpr],
  );
  useEffect(
    () =>
      registerSystem(ORDER.camera + 0.5, () => {
        mat.uniforms.uTime.value = engine.time;
      }),
    [mat],
  );
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  useFollowCamera(ref);
  return <points ref={ref} geometry={geo} material={mat} renderOrder={-3} frustumCulled={false} />;
}

const DUST_COUNT = 900;
const DUST_BOX = 180;

/** 우주선 주변에서 흐르는 먼지: 월드에 고정된 입자라 이동하면 지나가며 속도를 보여 준다 */
export function SpaceDust() {
  const geo = useMemo(() => {
    const r = rng(77);
    const pos = new Float32Array(DUST_COUNT * 3);
    for (let i = 0; i < pos.length; i++) pos[i] = r() * DUST_BOX * 8;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    return g;
  }, []);
  const mat = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uCenter: { value: new Vector3() }, uBox: { value: DUST_BOX }, uScale: { value: 1 } },
        vertexShader: dustVert,
        fragmentShader: dustFrag,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    [],
  );
  useEffect(
    () =>
      registerSystem(ORDER.camera + 0.5, (_dt, state) => {
        mat.uniforms.uScale.value = (state.size.height * state.viewport.dpr) / 540;
        const p = spaceFlight.ctrl.pos;
        (mat.uniforms.uCenter.value as Vector3).set(p.x, p.y, p.z);
      }),
    [mat],
  );
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  return <points geometry={geo} material={mat} frustumCulled={false} />;
}

const ASTEROIDS = 320;

/** 소행성대: 지구를 비스듬히 두르는 고리. 멀리서 보면 띠, 가까이 가면 바위 */
export function AsteroidBelt() {
  const group = useRef<Group>(null);
  const geo = useMemo(() => {
    const g = new IcosahedronGeometry(1, 2);
    const p = g.attributes.position;
    const r = rng(5);
    // 표면을 울퉁불퉁하게: 같은 방향의 꼭짓점은 같은 변위를 갖도록 방향으로 해시한다
    const off = [r() * 10, r() * 10, r() * 10];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const d = 0.72 + 0.28 * (Math.sin(x * 3.1 + off[0]) * Math.cos(y * 2.7 + off[1]) * Math.sin(z * 3.7 + off[2]) * 0.5 + 0.5);
      p.setXYZ(i, x * d, y * d, z * d);
    }
    g.computeVertexNormals();
    return g;
  }, []);
  const mat = useMemo(() => new MeshStandardMaterial({ color: '#8a7f74', roughness: 1, metalness: 0, flatShading: true }), []);
  const mesh = useMemo(() => {
    const m = new InstancedMesh(geo, mat, ASTEROIDS);
    const r = rng(1234);
    const o = new Object3D();
    const col = new Color();
    for (let i = 0; i < ASTEROIDS; i++) {
      const a = r() * Math.PI * 2;
      // 달(1800u) 바깥으로
      const radius = 2300 + r() * 700;
      // 고리 평면 위 + 두께
      o.position.set(Math.cos(a) * radius, (r() - 0.5) * 160, Math.sin(a) * radius);
      const s = 3 + Math.pow(r(), 3) * 48;
      o.scale.set(s * (0.7 + r() * 0.6), s * (0.7 + r() * 0.6), s * (0.7 + r() * 0.6));
      o.rotation.set(r() * 6.28, r() * 6.28, r() * 6.28);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      const k = 0.5 + r() * 0.5;
      col.setRGB(k, k * (0.9 + r() * 0.1), k * (0.8 + r() * 0.15));
      m.setColorAt(i, col);
    }
    m.frustumCulled = false;
    return m;
  }, [geo, mat]);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
      mesh.dispose();
    },
    [geo, mat, mesh],
  );
  // 고리는 지구 적도면에서 22° 기울인다
  return (
    <group ref={group} rotation={[0.38, 0.6, 0]}>
      <primitive object={mesh} />
    </group>
  );
}
