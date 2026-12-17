'use client';
import { useEffect } from 'react';
import { useGame } from '@/src/store/game';
import { anyModalOpen } from '@/src/ui/panelControl';
import { toggleRealm } from './realm';
import { photoActive } from './moonRabbits/rabbitState';
import { raceActive } from './mars/elonState';
import { rhythmActive } from './rhythm/rhythmUi';

/** R: 바다에서는 우주로, 우주에서는 지구로 */
export function useRealmHotkey(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyR' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target;
      if (t instanceof HTMLElement && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      const g = useGame.getState();
      if (g.screen !== 'playing' || anyModalOpen(g.panels) || g.panels.chat || photoActive() || raceActive() || rhythmActive()) return;
      e.preventDefault();
      toggleRealm();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
