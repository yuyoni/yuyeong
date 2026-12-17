'use client';
import { SpaceCamera } from './SpaceCamera';
import { SpaceEffects } from './SpaceEffects';
import { SpacePlayer } from './SpacePlayer';
import { SpaceRemotePlayers } from './SpaceRemotePlayers';
import { SpaceConstellations } from './SpaceConstellations';
import { MoonRabbits } from './moonRabbits/MoonRabbits';
import { SpaceAudioSystem } from './audio/SpaceAudioSystem';
import { AsteroidBelt, SkyBox, SpaceDust, Stars } from './SpaceBackdrop';
import { Earth, Mars, Moon, Sun } from './SpaceBodies';
import { ElonMusk } from './mars/ElonMusk';
import { WakppuPlanet } from './wakppu/WakppuPlanet';
import { RhythmPlanet } from './rhythm/RhythmPlanet';
import { SpaceClickTargets } from './SpaceClickTargets';

/** 우주 장면 루트(World가 realm === 'space'일 때 바다 장면 대신 마운트) */
export function SpaceScene() {
  return (
    <>
      <color attach="background" args={['#000004']} />
      <SkyBox />
      <Stars />
      <SpaceConstellations />
      <Sun />
      <Earth />
      <Moon />
      <MoonRabbits />
      <Mars />
      <ElonMusk />
      <WakppuPlanet />
      <RhythmPlanet />
      <SpaceClickTargets />
      <AsteroidBelt />
      <SpaceDust />
      <SpacePlayer />
      <SpaceRemotePlayers />
      <SpaceCamera />
      <SpaceEffects />
      <SpaceAudioSystem />
    </>
  );
}
