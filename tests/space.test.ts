import { describe, expect, it } from 'vitest';
import { SpaceController, type SpaceControls } from '@/src/space/SpaceController';
import { MOON_GEO, SPACE, altitudeOf, dirToGeo, geoToDir, moonCenter, positionAbove, sunDirectionAt } from '@/src/space/spaceMath';
import { solarPosition } from '@/src/world/sun';

const v = () => ({ x: 0, y: 0, z: 0 });
const idle: SpaceControls = { forward: 0, strafe: 0, up: 0, fast: false, camYaw: 0, camPitch: 0 };

describe('우주 좌표 변환', () => {
  it('경위도 ↔ 방향 벡터가 왕복한다', () => {
    for (const [lat, lon] of [
      [34.96, 129.35],
      [-33.9, 18.4],
      [0, 0],
      [77, -179],
      [-60, 179.5],
    ]) {
      const d = geoToDir({ lat, lon }, v());
      expect(Math.hypot(d.x, d.y, d.z)).toBeCloseTo(1, 9);
      const g = dirToGeo(d.x, d.y, d.z, { lat: 0, lon: 0 });
      expect(g.lat).toBeCloseTo(lat, 6);
      expect(g.lon).toBeCloseTo(lon, 6);
    }
  });

  it('고도와 발사 위치', () => {
    const p = positionAbove({ lat: 10, lon: 20 }, SPACE.launchAlt, v());
    expect(altitudeOf(p)).toBeCloseTo(SPACE.launchAlt, 6);
    const g = dirToGeo(p.x, p.y, p.z, { lat: 0, lon: 0 });
    expect(g.lat).toBeCloseTo(10, 6);
    expect(g.lon).toBeCloseTo(20, 6);
  });

  it('위도 0 경도 0은 +Z, 동쪽(경도 +)은 +X, 북쪽은 +Y', () => {
    const o = geoToDir({ lat: 0, lon: 0 }, v());
    expect([o.x, o.y, o.z]).toEqual([0, 0, 1]);
    expect(geoToDir({ lat: 0, lon: 90 }, v()).x).toBeCloseTo(1, 9);
    expect(geoToDir({ lat: 90, lon: 0 }, v()).y).toBeCloseTo(1, 9);
  });
});

describe('우주에서 본 태양 방향', () => {
  it('발사 지점의 태양 고도와 같다(sin 고도 = 지점 방향 · 태양 방향)', () => {
    const now = new Date(Date.UTC(2026, 5, 21, 3, 30));
    for (const [lat, lon] of [
      [34.96, 129.35],
      [-33.9, 18.4],
      [51.5, -0.1],
    ]) {
      const g = { lat, lon };
      const sun = sunDirectionAt('real', now, g, null, v());
      expect(Math.hypot(sun.x, sun.y, sun.z)).toBeCloseTo(1, 6);
      const up = geoToDir(g, v());
      const dot = sun.x * up.x + sun.y * up.y + sun.z * up.z;
      expect(dot).toBeCloseTo(Math.sin(solarPosition(now, lat, lon).elevation), 6);
    }
  });

  it('지구 반대편은 낮밤이 반대다', () => {
    const now = new Date(Date.UTC(2026, 2, 20, 12, 0));
    const sun = sunDirectionAt('real', now, { lat: 0, lon: 0 }, null, v());
    const a = geoToDir({ lat: 0, lon: 0 }, v());
    const b = geoToDir({ lat: 0, lon: 180 }, v());
    const da = sun.x * a.x + sun.y * a.y + sun.z * a.z;
    const db = sun.x * b.x + sun.y * b.y + sun.z * b.z;
    expect(da).toBeGreaterThan(0.9);
    expect(db).toBeLessThan(-0.9);
  });

  it('달은 지구에서 moonDist만큼, 모두에게 같은 자리(MOON_GEO 상공)', () => {
    const m = moonCenter(v());
    expect(Math.hypot(m.x, m.y, m.z)).toBeCloseTo(SPACE.moonDist, 6);
    const g = dirToGeo(m.x, m.y, m.z, { lat: 0, lon: 0 });
    expect(g.lat).toBeCloseTo(MOON_GEO.lat, 6);
    expect(g.lon).toBeCloseTo(MOON_GEO.lon, 6);
  });
});

