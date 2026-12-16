import { describe, expect, it } from 'vitest';
import { CHAT } from '@/src/lib/constants';
import { BubbleStacks, acceptChat, bubbleFontPx, bubbleScale, chatDistance, chatLogName } from '@/src/net/chatProximity';
import {
  RANDOM_SPAWN,
  buildSpawnCandidates,
  isGoodSpawn,
  lowresPixelGeo,
  pickRandomSpawn,
} from '@/src/world/randomSpawn';

const me = { x: 0, y: 0, z: 0 };

describe('근거리 채팅 반경 필터', () => {
  it('반경은 60m', () => {
    expect(CHAT.radius).toBe(60);
  });
  it('반경 안이면 거리, 밖이면 null', () => {
    expect(acceptChat(me, { x: 12, y: 0, z: 0 })).toBeCloseTo(12);
    expect(acceptChat(me, { x: 0, y: -30, z: 40 })).toBeCloseTo(50);
    expect(acceptChat(me, { x: 60, y: 0, z: 0 })).toBeCloseTo(60);
    expect(acceptChat(me, { x: 60.01, y: 0, z: 0 })).toBeNull();
    expect(acceptChat(me, { x: 0, y: 0, z: -500 })).toBeNull();
  });
  it('위치를 모르는 피어·NaN 위치는 보이지 않는다', () => {
    expect(acceptChat(me, null)).toBeNull();
    expect(acceptChat(me, { x: Number.NaN, y: 0, z: 0 })).toBeNull();
  });
  it('3D 거리', () => {
    expect(chatDistance({ x: 1, y: 2, z: 2 }, me)).toBeCloseTo(3);
  });
  it('로그 이름: "해파리 (12m)", 내 메시지는 이름만', () => {
    expect(chatLogName('해파리', 12.4)).toBe('해파리 (12m)');
    expect(chatLogName('해파리', 0.2)).toBe('해파리 (0m)');
    expect(chatLogName('나', undefined)).toBe('나');
  });
});

describe('말풍선 스택', () => {
  it('사람당 최대 2개, 오래된 것부터 밀려난다', () => {
    const b = new BubbleStacks();
    b.add('a', '1', 0);
    b.add('a', '2', 100);
    b.add('a', '3', 200);
    expect(b.list('a', 300).map((x) => x.text)).toEqual(['2', '3']);
    b.add('b', 'x', 0);
    expect(b.list('b', 10).length).toBe(1);
  });
  it('6초 동안 완전히 보이고 1초 페이드 후 만료', () => {
    const b = new BubbleStacks();
    b.add('a', 'hi', 1000);
    expect(b.list('a', 1000 + 5999)[0].alpha).toBe(1);
    expect(b.list('a', 1000 + 6400)[0].alpha).toBeCloseTo(0.5);
    expect(b.list('a', 1000 + 6800)).toEqual([]);
  });
  it('prune: 만료 제거 + 다음 만료 시각', () => {
    const b = new BubbleStacks();
    b.add('a', '1', 0);
    b.add('b', '2', 3000);
    expect(b.prune(100)).toBe(6800);
    expect(b.prune(6800)).toBe(9800);
    expect(b.list('a', 6800)).toEqual([]);
    expect(b.prune(9800)).toBeNull();
  });
});

describe('랜덤 출발지', () => {
  // 8×4 가짜 래스터: R = 128 + SDF*2
  const w = 8;
  const h = 4;
  const px = new Uint8Array(w * h * 4);
  const setCoast = (x: number, y: number, d: number) => {
    px[(y * w + x) * 4] = Math.max(0, Math.min(255, 128 + d * 2));
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) setCoast(x, y, -10); // 전부 육지
  setCoast(2, 1, 5); // 좋음
  setCoast(3, 1, 2); // 해안에 너무 가까움
  setCoast(4, 1, 60); // 너무 멂
  setCoast(5, 2, 20); // 좋음
  setCoast(1, 0, 10); // 위도 67.5° → 제외
  setCoast(1, 3, 10); // 위도 -67.5° → 제외

  it('조건: SDF 3~40px, |위도| < 60', () => {
    expect(isGoodSpawn(3, 0)).toBe(true);
    expect(isGoodSpawn(40, 59.9)).toBe(true);
    expect(isGoodSpawn(2.9, 0)).toBe(false);
    expect(isGoodSpawn(41, 0)).toBe(false);
    expect(isGoodSpawn(10, -60)).toBe(false);
    expect(isGoodSpawn(-5, 0)).toBe(false);
    expect(isGoodSpawn(Number.NaN, 0)).toBe(false);
  });
  it('후보 픽셀 수집', () => {
    const c = buildSpawnCandidates(px, w, h);
    expect(Array.from(c)).toEqual([1 * w + 2, 2 * w + 5]);
  });
  it('픽셀 중심 위경도', () => {
    expect(lowresPixelGeo(0, 0, w, h)).toEqual({ lon: -157.5, lat: 67.5 });
  });
  it('해변 섞기 50% · 후보 픽셀 안에서 흩어짐', () => {
    const c = buildSpawnCandidates(px, w, h);
    const beaches = [{ id: 'busan', lat: 35, lon: 129 }];
    let seed = 7;
    const rng = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    let beach = 0;
    const N = 4000;
    for (let i = 0; i < N; i++) {
      const p = pickRandomSpawn(c, beaches, rng, w, h);
      expect(p).not.toBeNull();
      if (!p) continue;
      if (p.beachId) beach++;
      else {
        // 후보 픽셀 (2,1) 또는 (5,2) 안
        const xPix = ((p.geo.lon + 180) / 360) * w;
        const yPix = ((90 - p.geo.lat) / 180) * h;
        const cell = Math.floor(yPix) * w + Math.floor(xPix);
        expect([1 * w + 2, 2 * w + 5]).toContain(cell);
      }
    }
    expect(beach / N).toBeGreaterThan(RANDOM_SPAWN.beachMix - 0.05);
    expect(beach / N).toBeLessThan(RANDOM_SPAWN.beachMix + 0.05);
  });
  it('후보가 없으면 해변, 둘 다 없으면 null', () => {
    const empty = new Uint32Array(0);
    expect(pickRandomSpawn(empty, [{ id: 'b', lat: 1, lon: 2 }], () => 0.9, w, h)?.beachId).toBe('b');
    expect(pickRandomSpawn(empty, [], () => 0.5, w, h)).toBeNull();
  });
});

describe('말풍선 화면 크기', () => {
  it('기준 거리 7u에서 14px, 가까워도 15px, 멀어도 11px을 벗어나지 않는다', () => {
    expect(bubbleFontPx(7)).toBeCloseTo(14);
    expect(bubbleFontPx(0.5)).toBe(15);
    expect(bubbleFontPx(80)).toBe(11);
    for (let d = 0.1; d < 100; d += 0.7) {
      expect(bubbleFontPx(d)).toBeGreaterThanOrEqual(11);
      expect(bubbleFontPx(d)).toBeLessThanOrEqual(15);
    }
    expect(bubbleScale(7)).toBeCloseTo(1);
  });
});
