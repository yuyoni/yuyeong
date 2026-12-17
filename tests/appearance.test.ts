import { describe, expect, it } from 'vitest';
import {
  appearanceFromSeed,
  BODY_TYPES,
  EYES,
  HAIR_COLORS,
  HAIR_STYLES,
  MOUTHS,
  mulberry32,
  parseSeed,
  resolveSeed,
  seedFromId,
  SKIN_TONES,
  RANDOM_SUITS,
} from '@/src/game/player/appearance';
import { HairSpring, hairTrailAngle } from '@/src/game/player/hairSpring';
import { resolveExpression } from '@/src/game/player/faceTexture';

describe('외형 시드', () => {
  it('같은 시드 → 같은 외형(모든 사람 화면에서 같은 모습)', () => {
    for (const seed of [0, 1, 42, 123456789, 0xffffffff]) {
      expect(appearanceFromSeed(seed)).toEqual(appearanceFromSeed(seed));
    }
    expect(appearanceFromSeed(1)).not.toEqual(appearanceFromSeed(2));
  });

  it('mulberry32는 [0,1) 범위', () => {
    const r = mulberry32(7);
    for (let i = 0; i < 1000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('분포: 각 항목이 고르게 나오고 모든 조합이 등장한다', () => {
    const N = 30000;
    const tally: Record<string, Map<string, number>> = {};
    const add = (k: string, v: string) => {
      const m = tally[k] ?? (tally[k] = new Map());
      m.set(v, (m.get(v) ?? 0) + 1);
    };
    let goggles = 0;
    let caps = 0;
    let hMin = 9;
    let hMax = 0;
    const combos = new Set<string>();
    for (let s = 0; s < N; s++) {
      const a = appearanceFromSeed((s * 2654435761) >>> 0);
      add('body', a.body);
      add('skin', a.skin);
      add('hair', a.hairStyle);
      add('suit', a.suit);
      add('eyes', a.face.eyes);
      add('mouth', a.face.mouth);
      add('hairColor', HAIR_COLORS.includes(a.hairColor as (typeof HAIR_COLORS)[number]) ? a.hairColor : 'dyed');
      if (a.goggles) goggles++;
      if (a.swimCap) caps++;
      hMin = Math.min(hMin, a.height);
      hMax = Math.max(hMax, a.height);
      combos.add(`${a.body}|${a.hairStyle}|${a.suit}`);
    }
    const expectUniform = (k: string, n: number) => {
      expect(tally[k].size).toBe(n);
      for (const c of tally[k].values()) expect(Math.abs(c / N - 1 / n)).toBeLessThan(0.15 / n);
    };
    expectUniform('body', BODY_TYPES.length);
    expectUniform('skin', SKIN_TONES.length);
    expectUniform('hair', HAIR_STYLES.length);
    expectUniform('suit', RANDOM_SUITS);
    expectUniform('eyes', EYES.length);
    expectUniform('mouth', MOUTHS.length);
    expectUniform('hairColor', HAIR_COLORS.length);
    expect(goggles / N).toBeCloseTo(0.4, 1);
    expect(caps / N).toBeCloseTo(0.25, 1);
    expect(hMin).toBeGreaterThanOrEqual(0.92);
    expect(hMax).toBeLessThanOrEqual(1.08);
    // 몸 3 × 머리 7 × 수영복 3 = 63 조합이 모두 나온다
    expect(combos.size).toBe(BODY_TYPES.length * HAIR_STYLES.length * RANDOM_SUITS);
  });

  it('수신 ap 검증: 32비트 부호 없는 정수만, 없으면 id 해시로 대체', () => {
    expect(parseSeed(5)).toBe(5);
    expect(parseSeed(0xffffffff)).toBe(0xffffffff);
    for (const bad of [-1, 1.5, 2 ** 32, '5', null, undefined, Number.NaN, Infinity]) expect(parseSeed(bad)).toBeNull();
    expect(resolveSeed(undefined, 'abc')).toBe(seedFromId('abc'));
    expect(resolveSeed('x', 'abc')).toBe(seedFromId('abc'));
    expect(resolveSeed(77, 'abc')).toBe(77);
    expect(seedFromId('abc')).toBeGreaterThanOrEqual(0);
  });
});

describe('표정과 머리카락', () => {
  const face = { eyes: 'round', mouth: 'flat', brows: 'soft', blush: false } as const;
  it('표정이 눈/입을 바꾼다', () => {
    expect(resolveExpression(face, 'blink').eyes).toBe('closed');
    expect(resolveExpression(face, 'breath').mouth).toBe('o');
    expect(resolveExpression(face, 'happy')).toEqual({ eyes: 'happy', mouth: 'smile' });
    expect(resolveExpression(face, 'normal')).toEqual({ eyes: 'round', mouth: 'flat' });
  });
  it('헤엄 속도가 빠를수록 머리카락이 뒤로 눕고, 스프링은 발산하지 않는다', () => {
    expect(hairTrailAngle(0)).toBe(0);
    expect(hairTrailAngle(16)).toBeGreaterThan(hairTrailAngle(3));
    const s = new HairSpring();
    for (let i = 0; i < 400; i++) s.update(1 / 60, 10);
    expect(s.a1).toBeGreaterThan(0.6);
    expect(s.a1).toBeLessThan(1.6);
    expect(Math.abs(s.a2)).toBeLessThan(1);
    for (let i = 0; i < 400; i++) s.update(0.5, 0); // 큰 dt도 안전
    expect(Number.isFinite(s.a1)).toBe(true);
    expect(Math.abs(s.a1)).toBeLessThan(0.5);
  });
});
