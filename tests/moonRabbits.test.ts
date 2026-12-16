import { describe, expect, it } from 'vitest';
import { LAYOUT, moonSpot, spotToWorld, type MoonSpot } from '@/src/space/moonRabbits/rabbitState';
import { SPACE, moonCenter } from '@/src/space/spaceMath';

const v = () => ({ x: 0, y: 0, z: 0 });
const spot = (): MoonSpot => ({ p: v(), up: v(), right: v(), fwd: v() });
const dot = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a: { x: number; y: number; z: number }) => Math.hypot(a.x, a.y, a.z);

describe('달토끼 자리', () => {
  it('달의 지구 쪽 표면에 있고, 축은 직교 정규(오른손 좌표계)', () => {
    for (const m of [moonCenter(v()), { x: 0, y: 4200, z: 0 }, { x: 0, y: -4200, z: 0 }, { x: 3000, y: 100, z: -2900 }]) {
      const s = moonSpot(m, spot());
      expect(Math.hypot(s.p.x - m.x, s.p.y - m.y, s.p.z - m.z)).toBeCloseTo(SPACE.moonR, 6);
      // 지구(원점) 쪽을 본다
      expect(len(s.p)).toBeCloseTo(len(m) - SPACE.moonR, 6);
      for (const a of [s.up, s.right, s.fwd]) expect(len(a)).toBeCloseTo(1, 6);
      expect(dot(s.up, s.right)).toBeCloseTo(0, 6);
      expect(dot(s.up, s.fwd)).toBeCloseTo(0, 6);
      expect(dot(s.right, s.fwd)).toBeCloseTo(0, 6);
      // right × up = fwd
      const c = { x: s.right.y * s.up.z - s.right.z * s.up.y, y: s.right.z * s.up.x - s.right.x * s.up.z, z: s.right.x * s.up.y - s.right.y * s.up.x };
      expect(dot(c, s.fwd)).toBeCloseTo(1, 6);
    }
  });

  it('사진 자리·카메라는 달 표면 위(땅속이 아님), 카메라는 토끼들 앞', () => {
    const m = moonCenter(v());
    const s = moonSpot(m, spot());
    for (const p of [LAYOUT.player, LAYOUT.cam]) {
      const w = spotToWorld(s, p.x, p.y, p.z, v());
      expect(Math.hypot(w.x - m.x, w.y - m.y, w.z - m.z)).toBeGreaterThan(SPACE.moonR + 0.5);
    }
    expect(LAYOUT.cam.z).toBeGreaterThan(LAYOUT.player.z + 2);
    expect(LAYOUT.left.x).toBeLessThan(LAYOUT.player.x);
    expect(LAYOUT.right.x).toBeGreaterThan(LAYOUT.player.x);
  });
});

describe('바다 하늘의 달', () => {
  it('어디서 봐도 지평선 바로 위(9~16°), 크기는 9~15°, 부산에서는 남남동 하늘', async () => {
    const { moonInSky } = await import('@/src/game/sky/RabbitMoon');
    for (const [lat, lon] of [
      [34.96, 129.35],
      [38.7, -9.1],
      [-33.9, 18.4],
      [21.3, -157.8],
      [0, 0],
      [70, 20],
    ]) {
      const d = { x: 0, y: 0, z: 0 };
      const diam = moonInSky(lat, lon, d);
      expect(Math.hypot(d.x, d.y, d.z)).toBeCloseTo(1, 6);
      expect(Math.asin(d.y)).toBeGreaterThanOrEqual((9 * Math.PI) / 180 - 1e-9);
      expect(Math.asin(d.y)).toBeLessThanOrEqual((16 * Math.PI) / 180 + 1e-9);
      expect(diam).toBeGreaterThanOrEqual(9);
      expect(diam).toBeLessThanOrEqual(15);
    }
    const d = { x: 0, y: 0, z: 0 };
    moonInSky(34.96, 129.35, d);
    // 달 자리(북위 18° 동경 135°)는 부산에서 방위 약 162°(남남동)
    const az = (Math.atan2(d.x, -d.z) * 180) / Math.PI;
    expect(az).toBeGreaterThan(150);
    expect(az).toBeLessThan(175);
  });
});
