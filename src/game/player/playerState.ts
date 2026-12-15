/** 플레이어 실시간 상태(모듈 싱글톤). 매 프레임 값은 React state가 아니라 여기서 읽는다. */
import { useGame } from '@/src/store/game';
import { engine } from '@/src/game/engine';
import { PlayerController, type PlayerEvent } from './PlayerController';
import type { EmoteKind } from './swimAnimation';

type Listener = (e: PlayerEvent) => void;
const listeners = new Set<Listener>();

export function onPlayerEvent(cb: Listener): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function handle(e: PlayerEvent): void {
  const toast = useGame.getState().pushToast;
  switch (e) {
    case 'polar':
      toast({ title: '더 가면 너무 추워요 🧊', key: 'polar', tone: 'warn' });
      break;
    case 'land':
      toast({ title: '앗, 여긴 육지예요', key: 'land', tone: 'warn', ttl: 2500 });
      break;
    case 'cruiseSurfaceOnly':
      toast({ title: '물살은 수면에서만 탈 수 있어요', key: 'cruise-surface', tone: 'warn' });
      break;
    case 'cruiseCoast':
      toast({ title: '해안이 가까워서 물살에서 내려왔어요', key: 'cruise-coast' });
      break;
    default:
      break;
  }
  for (const l of listeners) l(e);
}

export const player = new PlayerController(() => engine.origin, handle);

/** 이모트 진행 상태(아바타/네트워크 공용) */
export const playerFx = {
  emote: null as null | EmoteKind,
  emoteStart: 0,
  /** 영법 사이클 위상(0..1) — 손젓기 소리 동기화 */
  strokePhase: 0,
  strokeCount: 0,
};

type EmoteListener = (kind: EmoteKind) => void;
const emoteListeners = new Set<EmoteListener>();

/** 본인 이모트 발생 구독(아바타 이펙트, 사운드, 네트워크 송신) */
export function onLocalEmote(cb: EmoteListener): () => void {
  emoteListeners.add(cb);
  return () => emoteListeners.delete(cb);
}

let lastEmoteAt = -1e9;
/** 이모트 실행(0.5초에 1회). 실행됐으면 true */
export function triggerEmote(kind: EmoteKind, now = performance.now()): boolean {
  if (now - lastEmoteAt < 500) return false;
  lastEmoteAt = now;
  playerFx.emote = kind;
  playerFx.emoteStart = now;
  if (kind === 'jump') player.emoteJump();
  for (const l of emoteListeners) l(kind);
  return true;
}
