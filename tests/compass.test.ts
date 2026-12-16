import { describe, expect, it } from 'vitest';
import {
  bearingBetween, bearingFromXZ, bearingFromYaw, easeInOut, formatBearing, norm180, norm360, northYaw, octant, relativeBearing, stripTicks,
} from '@/src/lib/compass';

const deg = (d: number) => (d * Math.PI) / 180;

describe('나침반', () => {
  it('yaw → 방위각(전방 (−sin, −cos), 북 = −Z)', () => {
    expect(bearingFromYaw(0)).toBe(0);
    expect(bearingFromYaw(deg(-90))).toBeCloseTo(90); // 전방 (+1, 0) = 동
    expect(bearingFromYaw(deg(90))).toBeCloseTo(270);
    expect(bearingFromYaw(deg(180))).toBeCloseTo(180);
    // 전방 벡터와 일치
    for (const y of [0.3, 1.7, -2.4, 5.9]) expect(bearingFromXZ(-Math.sin(y), -Math.cos(y))).toBeCloseTo(bearingFromYaw(y), 9);
  });
  it('360° wrap', () => {
    expect(bearingFromYaw(deg(-360 - 45))).toBeCloseTo(45);
    expect(bearingFromYaw(deg(720))).toBeCloseTo(0);
    expect(norm360(-0.0001)).toBeCloseTo(359.9999);
    expect(norm360(360)).toBe(0);
    expect(norm180(190)).toBe(-170);
    expect(norm180(180)).toBe(180);
    expect(relativeBearing(10, 350)).toBe(20);
    expect(relativeBearing(350, 10)).toBe(-20);
  });
  it('8방위 문자열', () => {
    expect([0, 22, 23, 45, 90, 135, 180, 225, 270, 315, 337, 338, 359.6].map(octant)).toEqual([
      'N', 'N', 'NE', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'NW', 'N', 'N',
    ]);
    expect(formatBearing(42)).toBe('NE 42°');
    expect(formatBearing(359.7)).toBe('N 0°');
    expect(formatBearing(-90)).toBe('W 270°');
  });
  it('지리 좌표 방위각(날짜변경선 포함)', () => {
    expect(bearingBetween(35, 129, 36, 129)).toBeCloseTo(0);
    expect(bearingBetween(0, 179.9, 0, -179.9)).toBeCloseTo(90);
    expect(bearingBetween(0, 10, -1, 10)).toBeCloseTo(180);
  });
  it('북쪽 회전은 최단 경로', () => {
    expect(northYaw(0.5)).toBe(0);
    expect(northYaw(deg(350))).toBeCloseTo(Math.PI * 2);
    expect(northYaw(deg(-200))).toBeCloseTo(-Math.PI * 2);
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.5)).toBeCloseTo(0.5);
  });
  it('방위 스트립 눈금 ±90°', () => {
    const out: { rel: number; deg: number }[] = [];
    const n = stripTicks(350, 90, 15, out);
    expect(n).toBe(12); // 270°..435°
    expect(out[0]).toEqual({ rel: -80, deg: 270 });
    expect(out.slice(0, n).some((t) => t.deg === 0 && t.rel === 10)).toBe(true);
  });
});
