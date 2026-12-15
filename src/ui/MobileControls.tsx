'use client';
/** 모바일 조작(02 문서 3.8): 좌측 하단 조이스틱 + 우측 하단 버튼 클러스터 */
import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, MessageCircle, Smile, Waves, Zap } from 'lucide-react';
import { input, pressVirtual } from '@/src/input/state';
import { JOYSTICK_RADIUS, joystickVector } from '@/src/input/touch';
import { useGame } from '@/src/store/game';
import { EMOTES } from '@/src/game/player/swimAnimation';
import { EMOTE_EMOJI } from '@/src/game/fx/EmoteFx';

const KNOB = 28;

function Joystick() {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const active = useRef<number | null>(null);
  const center = useRef({ x: 0, y: 0 });
  const vec = useRef({ x: 0, y: 0 });

  const update = (cx: number, cy: number) => {
    let dx = cx - center.current.x;
    let dy = cy - center.current.y;
    const len = Math.hypot(dx, dy);
    if (len > JOYSTICK_RADIUS) {
      dx = (dx / len) * JOYSTICK_RADIUS;
      dy = (dy / len) * JOYSTICK_RADIUS;
    }
    if (knob.current) knob.current.style.transform = `translate(${dx}px, ${dy}px)`;
    joystickVector(dx, dy, JOYSTICK_RADIUS, vec.current);
    input.touchMove.x = vec.current.x;
    input.touchMove.y = vec.current.y;
    input.lastActivity = performance.now();
  };
  const end = () => {
    active.current = null;
    input.touchMove.x = 0;
    input.touchMove.y = 0;
    if (knob.current) knob.current.style.transform = 'translate(0px, 0px)';
  };

  return (
    <div
      ref={base}
      aria-label="이동 조이스틱"
      className="glass pointer-events-auto relative touch-none rounded-full"
      style={{ width: JOYSTICK_RADIUS * 2, height: JOYSTICK_RADIUS * 2 }}
      onPointerDown={(e) => {
        const r = base.current?.getBoundingClientRect();
        if (!r) return;
        active.current = e.pointerId;
        center.current = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        e.currentTarget.setPointerCapture(e.pointerId);
        update(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (active.current === e.pointerId) update(e.clientX, e.clientY);
      }}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <div
        ref={knob}
        className="absolute rounded-full bg-foam/80 shadow-lg"
        style={{ width: KNOB * 2, height: KNOB * 2, left: JOYSTICK_RADIUS - KNOB, top: JOYSTICK_RADIUS - KNOB }}
      />
    </div>
  );
}

function HoldButton({
  label,
  children,
  onDown,
  onUp,
  active,
}: {
  label: string;
  children: React.ReactNode;
  onDown: () => void;
  onUp?: () => void;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      className={`glass pointer-events-auto flex h-12 w-12 touch-none select-none items-center justify-center rounded-full text-foam ${
        active ? 'ring-2 ring-lagoon' : ''
      }`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        onDown();
      }}
      onPointerUp={() => onUp?.()}
      onPointerCancel={() => onUp?.()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

export function MobileControls() {
  const [fast, setFast] = useState(false);
  const [emoteOpen, setEmoteOpen] = useState(false);
  const togglePanel = useGame((s) => s.togglePanel);

  return (
    <div className="safe-pad pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between p-3 pb-6">
      <Joystick />
      <div className="flex flex-col items-end gap-2">
        {emoteOpen && (
          <div className="glass pointer-events-auto flex gap-1 rounded-full p-1">
            {EMOTES.map((k, i) => (
              <button
                key={k}
                type="button"
                aria-label={`이모트 ${i + 1}`}
                className="h-10 w-10 rounded-full text-[22px]"
                onClick={() => {
                  pressVirtual(`Digit${i + 1}`);
                  setEmoteOpen(false);
                }}
              >
                {EMOTE_EMOJI[k]}
              </button>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          <HoldButton label="채팅" onDown={() => togglePanel('chat', true)}>
            <MessageCircle size={20} />
          </HoldButton>
          <HoldButton label="이모트" onDown={() => setEmoteOpen((v) => !v)} active={emoteOpen}>
            <Smile size={20} />
          </HoldButton>
        </div>
        <div className="flex gap-2">
          <HoldButton
            label="위로"
            onDown={() => {
              input.touchUp = true;
              pressVirtual('Space');
            }}
            onUp={() => (input.touchUp = false)}
          >
            <ArrowUp size={20} />
          </HoldButton>
          <HoldButton label="잠수" onDown={() => (input.touchDown = true)} onUp={() => (input.touchDown = false)}>
            <ArrowDown size={20} />
          </HoldButton>
          <HoldButton
            label="빠르게"
            active={fast}
            onDown={() => {
              const v = !fast;
              input.touchFast = v;
              setFast(v);
            }}
          >
            <Zap size={20} />
          </HoldButton>
          <HoldButton label="물살 타기" onDown={() => pressVirtual('KeyQ')}>
            <Waves size={20} />
          </HoldButton>
        </div>
      </div>
    </div>
  );
}
