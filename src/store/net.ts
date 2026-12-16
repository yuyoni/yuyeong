import { create } from 'zustand';
import { CHAT } from '@/src/lib/constants';

export type NetStatus = 'connected' | 'searching' | 'offline';

export interface ChatLine {
  id: number;
  name: string;
  color: string;
  text: string;
  at: number;
  self: boolean;
  /** 받은 메시지: 보낸 사람까지 거리(m) */
  dist?: number;
  /** 다른 곳(바다 ↔ 우주)에 있는 사람의 메시지 */
  where?: 'space' | 'ocean';
}

interface NetState {
  status: NetStatus;
  /** 실제 사용 중인 전송 */
  mode: 'ws' | 'p2p' | 'off';
  setMode: (m: 'ws' | 'p2p' | 'off') => void;
  peerCount: number;
  /** 연결된 사람 중 우주에 있는 수 */
  spaceCount: number;
  setSpaceCount: (n: number) => void;
  /** 시작 화면 "지금 바다에 약 N명" */
  lobbyCount: number | null;
  chat: ChatLine[];
  lastChatAt: number;
  setStatus: (s: NetStatus) => void;
  setPeerCount: (n: number) => void;
  setLobbyCount: (n: number | null) => void;
  addChat: (l: Omit<ChatLine, 'id' | 'at'>) => void;
}

let seq = 1;

export const useNet = create<NetState>()((set, get) => ({
  status: 'offline',
  mode: 'off',
  setMode: (mode) => set({ mode }),
  peerCount: 0,
  spaceCount: 0,
  setSpaceCount: (spaceCount) => set({ spaceCount }),
  lobbyCount: null,
  chat: [],
  lastChatAt: 0,
  setStatus: (status) => set({ status }),
  setPeerCount: (peerCount) => set({ peerCount }),
  setLobbyCount: (lobbyCount) => set({ lobbyCount }),
  addChat: (l) => {
    const at = Date.now();
    set({ chat: [...get().chat, { ...l, id: seq++, at }].slice(-CHAT.logSize), lastChatAt: at });
  },
}));
