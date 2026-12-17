import { describe, expect, it } from 'vitest';
import { CELLS_X, RoomSet, TEST_ROOM, cellOf, isCellId, normLon, subscribeSet } from '@/src/net/cells';
import { MAX_MSG_BYTES, DEFAULT_PEER_COLOR, makeState, parseMsg, sendIntervalMs } from '@/src/net/protocol';
import { INTERP, SnapshotBuffer, createSample, lerpLon, lonDelta } from '@/src/net/interpolation';
import { PEER, PeerStore, type PeerEvent } from '@/src/net/peerStore';
import { resolveNetConfig } from '@/src/net/config';
import { WS_FATAL_FAILS, backoffMs } from '@/src/net/WsTransport';
import { pickVisible } from '@/src/net/pickVisible';
import { CAP_COLORS } from '@/src/lib/constants';
import { DEG } from '@/src/world/geo';

const A = 'aaaaaaaa-1111';
const B = 'bbbbbbbb-2222';

const st = (id: string, q: number, lo = 129.16, la = 35.15, extra: Record<string, number> = {}) => ({
  t: 's' as const, id, q, lo, la, y: -1, h: 0, p: 0, vx: 0, vy: 0, vz: 0, a: 1 as const, ...extra,
});

describe('셀·구독', () => {
  it('10° 셀 이름과 경도 wrap', () => {
    expect(cellOf(129.16, 35.15)).toBe('c_30_12'); // 해운대
    expect(cellOf(-180, 0)).toBe('c_0_9');
    expect(cellOf(180, 0)).toBe('c_0_9');
    expect(cellOf(539.5, 0)).toBe(cellOf(179.5, 0));
    expect(normLon(190)).toBe(-170);
    expect(isCellId('c_35_17')).toBe(true);
    expect(isCellId('c_36_0')).toBe(false);
    expect(isCellId(TEST_ROOM)).toBe(true);
  });
  it('2×2: 사분면 쪽 이웃, 첫 원소가 발행 셀', () => {
    // 해운대(129.16, 35.15): 셀 [120,130)×[30,40) 안 x 0.92·y 0.52 → 동·북쪽
    expect(subscribeSet(129.16, 35.15)).toEqual(['c_30_12', 'c_31_12', 'c_30_13', 'c_31_13']);
    // 서·남쪽 사분면
    expect(subscribeSet(121, 31)).toEqual(['c_30_12', 'c_29_12', 'c_30_11', 'c_29_11']);
  });
  it('날짜변경선을 넘어 wrap', () => {
    const s = subscribeSet(179.5, 0.5);
    expect(s[0]).toBe(`c_${CELLS_X - 1}_9`);
    expect(s).toContain('c_0_9');
    const w = subscribeSet(-179.5, 0.5);
    expect(w).toContain(`c_${CELLS_X - 1}_9`);
  });
  it('극 근처는 중복 제거로 2개', () => {
    const s = subscribeSet(10, 89);
    expect(new Set(s).size).toBe(s.length);
    expect(s.length).toBe(2);
  });
  it('빠진 셀은 3초 유예 후 나간다', () => {
    const r = new RoomSet(3000);
    expect(r.update(['a', 'b'], 0)).toEqual(['a', 'b']);
    expect(r.update(['a', 'c'], 100).sort()).toEqual(['a', 'b', 'c']);
    expect(r.update(['a', 'c'], 3000).sort()).toEqual(['a', 'b', 'c']);
    expect(r.update(['a', 'c'], 3100).sort()).toEqual(['a', 'c']);
    // 유예 중에 다시 원하면 그대로 유지
    r.update(['a'], 4000);
    expect(r.update(['a', 'c'], 5000).sort()).toEqual(['a', 'c']);
    expect(r.update(['a', 'c'], 9000).sort()).toEqual(['a', 'c']);
  });
});

