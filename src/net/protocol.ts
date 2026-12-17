/**
 * 메시지 프로토콜(06 문서 5절). JSON, 짧은 필드명. 수신 측은 전부 검증하고 실패하면 버린다.
 * `id`는 탭마다 새로 만드는 네트워크 sessionId(프로필 id 아님).
 */
import { CAP_COLORS, CHAT, LAT_LIMIT } from '@/src/lib/constants';
import { isCapLogo, parseSeed } from '@/src/game/player/appearance';
import { validPose, validScore } from '@/src/space/rhythm/rhythmStore';
import type { EmoteKind } from '@/src/game/player/swimAnimation';

/** 2: hello의 ap가 비트 패킹된 명시적 외형(상위 4비트 0xA). 태그가 없으면 예전 시드 */
export const PROTOCOL_VERSION = 2;
/** 서버와 같은 크기 상한(바이트) */
export const MAX_MSG_BYTES = 512;

export interface HelloMsg {
  t: 'h';
  id: string;
  n: string;
  c: string;
  ap: number;
  v: number;
  /** 수영모 로고(CAP_LOGOS 인덱스, 없으면 0). 옛 클라이언트는 이 필드를 무시한다 */
  cl?: number;
  /** 리듬 행성 버전별 최고 점수(보통 rb · 어려움 rb2 · 매우 어려움 rb3, 0..RHYTHM_MAX[버전])와 금메달 사진 포즈(0..4). 없으면 0 */
  rb?: number;
  rb2?: number;
  rb3?: number;
  rp?: number;
}
/** hello 요청: to(sessionId)에게 hello를 다시 보내 달라 */
export interface HelloReqMsg {
  t: 'r';
  id: string;
  to: string;
}
export interface StateMsg {
  t: 's';
  id: string;
  q: number;
  lo: number;
  la: number;
  y: number;
  h: number;
  p: number;
  vx: number;
  vy: number;
  vz: number;
  a: 0 | 1 | 2 | 3 | 4;
}
/** 우주 상태(지구 중심 좌표 u). 우주에 있는 사람끼리만 'space' 방에서 주고받는다 */
export interface SpaceStateMsg {
  t: 'S';
  id: string;
  q: number;
  x: number;
  y: number;
  z: number;
  h: number;
  p: number;
  vx: number;
  vy: number;
  vz: number;
  a: 0 | 1 | 2 | 3 | 4;
}
/** 우주 좌표·속도 상한(별자리 조각 4200u + 여유, 돌진 420u/s + 여유) */
export const SPACE_LIMITS = { pos: 20000, vel: 600 } as const;
export interface ChatMsg {
  t: 'c';
  id: string;
  q: number;
  m: string;
}
export interface EmoteMsg {
  t: 'e';
  id: string;
  q: number;
  k: EmoteKind;
}
export interface LeaveMsg {
  t: 'l';
  id: string;
  /** 서버가 소켓 종료로 만든 leave(그 방 경로만 끊김). 없으면 본인이 보낸 완전 퇴장 */
  x?: 1;
}

export type NetMsg = HelloMsg | HelloReqMsg | StateMsg | SpaceStateMsg | ChatMsg | EmoteMsg | LeaveMsg;
export type MsgType = NetMsg['t'];

const EMOTE_KINDS: readonly EmoteKind[] = ['wave', 'jump', 'heart', 'bubbles'];
export const DEFAULT_PEER_NAME = '…';
export const DEFAULT_PEER_COLOR: string = CAP_COLORS[3];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const int = (v: unknown, lo: number, hi: number): v is number => num(v, lo, hi) && Number.isInteger(v);

/** sessionId: UUID 등 8~40자 [A-Za-z0-9_-] */
export const isSessionId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(v);

