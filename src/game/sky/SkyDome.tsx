'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { Stars } from '@react-three/drei';
import {
  BackSide,
  Color,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  type DirectionalLight,
  type Group,
  type HemisphereLight,
  PMREMGenerator,
  Scene,
  type WebGLRenderTarget,
} from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { debugState } from '@/src/lib/debug';
import { smoothstep } from '@/src/lib/math';
import { useSettings } from '@/src/store/settings';
import { ORDER, registerSystem } from '@/src/game/systems';
import { shared } from '@/src/game/shaders/uniforms';
import { player } from '@/src/game/player/playerState';
import { resolveSun, sunDirection } from '@/src/world/sun';
import { skyState } from './skyState';
import { NightDome } from './NightDome';
import { PALETTE, sceneLinearForDisplay, type RGB } from '@/src/game/underwater/palette';

const DEG = Math.PI / 180;

function displayColor(rgb: RGB): Color {
  const l = sceneLinearForDisplay(rgb);
  return new Color().setRGB(l[0], l[1], l[2]);
}

const C = {
  dayZenith: new Color('#2F6FB8'),
  dayHorizon: new Color('#A9D3E6'),
  setZenith: new Color('#2B3F6B'),
  setHorizon: new Color('#F0A070'),
  // 밤하늘은 화면에 #050E1F(천정) / #13294A(지평선)로 보이도록 ACES 역보정한 씬 값
  nightZenith: displayColor(PALETTE.nightSkyZenith),
  nightHorizon: displayColor(PALETTE.nightSkyHorizon),
  /** 밤 반구광(달빛에 물든 남색): 아바타·지형이 검은 실루엣이 되지 않게 */
  nightHemi: new Color('#4A6A9A'),
  uwHemi: new Color('#3F8FA8'),
  sunHigh: new Color('#FFF4E0'),
  sunLow: new Color('#FF9E5E'),
  moon: new Color('#8FA8D8'),
  ground: new Color('#0B2230'),
  overZenith: new Color('#7D8790'),
  overHorizon: new Color('#A7AEB4'),
  flash: new Color('#C8D2FF'),
};
const tmpG = new Color();
const tmpA = new Color();
const tmpB = new Color();

