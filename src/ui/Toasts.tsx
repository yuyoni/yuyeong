'use client';

import { useEffect } from 'react';
import { useGame, type Toast } from '@/src/store/game';

function ToastItem({ t }: { t: Toast }) {
  const dismiss = useGame((s) => s.dismissToast);
  useEffect(() => {
    const id = window.setTimeout(() => dismiss(t.id), t.ttl);
    return () => window.clearTimeout(id);
  }, [t, dismiss]);
  return (
    <div
      role="status"
      className={`glass anim-fade px-5 py-3 text-center ${t.tone === 'warn' ? 'border-coral/40' : ''}`}
    >
      <div className={`text-title font-bold ${t.tone === 'first' ? 'text-sun' : 'text-foam'}`}>{t.title}</div>
      {t.sub && <div className="mt-0.5 text-caption text-sun">{t.sub}</div>}
    </div>
  );
}

export function Toasts() {
  const toasts = useGame((s) => s.toasts);
  return (
    <div aria-live="polite" className="pointer-events-none fixed left-1/2 top-24 z-30 flex w-max max-w-[calc(100vw-24px)] -translate-x-1/2 flex-col items-center gap-2 max-sm:top-auto max-sm:bottom-[220px]">
      {toasts.map((t) => (
        <ToastItem key={t.id} t={t} />
      ))}
    </div>
  );
}
