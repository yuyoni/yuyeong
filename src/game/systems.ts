/**
 * 단일 게임 루프용 시스템 레지스트리(03 문서 5.2).
 * 컴포넌트는 useFrame 대신 여기에 update를 등록하고, GameLoop가 order 순서로 호출한다.
 */
import type { RootState } from '@react-three/fiber';

export const ORDER = {
  input: 1,
  player: 2,
  rebase: 3,
  tiles: 4,
  terrain: 5,
  ocean: 6,
  underwater: 7,
  camera: 8,
  net: 9,
  peers: 10,
  audio: 11,
  hud: 12,
  fx: 13,
} as const;

export type SystemFn = (dt: number, state: RootState) => void;

interface Entry {
  order: number;
  seq: number;
  fn: SystemFn;
}

let seq = 0;
let list: Entry[] = [];

export function registerSystem(order: number, fn: SystemFn): () => void {
  const e: Entry = { order, seq: seq++, fn };
  list = [...list, e].sort((a, b) => a.order - b.order || a.seq - b.seq);
  return () => {
    list = list.filter((x) => x !== e);
  };
}

export function runSystems(dt: number, state: RootState): void {
  const l = list;
  for (let i = 0; i < l.length; i++) l[i].fn(dt, state);
}
