'use client';
/**
 * 디버그 턴테이블(`?debug=1&scene=avatar`): 바다 없이 회색 배경에서 캐릭터를 천천히 돌린다.
 *  - 1~5: 영법(입영/자유형/잠영/수중 정지/물살 타기)
 *  - R: 외형 다시 뽑기, G: 6명 나란히 보기, Space: 회전 멈춤
 * 자동 검증용 핸들 window.__avatar = { setAngle, setStroke, setSeed, setGrid, pause, state }.
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ACESFilmicToneMapping, SRGBColorSpace } from 'three';
import { createSwimmer } from '@/src/game/player/Swimmer';
import { appearanceFromSeed, randomSeed } from '@/src/game/player/appearance';
import { Stroke } from '@/src/game/player/PlayerController';
import { SwimAnimator } from '@/src/game/player/swimAnimation';
import { CAP_COLORS } from '@/src/lib/constants';

const STROKE_LABEL = ['입영(tread)', '자유형(freestyle)', '잠영(dive)', '수중 정지(float)', '물살 타기(cruise)'];
const face = { speed: 0, breathing: false, happy: false };

/** 턴테이블 공용 상태(매 프레임 값이라 ref 대신 모듈 객체) */
const tt = { angle: Math.PI, paused: false, stroke: Stroke.Tread as Stroke };

/** 6명 시드: 기준 시드에서 결정적으로 */
export const gridSeeds = (base: number): number[] => Array.from({ length: 6 }, (_, i) => (base + Math.imul(i, 0x9e3779b1)) >>> 0);

function Model({ seed, color, x }: { seed: number; color: string; x: number }) {
  const rig = useMemo(() => createSwimmer(appearanceFromSeed(seed), color), [seed, color]);
  const anim = useMemo(() => new SwimAnimator(tt.stroke), []);
  useEffect(() => () => rig.dispose(), [rig]);
  useFrame((_, dt) => {
    const d = Math.min(dt, 0.05);
    if (!tt.paused) tt.angle += d * 0.5;
    anim.update(d, tt.stroke, tt.stroke === Stroke.Tread || tt.stroke === Stroke.Float ? 0 : 6);
    rig.applyPose(anim.pose);
    rig.update(d, face);
    // 물 위(y>0)에 두어 수중 효과가 걸리지 않게
    rig.setBody(x, 1.2, 0, tt.angle, 0);
  });
  return <primitive object={rig.root} />;
}

function CameraFit({ grid }: { grid: boolean }) {
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    if (grid) camera.position.set(0, 1.5, 13);
    else camera.position.set(0, 1.4, 6.2);
    camera.lookAt(0, 1.2, 0);
  }, [camera, grid]);
  return null;
}

export function AvatarScene({ initialSeed }: { initialSeed: number | null }) {
  const [seed, setSeed] = useState(() => initialSeed ?? randomSeed());
  const [grid, setGrid] = useState(false);
  const [stroke, setStrokeState] = useState<Stroke>(Stroke.Tread);
  const seeds = grid ? gridSeeds(seed) : [seed];
  const stateRef = useRef({ seed, grid, stroke });
  useEffect(() => {
    stateRef.current = { seed, grid, stroke };
  }, [seed, grid, stroke]);

  useEffect(() => {
    const setStroke = (s: number) => {
      const v = Math.max(0, Math.min(4, Math.floor(s))) as Stroke;
      tt.stroke = v;
      setStrokeState(v);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.code >= 'Digit1' && e.code <= 'Digit5') setStroke(Number(e.code.slice(5)) - 1);
      else if (e.code === 'KeyR') setSeed(randomSeed());
      else if (e.code === 'KeyG') setGrid((g) => !g);
      else if (e.code === 'Space') tt.paused = !tt.paused;
    };
    window.addEventListener('keydown', onKey);
    (window as unknown as Record<string, unknown>).__avatar = {
      setAngle: (a: number) => {
        tt.angle = a;
        tt.paused = true;
      },
      setStroke,
      setSeed: (s: number) => setSeed(s >>> 0),
      setGrid: (g: boolean) => setGrid(g),
      pause: (p: boolean) => {
        tt.paused = p;
      },
      state: () => ({ ...stateRef.current, angle: tt.angle }),
    };
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="fixed inset-0 bg-[#7E868C]">
      <Canvas
        dpr={[1, 2]}
        gl={{ antialias: true }}
        camera={{ fov: 30, near: 0.1, far: 100, position: [0, 1.4, 6.2] }}
        onCreated={({ gl }) => {
          gl.toneMapping = ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.0;
          gl.outputColorSpace = SRGBColorSpace;
        }}
      >
        <color attach="background" args={['#7E868C']} />
        <hemisphereLight args={['#DDEFF5', '#55606A', 1.3]} />
        <directionalLight position={[3, 5, 4]} intensity={2.0} />
        <directionalLight position={[-3, 2, -3]} intensity={0.6} color="#9FE6EA" />
        <CameraFit grid={grid} />
        {seeds.map((s, i) => (
          <Model key={`${s}-${i}`} seed={s} color={CAP_COLORS[(s >>> 3) % CAP_COLORS.length]} x={grid ? (i - 2.5) * 1.15 : 0} />
        ))}
      </Canvas>
      <div className="pointer-events-none fixed left-4 top-4 rounded-lg bg-black/40 px-3 py-2 font-mono text-caption text-foam">
        <div>
          seed {seed} · {STROKE_LABEL[stroke]} · {grid ? '6명' : '1명'}
        </div>
        <div className="text-mist">1~5 영법 · R 다시 뽑기 · G 6명 · Space 회전 멈춤</div>
      </div>
    </div>
  );
}
