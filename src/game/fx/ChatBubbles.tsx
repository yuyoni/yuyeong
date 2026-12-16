'use client';
/**
 * 머리 위 채팅 말풍선(02 문서 3.4): 꼬리 없는 작은 라벨. 6초 표시 + 0.8초 페이드, 사람당 2개까지 위로 쌓임.
 * 화면 글자 크기는 거리에 반비례하되 11~15px로 고정(drei distanceFactor는 상한이 없어 가까이서 거대해지므로
 * 같은 원리의 배율을 직접 계산해 clamp한다). 화면 밖·카메라 뒤면 숨김.
 */
import { useEffect, useRef } from 'react';
import { Html } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { Vector3, type Group, type Object3D } from 'three';
import { CHAT } from '@/src/lib/constants';
import { ORDER, registerSystem } from '@/src/game/systems';
import { bubbles, useBubbles } from '@/src/net/chat';
import { bubbleScale } from '@/src/net/chatProximity';

const ndc = new Vector3();
/** 화면 밖 판정 여유(NDC) */
const EDGE = 1.15;
/** 앵커(headTop = 머리 반지름 + 0.12) 기준 추가 높이 → 머리 꼭대기에서 0.35u 위 */
const LIFT = 0.23;

/**
 * @param tagPx 닉네임 태그가 있으면 그 높이(px). 말풍선은 태그 위 4px에 놓인다
 */
export function ChatBubbles({ anchor, id, tagPx = 0 }: { anchor: Object3D; id: string; tagPx?: number }) {
  const ref = useRef<Group>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const camera = useThree((s) => s.camera);
  const now = useBubbles((s) => s.now);
  const list = bubbles.list(id, now);
  const lastScale = useRef(-1);

  useEffect(
    () =>
      registerSystem(ORDER.fx + 0.5, () => {
        const g = ref.current;
        if (!g) return;
        anchor.getWorldPosition(g.position);
        g.position.y += LIFT;
        const el = boxRef.current;
        if (!el) return;
        ndc.copy(g.position).project(camera);
        const off = ndc.z > 1 || Math.abs(ndc.x) > EDGE || Math.abs(ndc.y) > EDGE;
        const want = off ? 'none' : 'flex';
        if (el.style.display !== want) el.style.display = want;
        if (off) return;
        // 0.01 단위로 반올림해 스타일 갱신을 줄인다
        const sc = Math.round(bubbleScale(camera.position.distanceTo(g.position)) * 100) / 100;
        if (sc !== lastScale.current) {
          lastScale.current = sc;
          el.style.setProperty('--bubble-scale', String(sc));
        }
      }),
    [anchor, camera],
  );

  return (
    <group ref={ref}>
      {list.length > 0 && (
        <Html zIndexRange={[19, 0]} style={{ pointerEvents: 'none' }}>
          <div
            ref={boxRef}
            className="chat-bubble-stack"
            style={{ marginBottom: tagPx > 0 ? `${tagPx + 4}px` : undefined }}
          >
            {list.map((b, i) => {
              const age = now - b.at;
              const last = i === list.length - 1;
              return (
                // 오래된 말풍선은 바깥 래퍼로 0.6(안쪽 페이드 애니메이션과 곱해짐)
                <div key={b.key} style={{ opacity: last ? 1 : 0.6 }}>
                  <div
                    className="chat-bubble"
                    style={{
                      // 등장 200ms(이미 지난 만큼 음수 지연), 표시 시간이 끝나면 0.8초 페이드
                      animationDelay: `${-Math.min(age, 200)}ms, ${CHAT.bubbleMs - age}ms`,
                      animationDuration: `200ms, ${CHAT.bubbleFadeMs}ms`,
                    }}
                  >
                    <span className="chat-bubble-text">{b.text}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </Html>
      )}
    </group>
  );
}
