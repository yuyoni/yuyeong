'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  AmbientLight,
  BackSide,
  BoxGeometry,
  Color,
  Group,
  InstancedMesh,
  MeshBasicMaterial,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  ShaderMaterial,
  SphereGeometry,
  DirectionalLight,
} from 'three';
import { player } from '@/src/game/player/playerState';
import { engine, onRebase } from '@/src/game/engine';
import { ORDER, registerSystem } from '@/src/game/systems';
import { skyWeather, updateSkyWeather } from './skyWeather';
import { skyState } from './skyState';
import { input } from '@/src/input/state';
import { useGame } from '@/src/store/game';
import { skyRoute } from './airRoute';
import { skyIsland } from './islandState';

const SKY_PALETTES = {
  oceanic: { zenith: '#1766b1', horizon: '#7ec9ef', cloud: '#f7fbff' },
  tropical: { zenith: '#0871b5', horizon: '#51c5e5', cloud: '#fbffff' },
  monsoon: { zenith: '#3e5d7b', horizon: '#9aafc0', cloud: '#9daab6' },
  arid: { zenith: '#347db2', horizon: '#f2bc79', cloud: '#fff1d8' },
  polar: { zenith: '#356f9b', horizon: '#b6d4ed', cloud: '#e9f1fb' },
  temperate: { zenith: '#1766b1', horizon: '#7ec9ef', cloud: '#f7fbff' },
} as const;
const STORM_TINT = new Color('#39485d');
const RAIN_SKY_TINT = new Color('#596d82');
const WHITE = new Color('#ffffff');
const DAY_CELESTIAL = new Color('#fff5cf');
const NIGHT_CELESTIAL = new Color('#dce8ff');
const NIGHT_ZENITH = new Color('#101c3b');
const NIGHT_HORIZON = new Color('#273653');
const DUSK_HORIZON = new Color('#f2a079');
const tmpSky = new Color();
const tmpHorizon = new Color();
let nextFlashAt = 12;
let flashStartedAt = -100;

const CLOUDS = [
  [-28, -9, -34, 1.4],
  [22, -5, -46, 1.8],
  [49, 3, -8, 1.5],
  [-52, 5, 8, 1.8],
  [-35, 17, 35, 1.25],
  [18, 22, 28, 1.5],
  [54, -18, 32, 1.3],
  [-4, -24, 55, 1.7],
  [5, 9, -76, 1.4],
  [-76, -1, -40, 1.2],
  [88, -7, -58, 1.6],
  [-96, 8, -18, 1.45],
  [77, 14, 43, 1.5],
  [-70, -16, 72, 1.8],
  [34, -28, 88, 1.35],
  [-18, 31, -104, 1.25],
  [110, 24, 8, 1.3],
  [-112, 2, 94, 1.4],
  [7, -38, -32, 1.7],
  [59, 34, -95, 1.2],
  [-42, 26, 104, 1.6],
] as const;

const DECK_CLOUDS = [
  [-260, -58, -210, 4.4], [-110, -48, -310, 3.8], [80, -54, -260, 4.8],
  [270, -62, -165, 4.1], [340, -48, 20, 3.7], [220, -57, 230, 4.6],
  [30, -52, 320, 4.2], [-190, -60, 240, 4.7], [-350, -50, 40, 3.8],
] as const;

function CloudBank({ material, scale = 1 }: { material: MeshStandardMaterial; scale?: number }) {
  const puffs = [
    [0, 0, 0, 5.5],
    [-5, -0.8, 0.4, 4.1],
    [4.7, -0.5, 0.2, 4.6],
    [-2.1, 2.6, -0.3, 4.4],
    [2.2, 2.1, 0.6, 4.8],
    [7.2, -1.5, -0.6, 2.9],
    [-8.1, -1.3, -0.4, 3.1],
  ] as const;

  return (
    <group scale={scale}>
      {puffs.map(([x, y, z, size], i) => (
        <mesh key={i} position={[x, y, z]} material={material} castShadow={false} receiveShadow={false}>
          <sphereGeometry args={[size, 12, 9]} />
        </mesh>
      ))}
    </group>
  );
}