describe('메시지 검증', () => {
  it('정상 메시지 통과·정제', () => {
    const h = parseMsg(JSON.stringify({ t: 'h', id: A, n: '  고래​  ', c: '#zzzzzz', ap: 'x', v: 1 }));
    expect(h).toEqual({ ok: true, msg: { t: 'h', id: A, n: '고래', c: DEFAULT_PEER_COLOR, ap: -1, v: 1, cl: 0, rb: 0, rb2: 0, rb3: 0, rp: 0 } });
    const c = parseMsg({ t: 'c', id: A, q: 3, m: '안녕\u0007' });
    expect(c.ok && c.msg.t === 'c' && c.msg.m).toBe('안녕');
    expect(parseMsg({ t: 'h', id: A, n: '고래', c: CAP_COLORS[0].toLowerCase(), ap: 1, v: 1 })).toMatchObject({ ok: true, msg: { c: CAP_COLORS[0] } });
    expect(parseMsg({ t: 'r', id: A, to: B }).ok).toBe(true);
    expect(parseMsg({ t: 'l', id: A, x: 1 })).toEqual({ ok: true, msg: { t: 'l', id: A, x: 1 } });
    expect(parseMsg({ t: 'l', id: A, x: 2 })).toEqual({ ok: true, msg: { t: 'l', id: A } });
    expect(parseMsg(st(A, 1)).ok).toBe(true);
  });
  it('잘못된 메시지는 이유와 함께 드롭', () => {
    expect(parseMsg('{oops')).toEqual({ ok: false, reason: 'json' });
    expect(parseMsg('x'.repeat(MAX_MSG_BYTES + 1))).toEqual({ ok: false, reason: 'size' });
    expect(parseMsg([1])).toEqual({ ok: false, reason: 'shape' });
    expect(parseMsg({ t: 'z', id: A })).toEqual({ ok: false, reason: 'shape' });
    expect(parseMsg({ t: 's', id: 'short' })).toEqual({ ok: false, reason: 'id' });
    expect(parseMsg({ t: 'r', id: A, to: '../x' })).toEqual({ ok: false, reason: 'id' });
    expect(parseMsg(st(A, 1, 200))).toEqual({ ok: false, reason: 'range' });
    expect(parseMsg(st(A, 1, 0, 0, { vx: Number.NaN }))).toEqual({ ok: false, reason: 'range' });
    expect(parseMsg(st(A, 1, 0, 0, { a: 9 }))).toEqual({ ok: false, reason: 'range' });
    expect(parseMsg({ ...st(A, 1), q: -1 })).toEqual({ ok: false, reason: 'shape' });
    expect(parseMsg({ t: 'c', id: A, q: 1, m: '   ' })).toEqual({ ok: false, reason: 'text' });
    expect(parseMsg({ t: 'c', id: A, q: 1, m: 'x'.repeat(81) })).toEqual({ ok: false, reason: 'text' });
    expect(parseMsg({ t: 'h', id: A, n: 'a', c: '', ap: 0, v: 1 })).toEqual({ ok: false, reason: 'text' });
    expect(parseMsg({ t: 'e', id: A, q: 1, k: 'dance' })).toEqual({ ok: false, reason: 'shape' });
  });
  it('makeState는 반올림·클램프하고 다시 검증을 통과한다', () => {
    const s = makeState(A, 7, { lon: 129.123456789, lat: 35.1, y: -3.456, yaw: 7, pitch: 0.1, vx: 999, vy: 0, vz: -999, stroke: 3.4 });
    expect(s.lo).toBe(129.123457);
    expect(s.vx).toBe(250);
    expect(s.vz).toBe(-250);
    expect(s.a).toBe(3);
    expect(Math.abs(s.h)).toBeLessThanOrEqual(Math.PI);
    expect(JSON.stringify(s).length).toBeLessThan(MAX_MSG_BYTES);
    expect(parseMsg(JSON.stringify(s)).ok).toBe(true);
  });
  it('송신 주기 6Hz / 3Hz / 1Hz', () => {
    expect(sendIntervalMs({ moving: true, drifting: false, hidden: false })).toBeCloseTo(1000 / 6);
    expect(sendIntervalMs({ moving: false, drifting: true, hidden: false })).toBeCloseTo(1000 / 3);
    expect(sendIntervalMs({ moving: false, drifting: false, hidden: false })).toBe(1000);
    expect(sendIntervalMs({ moving: true, drifting: false, hidden: true })).toBe(1000);
  });
});

