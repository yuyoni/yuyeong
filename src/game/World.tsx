'use client';

import { CameraRig } from './player/CameraRig';
import { Player } from './player/Player';
import { OceanSurface } from './ocean/OceanSurface';
import { Seabed } from './terrain/Seabed';

/** 씬 루트 */
export function World() {
  return (
    <>
      <color attach="background" args={['#8FC4DA']} />
      <fogExp2 attach="fog" args={['#8FC4DA', 0.00018]} />
      <hemisphereLight args={['#BFE3F0', '#0B2230', 0.9]} />
      <directionalLight position={[300, 600, 200]} intensity={1.6} color="#FFF4E0" />
      <Seabed />
      <OceanSurface />
      <Player />
      <CameraRig />
    </>
  );
}