function Airliner({ root }: { root: React.RefObject<Group | null> }) {
  return (
    <group ref={root} scale={1.7}>
      {/* Fuselage points along local +Z. */}
      <mesh rotation-x={Math.PI / 2}>
        <capsuleGeometry args={[0.32, 5.5, 4, 8]} />
        <meshStandardMaterial color="#f7fbff" roughness={0.5} metalness={0.12} />
      </mesh>
      <mesh position={[0, 0.08, 0.2]}>
        <boxGeometry args={[11, 0.14, 1.65]} />
        <meshStandardMaterial color="#eaf5ff" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.1, -2.5]}>
        <boxGeometry args={[3.5, 0.12, 0.85]} />
        <meshStandardMaterial color="#eaf5ff" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.63, -2.55]} rotation-x={-0.18}>
        <boxGeometry args={[0.13, 1.2, 0.78]} />
        <meshStandardMaterial color="#ef766d" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.38, -3.3]}>
        <boxGeometry args={[0.7, 0.06, 0.8]} />
        <meshStandardMaterial color="#ef766d" roughness={0.6} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 2.2, -0.34, 0.7]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.16, 0.16, 0.8, 8]} />
          <meshStandardMaterial color="#657c94" metalness={0.55} roughness={0.35} />
        </mesh>
      ))}
    </group>
  );
}

function Bird({ index }: { index: number }) {
  const root = useRef<Group>(null);
  const left = useRef<Mesh>(null);
  const right = useRef<Mesh>(null);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (root.current) {
      // Birds follow their own world-space routes; looking around never repositions them.
      const period = 18 + index * 2.7;
      const cycle = t / period + index * 0.173;
      const progress = cycle - Math.floor(cycle);
      const angle = index * 2.399 + Math.floor(cycle) * 1.71;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      const sideX = -dz;
      const sideZ = dx;
      const lateral = Math.sin(progress * Math.PI * 2 + index) * 9;
      const distance = (progress - 0.5) * 150;
      root.current.position.set(
        player.pos.x + dx * distance + sideX * lateral,
        player.pos.y + 7 + Math.sin(t * 1.8 + index) * 1.5 + index * 0.7,
        player.pos.z + dz * distance + sideZ * lateral,
      );
      root.current.rotation.y = angle + Math.PI / 2 + Math.sin(t * 0.7 + index) * 0.16;
      root.current.scale.setScalar(1.55 + index * 0.06);
      root.current.visible = skyWeather.storm < 0.9 || index < 2;
    }
    const flap = Math.sin(t * 8 + index * 0.7) * 0.55;
    if (left.current) left.current.rotation.z = flap;
    if (right.current) right.current.rotation.z = -flap;
  });

  return (
    <group ref={root}>
      <mesh scale={[0.18, 0.1, 0.42]}>
        <sphereGeometry args={[1, 8, 6]} />
        <meshStandardMaterial color="#34495e" roughness={1} />
      </mesh>
      <mesh ref={left} position={[-0.13, 0.03, 0]}>
        <boxGeometry args={[0.62, 0.055, 0.14]} />
        <meshStandardMaterial color="#34495e" roughness={1} />
      </mesh>
      <mesh ref={right} position={[0.13, 0.03, 0]}>
        <boxGeometry args={[0.62, 0.055, 0.14]} />
        <meshStandardMaterial color="#34495e" roughness={1} />
      </mesh>
    </group>
  );
}

