'use client';
import { Bloom, EffectComposer, SMAA, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { PRESETS, useQuality } from '@/src/game/quality';

/** 우주 후처리: 태양 빛무리/대기/야경을 번지게 하는 Bloom을 항상 쓴다(낮은 프리셋은 약하게) */
export function SpaceEffects() {
  const preset = useQuality((s) => s.preset);
  const spec = PRESETS[preset];
  return (
    <EffectComposer multisampling={0} key={preset}>
      <>{spec.smaa && <SMAA />}</>
      <Bloom intensity={spec.bloom ? 0.7 : 0.35} luminanceThreshold={0.8} luminanceSmoothing={0.25} mipmapBlur />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
}
