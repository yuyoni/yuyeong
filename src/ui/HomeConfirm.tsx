'use client';
/** 메인 메뉴로 돌아가기 확인 모달(B-1) */
import { House } from 'lucide-react';
import { useRef } from 'react';
import { useGame } from '@/src/store/game';
import { returnToMenu } from '@/src/game/actions';
import { useFocusTrap } from './components/controls';

export function HomeConfirm() {
  const open = useGame((s) => s.panels.home);
  const togglePanel = useGame((s) => s.togglePanel);
  const root = useRef<HTMLDivElement>(null);
  useFocusTrap(root, open);
  if (!open) return null;
  const close = () => togglePanel('home', false);
  return (
    <div className="anim-fade fixed inset-0 z-30 grid place-items-center bg-abyss/60 p-3" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div ref={root} role="alertdialog" aria-modal="true" aria-labelledby="home-confirm-title" className="glass w-[360px] max-w-full p-5 text-center">
        <House size={22} className="mx-auto mb-2 text-lagoon" aria-hidden />
        <h2 id="home-confirm-title" className="text-title font-bold text-foam">
          메인 메뉴로 돌아갈까요?
        </h2>
        <p className="mt-1 text-body text-mist">지금 위치는 저장돼요</p>
        <div className="mt-5 flex justify-center gap-2">
          <button type="button" onClick={close} className="glass h-10 !rounded-xl px-5 text-body font-semibold text-foam hover:bg-ocean/60">
            계속 헤엄치기
          </button>
          <button type="button" onClick={returnToMenu} className="h-10 rounded-xl bg-lagoon px-5 text-body font-bold text-abyss hover:bg-shallow active:scale-[0.97]">
            메인 메뉴로
          </button>
        </div>
      </div>
    </div>
  );
}
