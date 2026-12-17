/** 우주 효과음 이벤트 버스(게임 로직 → SpaceAudio). 소리 엔진이 없으면(바다·오디오 미시작) 그냥 버려진다 */
import type { SpaceEvent } from '../SpaceController';

export type SpaceSfx = SpaceEvent | 'squeak' | 'beep' | 'beepHigh' | 'shutter' | 'star' | 'starAll' | 'launch' | 'crash' | 'crack' | 'crackBig' | 'snap' | 'pop' | 'musicDuck';

/** v: 세기 0..1(왁뿌 소리 'crack'·'crackBig'·'snap'·'pop'에서 쓴다) */
type Listener = (e: SpaceSfx, v?: number) => void;
const listeners = new Set<Listener>();

export const spaceSfx = {
  emit(e: SpaceSfx, v?: number): void {
    for (const l of listeners) l(e, v);
  },
  on(cb: Listener): () => void {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
};
