'use client';

import { CameraRig } from './player/CameraRig';
import { Player } from './player/Player';
import { OceanSurface } from './ocean/OceanSurface';
import { OceanHorizon } from './ocean/OceanHorizon';
import { SkyDome } from './sky/SkyDome';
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
import { RemotePlayers } from './peers/RemotePlayers';
import { NetSync } from '@/src/net/NetSync';
import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import { Color, FogExp2, type Group } from 'three';
import { player } from './player/playerState';
import { SkyEnvironment } from './sky/SkyEnvironment';
import { SkyIsland } from './sky/SkyIsland';

const SEA_BACKGROUND = new Color('#8FC4DA');
const SKY_BACKGROUND = new Color('#9dd5f5');
const SEA_FOG = new FogExp2('#8FC4DA', 0.00018);

function WorldMode({ sea, sky }: { sea: React.RefObject<Group | null>; sky: React.RefObject<Group | null> }) {
  const scene = useThree((state) => state.scene);
  useFrame(() => {
    const inSky = player.skyMode;
    if (sea.current) sea.current.visible = !inSky;
    if (sky.current) sky.current.visible = inSky;
    scene.background = inSky ? SKY_BACKGROUND : SEA_BACKGROUND;
    scene.fog = inSky ? null : SEA_FOG;
  });
  return null;
}

/** 씬 루트 */
export function World() {
  const sea = useRef<Group>(null);
  const sky = useRef<Group>(null);
  return (
    <>
      <color attach="background" args={['#8FC4DA']} />
      <fogExp2 attach="fog" args={['#8FC4DA', 0.00018]} />
      <WorldMode sea={sea} sky={sky} />
      <group ref={sea}>
        <SkyDome />
        <Seabed />
        <SeabedDecor />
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
      <NetSync />
      <CameraRig />
      <AudioSystem />
      <RegionSystem />
      <QualityController />
      <Effects />
    </>
  );
}
