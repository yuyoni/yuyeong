'use client';
/**
 * 별자리 도감(B): 여권과 같은 우측 패널. 진행도, 2열 카드(찾은 별자리는 별 그림·이야기·발견일,
 * 못 찾은 별자리는 흐린 점과 힌트), 초기화(확인 필요). 바다와 우주 어디서든 열 수 있다.
 */
import { Sparkles, Trash2, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useGame } from '@/src/store/game';
import { formatStampDate } from '@/src/store/passport';
import { useStarbook } from '@/src/store/starbook';
import { CONSTELLATIONS, projectStars, type Constellation } from '@/src/space/constellations';
import { IconButton, useFocusTrap } from './components/controls';

function StarChart({ c, found }: { c: Constellation; found: boolean }) {
  const pts = useMemo(() => projectStars(c), [c]);
  const P = 10;
  const S = 100 - P * 2;
  const at = (i: number) => ({ x: P + pts[i].x * S, y: P + pts[i].y * S });
  return (
    <svg viewBox="0 0 100 100" className="h-24 w-full" aria-hidden>
      {found &&
        c.lines.map(([i, j]) => {
          const a = at(i);
          const b = at(j);
          return <line key={`${i}-${j}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#9fd8ff" strokeOpacity={0.7} strokeWidth={0.9} />;
        })}
      {pts.map((p, i) => {
        const q = at(i);
        const r = Math.max(1.1, 3.4 - p.mag * 0.5);
        return <circle key={i} cx={q.x} cy={q.y} r={found ? r : r * 0.7} fill={found ? '#fff4d6' : '#9fc3cc'} fillOpacity={found ? 1 : 0.45} />;
      })}
    </svg>
  );
}

export function Starbook() {
  const open = useGame((s) => s.panels.starbook);
  const togglePanel = useGame((s) => s.togglePanel);
  const found = useStarbook((s) => s.found);
  const reset = useStarbook((s) => s.reset);
  const [confirming, setConfirming] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useFocusTrap(root, open);
  if (!open) return null;
  const byId = new Map(found.map((f) => [f.id, f]));
  const total = CONSTELLATIONS.length;
  const close = () => {
    setConfirming(false);
    togglePanel('starbook', false);
  };
  return (
    <div className="fixed inset-0 z-30" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <aside
        ref={root}
        role="dialog"
        aria-modal="true"
        aria-label="별자리 도감"
        className="glass anim-slide-in !bg-deep/95 absolute bottom-3 right-3 top-3 flex w-[420px] max-w-[calc(100vw-24px)] flex-col !rounded-2xl p-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-title font-bold text-foam">
            <Sparkles size={20} className="text-sun" /> 별자리 도감
          </h2>
          <IconButton label="닫기 (B)" onClick={close} side="left">
            <X size={18} />
          </IconButton>
        </div>
        <div className="mt-3">
          <div className="mb-1 flex justify-between text-caption text-mist">
            <span className="tabular">
              {found.length} / {total}
            </span>
            <span>우주(R)에서 빛나는 조각에 닿으면 등록돼요</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-ocean" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={found.length}>
            <div className="h-full rounded-full bg-sun transition-[width] duration-500" style={{ width: `${(found.length / total) * 100}%` }} />
          </div>
        </div>
        <ul className="mt-4 grid min-h-0 flex-1 grid-cols-2 gap-2 overflow-y-auto pr-1">
          {CONSTELLATIONS.map((c) => {
            const f = byId.get(c.id);
            return (
              <li key={c.id} className={`flex flex-col rounded-xl border px-2 pb-2 pt-1 ${f ? 'border-sun/30 bg-sun/5' : 'border-foam/10 bg-abyss/40'}`}>
                <StarChart c={c} found={!!f} />
                {f ? (
                  <>
                    <span className="text-caption font-bold text-foam">{c.name}</span>
                    <span className="mt-0.5 text-[11px] leading-4 text-mist">{c.story}</span>
                    <span className="tabular mt-1 text-[11px] text-sun/80">{formatStampDate(f.at)} 발견</span>
                  </>
                ) : (
                  <>
                    <span className="text-caption font-bold text-mist">???</span>
                    <span className="mt-0.5 text-[11px] leading-4 text-mist/80">힌트: {c.hint}</span>
                  </>
                )}
              </li>
            );
          })}
        </ul>
        <div className="mt-3 border-t border-foam/10 pt-3">
          {confirming ? (
            <div className="space-y-2">
              <p className="text-body text-foam">별자리 도감을 모두 지울까요? 되돌릴 수 없어요.</p>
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
              disabled={found.length === 0}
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
