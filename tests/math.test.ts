import { describe, expect, it } from 'vitest';
import { clamp, damp, lerpAngle, smoothstep, wrapLon } from '@/src/lib/math';

describe('math', () => {
  it('wrapLon은 [-180,180) 범위로 감는다', () => {
    expect(wrapLon(180)).toBe(-180);
    expect(wrapLon(-180)).toBe(-180);
    expect(wrapLon(190)).toBeCloseTo(-170);
    expect(wrapLon(-190)).toBeCloseTo(170);
    expect(wrapLon(540)).toBe(-180);
    expect(wrapLon(129.165)).toBeCloseTo(129.165, 12);
  });
  it('clamp/smoothstep', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(smoothstep(0, 1, 0.5)).toBeCloseTo(0.5);
    expect(smoothstep(0, 1, -1)).toBe(0);
  });
  it('damp는 목표로 수렴한다', () => {
    let v = 0;
    for (let i = 0; i < 600; i++) v = damp(v, 10, 3, 1 / 60);
    expect(v).toBeCloseTo(10, 3);
  });
  it('lerpAngle은 최단 경로로 보간한다', () => {
    expect(lerpAngle(3, -3, 0.5)).toBeCloseTo(Math.PI, 1);
  });
});
