'use client';

import { CameraRig } from './player/CameraRig';
import { Player } from './player/Player';
import { OceanSurface } from './ocean/OceanSurface';
import { OceanHorizon } from './ocean/OceanHorizon';
import { SkyDome } from './sky/SkyDome';
import { RabbitMoon } from './sky/RabbitMoon';
import { UnderwaterFog } from './underwater/UnderwaterFog';
import { GodRays } from './underwater/GodRays';
import { Particles } from './underwater/Particles';
import { Bubbles } from './underwater/Bubbles';
import { Splash } from './fx/Splash';
import { SpeedLines } from './fx/SpeedLines';
import { WeatherSystem } from './weather/WeatherSystem';
import { AudioSystem } from '@/src/audio/AudioSystem';
import { Effects } from './Effects';
import { RegionSystem } from './RegionSystem';
import { QualityController } from './QualityController';
import { Seabed } from './terrain/Seabed';
import { FarTerrain } from './terrain/FarTerrain';
import { SeabedDecor } from './terrain/SeabedDecor';
import { Creatures } from './creatures/Creatures';
import { RemotePlayers } from './peers/RemotePlayers';
import { SpaceFriendMarkers } from './peers/SpaceFriendMarkers';
import { NetSync } from '@/src/net/NetSync';
import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import { Color, FogExp2, type Group, type Scene } from 'three';
import { player } from './player/playerState';
import { SkyEnvironment } from './sky/SkyEnvironment';
import { SkyIsland } from './sky/SkyIsland';
import { useRealm } from '@/src/space/flightState';
import { SpaceScene } from '@/src/space/SpaceScene';

const SEA_BACKGROUND = new Color('#8FC4DA');
const SKY_BACKGROUND = new Color('#9dd5f5');
const SEA_FOG = new FogExp2('#8FC4DA', 0.00018);

function applyWorldMode(sea: Group | null, sky: Group | null, scene: Scene, inSky: boolean) {
  if (sea) sea.visible = !inSky;
  if (sky) sky.visible = inSky;
  scene.background = inSky ? SKY_BACKGROUND : SEA_BACKGROUND;
  scene.fog = inSky ? null : SEA_FOG;
}

function WorldMode({ sea, sky }: { sea: React.RefObject<Group | null>; sky: React.RefObject<Group | null> }) {
  const scene = useThree((state) => state.scene);
  useFrame(() => applyWorldMode(sea.current, sky.current, scene, player.skyMode));
  return null;
}

function OceanScene() {
  const sea = useRef<Group>(null);
  const sky = useRef<Group>(null);
  return (
    <>
      <color attach="background" args={['#8FC4DA']} />
      <fogExp2 attach="fog" args={['#8FC4DA', 0.00018]} />
      <WorldMode sea={sea} sky={sky} />
      <group ref={sea}>
        <SkyDome />
        <RabbitMoon />
        <Seabed />
        <SeabedDecor />
        <Creatures />
        <FarTerrain />
        <OceanSurface />
        <OceanHorizon />
        <UnderwaterFog />
        <GodRays />
        <Particles />
        <Bubbles />
        <Splash />
        <SpeedLines />
        <WeatherSystem />
      </group>
      <group ref={sky}>
        <SkyEnvironment />
        <SkyIsland />
      </group>
      <Player />
      <RemotePlayers />
      <SpaceFriendMarkers />
      <CameraRig />
      <AudioSystem />
      <RegionSystem />
      <QualityController />
      <Effects />
    </>
  );
}

/** 씬 루트: 바다 또는 우주(R 키/버튼으로 전환, src/space/realm.ts). 우주에서도 채팅·멀티플레이는 그대로 */
export function World() {
  const realm = useRealm((s) => s.realm);
  return (
    <>
      {/* 네트워크는 바다/우주 전환에도 끊기지 않게 장면 밖에 둔다 */}
      <NetSync />
      {realm === 'space' ? <SpaceScene /> : <OceanScene />}
    </>
  );
}