/** 제어문자·양끝 공백 제거 */
// 제어문자(C0·C1)·제로폭·방향 제어·줄/문단 구분자
const BAD_CHARS = new RegExp('[\\u0000-\\u001F\\u007F-\\u009F\\u200B-\\u200F\\u2028-\\u202E\\u2066-\\u2069]', 'g');
export function cleanText(s: string): string {
  return s.replace(BAD_CHARS, '').trim();
}

/** 팔레트 밖 색은 기본색 */
export function paletteColor(c: unknown): string {
  if (typeof c !== 'string') return DEFAULT_PEER_COLOR;
  const up = c.toUpperCase();
  return (CAP_COLORS as readonly string[]).find((x) => x.toUpperCase() === up) ?? DEFAULT_PEER_COLOR;
}

export type DropReason = 'json' | 'size' | 'shape' | 'id' | 'range' | 'text';

export type ParseResult = { ok: true; msg: NetMsg } | { ok: false; reason: DropReason };

const fail = (reason: DropReason): ParseResult => ({ ok: false, reason });

/** 수신 값(이미 JSON 파싱된 객체 또는 문자열) 검증 → 정제된 메시지 */
export function parseMsg(raw: unknown): ParseResult {
  let v = raw;
  if (typeof raw === 'string') {
    if (raw.length > MAX_MSG_BYTES) return fail('size');
    try {
      v = JSON.parse(raw);
    } catch {
      return fail('json');
    }
  }
  if (!isObj(v) || typeof v.t !== 'string') return fail('shape');
  if (!isSessionId(v.id)) return fail('id');
  const id = v.id;
  switch (v.t) {
    case 'h': {
      if (typeof v.n !== 'string') return fail('shape');
      const n = cleanText(v.n);
      if (n.length < 2 || n.length > 12) return fail('text');
      return { ok: true, msg: { t: 'h', id, n, c: paletteColor(v.c), ap: parseSeed(v.ap) ?? -1, v: int(v.v, 0, 1000) ? v.v : 0, cl: isCapLogo(v.cl) ? v.cl : 0, rb: validScore(v.rb, 0) ? v.rb : 0, rb2: validScore(v.rb2, 1) ? v.rb2 : 0, rb3: validScore(v.rb3, 2) ? v.rb3 : 0, rp: validPose(v.rp) ? v.rp : 0 } };
    }
    case 'r':
      if (!isSessionId(v.to)) return fail('id');
      return { ok: true, msg: { t: 'r', id, to: v.to } };
    case 's': {
      if (!int(v.q, 0, Number.MAX_SAFE_INTEGER)) return fail('shape');
      if (!num(v.lo, -180, 180) || !num(v.la, -LAT_LIMIT, LAT_LIMIT) || !num(v.y, -200, 200)) return fail('range');
      if (!num(v.h, -10, 10) || !num(v.p, -4, 4)) return fail('range');
      if (!num(v.vx, -250, 250) || !num(v.vy, -250, 250) || !num(v.vz, -250, 250)) return fail('range');
      if (!int(v.a, 0, 4)) return fail('range');
      return {
        ok: true,
        msg: { t: 's', id, q: v.q, lo: v.lo, la: v.la, y: v.y, h: v.h, p: v.p, vx: v.vx, vy: v.vy, vz: v.vz, a: v.a as StateMsg['a'] },
      };
    }
    case 'S': {
      if (!int(v.q, 0, Number.MAX_SAFE_INTEGER)) return fail('shape');
      const P = SPACE_LIMITS.pos;
      const V = SPACE_LIMITS.vel;
      if (!num(v.x, -P, P) || !num(v.y, -P, P) || !num(v.z, -P, P)) return fail('range');
      if (!num(v.h, -10, 10) || !num(v.p, -4, 4)) return fail('range');
      if (!num(v.vx, -V, V) || !num(v.vy, -V, V) || !num(v.vz, -V, V)) return fail('range');
      if (!int(v.a, 0, 4)) return fail('range');
      return {
        ok: true,
        msg: { t: 'S', id, q: v.q, x: v.x, y: v.y, z: v.z, h: v.h, p: v.p, vx: v.vx, vy: v.vy, vz: v.vz, a: v.a as SpaceStateMsg['a'] },
      };
    }
    case 'c': {
      if (!int(v.q, 0, Number.MAX_SAFE_INTEGER) || typeof v.m !== 'string') return fail('shape');
      const m = cleanText(v.m);
      if (m.length === 0 || m.length > CHAT.maxLen) return fail('text');
      return { ok: true, msg: { t: 'c', id, q: v.q, m } };
    }
    case 'e':
      if (!int(v.q, 0, Number.MAX_SAFE_INTEGER) || !EMOTE_KINDS.includes(v.k as EmoteKind)) return fail('shape');
      return { ok: true, msg: { t: 'e', id, q: v.q, k: v.k as EmoteKind } };
    case 'l':
      return { ok: true, msg: v.x === 1 ? { t: 'l', id, x: 1 } : { t: 'l', id } };
    default:
      return fail('shape');
  }
}

