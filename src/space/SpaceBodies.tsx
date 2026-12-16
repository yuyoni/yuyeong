'use client';
/** 천체: 지구(+구름, 대기 글로), 달, 화성, 태양 빛. 지구는 고정이고 낮/밤 경계는 발사 지점의 태양 시각에서 온다. */
import { useEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  BackSide,
  CanvasTexture,
  LinearFilter,
  type Mesh,
  NoColorSpace,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  type Sprite,
  type DirectionalLight,
  TextureLoader,
  Vector3,
} from 'three';
import { BASE_PATH } from '@/src/lib/constants';
import { smoothstep } from '@/src/lib/math';
import { ORDER, registerSystem } from '@/src/game/systems';
import { engine } from '@/src/game/engine';
import { SPACE } from './spaceMath';
import { spaceFlight } from './flightState';
import { rabbitMaskCanvas } from './moonRabbits/rabbitArt';
import { atmoFrag, atmoVert, cloudFrag, earthFrag, earthVert, marsFrag, marsVert, moonFrag, moonVert } from './shaders';

/** 모든 천체 셰이더가 공유하는 uniform */
const sunU = { value: new Vector3(0, 0, 1) };
const timeU = { value: 0 };
const atmoFade = { value: 1 };

const camPos = new Vector3();

/** 태양 방향 uniform 갱신 + 대기 글로 페이드(대기권 안쪽에서는 끈다) */
function useBodyUniforms(): void {
  useEffect(
    () =>
      registerSystem(ORDER.camera + 0.4, (_dt, state) => {
        const s = spaceFlight.sun;
        sunU.value.set(s.x, s.y, s.z);
        timeU.value = engine.time;
        state.camera.getWorldPosition(camPos);
        const alt = camPos.length() - SPACE.earthR;
        atmoFade.value = smoothstep(SPACE.earthR * 0.062, SPACE.earthR * 0.1, alt);
      }),
    [],
  );
}

export function Earth() {
  const geo = useMemo(() => new SphereGeometry(SPACE.earthR, 160, 112), []);
  const cloudGeo = useMemo(() => new SphereGeometry(SPACE.earthR * 1.012, 96, 64), []);
  const atmoGeo = useMemo(() => new SphereGeometry(SPACE.earthR * 1.06, 96, 64), []);
  const map = useMemo(() => {
    const t = new TextureLoader().load(`${BASE_PATH}/world/world-map.png`);
    t.colorSpace = NoColorSpace;
    // 경도 이음매(±180°)에서 밉맵 줄무늬가 생기지 않게 밉맵을 쓰지 않는다
    t.generateMipmaps = false;
    t.minFilter = LinearFilter;
    t.magFilter = LinearFilter;
    return t;
  }, []);
  const earthMat = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uMap: { value: map }, uSunDir: sunU },
        vertexShader: earthVert,
        fragmentShader: earthFrag,
      }),
    [map],
  );
  const cloudMat = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uSunDir: sunU, uTime: timeU },
        vertexShader: earthVert,
        fragmentShader: cloudFrag,
        transparent: true,
        depthWrite: false,
      }),
    [],
  );
  const atmoMat = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uSunDir: sunU, uFade: atmoFade },
        vertexShader: atmoVert,
        fragmentShader: atmoFrag,
        side: BackSide,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    [],
  );
  useBodyUniforms();
  useEffect(
    () => () => {
      geo.dispose();
      cloudGeo.dispose();
      atmoGeo.dispose();
      map.dispose();
      earthMat.dispose();
      cloudMat.dispose();
      atmoMat.dispose();
    },
    [geo, cloudGeo, atmoGeo, map, earthMat, cloudMat, atmoMat],
  );
  return (
    <>
      <mesh geometry={geo} material={earthMat} frustumCulled={false} />
      <mesh geometry={cloudGeo} material={cloudMat} frustumCulled={false} renderOrder={1} />
      <mesh geometry={atmoGeo} material={atmoMat} frustumCulled={false} renderOrder={2} />
    </>
  );
}

