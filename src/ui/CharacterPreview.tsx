'use client';
/**
 * 캐릭터 패널 미리보기(B-2): 정면을 기본으로, 드래그로 좌우 회전. 제자리 헤엄(Tread) 포즈.
 * 외형이나 색이 바뀌면 즉시 다시 만든다(지오메트리·머티리얼은 본 게임과 공유 캐시).
 */
import { Canvas, useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { ACESFilmicToneMapping, SRGBColorSpace } from 'three';
import { createSwimmer } from '@/src/game/player/Swimmer';
import { lookToAppearance, packLook, type Look } from '@/src/game/player/appearance';
import { Stroke } from '@/src/game/player/PlayerController';
import { SwimAnimator } from '@/src/game/player/swimAnimation';

const face = { speed: 0, breathing: false, happy: false };

function Model({ look, color, yaw }: { look: Look; color: string; yaw: { current: number } }) {
  const key = packLook(look);
  const rig = useMemo(() => createSwimmer(lookToAppearance(look), color), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const anim = useMemo(() => new SwimAnimator(Stroke.Tread), []);
  useEffect(() => rig.setColor(color), [rig, color]);
  useEffect(() => () => rig.dispose(), [rig]);
  useFrame((_, dt) => {
    anim.update(Math.min(dt, 0.05), Stroke.Tread, 0);
    rig.applyPose(anim.pose);
    rig.update(dt, face);
    // 정면(−Z)이 카메라(+Z)를 보도록 π
    rig.setBody(0, 1.0, 0, Math.PI + yaw.current, 0);
  });
  return <primitive object={rig.root} />;
}

export function CharacterPreview({ look, color, height = 300 }: { look: Look; color: string; height?: number }) {
  const yaw = useRef(0);
  const drag = useRef<{ x: number; yaw: number } | null>(null);
  return (
    <div
      className="relative h-full w-full cursor-grab touch-none select-none active:cursor-grabbing"
      style={{ minHeight: height }}
      onPointerDown={(e) => {
        drag.current = { x: e.clientX, yaw: yaw.current };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (drag.current) yaw.current = drag.current.yaw + (e.clientX - drag.current.x) * 0.012;
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      onDoubleClick={() => (yaw.current = 0)}
      role="img"
      aria-label="캐릭터 미리보기(드래그로 회전, 더블클릭으로 정면)"
    >
      <Canvas
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: true }}
        camera={{ fov: 26, near: 0.1, far: 20, position: [0, 1.45, 5.2] }}
        onCreated={({ gl, camera }) => {
          gl.toneMapping = ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.1;
          gl.outputColorSpace = SRGBColorSpace;
          camera.lookAt(0, 1.3, 0);
        }}
        style={{ position: 'absolute', inset: 0 }}
      >
        <hemisphereLight args={['#CFEFF7', '#1B4B5E', 1.4]} />
        <directionalLight position={[2, 3, 3]} intensity={1.8} />
        <directionalLight position={[-2, 1, -2]} intensity={0.6} color="#5FD4D6" />
        <Model look={look} color={color} yaw={yaw} />
      </Canvas>
    </div>
  );
}
