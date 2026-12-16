import { describe, expect, it } from 'vitest';
import { POSTURE, bodyPitchFor, pitchAdd, travelPitch } from '@/src/game/player/posture';
import { Stroke } from '@/src/game/player/PlayerController';
import { createPose, strokePose, P, CROSSFADE } from '@/src/game/player/swimAnimation';

const deg = (r: number) => (r * 180) / Math.PI;

describe('몸 자세', () => {
  it('수중 이동: 진행 방향으로 눕고, 기울기는 수평 기준 최대 80°', () => {
    expect(travelPitch(5, 0, 0, true)).toBeCloseTo(0);
    expect(deg(travelPitch(1, 1, 0, true))).toBeCloseTo(45);
    // 똑바로 위/아래로 이동해도 80°에서 멈춘다(서 있는 자세가 되지 않음)
    expect(deg(travelPitch(0, 5, 0, true))).toBeCloseTo(80);
    expect(deg(travelPitch(0, -5, 0, true))).toBeCloseTo(-80);
    expect(travelPitch(0, 5, 0, false)).toBe(0);
    expect(deg(bodyPitchFor(Stroke.Dive, 0))).toBeCloseTo(-90);
    expect(deg(bodyPitchFor(Stroke.Dive, travelPitch(0, 5, 0, true)))).toBeCloseTo(-10);
  });
  it('수중 정지는 30° 기울기, 수면 정지만 수직, 수면 이동은 수평', () => {
    expect(deg(bodyPitchFor(Stroke.Float, 0))).toBeCloseTo(-30);
    expect(Math.abs(deg(bodyPitchFor(Stroke.Tread, 0)))).toBeLessThan(10);
    expect(deg(bodyPitchFor(Stroke.Freestyle, 0))).toBeCloseTo(-90);
    const pose = createPose();
    strokePose(Stroke.Float, 0, 0, pose);
    expect(deg(pose[P.bodyPitch])).toBeCloseTo(-30, 0);
    strokePose(Stroke.Dive, 0, 0, pose);
    expect(deg(pose[P.bodyPitch])).toBeCloseTo(-90, 0);
  });
  it('추가 피치는 수평 영법 가중치만큼', () => {
    const w = new Float32Array(5);
    w[Stroke.Tread] = 1;
    expect(pitchAdd(w, 0.5, false)).toBe(0);
    w[Stroke.Tread] = 0.5;
    w[Stroke.Dive] = 0.5;
    expect(pitchAdd(w, 0.5, false)).toBeCloseTo(0.25);
    expect(pitchAdd(w, 0.5, true)).toBeCloseTo(0.5);
  });
  it('전환 시간 0.4초', () => {
    expect(POSTURE.slerpSec).toBe(0.4);
    expect(CROSSFADE).toBe(0.4);
  });
});
