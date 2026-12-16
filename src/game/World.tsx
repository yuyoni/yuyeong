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

/** 씬 루트 */
export function World() {
  return (
    <>
      <color attach="background" args={['#8FC4DA']} />
      <fogExp2 attach="fog" args={['#8FC4DA', 0.00018]} />
      <SkyDome />
      <Seabed />
      <SeabedDecor />
      <FarTerrain />
      <OceanSurface />
      <OceanHorizon />
      <Player />
      <RemotePlayers />
      <NetSync />
      <CameraRig />
      <UnderwaterFog />
      <GodRays />
      <Particles />
      <Bubbles />
      <Splash />
      <SpeedLines />
      <WeatherSystem />
      <AudioSystem />
      <RegionSystem />
      <QualityController />
      <Effects />
    </>
  );
}
