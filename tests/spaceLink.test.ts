import { describe, expect, it } from 'vitest';
import { SPACE_ROOM, TEST_ROOM, cellOf, realmRooms, subscribeSet } from '@/src/net/cells';
import { chatLogName, chatWhere } from '@/src/net/chatProximity';

describe('바다 ↔ 우주 연결 방', () => {
  const busan = { lon: 129.35, lat: 34.96 };
  it('바다: 내 위치 2×2 셀 구독, 현재 셀만 발행', () => {
    const r = realmRooms('ocean', busan.lon, busan.lat);
    expect(r.rooms).toEqual(subscribeSet(busan.lon, busan.lat));
    expect(r.publish).toBe(cellOf(busan.lon, busan.lat));
    expect(r.also).toEqual([]);
  });
  it('우주: 우주 방 + 출발지 셀을 계속 구독하고, 우주 방과 출발 셀 둘 다 발행', () => {
    const r = realmRooms('space', busan.lon, busan.lat);
    expect(r.rooms[0]).toBe(SPACE_ROOM);
    for (const c of subscribeSet(busan.lon, busan.lat)) expect(r.rooms).toContain(c);
    expect(r.publish).toBe(SPACE_ROOM);
    expect(r.also).toEqual([cellOf(busan.lon, busan.lat)]);
    // 바다에 남은 친구가 듣는 방(그 친구의 구독 셀)에 내 발행 셀이 들어 있다
    const friend = realmRooms('ocean', busan.lon + 0.2, busan.lat - 0.1);
    expect(friend.rooms).toContain(r.also[0]);
  });
  it('테스트 방은 바다/우주 상관없이 하나', () => {
    expect(realmRooms('space', 0, 0, true)).toEqual({ rooms: [TEST_ROOM], publish: TEST_ROOM, also: [] });
  });
});

describe('바다 ↔ 우주 채팅', () => {
  it('나와 다른 곳에 있는 친구만 위치 표시(거리 무시), 같은 곳이면 거리로 판정', () => {
    expect(chatWhere('ocean', true, false)).toBe('space');
    expect(chatWhere('space', false, true)).toBe('ocean');
    expect(chatWhere('ocean', false, true)).toBeNull();
    expect(chatWhere('space', true, false)).toBeNull();
    // 위치를 아직 모르는 사람은 보류 규칙(peerStore)을 따른다
    expect(chatWhere('ocean', false, false)).toBeNull();
  });
  it('로그 이름 표기', () => {
    expect(chatLogName('해파리', 12.4)).toBe('해파리 (12m)');
    expect(chatLogName('해파리', undefined, 'space')).toBe('해파리 (🚀 우주)');
    expect(chatLogName('해파리', undefined, 'ocean')).toBe('해파리 (🌊 바다)');
    expect(chatLogName('해파리', undefined)).toBe('해파리');
  });
});

describe('우주 친구 표지 위치', () => {
  it('바로 위면 북쪽 35u, 멀면 그 방향 그대로', async () => {
    const { markerSpot, MARKER } = await import('@/src/game/peers/SpaceFriendMarkers');
    const o = { x: 0, z: 0 };
    expect(markerSpot(10, 10, 10, 10, o)).toBe(0);
    expect(o).toEqual({ x: 10, z: 10 - MARKER.minDist });
    markerSpot(0, 0, 3, 4, o);
    expect(Math.hypot(o.x, o.z)).toBeCloseTo(MARKER.minDist);
    expect(o.x / o.z).toBeCloseTo(3 / 4);
    expect(markerSpot(0, 0, 300, 400, o)).toBeCloseTo(500);
    expect(o).toEqual({ x: 300, z: 400 });
  });
});