export function Moon() {
  const ref = useRef<Mesh>(null);
  const geo = useMemo(() => new SphereGeometry(SPACE.moonR, 96, 64), []);
  const earthDir = useMemo(() => ({ value: new Vector3() }), []);
  const rabbitTex = useMemo(() => {
    const t = new CanvasTexture(rabbitMaskCanvas());
    t.colorSpace = NoColorSpace;
    return t;
  }, []);
  const mat = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uSunDir: sunU, uEarthDir: earthDir, uRabbit: { value: rabbitTex } },
        vertexShader: moonVert,
        fragmentShader: moonFrag,
      }),
    [earthDir, rabbitTex],
  );
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
      rabbitTex.dispose();
    },
    [geo, mat, rabbitTex],
  );
  useEffect(
    () =>
      registerSystem(ORDER.camera + 0.4, () => {
        const m = ref.current;
        if (!m) return;
        const c = spaceFlight.ctrl.moon;
        m.position.set(c.x, c.y, c.z);
        earthDir.value.set(-c.x, -c.y, -c.z).normalize();
      }),
    [earthDir],
  );
  return <mesh ref={ref} geometry={geo} material={mat} frustumCulled={false} />;
}

/** 화성(일론 머스크 기지). 셰이더만으로 그린다(텍스처 파일 없음) */
export function Mars() {
  const ref = useRef<Mesh>(null);
  const geo = useMemo(() => new SphereGeometry(SPACE.marsR, 96, 64), []);
  const u = useMemo(() => ({ earth: { value: new Vector3() }, cam: { value: new Vector3() }, center: { value: new Vector3() } }), []);
  const mat = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uSunDir: sunU, uEarthDir: u.earth, uCamPos: u.cam, uCenter: u.center, uRadius: { value: SPACE.marsR } },
        vertexShader: marsVert,
        fragmentShader: marsFrag,
      }),
    [u],
  );
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  useEffect(
    () =>
      registerSystem(ORDER.camera + 0.4, (_dt, state) => {
        const m = ref.current;
        if (!m) return;
        const c = spaceFlight.ctrl.mars;
        m.position.set(c.x, c.y, c.z);
        u.earth.value.set(-c.x, -c.y, -c.z).normalize();
        u.center.value.set(c.x, c.y, c.z);
        state.camera.getWorldPosition(u.cam.value);
      }),
    [u],
  );
  return <mesh ref={ref} geometry={geo} material={mat} frustumCulled={false} />;
}

/** 태양: 디렉셔널 라이트(소행성용) + 카메라 기준 먼 곳의 빛무리 스프라이트 */
export function Sun() {
  const light = useRef<DirectionalLight>(null);
  const sprite = useRef<Sprite>(null);
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    if (g) {
      const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
      grad.addColorStop(0, 'rgba(255,252,240,1)');
      grad.addColorStop(0.05, 'rgba(255,244,210,0.98)');
      grad.addColorStop(0.16, 'rgba(255,214,140,0.5)');
      grad.addColorStop(0.45, 'rgba(255,160,70,0.1)');
      grad.addColorStop(1, 'rgba(255,140,50,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 256, 256);
    }
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    return t;
  }, []);
  useEffect(() => () => tex.dispose(), [tex]);
  useEffect(
    () =>
      registerSystem(ORDER.camera + 0.5, (_dt, state) => {
        const s = spaceFlight.sun;
        const sp = sprite.current;
        if (sp) {
          sp.position.set(
            state.camera.position.x + s.x * 30000,
            state.camera.position.y + s.y * 30000,
            state.camera.position.z + s.z * 30000,
          );
        }
        const l = light.current;
        if (l) l.position.set(s.x * 1000, s.y * 1000, s.z * 1000);
      }),
    [],
  );
  return (
    <>
      <directionalLight ref={light} intensity={3.4} color="#fff3e0" />
      <ambientLight intensity={0.05} color="#8fa8ff" />
      <sprite ref={sprite} scale={[9000, 9000, 1]} frustumCulled={false} renderOrder={-1}>
        <spriteMaterial map={tex} blending={AdditiveBlending} depthWrite={false} toneMapped={false} fog={false} transparent />
      </sprite>
    </>
  );
}