function AirRain() {
  const drops = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const geometry = useMemo(() => new BoxGeometry(0.025, 1.5, 0.025), []);
  const material = useMemo(() => new MeshBasicMaterial({ color: '#d9edff', transparent: true, opacity: 0.5, depthWrite: false }), []);

  useFrame(({ clock }) => {
    if (!drops.current) return;
    const count = 96;
    const rain = Math.max(skyWeather.rain, skyWeather.storm * 0.82);
    const activeCount = Math.round(count * rain);
    const windX = Math.cos(skyWeather.windDir);
    const windZ = -Math.sin(skyWeather.windDir);
    for (let i = 0; i < count; i++) {
      const active = i < activeCount;
      const seed = i * 17.31;
      const fall = (clock.elapsedTime * 36 + i * 9.17) % 54;
      dummy.position.set(
        player.pos.x + Math.sin(seed) * 24 + windX * fall * 0.18,
        player.pos.y + 28 - fall,
        player.pos.z + Math.cos(seed * 1.7) * 24 + windZ * fall * 0.18,
      );
      dummy.rotation.set(0, 0, Math.atan2(windX, Math.max(0.25, -windZ)) * 0.18);
      dummy.scale.set(active ? 1 : 0, active ? 1 : 0, active ? 1 : 0);
      dummy.updateMatrix();
      drops.current.setMatrixAt(i, dummy.matrix);
    }
    drops.current.instanceMatrix.needsUpdate = true;
    drops.current.visible = activeCount > 0;
  });

  return <instancedMesh ref={drops} args={[geometry, material, 96]} frustumCulled={false} />;
}

const ringPosition = { x: 0, y: 0, z: 0 };
const forward = { x: 0, z: -1 };
let wasInSky = false;

function AirCurrentRing() {
  const root = useRef<Group>(null);
  useEffect(
    () =>
      onRebase((dx, dz) => {
        ringPosition.x -= dx;
        ringPosition.z -= dz;
      }),
    [],
  );

  const placeAhead = () => {
    forward.x = -Math.sin(input.yaw);
    forward.z = -Math.cos(input.yaw);
    const side = (Math.random() - 0.5) * 18;
    ringPosition.x = player.pos.x + forward.x * 48 + Math.cos(input.yaw) * side;
    ringPosition.y = player.pos.y + 5 + Math.random() * 10;
    ringPosition.z = player.pos.z + forward.z * 48 - Math.sin(input.yaw) * side;
  };

  useFrame(() => {
    if (!player.skyMode) {
      wasInSky = false;
      if (root.current) root.current.visible = false;
      return;
    }
    if (!wasInSky) {
      wasInSky = true;
      placeAhead();
    }
    if (root.current) {
      root.current.visible = true;
      root.current.position.set(ringPosition.x, ringPosition.y, ringPosition.z);
      root.current.rotation.y = input.yaw;
      root.current.scale.setScalar(1 + Math.sin(performance.now() * 0.004) * 0.06);
    }
    const dx = ringPosition.x - player.pos.x;
    const dy = ringPosition.y - player.pos.y;
    const dz = ringPosition.z - player.pos.z;
    if (Math.hypot(dx, dy, dz) < 5.5) {
      skyRoute.rings++;
      player.vel.x += forward.x * 5;
      player.vel.z += forward.z * 5;
      player.vel.y = Math.min(16, player.vel.y + 7);
      useGame.getState().pushToast({
        title: '기류 고리를 통과했어요!',
        sub: `상승 기류를 탔어요 · ${skyRoute.rings}회`,
        tone: 'first',
        key: 'air-current-ring',
      });
      placeAhead();
    }
  });

  return (
    <group ref={root}>
      <mesh>
        <torusGeometry args={[4.2, 0.2, 12, 48]} />
        <meshBasicMaterial color="#8df8ff" toneMapped={false} />
      </mesh>
      <mesh>
        <torusGeometry args={[4.65, 0.07, 8, 48]} />
        <meshBasicMaterial color="#c0ffff" transparent opacity={0.42} toneMapped={false} />
      </mesh>
      <mesh position={[0, 4.8, 0]}>
        <sphereGeometry args={[0.55, 12, 10]} />
        <meshBasicMaterial color="#fff2a6" toneMapped={false} />
      </mesh>
    </group>
  );
}

