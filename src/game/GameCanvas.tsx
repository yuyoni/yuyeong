'use client';

import { Canvas } from '@react-three/fiber';
import { useRef } from 'react';
import { ACESFilmicToneMapping, SRGBColorSpace } from 'three';
import { useInput } from '@/src/input/useInput';
import { CAMERA } from '@/src/lib/constants';
import { GameLoop } from './GameLoop';
import { World } from './World';
import { PRESETS, useQuality } from './quality';

export default function GameCanvas() {
  const wrap = useRef<HTMLDivElement>(null);
  useInput(wrap);
  const preset = useQuality((s) => s.preset);
  return (
    <div ref={wrap} className="fixed inset-0" style={{ touchAction: 'none' }}>
      <Canvas
        dpr={PRESETS[preset].dpr}
        gl={{ antialias: false, powerPreference: 'high-performance', alpha: false }}
        camera={{ fov: CAMERA.fov, near: 0.1, far: 6000, position: [0, 3, 10] }}
        onCreated={({ gl }) => {
          gl.toneMapping = ACESFilmicToneMapping;
          gl.toneMappingExposure = 0.9;
          gl.outputColorSpace = SRGBColorSpace;
        }}
      >
        <GameLoop />
        <World />
      </Canvas>
    </div>
  );
}
