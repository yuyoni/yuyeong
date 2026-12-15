'use client';
/**
 * 여권(P, 02 문서 3.6): 우측 슬라이드 380px. 진행도 바(sun), 3열 도장 그리드(최근 방문 순), 초기화(확인 필요).
 */
import { Trash2, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { flagEmoji } from '@/src/lib/flags';
import { engine } from '@/src/game/engine';
import { useGame } from '@/src/store/game';
import { formatKm, formatStampDate, sortRecent, usePassport } from '@/src/store/passport';
import { IconButton, useFocusTrap } from './components/controls';

export function Passport() {
  const open = useGame((s) => s.panels.passport);
  const togglePanel = useGame((s) => s.togglePanel);
  const stamps = usePassport((s) => s.stamps);
  const km = usePassport((s) => s.distanceKm);
  const reset = usePassport((s) => s.reset);
  const [confirming, setConfirming] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useFocusTrap(root, open);

  if (!open) return null;
  const total = Math.max(engine.regions.countryCount, stamps.length, 1);
  const list = sortRecent(stamps);
  const close = () => {
    setConfirming(false);
    togglePanel('passport', false);
  };

  return (
    <div className="fixed inset-0 z-30" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <aside
        ref={root}
        role="dialog"
        aria-modal="true"
        aria-label="유영 여권"
        className="glass anim-slide-in !bg-deep/95 absolute bottom-3 right-3 top-3 flex w-[380px] max-w-[calc(100vw-24px)] flex-col !rounded-2xl p-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-title font-bold text-foam">유영 여권</h2>
          <IconButton label="닫기 (P)" onClick={close} side="left">
            <X size={18} />
          </IconButton>
        </div>
        <div className="mt-3">
          <div className="mb-1 flex justify-between text-caption text-mist">
            <span className="tabular">
              {stamps.length} / {total}
            </span>
            <span className="tabular">총 유영 거리 {formatKm(km)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-ocean" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={stamps.length}>
            <div className="h-full rounded-full bg-sun transition-[width] duration-500" style={{ width: `${(stamps.length / total) * 100}%` }} />
          </div>
        </div>

        <div className="mt-4 min-h-0 flex-1 overflow-y-auto pr-1">
          {list.length === 0 ? (
            <p className="mt-10 text-center text-body text-mist">아직 도장이 없어요. 다른 나라 바다로 헤엄쳐 보세요!</p>
          ) : (
            <ul className="grid grid-cols-3 gap-2">
              {list.map((s) => {
                const c = engine.regions.countryByA3(s.a3);
                return (
                  <li key={s.a3} className="flex flex-col items-center rounded-xl border border-sun/25 bg-sun/5 px-1 py-2 text-center">
                    <span className="text-[32px] leading-10">{flagEmoji(c?.a2)}</span>
                    <span className="mt-0.5 line-clamp-2 text-caption font-semibold text-foam">{c ? engine.regions.countryName(c) : s.a3}</span>
                    <span className="tabular text-[11px] text-mist">{formatStampDate(s.at)}</span>
                  </li>
                );
              })}
            </ul>
          )}
          {total - stamps.length > 0 && <p className="mt-4 text-center text-caption text-mist">아직 {total - stamps.length}개국이 기다리고 있어요</p>}
        </div>

        <div className="mt-3 border-t border-foam/10 pt-3">
          {confirming ? (
            <div className="space-y-2">
              <p className="text-body text-foam">여권 도장을 모두 지울까요? 되돌릴 수 없어요.</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => setConfirming(false)} className="h-10 flex-1 rounded-xl bg-ocean text-body font-semibold text-foam hover:bg-ocean/70">
                  취소
                </button>
                <button
                  type="button"
                  onClick={() => {
                    reset();
                    setConfirming(false);
                  }}
                  className="h-10 flex-1 rounded-xl bg-coral text-body font-bold text-abyss hover:bg-coral/85"
                >
                  모두 지우기
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={stamps.length === 0 && km === 0}
              onClick={() => setConfirming(true)}
              className="flex items-center gap-1.5 text-caption text-mist hover:text-coral disabled:opacity-40 disabled:hover:text-mist"
            >
              <Trash2 size={14} /> 초기화
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