const r = (v: number, d: number): number => {
  const k = 10 ** d;
  return Math.round(v * k) / k;
};

/** 송신용 상태 메시지(반올림: 위경도 6자리 ≈ 0.1m, y·속도 2자리, 각도 3자리) */
export function makeState(
  id: string,
  q: number,
  s: { lon: number; lat: number; y: number; yaw: number; pitch: number; vx: number; vy: number; vz: number; stroke: number },
): StateMsg {
  const a = Math.max(0, Math.min(4, Math.round(s.stroke))) as StateMsg['a'];
  const clampV = (x: number) => Math.max(-250, Math.min(250, r(x, 2)));
  const yaw = Math.atan2(Math.sin(s.yaw), Math.cos(s.yaw));
  return {
    t: 's',
    id,
    q,
    lo: r(Math.max(-180, Math.min(180, s.lon)), 6),
    la: r(Math.max(-LAT_LIMIT, Math.min(LAT_LIMIT, s.lat)), 6),
    y: r(Math.max(-200, Math.min(200, s.y)), 2),
    h: r(yaw, 3),
    p: r(Math.max(-4, Math.min(4, s.pitch)), 3),
    vx: clampV(s.vx),
    vy: clampV(s.vy),
    vz: clampV(s.vz),
    a,
  };
}

/** 우주 상태 메시지(위치·속도 2자리, 각도 3자리) */
export function makeSpaceState(
  id: string,
  q: number,
  s: { x: number; y: number; z: number; yaw: number; pitch: number; vx: number; vy: number; vz: number; stroke: number },
): SpaceStateMsg {
  const a = Math.max(0, Math.min(4, Math.round(s.stroke))) as SpaceStateMsg['a'];
  const P = SPACE_LIMITS.pos;
  const V = SPACE_LIMITS.vel;
  const cp = (x: number) => Math.max(-P, Math.min(P, r(x, 2)));
  const cv = (x: number) => Math.max(-V, Math.min(V, r(x, 2)));
  return {
    t: 'S',
    id,
    q,
    x: cp(s.x),
    y: cp(s.y),
    z: cp(s.z),
    h: r(Math.atan2(Math.sin(s.yaw), Math.cos(s.yaw)), 3),
    p: r(Math.max(-4, Math.min(4, s.pitch)), 3),
    vx: cv(s.vx),
    vy: cv(s.vy),
    vz: cv(s.vz),
    a,
  };
}
/** 송신 주기(ms): 이동 6Hz, 표류 3Hz, 정지 1Hz, 백그라운드 1Hz */
export function sendIntervalMs(o: { moving: boolean; drifting: boolean; hidden: boolean }): number {
  if (o.hidden) return 1000;
  if (o.moving) return 1000 / 6;
  if (o.drifting) return 1000 / 3;
  return 1000;
}