/** 환경맵용 밤하늘 그라데이션(지평선 #13294A → 천정 #050E1F). 밤 비율만큼 Sky 위에 덮는다 */
function createNightEnvDome(): Mesh<SphereGeometry, ShaderMaterial> {
  const mat = new ShaderMaterial({
    uniforms: {
      uHorizon: { value: displayColor(PALETTE.nightSkyHorizon) },
      uZenith: { value: displayColor(PALETTE.nightSkyZenith) },
      uAlpha: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uHorizon; uniform vec3 uZenith; uniform float uAlpha; varying vec3 vDir;
      void main() {
        float h = clamp(normalize(vDir).y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(h, 0.6));
        // 아래 반구는 지평선색을 조금 어둡게(바다)
        col = mix(col, uHorizon * 0.7, step(normalize(vDir).y, 0.0));
        gl_FragColor = vec4(col, uAlpha);
      }`,
    side: BackSide,
    transparent: true,
    depthWrite: false,
  });
  return new Mesh(new SphereGeometry(50, 32, 16), mat);
}

function configureSky(sky: Sky, elevationSin: number, cloud = 0) {
  const u = sky.material.uniforms;
  // 구름량 → 탁도 증가, 구름 레이어 덮임
  u.turbidity.value = 6 + 8 * cloud;
  if (u.cloudCoverage) u.cloudCoverage.value = 0.15 + 0.8 * cloud;
  if (u.cloudDensity) u.cloudDensity.value = 0.35 + 0.5 * cloud;
  u.rayleigh.value = 1.2 + (1 - Math.max(0, elevationSin)) * 1.5;
  u.mieCoefficient.value = 0.005;
  u.mieDirectionalG.value = 0.8;
}

export function SkyDome() {
  const gl = useThree((s) => s.gl);
  const sky = useMemo(() => {
    const s = new Sky();
    s.scale.setScalar(4500);
    s.material.fog = false;
    s.frustumCulled = false;
    return s;
  }, []);
  const envSky = useMemo(() => {
    const s = new Sky();
    s.scale.setScalar(100);
    const u = s.material.uniforms;
    if (u.cloudCoverage) u.cloudCoverage.value = 0;
    return s;
  }, []);
  const starsRef = useRef<Group>(null);
  const sunRef = useRef<DirectionalLight>(null);
  const hemiRef = useRef<HemisphereLight>(null);

  useEffect(() => {
    const pmrem = new PMREMGenerator(gl);
    const envScene = new Scene();
    envScene.add(envSky);
    const nightEnv = createNightEnvDome();
    envScene.add(nightEnv);
    let envRT: WebGLRenderTarget | null = null;
    let lastEnvDir = { x: 0, y: -2, z: 0 };
    const now = new Date();
    let clockAcc = 999;

    const off = registerSystem(ORDER.ocean - 0.5, (dt, state) => {
      // 태양 위치(실제 시각은 1초마다만 재계산)
      clockAcc += dt;
      if (clockAcc > 1 || debugState.timeOverride != null) {
        now.setTime(Date.now());
        clockAcc = 0;
        const p = resolveSun(useSettings.getState().sky, now, player.geo.lat, player.geo.lon, debugState.timeOverride);
        skyState.elevation = p.elevation;
        skyState.azimuth = p.azimuth;
        sunDirection(p, skyState.dir);
      }
      const el = skyState.elevation;
      const d = skyState.dir;
      skyState.sunHeight = Math.max(0, d.y);
      skyState.sunIntensity = smoothstep(-6 * DEG, 8 * DEG, el);
      skyState.night = 1 - smoothstep(-10 * DEG, -2 * DEG, el);
      const dusk = 1 - smoothstep(2 * DEG, 18 * DEG, el); // 노을 비율

      // 하늘 돔: 카메라 따라다님
      const cam = state.camera;
      sky.position.copy(cam.position);
      sky.material.uniforms.sunPosition.value.set(d.x, d.y, d.z);
      if (sky.material.uniforms.time) sky.material.uniforms.time.value = shared.uTime.value;
      const cloud = shared.uCloud.value;
      const flash = shared.uLightning.value;
      configureSky(sky, d.y, cloud);
      const stars = starsRef.current;
      if (stars) {
        stars.position.copy(cam.position);
        stars.visible = skyState.night > 0.05 && shared.uUnderwater.value < 0.5 && cloud < 0.6;
      }
      sky.visible = shared.uUnderwater.value < 0.5;

      // 하늘색(반사/안개용)
      tmpA.copy(C.dayZenith).lerp(C.setZenith, dusk).lerp(C.nightZenith, skyState.night);
      tmpB.copy(C.dayHorizon).lerp(C.setHorizon, dusk).lerp(C.nightHorizon, skyState.night);
      // 흐림: 회색으로(밝기는 낮/밤에 맞춤), 번개 순간 밝게
      const lightAmt = 0.15 + 0.85 * skyState.sunIntensity;
      const over = cloud * 0.8;
      tmpA.lerp(tmpG.copy(C.overZenith).multiplyScalar(lightAmt), over);
      tmpB.lerp(tmpG.copy(C.overHorizon).multiplyScalar(lightAmt), over);
      if (flash > 0) {
        tmpA.lerp(C.flash, flash * 0.7);
        tmpB.lerp(C.flash, flash * 0.7);
      }
      shared.uSkyZenith.value.copy(tmpA);
      shared.uSkyHorizon.value.copy(tmpB);
      shared.uSunDir.value.set(d.x, Math.max(d.y, -0.2), d.z).normalize();
      shared.uSunColor.value.copy(C.sunLow).lerp(C.sunHigh, smoothstep(0, 20 * DEG, el));
      // 구름이 햇빛을 가린다
      const sunVis = 1 - 0.7 * cloud;
      shared.uSunIntensity.value = skyState.sunIntensity * sunVis;
      shared.uNight.value = skyState.night;

      // 수면 위 안개 값(수중 블렌드는 UnderwaterFog에서)
      shared.uFogColor.value.copy(tmpB);
      // 비/흐림이면 시야 감소
      shared.uFogDensity.value = 0.00018 * (1 + 0.8 * cloud + 3 * shared.uRain.value);

      // 조명
      const sun = sunRef.current;
      if (sun) {
        if (skyState.night > 0.5) {
          sun.color.copy(C.moon);
          sun.intensity = 0.25 * (1 - 0.6 * cloud);
          sun.position.set(-d.x * 100, Math.abs(d.y) * 100 + 30, -d.z * 100);
        } else {
          sun.color.copy(shared.uSunColor.value);
          sun.intensity = 1.5 * skyState.sunIntensity * sunVis + flash * 2.5;
          sun.position.set(d.x * 100, Math.max(d.y, 0.02) * 100, d.z * 100);
        }
      }
      const hemi = hemiRef.current;
      if (hemi) {
        hemi.color.copy(tmpB).lerp(tmpA, 0.5).lerp(C.nightHemi, skyState.night * 0.7);
        // 수중에서는 물이 산란한 청록빛이 위에서 온다
        hemi.color.lerp(C.uwHemi, shared.uUnderwater.value * 0.6);
        hemi.groundColor.copy(C.ground);
        // 하한 0.35(밤·흐림·수중에서도 형태가 보이게)
        hemi.intensity = Math.max(0.35, (0.15 + 0.35 * skyState.sunIntensity) * (1 - 0.3 * cloud)) + flash * 2;
      }

      // 환경맵: 태양 방향이 1° 이상 바뀌면 갱신
      const dot = d.x * lastEnvDir.x + d.y * lastEnvDir.y + d.z * lastEnvDir.z;
      if (dot < Math.cos(DEG)) {
        lastEnvDir = { x: d.x, y: d.y, z: d.z };
        envSky.material.uniforms.sunPosition.value.set(d.x, d.y, d.z);
        configureSky(envSky, d.y);
        nightEnv.material.uniforms.uAlpha.value = skyState.night;
        const rt = pmrem.fromScene(envScene, 0, 0.1, 1000);
        state.scene.environment = rt.texture;
        state.scene.environmentIntensity = 0.15 + 0.25 * skyState.sunIntensity;
        envRT?.dispose();
        envRT = rt;
      }
    });
    return () => {
      off();
      envRT?.dispose();
      nightEnv.geometry.dispose();
      nightEnv.material.dispose();
      pmrem.dispose();
    };
  }, [gl, sky, envSky]);

  return (
    <>
      <primitive object={sky} />
      <NightDome />
      <group ref={starsRef}>
        <Stars radius={2000} depth={50} count={4000} fade factor={6} />
      </group>
      <directionalLight ref={sunRef} position={[30, 70, -50]} intensity={2} />
      <hemisphereLight ref={hemiRef} args={['#BFE3F0', '#0B2230', 0.9]} />
    </>
  );
}
