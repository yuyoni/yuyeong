'use client';

import { CameraRig } from './player/CameraRig';
import { Player } from './player/Player';
import { OceanSurface } from './ocean/OceanSurface';
import { OceanHorizon } from './ocean/OceanHorizon';
import { SkyDome } from './sky/SkyDome';
import { Seabed } from './terrain/Seabed';
import { FarTerrain } from './terrain/FarTerrain';

/** 씬 루트 */
export function World() {
  return (
    <>
      <color attach="background" args={['#8FC4DA']} />
      <fogExp2 attach="fog" args={['#8FC4DA', 0.00018]} />
      <SkyDome />
      <Seabed />
      <FarTerrain />
      <OceanSurface />
      <OceanHorizon />
      <Player />
      <CameraRig />
    </>
  );
}