export function SkyEnvironment() {
  const dome = useRef<Mesh>(null);
  const clouds = useRef<Group>(null);
  const deck = useRef<Group>(null);
  const airplane = useRef<Group>(null);
  const sunDisc = useRef<Mesh>(null);
  const ambient = useRef<AmbientLight>(null);
  const sun = useRef<DirectionalLight>(null);
  const cloudMaterial = useMemo(() => new MeshStandardMaterial({ color: '#f7fbff', roughness: 1 }), []);
  const skyMaterial = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: {
          uZenith: { value: new Color('#1766b1') },
          uHorizon: { value: new Color('#7ec9ef') },
        },
        vertexShader: /* glsl */ `
          varying vec3 vDirection;
          void main() {
            vDirection = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uZenith;
          uniform vec3 uHorizon;
          varying vec3 vDirection;
          void main() {
            float height = clamp(normalize(vDirection).y, 0.0, 1.0);
            float blend = pow(height, 0.62);
            gl_FragColor = vec4(mix(uHorizon, uZenith, blend), 1.0);
            #include <colorspace_fragment>
          }
        `,
        side: BackSide,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
      }),
    [],
  );

  useEffect(
    () =>
      registerSystem(ORDER.player - 0.5, (dt) => {
        const countryIndex = skyIsland.grounded && skyIsland.active
          ? skyIsland.active.countryIndex
          : player.sample.countryIndex;
        const country = engine.regions.country(countryIndex);
        updateSkyWeather(
          dt,
          countryIndex,
          player.geo.lat,
          country ? { a3: country.a3, a2: country.a2, name: engine.regions.countryName(country) } : null,
        );
      }),
    [],
  );

  useFrame(({ clock, camera }, dt) => {
    const t = clock.elapsedTime;
    if (dome.current) dome.current.position.copy(camera.position);
    const windX = Math.cos(skyWeather.windDir) * skyWeather.wind * 0.2;
    const windZ = -Math.sin(skyWeather.windDir) * skyWeather.wind * 0.2;
    if (clouds.current) {
      clouds.current.position.set(player.pos.x, player.pos.y, player.pos.z);
      clouds.current.children.forEach((child, i) => {
        const [x, y, z, scale] = CLOUDS[i];
        if (!child.userData.initialized) {
          child.position.set(x, y, z);
          child.scale.setScalar(scale);
          child.userData.initialized = true;
        }
        child.position.x -= (player.vel.x + windX) * dt * 0.52;
        child.position.z -= (player.vel.z + windZ) * dt * 0.52;
        if (child.position.x > 105) child.position.x -= 210;
        if (child.position.x < -105) child.position.x += 210;
        if (child.position.z > 105) child.position.z -= 210;
        if (child.position.z < -105) child.position.z += 210;
        const activeForWeather = i < Math.round(5 + skyWeather.cloud * (CLOUDS.length - 5));
        const blockingIslandView = skyIsland.grounded
          && Math.hypot(child.position.x, child.position.z) < 62
          && Math.abs(child.position.y) < 34;
        child.visible = activeForWeather && !blockingIslandView;
      });
    }
    if (deck.current) {
      deck.current.position.set(player.pos.x, player.pos.y, player.pos.z);
      deck.current.visible = skyWeather.cloud > 0.34;
      deck.current.children.forEach((child, i) => {
        const [x, y, z, scale] = DECK_CLOUDS[i];
        if (!child.userData.initialized) {
          child.position.set(x, y, z);
          child.scale.setScalar(scale);
          child.userData.initialized = true;
        }
        child.position.x -= (player.vel.x + windX) * dt * 0.2;
        child.position.z -= (player.vel.z + windZ) * dt * 0.2;
        if (child.position.x > 420) child.position.x -= 840;
        if (child.position.x < -420) child.position.x += 840;
        if (child.position.z > 420) child.position.z -= 840;
        if (child.position.z < -420) child.position.z += 840;
      });
    }
    if (airplane.current) {
      const passDuration = 24;
      const interval = 42;
      const flightClock = t + 11;
      const passIndex = Math.floor(flightClock / interval);
      const cycle = flightClock % interval;
      const progress = cycle / passDuration;
      const angle = (0.72 + passIndex * 2.399) % (Math.PI * 2);
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      const sideX = -dz;
      const sideZ = dx;
      const lateral = -100 + progress * 200;
      const arc = Math.sin(progress * Math.PI) * 12;
      airplane.current.visible = cycle < passDuration;
      airplane.current.position.set(
        player.pos.x + dx * lateral + sideX * arc,
        player.pos.y + 32 + Math.sin(t * 0.3) * 1.5,
        player.pos.z + dz * lateral + sideZ * arc,
      );
      airplane.current.rotation.y = angle + Math.PI / 2;
      airplane.current.rotation.z = -0.06;
    }
    if (sunDisc.current) {
      // Keep the sun/moon at a fixed world bearing; camera drag only changes the view.
      sunDisc.current.position.set(player.pos.x - 125, player.pos.y + 48, player.pos.z - 45);
      const material = sunDisc.current.material;
      if (material instanceof MeshBasicMaterial) {
        material.color.copy(DAY_CELESTIAL).lerp(NIGHT_CELESTIAL, skyState.night);
      }
    }

    const palette = SKY_PALETTES[skyWeather.climate];
    const stormMix = Math.min(0.82, skyWeather.cloud * 0.32 + skyWeather.storm * 0.55 + skyWeather.rain * 0.12);
    tmpSky.set(palette.zenith).lerp(STORM_TINT, stormMix).lerp(NIGHT_ZENITH, skyState.night * 0.9);
    tmpHorizon.set(palette.horizon).lerp(RAIN_SKY_TINT, skyWeather.rain * 0.32 + skyWeather.storm * 0.42);
    tmpHorizon.lerp(DUSK_HORIZON, (1 - skyState.sunIntensity) * (1 - skyState.night) * 0.65);
    tmpHorizon.lerp(NIGHT_HORIZON, skyState.night * 0.85);
    skyMaterial.uniforms.uZenith.value.copy(tmpSky);
    skyMaterial.uniforms.uHorizon.value.copy(tmpHorizon);
    cloudMaterial.color.set(palette.cloud).lerp(STORM_TINT, Math.min(0.8, skyWeather.storm * 0.62 + skyWeather.cloud * 0.14));

    if (skyWeather.storm > 0.55 && t > nextFlashAt) {
      flashStartedAt = t;
      nextFlashAt = t + 12 + Math.random() * 18;
    }
    const flash = Math.max(0, 1 - (t - flashStartedAt) / 0.35) * skyWeather.storm;
    if (ambient.current) ambient.current.intensity = 0.9 - stormMix * 0.38 + flash * 1.2;
    if (sun.current) sun.current.intensity = 1.6 - stormMix * 0.8 + flash * 3.5;
    if (sun.current) sun.current.color.set(palette.horizon).lerp(WHITE, 0.7);
    void dt;
  });

  const geometry = useMemo(() => new SphereGeometry(900, 32, 20), []);

  return (
    <group>
      <mesh ref={dome} geometry={geometry} material={skyMaterial} renderOrder={-100} frustumCulled={false} />
      <ambientLight ref={ambient} intensity={1.45} color="#d8efff" />
      <directionalLight ref={sun} position={[-45, 85, 35]} intensity={2.2} color="#fff2d9" />
      <mesh ref={sunDisc}>
        <sphereGeometry args={[5.5, 20, 16]} />
        <meshBasicMaterial color="#fff5cf" toneMapped={false} />
      </mesh>
      <group ref={clouds}>
        {CLOUDS.map((_, i) => (
          <group key={i}><CloudBank material={cloudMaterial} /></group>
        ))}
      </group>
      <group ref={deck}>
        {DECK_CLOUDS.map((_, i) => (
          <group key={i}><CloudBank material={cloudMaterial} /></group>
        ))}
      </group>
      <Airliner root={airplane} />
      {Array.from({ length: 7 }, (_, i) => <Bird key={i} index={i} />)}
      <AirRain />
      <AirCurrentRing />
    </group>
  );
}
