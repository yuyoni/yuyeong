/**
 * P2P 전송(폴백, 06 문서 4절): trystero(Nostr 시그널링) + WebRTC 데이터 채널.
 * - 방마다 joinRoom, 액션 하나('m')로 JSON 문자열을 주고받는다. 발행 방으로만 브로드캐스트.
 * - 릴레이를 명시하고 redundancy를 늘린다. 15초 동안 피어 0명이면 다른 릴레이 세트로 방을 다시 연다
 *   (설치된 trystero 0.27은 Nostr 전략만 포함 → "다른 전략" 대신 다른 릴레이 세트로 재시도).
 * - TURN(선택): 환경변수가 있으면 turnConfig로 추가, 없으면 STUN만.
 */
import type { JoinRoomConfig, MessageAction, Room } from 'trystero';
import { MAX_MSG_BYTES, type NetMsg } from './protocol';
import type { NetConfig } from './config';
import type { RoomDiag, Transport, TransportStatus } from './Transport';

/** 응답이 좋은 공개 Nostr 릴레이(명시 세트). 두 번째 세트는 trystero 기본 목록(appId 기반 선택) */
export const P2P_RELAYS = [
  'wss://relay.damus.io',
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://nostr.mom',
  'wss://relay.nostr.net',
  'wss://offchain.pub',
] as const;
export const P2P_REDUNDANCY = 5;
export const P2P_RETRY_MS = 15000;

type TrysteroModule = typeof import('trystero');

interface P2PRoom {
  name: string;
  room: Room | null;
  action: MessageAction<string> | null;
  joining: boolean;
}

export class P2PTransport implements Transport {
  readonly mode = 'p2p' as const;
  private rooms_ = new Map<string, P2PRoom>();
  private publishRoom = '';
  private alsoPublish: readonly string[] = [];
  private msgCbs = new Set<(raw: unknown, from: string) => void>();
  private leaveCbs = new Set<(from: string) => void>();
  private lib: TrysteroModule | null = null;
  private libP: Promise<TrysteroModule> | null = null;
  private disposed = false;
  /** 0: 명시 릴레이, 1: trystero 기본 릴레이 */
  private relaySet = 0;
  private zeroSince = 0;
  private timer: ReturnType<typeof setInterval>;
  private lastError = '';
  private iceCache: Record<string, string> = {};

  constructor(
    private readonly cfg: NetConfig,
    private readonly log: (s: string) => void = () => {},
  ) {
    this.zeroSince = Date.now();
    this.timer = setInterval(() => this.watch(), 1000);
  }

  private load(): Promise<TrysteroModule> {
    if (!this.libP) {
      this.libP = import('trystero').then((m) => {
        this.lib = m;
        return m;
      });
    }
    return this.libP;
  }

  private config(): JoinRoomConfig {
    const c: JoinRoomConfig = {
      appId: this.cfg.appId,
      relayConfig: this.relaySet === 0 ? { urls: [...P2P_RELAYS], redundancy: P2P_REDUNDANCY } : { redundancy: P2P_REDUNDANCY },
    };
    if (this.cfg.turn) c.turnConfig = [{ urls: this.cfg.turn.urls, username: this.cfg.turn.username, credential: this.cfg.turn.credential }];
    return c;
  }

  setRooms(rooms: readonly string[], publishRoom: string, alsoPublish: readonly string[] = []): void {
    if (this.disposed) return;
    this.publishRoom = publishRoom;
    this.alsoPublish = alsoPublish.filter((r) => r !== publishRoom && rooms.includes(r));
    for (const [name, r] of this.rooms_) {
      if (!rooms.includes(name)) {
        void r.room?.leave();
        this.rooms_.delete(name);
      }
    }
    for (const name of rooms) {
      if (this.rooms_.has(name)) continue;
      const r: P2PRoom = { name, room: null, action: null, joining: true };
      this.rooms_.set(name, r);
      void this.join(r);
    }
  }

  private async join(r: P2PRoom): Promise<void> {
    const lib = this.lib ?? (await this.load());
    if (this.disposed || this.rooms_.get(r.name) !== r) return;
    try {
      const room = lib.joinRoom(this.config(), r.name);
      const action = room.makeAction<string>('m');
      action.onMessage((data, ctx) => {
        for (const cb of this.msgCbs) cb(data, `${r.name}:${ctx.peerId}`);
      });
      room.onPeerJoin((ctx) => this.log(`p2p peer join ${r.name} ${ctx.peerId.slice(0, 6)}`));
      room.onPeerLeave((ctx) => {
        for (const cb of this.leaveCbs) cb(`${r.name}:${ctx.peerId}`);
      });
      room.onError((e) => {
        this.lastError = `${e.code}: ${e.message}`;
        this.log(`p2p error ${r.name} ${this.lastError}`);
      });
      r.room = room;
      r.action = action;
      r.joining = false;
      this.log(`p2p join ${r.name} (relays ${this.relaySet === 0 ? 'explicit' : 'default'})`);
    } catch (e) {
      this.lastError = String(e);
      r.joining = false;
      this.log(`p2p join failed ${r.name} ${this.lastError}`);
    }
  }

