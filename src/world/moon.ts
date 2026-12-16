/**
 * 달 위상(순수 함수). 평균 삭망월로 근사한다(오차 ±0.5일 안팎, 게임용으로 충분).
 * 기준 삭(new moon): 2000-01-06 18:14 UTC.
 */

export const SYNODIC_DAYS = 29.530588853;
const DAY_MS = 86400000;
const REF_NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14);

/** 월령(일, 0 = 삭, ≈14.77 = 망) */
export function moonAge(timeMs: number): number {
  const d = (timeMs - REF_NEW_MOON_MS) / DAY_MS;
  return ((d % SYNODIC_DAYS) + SYNODIC_DAYS) % SYNODIC_DAYS;
}

/** 위상 0..1 (0 = 삭, 0.5 = 망) */
export function moonPhase(timeMs: number): number {
  return moonAge(timeMs) / SYNODIC_DAYS;
}

/** 밝은 면 비율 0..1 */
export function moonIllumination(timeMs: number): number {
  return (1 - Math.cos(moonPhase(timeMs) * Math.PI * 2)) / 2;
}

/** 보름(망) ±toleranceDays 일 안인가 */
export function isFullMoon(timeMs: number, toleranceDays = 1): boolean {
  return Math.abs(moonAge(timeMs) - SYNODIC_DAYS / 2) <= toleranceDays;
}

export type MoonName = '삭' | '초승달' | '상현달' | '차오르는 달' | '보름달' | '기우는 달' | '하현달' | '그믐달';

/** 8단계 이름 */
export function moonName(timeMs: number): MoonName {
  const names: MoonName[] = ['삭', '초승달', '상현달', '차오르는 달', '보름달', '기우는 달', '하현달', '그믐달'];
  return names[Math.round(moonPhase(timeMs) * 8) % 8];
}
