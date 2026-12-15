/** 현재 날씨(매 프레임 값은 싱글톤, UI용 요약은 zustand로 초당 2회) */
import { create } from 'zustand';
import { createWeather, type WeatherKind } from './randomWeather';

export const weatherState = {
  /** 실제 적용 중인 값(목표로 damp) */
  current: createWeather(),
  /** 목표값(1초마다 계산) */
  target: createWeather(),
  /** 번개 플래시 0..1 */
  lightning: 0,
};

type LightningListener = (thunderDelaySec: number, power: number) => void;
const lightningListeners = new Set<LightningListener>();
/** 번개 발생 구독(천둥 소리는 1~3초 뒤) */
export function onLightning(cb: LightningListener): () => void {
  lightningListeners.add(cb);
  return () => lightningListeners.delete(cb);
}
export function emitLightning(delay: number, power: number): void {
  for (const l of lightningListeners) l(delay, power);
}

interface WeatherUi {
  kind: WeatherKind;
  hs: number;
  wind: number;
}
export const useWeatherUi = create<WeatherUi>(() => ({ kind: 'clear', hs: 0.5, wind: 2 }));