describe('보간·외삽', () => {
  const snap = (t: number, lon: number, lat: number, extra: Partial<{ vx: number; vz: number; yaw: number }> = {}) => ({
    t, lon, lat, y: 0, yaw: extra.yaw ?? 0, pitch: 0, vx: extra.vx ?? 0, vy: 0, vz: extra.vz ?? 0, stroke: 1,
  });
  it('두 스냅샷 사이 선형 보간', () => {
    const b = new SnapshotBuffer();
    b.push(snap(0, 129, 35));
    b.push(snap(200, 129.001, 35.001));
    const o = createSample();
    b.sample(100, o);
    expect(o.lon).toBeCloseTo(129.0005, 9);
    expect(o.lat).toBeCloseTo(35.0005, 9);
    expect(o.extrapolated).toBe(false);
  });
  it('yaw는 최단 각도로 보간', () => {
    const b = new SnapshotBuffer();
    b.push(snap(0, 0, 0, { yaw: Math.PI - 0.1 }));
    b.push(snap(100, 0, 0, { yaw: -Math.PI + 0.1 }));
    const o = createSample();
    b.sample(50, o);
    expect(Math.abs(Math.cos(o.yaw) + 1)).toBeLessThan(1e-6); // ±π 근처
  });
  it('경도 wrap: 179.9995 → −179.9995 사이를 날짜변경선 쪽으로', () => {
    expect(lonDelta(179.9995, -179.9995)).toBeCloseTo(0.001, 9);
    expect(Math.abs(lerpLon(179.9995, -179.9995, 0.5))).toBeCloseTo(180, 6);
    const b = new SnapshotBuffer();
    b.push(snap(0, 179.9995, 0));
    b.push(snap(200, -179.9995, 0));
    const o = createSample();
    b.sample(100, o);
    expect(Math.abs(o.lon)).toBeGreaterThan(179.999);
    expect(o.jumped).toBe(false);
  });
  it('외삽은 마지막 속도로 최대 400ms 후 정지', () => {
    const b = new SnapshotBuffer();
    b.push(snap(0, 0, 0, { vz: -10 })); // 북쪽 10u/s
    const o = createSample();
    b.sample(200, o);
    expect(o.extrapolated).toBe(true);
    expect(o.lat * DEG).toBeCloseTo(2, 6);
    b.sample(5000, o);
    expect(o.lat * DEG).toBeCloseTo((10 * INTERP.maxExtrapMs) / 1000, 6);
    expect(o.vz).toBe(0);
  });
  it('순간이동은 보간하지 않는다', () => {
    const b = new SnapshotBuffer();
    b.push(snap(0, 129, 35));
    b.push(snap(200, 140, 40));
    const o = createSample();
    b.sample(100, o);
    expect(o.lon).toBe(129);
    b.sample(200, o);
    expect(o.lon).toBe(140);
  });
});

