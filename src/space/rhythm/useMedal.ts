/** 1등 아바타에 금메달을 건다(가슴 기준점). on이 꺼지면 뗀다 */
import { useEffect } from 'react';
import type { SwimmerRig } from '@/src/game/player/Swimmer';
import { createGoldMedal } from './portrait';

export function useMedal(rig: SwimmerRig, on: boolean): void {
  useEffect(() => {
    if (!on) return;
    const m = createGoldMedal();
    rig.chest.add(m);
    return () => {
      rig.chest.remove(m);
    };
  }, [rig, on]);
}