  /** 15초 동안 피어 0명이면 릴레이 세트를 바꿔 방을 다시 연다 */
  private watch(): void {
    if (this.disposed) return;
    const now = Date.now();
    if (this.peerTotal() > 0 || this.rooms_.size === 0) {
      this.zeroSince = now;
      return;
    }
    if (now - this.zeroSince < P2P_RETRY_MS) return;
    this.zeroSince = now;
    this.relaySet = 1 - this.relaySet;
    this.log(`p2p 15s no peers → relay set ${this.relaySet === 0 ? 'explicit' : 'default'} 로 재접속`);
    const names = [...this.rooms_.keys()];
    for (const r of this.rooms_.values()) void r.room?.leave();
    this.rooms_.clear();
    this.setRooms(names, this.publishRoom, this.alsoPublish);
  }

  private peerTotal(): number {
    let n = 0;
    for (const r of this.rooms_.values()) if (r.room) n += Object.keys(r.room.getPeers()).length;
    return n;
  }

  send(msg: NetMsg, to?: string): void {
    const data = JSON.stringify(msg);
    if (data.length > MAX_MSG_BYTES) return;
    if (to) {
      const i = to.indexOf(':');
      const r = this.rooms_.get(to.slice(0, i));
      if (r?.action) void r.action.send(data, { target: to.slice(i + 1) }).catch(() => {});
      return;
    }
    for (const name of [this.publishRoom, ...this.alsoPublish]) {
      const r = this.rooms_.get(name);
      if (r?.action) void r.action.send(data).catch(() => {});
    }
  }

  onMessage(cb: (raw: unknown, from: string) => void): () => void {
    this.msgCbs.add(cb);
    return () => this.msgCbs.delete(cb);
  }

  onPeerLeave(cb: (from: string) => void): () => void {
    this.leaveCbs.add(cb);
    return () => this.leaveCbs.delete(cb);
  }

  private relaySockets(): Record<string, WebSocket> {
    try {
      return this.lib?.getRelaySockets() ?? {};
    } catch {
      return {};
    }
  }

  status(): TransportStatus {
    if (this.peerTotal() > 0) return 'connected';
    const socks = Object.values(this.relaySockets());
    if (socks.length === 0) return this.rooms_.size > 0 ? 'searching' : 'offline';
    return socks.some((s) => s.readyState === 1) ? 'searching' : 'offline';
  }

  rooms(): RoomDiag[] {
    return [...this.rooms_.values()].map((r) => ({
      room: r.name,
      state: r.joining ? 'joining' : r.room ? 'joined' : 'failed',
      peers: r.room ? Object.keys(r.room.getPeers()).length : 0,
      publish: r.name === this.publishRoom || this.alsoPublish.includes(r.name),
    }));
  }

  /** 진단: 릴레이 소켓 상태, 피어별 RTC 상태(+ 선택된 candidate 타입은 refreshIce로 비동기 갱신) */
  extra(): Record<string, string> {
    const names = ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'];
    const out: Record<string, string> = { relays: this.relaySet === 0 ? 'explicit' : 'trystero default', lastError: this.lastError || '-' };
    for (const [url, s] of Object.entries(this.relaySockets())) out[`relay ${url.replace('wss://', '')}`] = names[s.readyState] ?? String(s.readyState);
    for (const r of this.rooms_.values()) {
      if (!r.room) continue;
      for (const [pid, info] of Object.entries(r.room.getPeers())) {
        const c = info.connection;
        const key = `${r.name}:${pid}`;
        out[`peer ${r.name}:${pid.slice(0, 6)}`] = c ? `${c.connectionState}/${c.iceConnectionState} ${this.iceCache[key] ?? ''}` : 'relayed';
      }
    }
    return out;
  }

  /** 선택된 ICE candidate 타입(host/srflx/relay)을 getStats로 갱신(진단 패널이 열려 있을 때만 호출) */
  async refreshIce(): Promise<void> {
    for (const r of this.rooms_.values()) {
      if (!r.room) continue;
      for (const [pid, info] of Object.entries(r.room.getPeers())) {
        const c = info.connection;
        if (!c) continue;
        try {
          const stats = await c.getStats();
          let local = '';
          stats.forEach((s: { type?: string; state?: string; nominated?: boolean; localCandidateId?: string }) => {
            if (s.type === 'candidate-pair' && s.state === 'succeeded' && s.nominated && s.localCandidateId) local = s.localCandidateId;
          });
          if (local) {
            const cand = stats.get(local) as { candidateType?: string } | undefined;
            this.iceCache[`${r.name}:${pid}`] = cand?.candidateType ?? '';
          }
        } catch {
          // 무시
        }
      }
    }
  }

  dispose(): void {
    this.disposed = true;
    clearInterval(this.timer);
    for (const r of this.rooms_.values()) void r.room?.leave();
    this.rooms_.clear();
    this.msgCbs.clear();
    this.leaveCbs.clear();
  }
}
