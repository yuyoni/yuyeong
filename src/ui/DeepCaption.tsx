'use client';
/** 깊은 바다 안내(위치 패널 caption): 아래 해저가 가시거리보다 멀 때 */
import { useGame } from '@/src/store/game';

export function DeepCaption() {
  const noFloor = useGame((s) => s.hud.noFloor);
  if (!noFloor) return null;
  return <p className="anim-slide-in mt-2 pl-1 text-caption text-mist drop-shadow">수심이 깊어 바닥이 보이지 않아요</p>;
}
