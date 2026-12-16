/**
 * Cloudflare Workers + Durable Objects 릴레이 전송(06 문서 9절, 기본 모드).
 * 구독 방마다 WebSocket 하나: `${base}/cell/${room}?pub=0|1&id=${sessionId}`. 발행 방 소켓으로만 송신.
 * 재연결: 1, 2, 4, 8, 16, 30초 백오프. 연결 한 번 없이 닫힌 실패가 3회 연속이면 onFatal(→ P2P 전환).
 * 단, 그때 다른 방 소켓이 열려 있으면(서버는 살아 있음) 그 방만 서버가 거절한 것으로 보고 포기한다(onRoomRejected).
 * 예: 우주 방을 모르는 옛 릴레이가 `space`를 400으로 거절해도 바다 셀 연결은 그대로 둔다.
 */
import { MAX_MSG_BYTES, type NetMsg } from './protocol';
import type { RoomDiag, Transport, TransportStatus } from './Transport';

export const WS_BACKOFF_MS = [1000, 2000, 4000, 8000, 16000, 30000] as const;
export const WS_FATAL_FAILS = 3;

/** n번째(0부터) 재연결 지연 */
export const backoffMs = (attempt: number): number => WS_BACKOFF_MS[Math.min(attempt, WS_BACKOFF_MS.length - 1)];

interface Sock {
  room: string;
  ws: WebSocket | null;
  pub: boolean;
  attempt: number;
  timer: ReturnType<typeof setTimeout> | null;
  wanted: boolean;
  opened: boolean;
  /** 한 번도 열리지 않고 연속 실패한 횟수(소켓별). 여러 방이 동시에 실패해도 1회로 센다 */
  fails: number;
}

export class WsTransport implements Transport {
  readonly mode = 'ws' as const;
  private socks = new Map<string, Sock>();
  private publishRoom = '';
  private alsoPublish: readonly string[] = [];
  private msgCbs = new Set<(raw: unknown, from: string) => void>();
  private leaveCbs = new Set<(from: string) => void>();
  private fails = 0;
  private fatal = false;
  private disposed = false;
  private lastError = '';
  /** 발행 소켓이 열리기 전에 보낸 hello(열리면 바로 보낸다: 첫 hello 유실 방지) */
  private pendingHello: string | null = null;
  /** 서버가 거절한 방(이 전송 객체가 살아 있는 동안 다시 열지 않는다) */
  private rejected = new Set<string>();

  constructor(
    private readonly base: string,
    private readonly sessionId: string,
    private readonly onFatal: (reason: string) => void,
    private readonly log: (s: string) => void = () => {},
    private readonly onRoomRejected: (room: string) => void = () => {},
  ) {}

  setRooms(rooms: readonly string[], publishRoom: string, alsoPublish: readonly string[] = []): void {
    if (this.disposed) return;
    this.publishRoom = publishRoom;
    this.alsoPublish = alsoPublish.filter((r) => r !== publishRoom && rooms.includes(r));
    for (const [room, s] of this.socks) {
      if (!rooms.includes(room)) {
        s.wanted = false;
        this.closeSock(s);
        this.socks.delete(room);
      }
    }
    for (const room of rooms) {
      if (this.rejected.has(room)) continue;
      const pub = room === publishRoom || this.alsoPublish.includes(room);
      const s = this.socks.get(room);
      if (!s) {
        const ns: Sock = { room, ws: null, pub, attempt: 0, timer: null, wanted: true, opened: false, fails: 0 };
        this.socks.set(room, ns);
        this.open(ns);
      } else if (pub && !s.pub) {
        // 발행 권한이 필요해진 방: pub=1로 다시 연다
        s.pub = true;
        this.closeSock(s);
        s.wanted = true;
        this.open(s);
      }
    }
  }

  private url(s: Sock): string {
    return `${this.base}/cell/${encodeURIComponent(s.room)}?pub=${s.pub ? 1 : 0}&id=${encodeURIComponent(this.sessionId)}`;
  }

