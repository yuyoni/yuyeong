/**
 * 유영 실시간 릴레이(06 문서 9절): Cloudflare Workers + Durable Objects.
 *  - GET /cell/:cellId?pub=0|1&id=<sessionId> (Upgrade: websocket) → 셀마다 Durable Object 하나
 *  - Hibernation WebSocket API, 메모리 전용(저장 API 호출 없음). 같은 셀의 다른 소켓에 그대로 브로드캐스트
 *  - 제한: Origin(ALLOWED_ORIGINS), 소켓당 초당 10개, 512바이트, 셀당 200소켓(close 1013)
 */
import { DurableObject } from 'cloudflare:workers';
import { RELAY, RateLimiter, checkRelayMsg, isCellId, isSessionId, originAllowed, serverLeave } from './relay';

export interface Env {
  CELLS: DurableObjectNamespace<OceanCell>;
  ALLOWED_ORIGINS: string;
}

interface Attachment {
  id: string;
  pub: boolean;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/' || url.pathname === '/health') return new Response('yuyeong-relay ok', { status: 200 });
    const m = /^\/cell\/([^/]+)$/.exec(url.pathname);
    if (!m) return new Response('not found', { status: 404 });
    const cell = decodeURIComponent(m[1]);
    if (!isCellId(cell)) return new Response('bad cell', { status: 400 });
    if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('expected websocket', { status: 426 });
    if (!originAllowed(env.ALLOWED_ORIGINS, req.headers.get('Origin'))) return new Response('origin not allowed', { status: 403 });
    if (!isSessionId(url.searchParams.get('id'))) return new Response('bad id', { status: 400 });
    const stub = env.CELLS.get(env.CELLS.idFromName(cell));
    return stub.fetch(req);
  },
} satisfies ExportedHandler<Env>;

export class OceanCell extends DurableObject<Env> {
  /** 소켓별 레이트 리미터(메모리. 동면 후 깨어나면 초기화돼도 무방) */
  private limits = new WeakMap<WebSocket, RateLimiter>();

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const id = url.searchParams.get('id') ?? '';
    const pub = url.searchParams.get('pub') !== '0';
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    const att: Attachment = { id, pub };
    server.serializeAttachment(att);
    if (this.ctx.getWebSockets().length > RELAY.maxSockets) server.close(1013, 'cell full');
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const att = ws.deserializeAttachment() as Attachment | null;
    if (!att) return;
    let lim = this.limits.get(ws);
    if (!lim) {
      lim = new RateLimiter();
      this.limits.set(ws, lim);
    }
    if (!lim.allow(Date.now())) return;
    if (checkRelayMsg(data, att.id, att.pub) !== null) return;
    for (const other of this.ctx.getWebSockets()) {
      if (other === ws) continue;
      try {
        other.send(data as string);
      } catch {
        // 닫히는 중인 소켓
      }
    }
  }

  private gone(ws: WebSocket): void {
    const att = ws.deserializeAttachment() as Attachment | null;
    if (!att) return;
    const msg = serverLeave(att.id);
    for (const other of this.ctx.getWebSockets()) {
      if (other === ws) continue;
      try {
        other.send(msg);
      } catch {
        // 무시
      }
    }
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    this.gone(ws);
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye');
    } catch {
      // 이미 닫힘
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.gone(ws);
  }
}
