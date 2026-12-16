import { describe, expect, it } from 'vitest';
import {
  bearingBetween, bearingFromXZ, bearingFromYaw, compassView, easeInOut, facingOctant, screenAngle, formatBearing, norm180, norm360, northYaw, octant, relativeBearing, stripTicks,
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

describe('나침반·방위 스트립 일치', () => {
  const v = { cam: 0, dialRot: 0, needleRot: 0, caption: '' };
  // 카메라가 북/동/남/서를 볼 때의 yaw(전방 = (−sin yaw, −cos yaw), −Z = 북)
  const cases = [
    { yaw: 0, letter: 'N', fwd: [0, -1] },
    { yaw: -Math.PI / 2, letter: 'E', fwd: [1, 0] },
    { yaw: Math.PI, letter: 'S', fwd: [0, 1] },
    { yaw: Math.PI / 2, letter: 'W', fwd: [-1, 0] },
  ] as const;

  it.each(cases)('카메라가 $letter 방향을 보면 두 UI 모두 $letter', ({ yaw, letter, fwd }) => {
    // 전방 벡터와 방위 정의가 맞는지
    expect(Math.round(-Math.sin(yaw)) + 0).toBe(fwd[0]);
    expect(Math.round(-Math.cos(yaw)) + 0).toBe(fwd[1]);
    compassView(yaw, yaw, v);
    // 캡션(나침반)과 스트립 중앙 글자가 같다
    expect(v.caption.split(' ')[0]).toBe(letter);
    expect(facingOctant(yaw)).toBe(letter);
    expect(octant(v.cam)).toBe(letter);
    // 해당 글자는 다이얼 맨 위(=스트립 중앙)에 있다
    const deg = { N: 0, E: 90, S: 180, W: 270 }[letter];
    expect(norm180(deg + v.dialRot)).toBeCloseTo(0, 9);
    expect(screenAngle(deg, yaw)).toBeCloseTo(0, 9);
    // 몸도 같은 방향이면 바늘은 위
    expect(v.needleRot).toBeCloseTo(0, 9);
  });

  it('N/E/S/W 글자 배치: 북을 볼 때 E는 오른쪽, W는 왼쪽, S는 아래', () => {
    expect(screenAngle(90, 0)).toBe(90);
    expect(screenAngle(270, 0)).toBe(-90);
    expect(Math.abs(screenAngle(180, 0))).toBe(180);
    // 동쪽을 보면 N은 왼쪽
    expect(screenAngle(0, -Math.PI / 2)).toBeCloseTo(-90, 9);
  });

  it('바늘 = 진행 방향 − 카메라 방향(캡션은 카메라 기준)', () => {
    compassView(0, -Math.PI / 2, v); // 카메라 북, 몸 동
    expect(v.caption).toBe('N 0°');
    expect(v.needleRot).toBeCloseTo(90, 9);
  });
});
