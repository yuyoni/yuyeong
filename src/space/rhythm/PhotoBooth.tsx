'use client';
/**
 * 금메달 사진관(1등만): 내 캐릭터가 금메달을 걸고 금빛 배경 앞에 선다. 포즈(5가지)를 고르고 3·2·1 찰칵.
 * 사진 장면은 전광판과 같은 portrait.ts라, 찍은 포즈가 그대로 전광판(모든 사람 화면)에 뜬다.
 * 찍은 사진은 PNG로 저장할 수 있다.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { X, Download } from 'lucide-react';
import { useGame } from '@/src/store/game';
import { lookKey } from '@/src/game/player/appearance';
import { spaceSfx } from '../audio/spaceSfx';
import { PHOTO_POSES } from '../moonRabbits/photoPoses';
import { createPortraitScene } from './portrait';
import { iAmChampion, useRhythm } from './rhythmStore';
import { closeBooth, useRhythmUi } from './rhythmUi';

function Studio({ pose, shootAt, onShot }: { pose: number; shootAt: number | null; onShot: (url: string) => void }) {
  const profile = useGame((s) => s.profile);
  const key = lookKey(profile.look);
  const ps = useMemo(() => createPortraitScene(key, profile.color), [key, profile.color]);
  useEffect(() => () => ps.dispose(), [ps]);
  const poseAt = useRef(0);
  useEffect(() => {
    poseAt.current = performance.now();
  }, [pose]);
  const shot = useRef(false);
  useEffect(() => {
    shot.current = false;
  }, [shootAt]);
  useFrame(({ gl }) => {
    ps.pose(pose, (performance.now() - poseAt.current) / 1000);
    gl.render(ps.scene, ps.camera);
    if (shootAt !== null && !shot.current && performance.now() >= shootAt) {
      shot.current = true;
      onShot(gl.domElement.toDataURL('image/png'));
    }
  }, 1);
  return null;
}

export function PhotoBooth() {
  const open = useRhythmUi((s) => s.booth);
  return open ? <Booth /> : null;
}

function Booth() {
  const saved = useRhythm((s) => s.pose);
  const champ = useRhythm((s) => iAmChampion(s));
  const setPose = useRhythm((s) => s.setPose);
  const name = useGame((s) => s.profile.name);
  const [pose, setP] = useState(saved);
  const [count, setCount] = useState(0);
  const [shootAt, setShootAt] = useState<number | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  // Esc 닫기(우주 단축키로 새지 않게)
  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.stopImmediatePropagation();
      if (e.code === 'Escape') closeBooth();
      const n = Number(e.key);
      if (n >= 1 && n <= PHOTO_POSES.length && count === 0) setP(n - 1);
    };
    window.addEventListener('keydown', kd, true);
    return () => window.removeEventListener('keydown', kd, true);
  }, [count]);

  const shoot = () => {
    if (count > 0) return;
    setPhoto(null);
    setCount(3);
    spaceSfx.emit('beep');
    for (let i = 1; i <= 3; i++) {
      timers.current.push(
        window.setTimeout(() => {
          if (i < 3) {
            setCount(3 - i);
            spaceSfx.emit('beep');
          } else {
            setCount(0);
            spaceSfx.emit('shutter');
            setShootAt(performance.now() + 30);
          }
        }, i * 800),
      );
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-label="금메달 사진">
      <div className="glass w-[min(94vw,460px)] px-5 py-4 text-foam">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-body font-bold">🥇 금메달 사진 {champ ? '' : '(1등만 전광판에 떠요)'}</div>
          <button type="button" onClick={closeBooth} aria-label="닫기 (Esc)" className="glass flex h-9 w-9 items-center justify-center !rounded-full hover:bg-ocean/60">
            <X size={16} />
          </button>
        </div>
        <div className="relative aspect-square w-full overflow-hidden rounded-2xl">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt={`${name}의 금메달 사진`} className="h-full w-full object-cover" />
          ) : (
            <Canvas gl={{ preserveDrawingBuffer: true, antialias: true }} dpr={[1, 2]}>
              <Studio
                pose={pose}
                shootAt={shootAt}
                onShot={(url) => {
                  setPhoto(url);
                  setShootAt(null);
                  setPose(pose);
                  useGame.getState().pushToast({ title: '📸 찰칵! 전광판 사진이 바뀌었어요', key: 'rhythm-photo', ttl: 3000 });
                }}
              />
            </Canvas>
          )}
          {count > 0 && <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[96px] font-black text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.6)]">{count}</div>}
        </div>
        {!photo && (
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            {PHOTO_POSES.map((p, i) => (
              <button
                key={p.id}
                type="button"
                disabled={count > 0}
                onClick={() => setP(i)}
                className={`h-9 rounded-full px-3 text-caption font-semibold ${pose === i ? 'bg-[#ffc83a] text-abyss' : 'glass text-foam hover:bg-ocean/60'}`}
              >
                {p.emoji} {p.label} <span className="opacity-60">{i + 1}</span>
              </button>
            ))}
          </div>
        )}
        <div className="mt-3 flex gap-2">
          {photo ? (
            <>
              <a href={photo} download={`yuyeong-rhythm-${name}.png`} className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#ffc83a] text-body font-bold text-abyss hover:brightness-110">
                <Download size={16} /> 사진 저장
              </a>
              <button type="button" onClick={() => setPhoto(null)} className="glass h-11 !rounded-xl px-4 text-body font-semibold text-foam hover:bg-ocean/60">
                다시 찍기
              </button>
            </>
          ) : (
            <button type="button" disabled={count > 0} onClick={shoot} className="h-11 flex-1 rounded-xl bg-[#ffc83a] text-body font-bold text-abyss hover:brightness-110 disabled:opacity-50">
              📸 찍기 (3초 뒤)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
