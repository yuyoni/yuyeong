import { describe, expect, it } from 'vitest';
import { Stroke } from '@/src/game/player/PlayerController';
import {
  CROSSFADE,
  EMOTE_DURATION,
  EMOTES,
  P,
  POSE_SIZE,
  SwimAnimator,
  createPose,
  emotePose,
  emoteWeight,
  strokePeriod,
  strokePose,
} from '@/src/game/player/swimAnimation';

describe('swimAnimation', () => {
  it('모든 영법 포즈가 유한한 값', () => {
    const out = createPose();
    for (const s of [0, 1, 2, 3, 4] as Stroke[]) {
      for (let ph = 0; ph < 1; ph += 0.1) {
        strokePose(s, ph, ph * 3, out);
        for (let i = 0; i < POSE_SIZE; i++) expect(Number.isFinite(out[i])).toBe(true);
      }
    }
  });

  it('입영은 수직, 자유형/돌핀킥/물살 타기는 수평', () => {
    const out = createPose();
    expect(Math.abs(strokePose(Stroke.Tread, 0, 0, out)[P.bodyPitch])).toBeLessThan(0.3);
    for (const s of [Stroke.Freestyle, Stroke.Dive, Stroke.Cruise]) {
      expect(strokePose(s, 0.3, 0, out)[P.bodyPitch]).toBeLessThan(-1.3);
    }
  });

  it('자유형 팔은 반 사이클 차이로 교대한다', () => {
    const a = strokePose(Stroke.Freestyle, 0.2, 0, createPose());
    const b = strokePose(Stroke.Freestyle, 0.7, 0, createPose());
    const d = a[P.shLx] - b[P.shRx];
    expect(Math.cos(d)).toBeCloseTo(1, 5);
  });

  it('자유형 주기 = 1.2s / 속도배율', () => {
    expect(strokePeriod(Stroke.Freestyle, 6)).toBeCloseTo(1.2);
    expect(strokePeriod(Stroke.Freestyle, 12)).toBeCloseTo(0.6);
  });

  it('크로스페이드는 0.3초 안에 끝나고 가중치 합은 1', () => {
    const an = new SwimAnimator(Stroke.Tread);
    const dt = 1 / 60;
    let t = 0;
    while (t < CROSSFADE - dt * 2) {
      an.update(dt, Stroke.Freestyle, 6);
      t += dt;
      const sum = an.weights.reduce((x, y) => x + y, 0);
      expect(sum).toBeCloseTo(1, 5);
    }
    expect(an.weights[Stroke.Freestyle]).toBeLessThan(1);
    for (let i = 0; i < 5; i++) an.update(dt, Stroke.Freestyle, 6);
    expect(an.weights[Stroke.Freestyle]).toBeCloseTo(1, 5);
  });

  it('이모트 가중치는 0에서 시작해 끝나면 0, 끝나면 이모트 해제', () => {
    for (const k of EMOTES) {
      expect(emoteWeight(k, 0)).toBe(0);
      expect(emoteWeight(k, EMOTE_DURATION[k] / 2)).toBeCloseTo(1);
      expect(emoteWeight(k, EMOTE_DURATION[k])).toBe(0);
      const base = strokePose(Stroke.Tread, 0, 0, createPose());
      const out = emotePose(k, 0.5, base, createPose());
      for (let i = 0; i < POSE_SIZE; i++) expect(Number.isFinite(out[i])).toBe(true);
    }
    const an = new SwimAnimator();
    an.playEmote('wave');
    for (let i = 0; i < 200; i++) an.update(1 / 60, Stroke.Tread, 0);
    expect(an.emote).toBeNull();
  });

  it('손 흔들기는 오른팔을 머리 위로 든다', () => {
    const base = strokePose(Stroke.Tread, 0, 0, createPose());
    const out = emotePose('wave', 0.8, base, createPose());
    expect(out[P.shRx]).toBeGreaterThan(2.3);
  });
});
