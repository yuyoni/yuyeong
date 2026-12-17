'use client';
/**
 * 패널 단축키(M/P/K/B/Esc/H)와 입력 잠금. B = 도감(바다생물·별자리).
 * - 모달 패널(지도/여권/설정)이나 채팅이 열려 있으면 이동 키와 카메라 드래그/휠을 막고, 닫히면 되돌린다.
 * - 패널 열고 닫을 때 작은 "뽁" 효과음(02 문서 5절).
 */
import { useEffect } from 'react';
import { audio } from '@/src/audio/AudioEngine';
import { clearKeys } from '@/src/input/keyboard';
import { input } from '@/src/input/state';
import { useGame, type Panels } from '@/src/store/game';
import { useHelp } from './HelpPopover';
import { useRealm } from '@/src/space/flightState';

export const anyModalOpen = (p: Panels): boolean => p.map || p.passport || p.settings || p.home || p.character || p.dex || p.catch;

/** 게임 입력 허용 여부(순수): 플레이 중이고 아무 패널도 열려 있지 않을 때만 */
export function inputAllowed(screen: string, p: Panels): boolean {
  return screen === 'playing' && !anyModalOpen(p) && !p.chat;
}

/** 키 → 패널 동작(순수). null이면 처리하지 않음 */
export function hotkeyAction(
  code: string,
  p: Panels,
): { kind: 'toggle'; panel: 'map' | 'passport' | 'settings' | 'character' | 'dex' } | { kind: 'close' } | { kind: 'help' } | null {
  if (code === 'KeyH') return { kind: 'help' };
  if (code === 'KeyM') return { kind: 'toggle', panel: 'map' };
  if (code === 'KeyP') return { kind: 'toggle', panel: 'passport' };
  if (code === 'KeyK') return { kind: 'toggle', panel: 'character' };
  if (code === 'KeyB') return { kind: 'toggle', panel: 'dex' };
  if (code === 'Escape') return anyModalOpen(p) ? { kind: 'close' } : { kind: 'toggle', panel: 'settings' };
  return null;
}

const isTyping = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');

export function usePanelControl(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const g = useGame.getState();
      if (g.screen !== 'playing') return;
      // 입력창 안의 Esc는 그 입력창이 처리한다(채팅 닫기)
      if (isTyping(e.target) && !(e.code === 'Escape' && anyModalOpen(g.panels))) return;
      const a = hotkeyAction(e.code, g.panels);
      if (!a) return;
      e.preventDefault();
      if (a.kind === 'close') g.togglePanel('map', false);
      else if (a.kind === 'help') useHelp.getState().togglePinned();
      else if (a.panel === 'dex' && !g.panels.dex) g.openDex(useRealm.getState().realm === 'space' ? 'stars' : 'sea');
      else g.togglePanel(a.panel);
    };
    window.addEventListener('keydown', onKey);

    const apply = () => {
      const { screen, panels } = useGame.getState();
      const ok = inputAllowed(screen, panels);
      if (!ok && input.enabled) clearKeys();
      input.enabled = ok;
    };
    apply();
    const offInput = useGame.subscribe(
      (s) => inputAllowed(s.screen, s.panels),
      () => apply(),
    );
    const offPop = useGame.subscribe(
      (s) => anyModalOpen(s.panels),
      () => audio.pop(),
    );
    return () => {
      window.removeEventListener('keydown', onKey);
      offInput();
      offPop();
    };
  }, []);
}
