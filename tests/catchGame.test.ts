import { describe, expect, it } from 'vitest';
import { angleDiff, CATCH_RULES, createCatchGame, inZone, MAX_MISS, pressCatch, sizeFactor, stepCatch, wrap } from '@/src/game/creatures/catchGame';

const fixed = (v: number) => () => v;

describe('잡기 미니게임', () => {
  it('각도 유틸', () => {
    expect(wrap(-0.5)).toBeCloseTo(Math.PI * 2 - 0.5, 9);
    expect(angleDiff(0.1, Math.PI * 2 - 0.1)).toBeCloseTo(0.2, 9);
  });

  it('희귀할수록 구간이 좁고 빠르고 많이 맞춰야 한다', () => {
    expect(CATCH_RULES.legendary.zone).toBeLessThan(CATCH_RULES.common.zone);
    expect(CATCH_RULES.legendary.speed).toBeGreaterThan(CATCH_RULES.common.speed);
    expect(CATCH_RULES.legendary.need).toBeGreaterThan(CATCH_RULES.common.need);
    expect(sizeFactor(3)).toBeLessThan(sizeFactor(0.2));
  });

  it('구간 안에서 누르면 맞춤, 필요 수만큼 맞추면 성공', () => {
    const g = createCatchGame('uncommon', 0.3, fixed(0.5));
    expect(g.need).toBe(2);
    g.needle = g.zoneAt;
    expect(inZone(g)).toBe(true);
    const speed = g.speed;
    expect(pressCatch(g, fixed(0.5))).toBe('hit');
    // 구간이 멀리 옮겨 가고 반대로, 빨라짐
    expect(Math.abs(angleDiff(g.needle, g.zoneAt))).toBeGreaterThanOrEqual(Math.PI / 2 - 1e-9);
    expect(g.dir).toBe(-1);
    expect(g.speed).toBeGreaterThan(speed);
    g.needle = g.zoneAt;
    expect(pressCatch(g)).toBe('win');
    expect(g.phase).toBe('win');
    expect(pressCatch(g)).toBeNull();
  });

  it('빗나감이 허용 수를 넘으면 실패', () => {
    const g = createCatchGame('common', 0.3, fixed(0.5));
    g.needle = wrap(g.zoneAt + Math.PI);
    for (let i = 0; i < MAX_MISS; i++) expect(pressCatch(g)).toBe('miss');
    expect(pressCatch(g)).toBe('lose');
    expect(g.phase).toBe('lose');
  });

  it('시간이 다 되면 실패, 바늘은 계속 돈다', () => {
    const g = createCatchGame('rare', 0.3, fixed(0.2));
    const n0 = g.needle;
    stepCatch(g, 0.1);
    expect(g.needle).not.toBe(n0);
    for (let i = 0; i < 400 && g.phase === 'play'; i++) stepCatch(g, 0.05);
    expect(g.phase).toBe('lose');
    expect(g.timeLeft).toBe(0);
  });

  it('처음 구간은 바늘(위)에서 떨어진 아래쪽 반원에 생긴다', () => {
    for (const u of [0, 0.5, 0.999]) {
      const g = createCatchGame('common', 0.3, fixed(u));
      expect(inZone(g)).toBe(false);
    }
  });
});