describe('피어 상태', () => {
  const now0 = 10_000;
  const ev = (out: PeerEvent[]) => out.map((e) => e.kind);

  it('내 sessionId 메시지는 버린다(같은 브라우저 두 탭은 서로 다른 sessionId)', () => {
    const s = new PeerStore(A);
    expect(ev(s.handle(st(A, 1), 'room', now0))).toEqual(['drop']);
    expect(s.peers.size).toBe(0);
    const other = new PeerStore(B);
    expect(ev(other.handle(st(A, 1), 'room', now0))).toContain('join');
  });
  it('hello 없이 온 state도 기본 외형으로 바로 렌더되고 hello를 요청한다', () => {
    const s = new PeerStore(A);
    const out = s.handle(st(B, 1), 'room', now0);
    expect(ev(out)).toEqual(['join', 'sendHello', 'helloRequest']);
    const p = s.peers.get(B);
    expect(p?.name).toBe('…');
    expect(p?.snaps.size).toBe(1);
    // 2초 안에는 다시 요청하지 않는다
    expect(ev(s.handle(st(B, 2), 'room', now0 + 500))).toEqual([]);
    expect(ev(s.handle(st(B, 3), 'room', now0 + 2600))).toEqual(['helloRequest']);
    expect(ev(s.handle({ t: 'h', id: B, n: '고래', c: CAP_COLORS[0], ap: 42, v: 1 }, 'room', now0 + 2700))).toEqual(['hello']);
    expect(s.peers.get(B)).toMatchObject({ name: '고래', ap: 42, hasHello: true });
    expect(ev(s.handle(st(B, 4), 'room', now0 + 5000))).toEqual([]);
  });
  it('hello 요청은 나에게 온 것만 응답', () => {
    const s = new PeerStore(A);
    expect(ev(s.handle({ t: 'r', id: B, to: A }, 'room', now0))).toEqual(['sendHello']);
    expect(ev(s.handle({ t: 'r', id: B, to: 'cccccccc-3333' }, 'room', now0))).toEqual([]);
  });
  it('seq 중복·역순 드롭, 채팅 1초 제한', () => {
    const s = new PeerStore(A);
    s.handle(st(B, 5), 'room', now0);
    expect(ev(s.handle(st(B, 5), 'room', now0 + 10))).toEqual(['drop']);
    expect(ev(s.handle({ t: 'c', id: B, q: 6, m: '안녕' }, 'room', now0 + 20))).toEqual(['chat']);
    expect(ev(s.handle({ t: 'c', id: B, q: 7, m: '도배' }, 'room', now0 + 500))).toEqual(['drop']);
    expect(ev(s.handle({ t: 'c', id: B, q: 8, m: '다시' }, 'room', now0 + 1100))).toEqual(['chat']);
  });
  it('위치 모르는 피어의 채팅은 2초 보류 후 재판정', () => {
    const s = new PeerStore(A);
    expect(ev(s.handle({ t: 'c', id: B, q: 1, m: '먼저 온 채팅' }, 'room', now0))).toEqual(['join', 'sendHello']);
    expect(s.heldCount).toBe(1);
    expect(s.releaseHeld(now0 + 500)).toEqual([]);
    s.handle(st(B, 2), 'room', now0 + 800);
    const r = s.releaseHeld(now0 + 900);
    expect(r.map((x) => x.text)).toEqual(['먼저 온 채팅']);
    expect(s.heldCount).toBe(0);
    // 2초가 지나도 위치가 없으면 버림
    const s2 = new PeerStore(A);
    s2.handle({ t: 'c', id: B, q: 1, m: '버려질 채팅' }, 'room', now0);
    expect(s2.releaseHeld(now0 + PEER.chatHoldMs + 1)).toEqual([]);
    expect(s2.heldCount).toBe(0);
  });
  it('서버 leave(x:1)는 그 경로만 끊고, 본인 leave는 즉시 제거', () => {
    const s = new PeerStore(A);
    s.handle(st(B, 1), 'c_30_12', now0);
    s.handle(st(B, 2), 'c_31_12', now0 + 100);
    expect(ev(s.handle({ t: 'l', id: B, x: 1 }, 'c_30_12', now0 + 200))).toEqual([]);
    expect(s.peers.has(B)).toBe(true);
    expect(ev(s.handle({ t: 'l', id: B, x: 1 }, 'c_31_12', now0 + 300))).toEqual(['leave']);
    s.handle(st(B, 3), 'c_31_12', now0 + 400);
    expect(ev(s.handle({ t: 'l', id: B }, 'c_31_12', now0 + 500))).toEqual(['leave']);
  });
  it('6초 무응답이면 제거', () => {
    const s = new PeerStore(A);
    s.handle(st(B, 1), 'room', now0);
    expect(s.prune(now0 + PEER.timeoutMs)).toEqual([]);
    expect(s.prune(now0 + PEER.timeoutMs + 1)).toEqual([B]);
  });
  it('상태 15Hz 초과는 드롭', () => {
    const s = new PeerStore(A);
    let drops = 0;
    for (let i = 0; i < 20; i++) if (ev(s.handle(st(B, i + 1), 'room', now0 + i * 10)).includes('drop')) drops++;
    expect(drops).toBe(20 - PEER.stateMaxHz);
  });
});

describe('설정·재연결·가시 선택', () => {
  it('기본 ws, WS_URL 없으면 p2p', () => {
    expect(resolveNetConfig({}).mode).toBe('p2p');
    expect(resolveNetConfig({ wsUrl: 'wss://yuyeong-relay.x.workers.dev/' })).toMatchObject({ mode: 'ws', wsUrl: 'wss://yuyeong-relay.x.workers.dev' });
    expect(resolveNetConfig({ mode: 'p2p', wsUrl: 'wss://a.b' }).mode).toBe('p2p');
    expect(resolveNetConfig({ mode: 'off' }).mode).toBe('off');
    expect(resolveNetConfig({ wsUrl: 'https://a.b' }).mode).toBe('p2p');
    expect(resolveNetConfig({ turnUrls: 'turn:a:3478, http://x', turnUser: 'u' }).turn).toEqual({ urls: ['turn:a:3478'], username: 'u', credential: undefined });
  });
  it('백오프 1·2·4·8… 최대 30초, 3회 연속 실패 시 폴백', () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(backoffMs)).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000]);
    expect(WS_FATAL_FAILS).toBe(3);
  });
  it('가까운 24명, 400u 밖 제외', () => {
    const c = Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, dist: 390 - i * 5 }));
    const v = pickVisible(c);
    expect(v.length).toBe(24);
    expect(v[0]).toBe('p39');
    expect(pickVisible([{ id: 'far', dist: 401 }])).toEqual([]);
  });
});