  private open(s: Sock): void {
    if (this.disposed || this.fatal || !s.wanted) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url(s));
    } catch (e) {
      this.lastError = String(e);
      this.failed(s);
      return;
    }
    s.ws = ws;
    s.opened = false;
    ws.onopen = () => {
      s.opened = true;
      s.attempt = 0;
      s.fails = 0;
      this.fails = 0;
      this.log(`ws open ${s.room}${s.pub ? ' (pub)' : ''}`);
      if (s.pub && this.pendingHello) {
        // 발행 방이 거절돼도 같이 발행하는 방(우주의 출발지 바다 셀)엔 첫 hello가 가야 한다
        ws.send(this.pendingHello);
        if (s.room === this.publishRoom) this.pendingHello = null;
      }
    };
    ws.onmessage = (ev: MessageEvent) => {
      if (typeof ev.data !== 'string') return;
      for (const cb of this.msgCbs) cb(ev.data, s.room);
    };
    ws.onerror = () => {
      this.lastError = `error ${s.room}`;
    };
    ws.onclose = (ev: CloseEvent) => {
      if (s.ws !== ws) return;
      s.ws = null;
      for (const cb of this.leaveCbs) cb(s.room);
      if (!s.wanted || this.disposed) return;
      this.lastError = `close ${s.room} ${ev.code}${ev.reason ? ` ${ev.reason}` : ''}`;
      if (!s.opened) this.failed(s);
      else this.schedule(s);
    };
  }

  /** 연결이 한 번도 열리지 않고 실패 */
  private failed(s: Sock): void {
    s.fails++;
    this.fails = Math.max(...[...this.socks.values()].map((x) => x.fails), s.fails);
    this.log(`ws fail ${s.room} (${this.fails}/${WS_FATAL_FAILS}) ${this.lastError}`);
    if (s.fails >= WS_FATAL_FAILS && this.anyOpen()) {
      this.reject(s);
      return;
    }
    if (this.fails >= WS_FATAL_FAILS && !this.fatal) {
      this.fatal = true;
      this.onFatal(this.lastError || 'ws 연결 실패');
      return;
    }
    this.schedule(s);
  }

  private anyOpen(): boolean {
    for (const x of this.socks.values()) if (x.ws?.readyState === 1) return true;
    return false;
  }

  /** 서버는 살아 있는데 이 방만 계속 거절됨 → 이 방만 포기 */
  private reject(s: Sock): void {
    s.wanted = false;
    this.closeSock(s);
    this.socks.delete(s.room);
    this.rejected.add(s.room);
    this.fails = Math.max(0, ...[...this.socks.values()].map((x) => x.fails));
    this.log(`ws 방 거절 ${s.room} → 이 방만 포기(다른 방 연결 유지)`);
    this.onRoomRejected(s.room);
  }

  private schedule(s: Sock): void {
    if (s.timer || this.disposed || this.fatal) return;
    const d = backoffMs(s.attempt++);
    s.timer = setTimeout(() => {
      s.timer = null;
      this.open(s);
    }, d);
  }

  private closeSock(s: Sock): void {
    if (s.timer) clearTimeout(s.timer);
    s.timer = null;
    const ws = s.ws;
    s.ws = null;
    if (ws && ws.readyState <= 1) ws.close(1000, 'leave');
  }

  send(msg: NetMsg): void {
    const s = this.socks.get(this.publishRoom);
    const ws = s?.ws;
    const data = JSON.stringify(msg);
    if (data.length > MAX_MSG_BYTES) return;
    if (!ws || ws.readyState !== 1) {
      if (msg.t === 'h') this.pendingHello = data;
    } else ws.send(data);
    for (const room of this.alsoPublish) {
      const o = this.socks.get(room)?.ws;
      if (o && o.readyState === 1) o.send(data);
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

  status(): TransportStatus {
    for (const s of this.socks.values()) if (s.ws?.readyState === 1) return 'connected';
    return this.socks.size > 0 && !this.fatal ? 'searching' : 'offline';
  }

  rooms(): RoomDiag[] {
    const names = ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'];
    return [...this.socks.values()].map((s) => ({
      room: s.room,
      state: s.ws ? names[s.ws.readyState] : s.timer ? `retry #${s.attempt}` : 'CLOSED',
      peers: -1,
      publish: s.room === this.publishRoom || this.alsoPublish.includes(s.room),
    }));
  }

  extra(): Record<string, string> {
    return {
      server: this.base,
      fails: `${this.fails}/${WS_FATAL_FAILS}`,
      lastError: this.lastError || '-',
      rejected: this.rejected.size ? [...this.rejected].join(', ') : '-',
    };
  }

  dispose(): void {
    this.disposed = true;
    for (const s of this.socks.values()) {
      s.wanted = false;
      this.closeSock(s);
    }
    this.socks.clear();
    this.msgCbs.clear();
    this.leaveCbs.clear();
  }
}
