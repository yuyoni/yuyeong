/**
 * 근거리 채팅 런타임: 로그(useNet) + 머리 위 말풍선(useBubbles).
 * 네트워크(Phase 9)는 받은 메시지를 receiveChat에 보낸 사람의 보간 위치와 함께 넘긴다.
 */
import { create } from 'zustand';
import { CHAT } from '@/src/lib/constants';
import { useNet } from '@/src/store/net';
import { useGame } from '@/src/store/game';
import { player } from '@/src/game/player/playerState';
import { BubbleStacks, acceptChat, type ChatWhere, type Vec3Like } from './chatProximity';

/** 내 말풍선 id */
export const SELF_ID = 'self';

export const bubbles = new BubbleStacks();

/** 말풍선 변경 신호(React는 version만 구독, 목록은 bubbles.list로 읽는다) */
export const useBubbles = create<{ version: number; now: number; bump: () => void }>()((set, get) => ({
  version: 0,
  /** 마지막 변경 시각(렌더에서 Date.now()를 부르지 않기 위해) */
  now: 0,
  bump: () => set({ version: get().version + 1, now: Date.now() }),
}));

let pruneTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePrune() {
  if (pruneTimer !== null) return;
  const next = bubbles.prune(Date.now());
  if (next === null) return;
  pruneTimer = setTimeout(
    () => {
      pruneTimer = null;
      bubbles.prune(Date.now());
      useBubbles.getState().bump();
      schedulePrune();
    },
    Math.max(50, next - Date.now() + 20),
  );
}

function pushBubble(id: string, text: string) {
  bubbles.add(id, text, Date.now());
  useBubbles.getState().bump();
  schedulePrune();
}

/** 송신 훅(Phase 9 네트워크가 주입) */
export const chatHooks = {
  send: (_text: string): void => {},
};

let lastSent = 0;

/** 내 메시지: 항상 로그와 내 말풍선에 보인다. 전송 제한에 걸리면 false */
export function sendLocalChat(text: string, now = Date.now()): boolean {
  if (now - lastSent < CHAT.rateMs) {
    useGame.getState().pushToast({ title: '조금만 천천히 보내 주세요', tone: 'warn', key: 'chat-rate' });
    return false;
  }
  lastSent = now;
  const p = useGame.getState().profile;
  useNet.getState().addChat({ name: p.name, color: p.color, text, self: true });
  pushBubble(SELF_ID, text);
  chatHooks.send(text);
  return true;
}

/**
 * 받은 메시지: 보낸 사람의 보간 위치가 반경 안일 때만(바다는 로컬 좌표·player.pos, 우주는 지구 중심 좌표·우주선 위치) 로그·말풍선에 보인다.
 * 반환: 보였으면 true
 */
export function receiveChat(
  peerId: string,
  name: string,
  color: string,
  text: string,
  sender: Vec3Like | null,
  me: Vec3Like = player.pos,
  radius: number = CHAT.radius,
  /** 다른 곳(바다 ↔ 우주)에 있는 친구: 거리 판정 없이 보여 주고 로그에 위치를 붙인다 */
  where?: ChatWhere,
): boolean {
  if (where) {
    useNet.getState().addChat({ name, color, text, self: false, where });
    pushBubble(peerId, text);
    return true;
  }
  const dist = acceptChat(me, sender, radius);
  if (dist === null) return false;
  useNet.getState().addChat({ name, color, text, self: false, dist });
  pushBubble(peerId, text);
  return true;
}
