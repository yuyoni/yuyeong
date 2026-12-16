/** 달토끼 동작: 말 걸기, 같이 사진 찍기(카운트다운 → 줴줴이야 → 찰칵), 사진 닫기 */
import { engine } from '@/src/game/engine';
import { sendLocalChat } from '@/src/net/chat';
import { useGame } from '@/src/store/game';
import { RABBITS, rabbitRt, setPhase, speakJwe, usePhoto } from './rabbitState';
import type { PhotoPoseId } from './photoPoses';
import { spaceSfx } from '../audio/spaceSfx';

/** 토끼 둘이 번갈아 "줴줴이야~"(높낮이를 달리해서 두 마리로 들리게) */
function rabbitsShout(): void {
  rabbitRt.talkAt = engine.time;
  spaceSfx.emit('squeak');
  speakJwe(1.9, 0);
  speakJwe(1.5, 380);
}

export function talkToRabbits(): void {
  const s = usePhoto.getState();
  if (!s.near || s.phase !== 'idle') return;
  // 이미 말하는 중이면 무시(연타 방지)
  if (engine.time - rabbitRt.talkAt < RABBITS.talkSec * 0.6) return;
  rabbitsShout();
}

let timers: number[] = [];
const clearTimers = () => {
  for (const t of timers) window.clearTimeout(t);
  timers = [];
};

/** F: 포즈 고르기 화면(토끼 사이 자리로 이동하며 고른다) */
export function startRabbitPhoto(): void {
  const s = usePhoto.getState();
  if (!s.near || s.phase !== 'idle') return;
  clearTimers();
  useGame.getState().closePanels();
  setPhase('pick', engine.time, { image: null });
}

/** 포즈를 고르면 카운트다운 시작 */
export function choosePose(pose: PhotoPoseId): void {
  if (usePhoto.getState().phase !== 'pick') return;
  clearTimers();
  setPhase('countdown', engine.time, { count: 3, pose });
  spaceSfx.emit('beep');
  for (let i = 1; i < RABBITS.countdownSec; i++) {
    timers.push(
      window.setTimeout(() => {
        usePhoto.setState({ count: RABBITS.countdownSec - i });
        spaceSfx.emit('beep');
      }, i * 1000),
    );
  }
  timers.push(
    window.setTimeout(() => {
      setPhase('shoot', engine.time, { count: 0 });
      spaceSfx.emit('beepHigh');
      rabbitsShout();
      // 내 아바타도 하트 이모트 + 말풍선(근처 사람들에게도 채팅으로 보인다)
      sendLocalChat('줴줴이야~! 🐰📸');
      timers.push(
        window.setTimeout(() => {
          rabbitRt.capture = true;
          spaceSfx.emit('shutter');
        }, RABBITS.shutterDelay * 1000),
      );
    }, RABBITS.countdownSec * 1000),
  );
}

/** 캡처 완료(MoonRabbits가 호출) */
export function photoTaken(image: string): void {
  setPhase('review', engine.time, { image });
}

export function closeRabbitPhoto(): void {
  clearTimers();
  rabbitRt.capture = false;
  setPhase('idle', engine.time, { image: null, count: 0 });
}
