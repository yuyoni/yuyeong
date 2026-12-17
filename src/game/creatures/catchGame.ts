/**
 * 잡기 미니게임(B-2, 순수 로직 + 테스트): 원 위를 도는 바늘이 초록 구간 안에 있을 때 누르면 "맞춤".
 * - 희귀할수록 구간이 좁고 바늘이 빠르며, 필요한 맞춤 수가 많다.
 * - 맞출 때마다 구간이 다른 곳(최소 90° 떨어진 곳)으로 옮겨 가고 바늘이 반대로 돌며 조금 빨라진다.
 * - 빗나감 3번(MAX_MISS 초과)이나 제한 시간이 지나면 생물이 도망간다.
 */
import type { Rarity } from '@/src/data/creatures';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

export interface CatchRule {
  /** 구간 폭(rad) */
  zone: number;
  /** 바늘 속도(rad/s) */
  speed: number;
  /** 필요한 맞춤 수 */
  need: number;
  /** 제한 시간(s) */
  time: number;
}

export const CATCH_RULES: Record<Rarity, CatchRule> = {
  common: { zone: 70 * DEG, speed: 200 * DEG, need: 1, time: 10 },
  uncommon: { zone: 56 * DEG, speed: 240 * DEG, need: 2, time: 12 },
  rare: { zone: 42 * DEG, speed: 290 * DEG, need: 3, time: 14 },
  legendary: { zone: 30 * DEG, speed: 330 * DEG, need: 4, time: 16 },
};

/** 빗나감 허용(이 수를 넘으면 실패) */
export const MAX_MISS = 2;
/** 맞출 때마다 속도 배율 */
const SPEED_UP = 1.1;
/** 몸이 클수록(힘이 셀수록) 구간이 약간 좁아진다: 2m 이상에서 0.8배 */
export function sizeFactor(sizeU: number): number {
  return 1 - 0.2 * Math.min(1, Math.max(0, (sizeU - 0.3) / 1.7));
}

export type CatchPhase = 'play' | 'win' | 'lose';
export type CatchResult = 'hit' | 'miss' | 'win' | 'lose';

export interface CatchGame {
  /** 바늘 각도(rad, 0 = 위, 시계 방향) */
  needle: number;
  dir: 1 | -1;
  speed: number;
  /** 구간 중심(rad) */
  zoneAt: number;
  zone: number;
  hits: number;
  need: number;
  misses: number;
  /** 남은 시간(s) */
  timeLeft: number;
  phase: CatchPhase;
}

export function wrap(a: number): number {
  const r = a % TAU;
  return r < 0 ? r + TAU : r;
}

/** 두 각도의 차(−π..π) */
export function angleDiff(a: number, b: number): number {
  let d = wrap(a - b);
  if (d > Math.PI) d -= TAU;
  return d;
}

export function inZone(g: Pick<CatchGame, 'needle' | 'zoneAt' | 'zone'>): boolean {
  return Math.abs(angleDiff(g.needle, g.zoneAt)) <= g.zone / 2;
}

/** rnd: 0..1 난수(테스트에서 고정 가능) */
export function createCatchGame(rarity: Rarity, sizeU: number, rnd: () => number = Math.random): CatchGame {
  const r = CATCH_RULES[rarity];
  const zoneAt = wrap(Math.PI * 0.75 + rnd() * Math.PI * 0.5);
  return {
    needle: 0,
    dir: 1,
    speed: r.speed,
    zoneAt,
    zone: r.zone * sizeFactor(sizeU),
    hits: 0,
    need: r.need,
    misses: 0,
    timeLeft: r.time,
    phase: 'play',
  };
}

/** 시간 진행. 시간이 다 되면 실패. 반환: 진행 뒤 단계 */
export function stepCatch(g: CatchGame, dt: number): CatchPhase {
  if (g.phase !== 'play') return g.phase;
  g.needle = wrap(g.needle + g.dir * g.speed * dt);
  g.timeLeft -= dt;
  if (g.timeLeft <= 0) {
    g.timeLeft = 0;
    g.phase = 'lose';
  }
  return g.phase;
}

/** 누르기 */
export function pressCatch(g: CatchGame, rnd: () => number = Math.random): CatchResult | null {
  if (g.phase !== 'play') return null;
  if (inZone(g)) {
    g.hits++;
    if (g.hits >= g.need) {
      g.phase = 'win';
      return 'win';
    }
    // 구간 이동(지금 바늘에서 90°~270° 떨어진 곳), 반대로, 조금 빠르게
    g.zoneAt = wrap(g.needle + Math.PI / 2 + rnd() * Math.PI);
    g.dir = g.dir === 1 ? -1 : 1;
    g.speed *= SPEED_UP;
    return 'hit';
  }
  g.misses++;
  if (g.misses > MAX_MISS) {
    g.phase = 'lose';
    return 'lose';
  }
  return 'miss';
}
