'use client';
/**
 * 시작 화면 캐릭터 미리보기: 내 외형(packLook(profile.look))을 제자리 헤엄(Tread) 포즈로 천천히 회전시켜 보여 준다.
 * 별도 작은 캔버스(시작 화면에서만 존재). 지오메트리/머티리얼은 본 게임과 공유 모듈.
 */
import { Canvas, useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { ACESFilmicToneMapping, SRGBColorSpace } from 'three';
import { createSwimmer } from '@/src/game/player/Swimmer';
import { appearanceFromAp } from '@/src/game/player/appearance';
import { Stroke } from '@/src/game/player/PlayerController';
import { SwimAnimator } from '@/src/game/player/swimAnimation';

const face = { speed: 0, breathing: false, happy: false };

function Model({ seed, color }: { seed: number; color: string }) {
  const rig = useMemo(() => createSwimmer(appearanceFromAp(seed), color), [seed]); // eslint-disable-line react-hooks/exhaustive-deps
  const anim = useMemo(() => new SwimAnimator(Stroke.Tread), []);
  useEffect(() => rig.setColor(color), [rig, color]);
  useEffect(() => () => rig.dispose(), [rig]);
  useFrame((state, dt) => {
    anim.update(Math.min(dt, 0.05), Stroke.Tread, 0);
    rig.applyPose(anim.pose);
    rig.update(dt, face);
    // 물 위(y>0)에 두어 수중 효과가 걸리지 않게
    rig.setBody(0, 1.0, 0, state.clock.elapsedTime * 0.6 + Math.PI, 0);
  });
  return <primitive object={rig.root} />;
}

export function AvatarPreview({ seed, color, size = 180 }: { seed: number; color: string; size?: number }) {
  return (
    <div style={{ width: size, height: size * 1.25 }} className="pointer-events-none" aria-hidden>
      <Canvas
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: true }}
        camera={{ fov: 28, near: 0.1, far: 20, position: [0, 1.2, 4.9] }}
        onCreated={({ gl, camera }) => {
          gl.toneMapping = ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.1;
          gl.outputColorSpace = SRGBColorSpace;
          camera.lookAt(0, 1.05, 0);
        }}
      >
        <hemisphereLight args={['#CFEFF7', '#1B4B5E', 1.4]} />
        <directionalLight position={[2, 3, 2]} intensity={1.8} />
        <directionalLight position={[-2, 1, -2]} intensity={0.6} color="#5FD4D6" />
        <Model seed={seed} color={color} />
      </Canvas>
    </div>
  );
}