describe('우주 이동', () => {
  const start = () => {
    const c = new SpaceController();
    c.moon.x = 0;
    c.moon.y = 0;
    c.moon.z = -SPACE.moonDist;
    c.reset({ x: 0, y: 0, z: SPACE.earthR + SPACE.launchAlt });
    return c;
  };
  const run = (c: SpaceController, sec: number, ctl: SpaceControls) => {
    for (let i = 0; i < sec * 60; i++) c.update(1 / 60, ctl);
  };

  it('입력이 없으면 제자리, 놓으면 오래 미끄러진다', () => {
    const c = start();
    run(c, 1, idle);
    expect(c.speed).toBe(0);
    run(c, 2, { ...idle, forward: 1 });
    const fast = c.speed;
    expect(fast).toBeGreaterThan(SPACE.speed.base * 0.8);
    run(c, 1, idle);
    // 1초 뒤에도 절반 이상 남아 있다(바다보다 훨씬 천천히 멈춘다)
    expect(c.speed).toBeGreaterThan(fast * 0.6);
    run(c, 30, idle);
    expect(c.speed).toBeLessThan(0.5);
  });

  it('앞으로 가면 카메라 시선 방향으로 난다(3D)', () => {
    const c = start();
    // yaw=0, pitch=0 → 시선은 −Z
    run(c, 2, { ...idle, forward: 1 });
    expect(c.vel.z).toBeLessThan(-SPACE.speed.base * 0.8);
    expect(Math.abs(c.vel.x)).toBeLessThan(1e-6);
    // pitch>0(카메라가 위) → 시선은 아래쪽
    const d = start();
    run(d, 2, { ...idle, forward: 1, camPitch: 0.5 });
    expect(d.vel.y).toBeLessThan(0);
  });

  it('Shift는 더 빠르다', () => {
    const a = start();
    const b = start();
    // 지구에서 멀어지는 방향(+Z)으로 날아 충돌이 끼어들지 않게 한다
    run(a, 3, { ...idle, forward: 1, camYaw: Math.PI });
    run(b, 3, { ...idle, forward: 1, fast: true, camYaw: Math.PI });
    expect(b.speed).toBeGreaterThan(a.speed * 3);
  });

  it('Q 돌진: 켜면 손을 떼도 시선 방향으로 빠르게, S나 Q로 멈추고, 달 가까이서 자동 해제', () => {
    const c = start();
    // 지구 반대쪽(+Z)으로
    c.update(1 / 60, { ...idle, camYaw: Math.PI, cruiseToggle: true });
    expect(c.cruising).toBe(true);
    expect(c.events).toEqual(['cruiseOn']);
    run(c, 2, { ...idle, camYaw: Math.PI });
    expect(c.speed).toBeGreaterThan(SPACE.speed.cruise * 0.95);
    expect(c.speed).toBeGreaterThan(SPACE.speed.fast * 1.5);
    c.update(1 / 60, { ...idle, camYaw: Math.PI, forward: -1 });
    expect(c.cruising).toBe(false);
    expect(c.events).toEqual(['cruiseOff']);
    run(c, 3, idle);
    expect(c.speed).toBeLessThan(SPACE.speed.fast);
    // 달 쪽(−Z)으로 돌진하면 표면 cruiseMoonStop 안에서 멈춘다
    const d = start();
    d.reset({ x: 0, y: 0, z: -SPACE.moonDist + SPACE.moonR + 600 });
    d.update(1 / 60, { ...idle, cruiseToggle: true });
    let stopped = false;
    for (let i = 0; i < 600 && !stopped; i++) {
      d.update(1 / 60, idle);
      stopped = d.events.includes('cruiseMoon');
    }
    expect(stopped).toBe(true);
    expect(d.cruising).toBe(false);
    // 멈춘 뒤 미끄러져도 달 표면에 부딪히지 않는다
    run(d, 4, idle);
    const gap = Math.hypot(d.pos.x - d.moon.x, d.pos.y - d.moon.y, d.pos.z - d.moon.z) - SPACE.moonR;
    expect(gap).toBeGreaterThan(40);
    // 달 바로 앞에서는 켜지지 않는다
    d.update(1 / 60, { ...idle, cruiseToggle: true });
    expect(d.cruising).toBe(false);
    expect(d.events).toEqual(['cruiseMoon']);
  });

  it('지구와 달을 통과하지 못한다', () => {
    const c = start();
    // 우주선은 +Z 위에 있어 −Z(yaw 0)로 가면 지구 중심 쪽이다
    run(c, 10, { ...idle, forward: 1, fast: true });
    expect(Math.hypot(c.pos.x, c.pos.y, c.pos.z)).toBeGreaterThanOrEqual(SPACE.earthR + 1);
    expect(c.altitude).toBeGreaterThanOrEqual(1);
    const m = start();
    m.reset({ x: 0, y: 0, z: -SPACE.moonDist + SPACE.moonR + 300 });
    run(m, 10, { ...idle, forward: 1, fast: true });
    const dist = Math.hypot(m.pos.x - m.moon.x, m.pos.y - m.moon.y, m.pos.z - m.moon.z);
    expect(dist).toBeGreaterThanOrEqual(SPACE.moonR + 1);
  });
});

