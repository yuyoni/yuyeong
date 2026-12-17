'use client';
/** 우주 사운드 수명 주기: 우주 장면이 마운트되면 바다 소리를 끄고 SpaceAudio를 켠다(돌아가면 바다 AudioSystem이 볼륨을 되살린다) */
import { useEffect } from 'react';
import { audio } from '@/src/audio/AudioEngine';
import { ORDER, registerSystem } from '@/src/game/systems';
import { useSettings } from '@/src/store/settings';
import { spaceFlight } from '../flightState';
import { rabbitRt, RABBITS } from '../moonRabbits/rabbitState';
import { SpaceAudio } from './SpaceAudio';
import { spaceSfx } from './spaceSfx';

export function SpaceAudioSystem() {
  useEffect(() => {
    const ctx = audio.ctx;
    if (!ctx) return;
    // 바다 버스(파도·바람·헤엄)는 무음으로. 우주 소리는 별도 출력
    audio.setVolumes(0, 0, 0);
    const sa = new SpaceAudio(ctx);
    const applyVol = () => {
      const s = useSettings.getState();
      sa.setVolumes(s.volMaster / 100, s.volAmbient / 100, s.volSfx / 100);
    };
    applyVol();
    const offVol = useSettings.subscribe((s) => [s.volMaster, s.volAmbient, s.volSfx].join(','), applyVol);
    const offSfx = spaceSfx.on((e, v, k) => sa.play(e, v, k));
    const offSys = registerSystem(ORDER.audio, () => {
      const p = spaceFlight.ctrl.pos;
      const s = rabbitRt.spot.p;
      const near = Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) < RABBITS.noticeDist;
      sa.update(spaceFlight.ctrl.speed, near);
    });
    const onVis = () => {
      if (document.hidden) audio.suspend();
      else audio.resume();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      offVol();
      offSfx();
      offSys();
      document.removeEventListener('visibilitychange', onVis);
      sa.dispose();
    };
  }, []);
  return null;
}
