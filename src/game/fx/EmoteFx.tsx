'use client';
/** 머리 위 이모트 아이콘(02 문서 3.4: 1.2초 동안 떠오르며 사라짐) + 거품 폭발 */
import { useEffect, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import type { Group, Object3D } from 'three';
import { ORDER, registerSystem } from '@/src/game/systems';
import { bubbleApi } from '@/src/game/underwater/Bubbles';
import type { EmoteKind } from '@/src/game/player/swimAnimation';

export const EMOTE_EMOJI: Record<EmoteKind, string> = { wave: '👋', jump: '🐬', heart: '💙', bubbles: '🫧' };

interface Item {
  id: number;
  emoji: string;
  dx: number;
  delay: number;
}

let seq = 1;

export function EmoteFx({
  anchor,
  subscribe,
}: {
  anchor: Object3D;
  subscribe: (cb: (k: EmoteKind) => void) => () => void;
}) {
  const ref = useRef<Group>(null);
  const [items, setItems] = useState<Item[]>([]);

  useEffect(
    () =>
      registerSystem(ORDER.fx + 0.5, () => {
        const g = ref.current;
        if (!g) return;
        anchor.getWorldPosition(g.position);
        g.position.y += 0.35;
      }),
    [anchor],
  );

  useEffect(
    () =>
      subscribe((kind) => {
        const emoji = EMOTE_EMOJI[kind];
        const n = kind === 'heart' ? 3 : 1;
        const add: Item[] = [];
        for (let i = 0; i < n; i++) add.push({ id: seq++, emoji, dx: n > 1 ? (i - 1) * 18 : 0, delay: i * 120 });
        setItems((prev) => [...prev.slice(-5), ...add]);
        const ids = new Set(add.map((a) => a.id));
        window.setTimeout(() => setItems((prev) => prev.filter((p) => !ids.has(p.id))), 1500);
        if (kind === 'bubbles') {
          const g = ref.current;
          if (g) bubbleApi.burst(g.position.x, g.position.y - 0.4, g.position.z, 30);
        }
      }),
    [subscribe],
  );

  return (
    <group ref={ref}>
      {items.length > 0 && (
        <Html center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <div className="relative h-8 w-16 select-none">
            {items.map((it) => (
              <span
                key={it.id}
                className="anim-emote absolute left-1/2 top-0 text-[28px] leading-none"
                style={{ marginLeft: it.dx - 14, animationDelay: `${it.delay}ms`, opacity: it.delay ? 0 : undefined }}
              >
                {it.emoji}
              </span>
            ))}
          </div>
        </Html>
      )}
    </group>
  );
}
