'use client';
/** 달토끼 사진: 카운트다운 숫자, 셔터 플래시, 찍은 사진 미리보기(저장 / 다시 찍기 / 닫기) */
import { useEffect, useRef } from 'react';
import { Camera, Download, RotateCcw, X } from 'lucide-react';
import { formatStampDate } from '@/src/store/passport';
import { useFocusTrap } from '@/src/ui/components/controls';
import { choosePose, closeRabbitPhoto, startRabbitPhoto } from './actions';
import { PHOTO_POSES } from './photoPoses';
import { usePhoto } from './rabbitState';

export function PhotoOverlay() {
  const phase = usePhoto((s) => s.phase);
  const count = usePhoto((s) => s.count);
  const image = usePhoto((s) => s.image);
  const root = useRef<HTMLDivElement>(null);
  useFocusTrap(root, phase === 'review');
  useEffect(() => {
    if (phase !== 'review' && phase !== 'pick') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        closeRabbitPhoto();
        return;
      }
      // 포즈 고르기: 1~5
      const m = /^Digit([1-5])$/.exec(e.code);
      if (phase === 'pick' && m) {
        e.preventDefault();
        choosePose(PHOTO_POSES[Number(m[1]) - 1].id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase]);
  if (phase === 'idle') return null;
  const save = () => {
    if (!image) return;
    const a = document.createElement('a');
    a.href = image;
    a.download = `유영-달토끼-${formatStampDate(Date.now()).replaceAll('.', '')}.png`;
    a.click();
  };
  return (
    <>
      {phase === 'pick' && (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-3">
          <div role="dialog" aria-label="사진 포즈 고르기" className="glass anim-rise pointer-events-auto !bg-deep/90 px-4 py-3 text-center">
            <div className="mb-2 text-body font-bold text-foam">어떤 포즈로 찍을까요? 🐰📸</div>
            <div className="flex flex-wrap justify-center gap-2">
              {PHOTO_POSES.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => choosePose(p.id)}
                  className="flex h-16 w-[86px] flex-col items-center justify-center rounded-xl bg-ocean/70 text-foam hover:bg-[#ffb3c1] hover:text-abyss focus-visible:outline-2 focus-visible:outline-shallow"
                >
                  <span className="text-[24px] leading-7">{p.emoji}</span>
                  <span className="text-caption font-semibold">
                    {i + 1}. {p.label}
                  </span>
                </button>
              ))}
            </div>
            <button type="button" onClick={closeRabbitPhoto} className="mt-2 text-caption text-mist hover:text-foam">
              그만두기 (Esc)
            </button>
          </div>
        </div>
      )}
      {phase === 'countdown' && (
        <div className="pointer-events-none fixed inset-0 z-40 grid place-items-center">
          <div key={count} className="anim-rise text-center">
            <div className="text-[120px] font-extrabold leading-none text-foam [text-shadow:0_4px_24px_rgba(0,0,0,0.6)]">{count}</div>
            <div className="mt-2 text-title font-bold text-sun [text-shadow:0_2px_10px_rgba(0,0,0,0.7)]">다 같이 외쳐요!</div>
          </div>
        </div>
      )}
      {phase === 'shoot' && (
        <div className="pointer-events-none fixed inset-0 z-40 grid place-items-center">
          <div className="anim-rise text-[64px] font-extrabold text-[#ffd6e0] [text-shadow:0_4px_24px_rgba(0,0,0,0.6)]">줴줴이야~! 🐰</div>
        </div>
      )}
      {phase === 'review' && <div className="photo-flash pointer-events-none fixed inset-0 z-50 bg-white" />}
      {phase === 'review' && image && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-abyss/60 p-4" onPointerDown={(e) => e.target === e.currentTarget && closeRabbitPhoto()}>
          <div ref={root} role="dialog" aria-modal="true" aria-label="달토끼와 찍은 사진" className="glass anim-rise !bg-deep/95 w-[min(760px,100%)] p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-title font-bold text-foam">
                <Camera size={20} className="text-sun" /> 달토끼와 찰칵!
              </h2>
              <button type="button" aria-label="닫기 (Esc)" onClick={closeRabbitPhoto} className="grid h-9 w-9 place-items-center rounded-[10px] text-foam hover:bg-ocean/60">
                <X size={18} />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image} alt="달나라 토끼 두 마리와 함께 줴줴이야를 외치며 찍은 사진" className="w-full rounded-xl" />
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={save} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-lagoon font-bold text-abyss hover:bg-shallow">
                <Download size={18} /> 사진 저장
              </button>
              <button
                type="button"
                onClick={() => {
                  // 다시 찍기: 포즈를 다시 고른다
                  closeRabbitPhoto();
                  startRabbitPhoto();
                }}
                className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-ocean font-semibold text-foam hover:bg-ocean/70"
              >
                <RotateCcw size={18} /> 다시 찍기
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
