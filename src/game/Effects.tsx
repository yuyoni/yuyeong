'use client';

import { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, SMAA, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { PRESETS, useQuality } from './quality';
import { ORDER, registerSystem } from './systems';
import { UnderwaterEffect } from './shaders/underwater';
import { underwaterState } from './underwater/underwaterState';
import { useSettings } from '@/src/store/settings';
import { engine } from './engine';

/** 후처리: 수중 효과(항상) + 프리셋별 SMAA/Bloom/색수차 */
export function Effects() {
  const preset = useQuality((s) => s.preset);
  const spec = PRESETS[preset];
  const size = useThree((s) => s.size);
  const effect = useMemo(() => new UnderwaterEffect(), []);

  useEffect(
    () =>
      registerSystem(ORDER.underwater + 0.5, () => {
        const reduce = useSettings.getState().reduceMotion;
        effect.set('uUnderwater', underwaterState.blend);
        effect.set('uDepth', underwaterState.depth);
        effect.set('uTime', engine.time);
        effect.set('uDistort', reduce ? 0 : 1);
        effect.set('uDroplets', reduce ? underwaterState.droplets * 0.4 : underwaterState.droplets);
        effect.set('uChromatic', PRESETS[useQuality.getState().preset].chromatic ? 1 : 0);
        effect.set('uAspect', size.width / Math.max(1, size.height));
      }),
    [effect, size],
  );
  useEffect(() => () => effect.dispose(), [effect]);

  return (
    <EffectComposer multisampling={0} key={preset}>
      <>{spec.smaa && <SMAA />}</>
      <>{spec.bloom && <Bloom intensity={0.25} luminanceThreshold={0.85} luminanceSmoothing={0.2} mipmapBlur />}</>
      <primitive object={effect} />
      {/* 렌더 타깃에는 three 톤매핑이 적용되지 않으므로 마지막에 ACES */}
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
}
