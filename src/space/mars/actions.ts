/** 일론 머스크 동작: 말 걸기 → 레이스 초대, 레이스 시작/끝, 테슬라 수모·비키니 보상 */
import { engine } from '@/src/game/engine';
import { useGame } from '@/src/store/game';
import { TESLA_BIKINI } from '@/src/game/player/appearance';
import { TESLA_BIKINI_SCORE, TESLA_CAP_SCORE, useRewards, type RaceResult } from '@/src/store/rewards';
import { speak } from '../voice';
import { spaceSfx } from '../audio/spaceSfx';
import { ELON, elonRt, useElon } from './elonState';

let offerTimer: number | null = null;

/** 일론 목소리: 남자 한국어 목소리(voice.ts), 없으면 가장 낮은 음높이 */
export function elonSpeak(text: string, delayMs = 0): void {
  speak(text, { kind: 'male', pitch: 0.85, rate: 1, delayMs });
}

function elonSays(text: string, delayMs = 0): void {
  elonRt.bubble = text;
  elonRt.talkAt = engine.time + delayMs / 1000;
  elonSpeak(text, delayMs);
}

export function talkToElon(): void {
  const s = useElon.getState();
  if (!s.near || s.race) return;
  // 이미 말하는 중이면 무시(연타 방지)
  if (engine.time - elonRt.talkAt < ELON.talkSec * 0.6) return;
  spaceSfx.emit('beepHigh');
  elonSays(ELON.line);
  if (offerTimer !== null) window.clearTimeout(offerTimer);
  offerTimer = window.setTimeout(() => {
    offerTimer = null;
    if (useElon.getState().near && !useElon.getState().race) useElon.setState({ offer: true });
  }, ELON.offerDelay * 1000);
}

export function closeOffer(): void {
  if (offerTimer !== null) window.clearTimeout(offerTimer);
  offerTimer = null;
  useElon.setState({ offer: false });
}

export function startRace(): void {
  if (!useElon.getState().near) return;
  closeOffer();
  useGame.getState().closePanels();
  useElon.setState({ race: true });
}

/**
 * 레이스 중 점수가 목표를 넘은 순간 / 끝났을 때 호출.
 * 처음 1000점을 넘으면 테슬라 수모, 처음 8000점을 넘으면 테슬라 비키니를 바로 입혀 준다.
 */
export function recordRaceScore(score: number): RaceResult {
  const r = useRewards.getState().recordRace(score);
  if (r.newCap || r.newBikini) {
    const g = useGame.getState();
    const look = { ...g.profile.look };
    if (r.newCap) {
      look.cap = true;
      look.capLogo = 1;
    }
    if (r.newBikini) look.suit = TESLA_BIKINI;
    g.setProfile({ look });
  }
  if (r.newBikini) {
    useGame.getState().pushToast({
      title: `👙 테슬라 비키니를 받았어요! (${TESLA_BIKINI_SCORE.toLocaleString('ko-KR')}점 돌파)`,
      sub: '캐릭터(K) → 수영복에서 바꿔 입을 수 있어요',
      key: 'tesla-bikini',
      ttl: 7000,
    });
    elonSays('미쳤다! 테슬라 비키니 입어 봐~', 300);
  } else if (r.newCap) {
    useGame.getState().pushToast({ title: `🎁 테슬라 수모를 받았어요! (${TESLA_CAP_SCORE.toLocaleString('ko-KR')}점 돌파)`, sub: '캐릭터(K) → 소품에서 끄고 켤 수 있어요', key: 'tesla-cap', ttl: 6000 });
    elonSays('대단해! 테슬라 수모 받아가~', 300);
  }
  return r;
}

export function endRace(): void {
  useElon.setState({ race: false, offer: false });
}
