import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WsTransport } from '@/src/net/WsTransport';

/** 방 이름으로 성공/거절을 정하는 가짜 WebSocket */
let refuse: (room: string) => boolean = () => false;
const sockets: FakeWs[] = [];
class FakeWs {
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onclose: ((ev: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  readonly room: string;
  constructor(readonly url: string) {
    this.room = decodeURIComponent(url.split('/cell/')[1].split('?')[0]);
    sockets.push(this);
    queueMicrotask(() => {
      if (refuse(this.room)) {
        this.readyState = 3;
        this.onerror?.();
        this.onclose?.({ code: 1006, reason: '' });
      } else {
        this.readyState = 1;
        this.onopen?.();
      }
    });
  }
  send(d: string) {
    this.sent.push(d);
  }
  close() {
    this.readyState = 3;
  }
}

const hello = { t: 'h', id: 'me', v: 1, n: 'a', c: '#fff' } as never;

beforeEach(() => {
  vi.useFakeTimers();
  sockets.length = 0;
  vi.stubGlobal('WebSocket', FakeWs);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  refuse = () => false;
});

describe('ws 방 하나만 거절될 때', () => {
  it('바다 셀이 열려 있으면 우주 방만 포기하고 P2P로 바꾸지 않는다', async () => {
    refuse = (r) => r === 'space';
    const onFatal = vi.fn();
    const onRejected = vi.fn();
    const t = new WsTransport('wss://x', 'me', onFatal, () => {}, onRejected);
    t.setRooms(['c_33_13'], 'c_33_13');
    await vi.advanceTimersByTimeAsync(0);
    t.setRooms(['space', 'c_33_13'], 'space', ['c_33_13']);
    await vi.advanceTimersByTimeAsync(20000);
    expect(onFatal).not.toHaveBeenCalled();
    expect(onRejected).toHaveBeenCalledWith('space');
    expect(t.status()).toBe('connected');
    expect(t.rooms().map((r) => r.room)).toEqual(['c_33_13']);
    // 우주에서 보낸 메시지는 바다 셀로 계속 나간다
    t.send(hello);
    const ocean = sockets.find((s) => s.room === 'c_33_13' && s.readyState === 1)!;
    expect(ocean.sent.length).toBeGreaterThan(0);
    // 거절된 방은 다시 열지 않는다
    const n = sockets.length;
    t.setRooms(['space', 'c_33_13'], 'space', ['c_33_13']);
    await vi.advanceTimersByTimeAsync(5000);
    expect(sockets.length).toBe(n);
  });

  it('모든 방이 실패하면(서버 다운) 그대로 P2P 전환', async () => {
    refuse = () => true;
    const onFatal = vi.fn();
    const onRejected = vi.fn();
    const t = new WsTransport('wss://x', 'me', onFatal, () => {}, onRejected);
    t.setRooms(['c_33_13', 'c_32_13'], 'c_33_13');
    await vi.advanceTimersByTimeAsync(20000);
    expect(onFatal).toHaveBeenCalledTimes(1);
    expect(onRejected).not.toHaveBeenCalled();
  });
});