describe('복귀 지점', () => {
  it('가장 가까운 바다 후보를 고른다(경도 wrap 포함)', async () => {
    const { nearestCandidate, lowresPixelGeo } = await import('@/src/world/randomSpawn');
    const w = 2048;
    const h = 1024;
    const at = (lon: number, lat: number) => {
      const x = Math.floor(((lon + 180) / 360) * w);
      const y = Math.floor(((90 - lat) / 180) * h);
      return y * w + x;
    };
    const list = Uint32Array.from([at(-179.5, 10), at(100, 10), at(-60, -20)]);
    const near = nearestCandidate(list, { lon: 179.5, lat: 10 }, w, h);
    expect(near).toEqual(lowresPixelGeo(list[0] % w, Math.floor(list[0] / w), w, h));
    expect(nearestCandidate(new Uint32Array(0), { lon: 0, lat: 0 }, w, h)).toBeNull();
  });
});

describe('우주 멀티플레이', () => {
  const ID = 'abcdefgh-1234';
  const OTHER = 'zzzzzzzz-9999';

  it('우주 상태 메시지: 만들기 → 검증 왕복, 범위 밖은 버린다', async () => {
    const { makeSpaceState, parseMsg } = await import('@/src/net/protocol');
    const m = makeSpaceState(ID, 3, { x: 1000.123, y: -20.5, z: 90.009, yaw: 7, pitch: 0.4, vx: 30, vy: 0, vz: -999, stroke: 2 });
    expect(m.vz).toBe(-600);
    expect(m.h).toBeCloseTo(Math.atan2(Math.sin(7), Math.cos(7)), 3);
    const r = parseMsg(JSON.stringify(m));
    expect(r.ok && r.msg).toEqual(m);
    expect(parseMsg(JSON.stringify({ ...m, x: 1e6 })).ok).toBe(false);
    expect(parseMsg(JSON.stringify({ ...m, a: 9 })).ok).toBe(false);
  });

  it('우주 방 이름은 클라이언트·서버 모두 허용하고, 서버는 S 메시지를 중계한다', async () => {
    const cells = await import('@/src/net/cells');
    const relay = await import('@/server/src/relay');
    expect(cells.isCellId(cells.SPACE_ROOM)).toBe(true);
    expect(relay.isCellId(relay.SPACE_ROOM)).toBe(true);
    expect(cells.SPACE_ROOM).toBe(relay.SPACE_ROOM);
    expect(relay.checkRelayMsg(JSON.stringify({ t: 'S', id: ID }), ID, true)).toBeNull();
  });

  it('피어가 우주로 가면 바다 스냅샷을 비우고(그 반대도), 우주 위치로 채팅을 판정한다', async () => {
    const { PeerStore } = await import('@/src/net/peerStore');
    const store = new PeerStore(ID);
    store.handle({ t: 's', id: OTHER, q: 1, lo: 129, la: 35, y: 0, h: 0, p: 0, vx: 0, vy: 0, vz: 0, a: 0 }, 'tr', 0);
    const p = store.peers.get(OTHER)!;
    expect(p.snaps.size).toBe(1);
    store.handle({ t: 'S', id: OTHER, q: 2, x: 0, y: 0, z: 1090, h: 0, p: 0, vx: 0, vy: 0, vz: 0, a: 3 }, 'tr', 100);
    expect(p.snaps.size).toBe(0);
    expect(p.space.size).toBe(1);
    const out = store.handle({ t: 'c', id: OTHER, q: 3, m: '안녕' }, 'tr', 2000);
    expect(out.some((e) => e.kind === 'chat')).toBe(true);
    store.handle({ t: 's', id: OTHER, q: 4, lo: 129, la: 35, y: 0, h: 0, p: 0, vx: 0, vy: 0, vz: 0, a: 0 }, 'tr', 3000);
    expect(p.space.size).toBe(0);
    expect(p.snaps.size).toBe(1);
  });

  it('우주 보간: 사이는 선형, 끝나면 400ms까지만 외삽', async () => {
    const { SpaceSnapshotBuffer, createSpaceSample } = await import('@/src/net/spaceInterp');
    const b = new SpaceSnapshotBuffer();
    const s = createSpaceSample();
    expect(b.sample(0, s)).toBe(false);
    b.push({ t: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 10, vy: 0, vz: 0, stroke: 2 });
    b.push({ t: 1000, x: 10, y: 20, z: 0, yaw: 1, pitch: 0, vx: 10, vy: 0, vz: 0, stroke: 2 });
    b.sample(500, s);
    expect(s.x).toBeCloseTo(5);
    expect(s.y).toBeCloseTo(10);
    expect(s.yaw).toBeCloseTo(0.5);
    b.sample(5000, s);
    expect(s.x).toBeCloseTo(14);
    expect(s.vx).toBe(0);
  });
});
