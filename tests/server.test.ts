/**
 * 릴레이 서버 테스트(06 문서 9절).
 *  - 순수 로직(relay.ts): Origin, 셀 ID, 레이트 리밋, 메시지 판정
 *  - 통합(Miniflare): esbuild로 server/src/index.ts를 번들해 실제 workerd에서 Durable Object를 띄우고
 *    WebSocket 두세 개로 브로드캐스트, 레이트 리밋, 잘못된 메시지 드롭, 종료 leave를 확인한다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { fileURLToPath } from 'node:url';
import { RELAY, RateLimiter, checkRelayMsg, isCellId, originAllowed, serverLeave } from '@/server/src/relay';

describe('릴레이 순수 로직', () => {
  it('Origin: 목록·와일드카드만 허용, 비어 있거나 Origin 없음은 거절', () => {
    const allowed = 'http://localhost:3000, https://*.vercel.app';
    expect(originAllowed(allowed, 'http://localhost:3000')).toBe(true);
    expect(originAllowed(allowed, 'https://yuyeong-abc123.vercel.app')).toBe(true);
    expect(originAllowed(allowed, 'https://evil.com')).toBe(false);
    expect(originAllowed(allowed, 'https://a.b.vercel.app.evil.com')).toBe(false);
    expect(originAllowed(allowed, null)).toBe(false);
    expect(originAllowed('', 'http://localhost:3000')).toBe(false);
  });
  it('셀 ID', () => {
    expect(isCellId('c_30_12')).toBe(true);
    expect(isCellId('c_36_0')).toBe(false);
    expect(isCellId('c_0_18')).toBe(false);
    expect(isCellId('yuyeong-test')).toBe(true);
    expect(isCellId('../x')).toBe(false);
  });
  it('레이트 리밋: 1초에 10개까지', () => {
    const r = new RateLimiter();
    let ok = 0;
    for (let i = 0; i < 15; i++) if (r.allow(1000 + i)) ok++;
    expect(ok).toBe(RELAY.maxPerSec);
    expect(r.allow(2100)).toBe(true);
  });
  it('메시지 판정: 크기·모양·사칭·읽기 전용', () => {
    const id = 'abcdefgh-1234';
    expect(checkRelayMsg(JSON.stringify({ t: 's', id }), id, true)).toBeNull();
    expect(checkRelayMsg('x'.repeat(RELAY.maxBytes + 1), id, true)).toBe('size');
    expect(checkRelayMsg('{bad', id, true)).toBe('json');
    expect(checkRelayMsg(JSON.stringify({ t: 'zz', id }), id, true)).toBe('shape');
    expect(checkRelayMsg(JSON.stringify({ t: 's', id: 'someone-else' }), id, true)).toBe('spoof');
    expect(checkRelayMsg(JSON.stringify({ t: 'l', id, x: 1 }), id, true)).toBe('shape');
    expect(checkRelayMsg(JSON.stringify({ t: 's', id }), id, false)).toBe('readonly');
    expect(JSON.parse(serverLeave(id))).toEqual({ t: 'l', id, x: 1 });
  });
});

// ── Miniflare 통합 ──

type MfSocket = {
  accept(): void;
  send(d: string): void;
  close(code?: number): void;
  addEventListener(t: 'message', cb: (e: { data: unknown }) => void): void;
};

let mf: Miniflare;
const ORIGIN = 'http://localhost:3000';

beforeAll(async () => {
  const out = await build({
    entryPoints: [fileURLToPath(new URL('../server/src/index.ts', import.meta.url))],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    external: ['cloudflare:workers'],
    write: false,
  });
  // miniflare 5는 새 config 스키마를 쓰므로, 문서화가 잘 된 v4 형식을 변환해 넘긴다.
  mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: out.outputFiles[0].text,
      compatibilityDate: '2026-12-01',
      durableObjects: { CELLS: 'OceanCell' },
      bindings: { ALLOWED_ORIGINS: `${ORIGIN},https://*.vercel.app` },
    }),
  );
  await mf.ready;
}, 60000);

afterAll(async () => {
  await mf?.dispose();
});

async function connect(cell: string, id: string, pub = true, origin = ORIGIN): Promise<{ ws: MfSocket | null; status: number; got: string[] }> {
  const res = await mf.dispatchFetch(`http://relay.local/cell/${cell}?pub=${pub ? 1 : 0}&id=${id}`, {
    headers: { Upgrade: 'websocket', Origin: origin },
  });
  const ws = (res as unknown as { webSocket: MfSocket | null }).webSocket;
  const got: string[] = [];
  if (ws) {
    ws.accept();
    ws.addEventListener('message', (e) => {
      if (typeof e.data === 'string') got.push(e.data);
    });
  }
  return { ws, status: res.status, got };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('릴레이 서버(Miniflare)', () => {
  it('같은 셀의 다른 소켓에 브로드캐스트(자기 자신·다른 셀 제외)', async () => {
    const a = await connect('c_30_12', 'aaaaaaaa-0001');
    const b = await connect('c_30_12', 'bbbbbbbb-0001');
    const c = await connect('c_31_12', 'cccccccc-0001');
    expect(a.status).toBe(101);
    const msg = JSON.stringify({ t: 'c', id: 'aaaaaaaa-0001', q: 1, m: '안녕하세요' });
    a.ws?.send(msg);
    await wait(300);
    expect(b.got).toContain(msg);
    expect(a.got).not.toContain(msg);
    expect(c.got).toHaveLength(0);
    a.ws?.close(1000);
    b.ws?.close(1000);
    c.ws?.close(1000);
  });

  it('잘못된 메시지·사칭·읽기 전용 소켓 송신은 드롭', async () => {
    const a = await connect('c_10_10', 'aaaaaaaa-0002');
    const r = await connect('c_10_10', 'rrrrrrrr-0002', false);
    const b = await connect('c_10_10', 'bbbbbbbb-0002');
    a.ws?.send('{not json');
    a.ws?.send(JSON.stringify({ t: 's', id: 'someone-else' }));
    a.ws?.send(JSON.stringify({ t: 'c', id: 'aaaaaaaa-0002', q: 1, m: 'x'.repeat(600) }));
    r.ws?.send(JSON.stringify({ t: 'c', id: 'rrrrrrrr-0002', q: 1, m: 'readonly' }));
    await wait(300);
    expect(b.got).toHaveLength(0);
    a.ws?.close(1000);
    r.ws?.close(1000);
    b.ws?.close(1000);
  });

  it('레이트 리밋: 한 소켓이 1초에 15개 보내면 10개만 전달', async () => {
    const a = await connect('c_11_11', 'aaaaaaaa-0003');
    const b = await connect('c_11_11', 'bbbbbbbb-0003');
    for (let i = 0; i < 15; i++) a.ws?.send(JSON.stringify({ t: 's', id: 'aaaaaaaa-0003', q: i }));
    await wait(400);
    expect(b.got.length).toBe(RELAY.maxPerSec);
    a.ws?.close(1000);
    b.ws?.close(1000);
  });

  it('소켓이 닫히면 같은 방에 서버 leave(x:1)', async () => {
    const a = await connect('c_12_12', 'aaaaaaaa-0004');
    const b = await connect('c_12_12', 'bbbbbbbb-0004');
    a.ws?.close(1000);
    await wait(400);
    expect(b.got.map((s) => JSON.parse(s))).toContainEqual({ t: 'l', id: 'aaaaaaaa-0004', x: 1 });
    b.ws?.close(1000);
  });

  it('허용되지 않은 Origin·잘못된 셀·id는 거절', async () => {
    expect((await connect('c_1_1', 'aaaaaaaa-0005', true, 'https://evil.example')).status).toBe(403);
    expect((await connect('c_99_1', 'aaaaaaaa-0005')).status).toBe(400);
    expect((await connect('c_1_1', 'bad id!')).status).toBe(400);
  });
});
