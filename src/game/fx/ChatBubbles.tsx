'use client';
/**
 * 머리 위 채팅 말풍선(02 문서 3.4): 6초 표시 + 1초 페이드, 사람당 2개까지 쌓임,
 * 최대 폭 220px, drei Html distanceFactor로 거리에 따라 작아짐, 화면 밖·카메라 뒤면 숨김.
 */
import { useEffect, useRef } from 'react';
import { Html } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { Vector3, type Group, type Object3D } from 'three';
import { CHAT } from '@/src/lib/constants';
import { ORDER, registerSystem } from '@/src/game/systems';
import { bubbles, useBubbles } from '@/src/net/chat';

const ndc = new Vector3();
/** 화면 밖 판정 여유(NDC) */
const EDGE = 1.15;

export function ChatBubbles({ anchor, id }: { anchor: Object3D; id: string }) {
  const ref = useRef<Group>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const camera = useThree((s) => s.camera);
  const now = useBubbles((s) => s.now);
  const list = bubbles.list(id, now);

  useEffect(
    () =>
      registerSystem(ORDER.fx + 0.5, () => {
        const g = ref.current;
        if (!g) return;
        anchor.getWorldPosition(g.position);
        g.position.y += 0.45;
        const el = boxRef.current;
        if (!el) return;
        ndc.copy(g.position).project(camera);
        const off = ndc.z > 1 || Math.abs(ndc.x) > EDGE || Math.abs(ndc.y) > EDGE;
        const want = off ? 'none' : 'flex';
        if (el.style.display !== want) el.style.display = want;
      }),
    [anchor, camera],
  );

  return (
    <group ref={ref}>
      {list.length > 0 && (
        <Html center distanceFactor={12} zIndexRange={[19, 0]} style={{ pointerEvents: 'none' }}>
          <div ref={boxRef} className="flex -translate-y-[45%] flex-col items-center gap-1 select-none">
            {list.map((b, i) => {
              // 페이드는 CSS 애니메이션: 남은 표시 시간만큼 지연 후 1초 동안 사라짐
              const age = now - b.at;
              const last = i === list.length - 1;
              return (
                <div
                  key={b.key}
                  className={`chat-bubble glass relative max-w-[220px] px-3 py-1.5 text-center text-body leading-snug break-words text-foam ${last ? 'chat-bubble-tail' : 'opacity-80'}`}
                  style={{
                    animationDelay: `${CHAT.bubbleMs - age}ms`,
                    animationDuration: `${CHAT.bubbleFadeMs}ms`,
                  }}
                >
                  {b.text}
                </div>
              );
            })}
          </div>
        </Html>
      )}
    </group>
  );
}
