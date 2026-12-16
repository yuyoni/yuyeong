import { NET } from '@/src/lib/constants';

/** 렌더할 피어 선택(순수): 거리순 상위 n명, cull 거리 안 */
export function pickVisible(cands: { id: string; dist: number }[], n: number = NET.maxVisible, cull: number = NET.cullDist): string[] {
  return cands
    .filter((c) => c.dist <= cull)
    .sort((a, b) => a.dist - b.dist || (a.id < b.id ? -1 : 1))
    .slice(0, n)
    .map((c) => c.id);
}
