/**
 * 스폰 → 렌더링 파라미터(B-1, 순수 함수 + 테스트): 화면 크기, 무리 수, 위협 반응, 헤엄 빈도·속도.
 */
import type { Creature } from '@/src/data/creatures';
import { SHAPE_SPECS } from './shapes';

/** 1u = 1m. 아주 작은 생물(크릴 2cm 등)은 물속에서 보이도록 최소 15cm로 그린다 */
export const MIN_DISPLAY_U = 0.15;

export function displaySizeU(sizeCm: number): number {
  return Math.max(MIN_DISPLAY_U, sizeCm / 100);
}

/**
 * 무리 마릿수: 작을수록 큰 무리. perSchool은 프리셋 상한(0이면 최소 무리만).
 * 무리를 이루지 않는 종은 1.
 */
export function schoolCount(c: Pick<Creature, 'school'>, sizeU: number, perSchool: number): number {
  if (!c.school) return 1;
  const cap = Math.max(4, perSchool);
  const smallness = Math.min(1, Math.max(0.08, 0.25 / sizeU));
  return Math.max(3, Math.min(cap, Math.round(cap * smallness)));
}

/**
 * 플레이어에 대한 반응: 1 도망, 0 무시, −1 호기심(다가옴).
 * - 해양 포유류·펭귄·바다새(만나기): 호기심
 * - 해파리·파충류·몸길이 2m 이상(대형 상어·만타·개복치 등): 무시
 * - 나머지: 도망
 */
export function temperOf(c: Pick<Creature, 'taxon' | 'shape'>, sizeU: number): -1 | 0 | 1 {
  if (c.taxon === 'mammal' || c.taxon === 'bird') return -1;
  if (c.shape === 'jelly' || c.taxon === 'reptile' || c.taxon === 'cnidarian') return 0;
  if (sizeU >= 2) return 0;
  return 1;
}

/** 꼬리 박동(Hz): 큰 몸일수록 느리다 */
export function beatHz(c: Pick<Creature, 'shape'>, sizeU: number): number {
  const b = SHAPE_SPECS[c.shape].beat / Math.sqrt(Math.max(0.1, sizeU));
  return Math.min(6, Math.max(0.08, b));
}

/** 순항 속도(u/s) */
export function cruiseUps(c: Pick<Creature, 'shape'>, sizeU: number): number {
  const v = SHAPE_SPECS[c.shape].cruise * Math.pow(Math.max(0.1, sizeU), 0.6);
  return Math.min(6, Math.max(0.12, v));
}

/** 집에서 벗어날 수 있는 거리(u) */
export function leashU(c: Pick<Creature, 'school' | 'shape'>, sizeU: number): number {
  if (c.shape === 'seahorse' || c.shape === 'crustacean' || c.shape === 'octopus') return Math.max(2, sizeU * 4);
  return Math.max(c.school ? 8 : 6, sizeU * 6);
}
