/**
 * 릴레이 서버의 순수 로직(06 문서 9절). Workers 런타임 의존이 없어 vitest(node)에서 그대로 테스트한다.
 *  - Origin 검사(ALLOWED_ORIGINS, 쉼표 구분, `*` 와일드카드)
 *  - 셀 ID·sessionId 형식
 *  - 소켓당 초당 10메시지, 512바이트 제한
 *  - 메시지 모양 검사 + 보낸 소켓의 sessionId와 id 일치(사칭 방지)
 */
export const RELAY = {
  maxBytes: 512,
  maxPerSec: 10,
  maxSockets: 200,
} as const;

const CELL_RE = /^c_(\d{1,2})_(\d{1,2})$/;
export const TEST_ROOM = 'yuyeong-test';
/** 우주 방(클라이언트 src/net/cells.ts와 같은 이름) */
export const SPACE_ROOM = 'space';

export function isCellId(id: string): boolean {
  if (id === TEST_ROOM || id === SPACE_ROOM) return true;
  const m = CELL_RE.exec(id);
  return !!m && Number(m[1]) < 36 && Number(m[2]) < 18;
}

export const isSessionId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(v);

/** 와일드카드 패턴(예: https://*.vercel.app) → 정규식 */
function patternToRe(p: string): RegExp {
  const esc = p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[A-Za-z0-9-]+');
  return new RegExp(`^${esc}$`);
}

/** Origin 허용 여부. allowed가 비어 있으면 모두 거절(설정 누락을 열린 서버로 만들지 않는다) */
export function originAllowed(allowed: string | undefined, origin: string | null): boolean {
  if (!origin) return false;
  const list = (allowed ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return list.some((p) => (p.includes('*') ? patternToRe(p).test(origin) : p === origin));
}

/** 1초 고정 창 레이트 리미터(소켓당) */
export class RateLimiter {
  private start = 0;
  private count = 0;

  constructor(private readonly perSec: number = RELAY.maxPerSec) {}

  allow(now: number): boolean {
    if (now - this.start >= 1000) {
      this.start = now;
      this.count = 0;
    }
    this.count++;
    return this.count <= this.perSec;
  }
}

const TYPES = new Set(['h', 'r', 's', 'S', 'c', 'e', 'l']);

export type RelayDrop = 'binary' | 'size' | 'json' | 'shape' | 'spoof' | 'readonly' | 'rate';

/**
 * 브로드캐스트할 메시지인지 판정. 통과하면 null, 아니면 버린 사유.
 * 서버는 필드 범위까지는 보지 않는다(클라이언트가 전부 검증). 크기·모양·발신자만 본다.
 */
export function checkRelayMsg(data: unknown, senderId: string, canPublish: boolean): RelayDrop | null {
  if (typeof data !== 'string') return 'binary';
  if (data.length > RELAY.maxBytes) return 'size';
  if (!canPublish) return 'readonly';
  let v: unknown;
  try {
    v = JSON.parse(data);
  } catch {
    return 'json';
  }
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return 'shape';
  const o = v as Record<string, unknown>;
  if (typeof o.t !== 'string' || !TYPES.has(o.t)) return 'shape';
  if (o.id !== senderId) return 'spoof';
  // 클라이언트는 서버 종료 표시(x)를 보낼 수 없다
  if ('x' in o) return 'shape';
  return null;
}

/** 소켓 종료 시 같은 방에 알리는 leave(그 방 경로만 끊김 표시 x:1) */
export const serverLeave = (id: string): string => JSON.stringify({ t: 'l', id, x: 1 });
