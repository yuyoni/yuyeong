'use client';

import { useEffect, useRef, useState } from 'react';
import { CHAT } from '@/src/lib/constants';
import { stripControl } from '@/src/lib/nickname';
import { clearKeys } from '@/src/input/keyboard';
import { runDebugCommand } from '@/src/game/actions';
import { useGame } from '@/src/store/game';
import { wantsTouchUi } from '@/src/input/touch';
import { useNet } from '@/src/store/net';
import { sendLocalChat } from '@/src/net/chat';
import { chatLogName } from '@/src/net/chatProximity';
import { anyModalOpen } from './panelControl';

export function ChatBox() {
  const open = useGame((s) => s.panels.chat);
  const togglePanel = useGame((s) => s.togglePanel);
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const chat = useNet((s) => s.chat);
  const [touch] = useState(wantsTouchUi);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || open) return;
      const p = useGame.getState().panels;
      if (anyModalOpen(p)) return;
      const t = e.target;
      if (t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (useGame.getState().screen !== 'playing') return;
      e.preventDefault();
      togglePanel('chat', true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, togglePanel]);

  useEffect(() => {
    // 입력 잠금/해제는 panelControl이 panels.chat을 보고 처리한다
    if (open) {
      clearKeys();
      inputRef.current?.focus();
    }
  }, [open]);

  const submit = () => {
    const msg = stripControl(text).trim().slice(0, CHAT.maxLen);
    setText('');
    togglePanel('chat', false);
    if (!msg) return;
    if (runDebugCommand(msg)) return;
    sendLocalChat(msg);
  };

  return (
    <div className="pointer-events-auto w-[300px] max-w-[70vw]">
      <ul className="mb-2 space-y-0.5 text-body">
        {chat.slice(-5).map((l) => (
          <li key={l.id} className="truncate drop-shadow">
            <span style={{ color: l.color }} className="font-semibold">
              {chatLogName(l.name, l.dist, l.where)}
            </span>
            <span className="text-mist">: </span>
            <span className="text-foam">{l.text}</span>
          </li>
        ))}
      </ul>
      {open ? (
        <input
          ref={inputRef}
          value={text}
          maxLength={CHAT.maxLen}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              submit();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setText('');
              togglePanel('chat', false);
            }
          }}
          onBlur={() => togglePanel('chat', false)}
          placeholder={`주변 ${CHAT.radius}m 안의 사람에게 보내기`}
          aria-label="채팅 메시지"
          className="glass w-full px-3 py-2 text-body text-foam placeholder:text-mist/70 focus:outline-none"
        />
      ) : (
        !touch && <div className="text-caption text-mist">Enter로 채팅</div>
      )}
    </div>
  );
}
