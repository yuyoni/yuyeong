/** 리듬 행성 화면 상태(무대 근처인지, 게임·사진관 화면) */
import { create } from 'zustand';
import { useGame } from '@/src/store/game';
import { lookKey } from '@/src/game/player/appearance';
import type { MoonSpot } from '../moonRabbits/rabbitState';
import { useRhythm, type RecordResult } from './rhythmStore';
import type { DiffIndex } from './song';

export const STAGE = {
  /** 무대 둘레 이 거리 안이면 시작 가능(u) */
  nearDist: 40,
  noticeDist: 260,
} as const;

interface RhythmUi {
  near: boolean;
  km: number;
  game: boolean;
  booth: boolean;
}

export const useRhythmUi = create<RhythmUi>()(() => ({ near: false, km: 0, game: false, booth: false }));

export const rhythmRt = {
  spot: { p: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, right: { x: 1, y: 0, z: 0 }, fwd: { x: 0, y: 0, z: 1 } } as MoonSpot,
  noticed: false,
};

/** 리듬 게임·사진관 화면이 떠 있는가(우주 조작·R 키를 막는다) */
export const rhythmActive = (): boolean => {
  const s = useRhythmUi.getState();
  return s.game || s.booth;
};

export function startRhythm(): void {
  if (!useRhythmUi.getState().near || rhythmActive()) return;
  useGame.getState().closePanels();
  useRhythmUi.setState({ game: true });
}

export function endRhythm(): void {
  useRhythmUi.setState({ game: false });
}

export function openBooth(): void {
  useGame.getState().closePanels();
  useRhythmUi.setState({ game: false, booth: true });
}

export function closeBooth(): void {
  useRhythmUi.setState({ booth: false });
}

/** 게임 결과 기록(내 프로필로) */
export function recordRhythm(diff: DiffIndex, score: number): RecordResult {
  const p = useGame.getState().profile;
  return useRhythm.getState().record(diff, score, { name: p.name, ap: lookKey(p.look), color: p.color });
}
