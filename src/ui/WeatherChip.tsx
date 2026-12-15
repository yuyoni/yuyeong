'use client';
/** 날씨 칩: "🌧️ 비 · 파고 1.8m · 바람 8m/s" (초당 2회 갱신되는 요약 store) */
import { useWeatherUi } from '@/src/weather/weatherState';
import { WEATHER_LABEL } from '@/src/weather/randomWeather';

export function weatherText(kind: keyof typeof WEATHER_LABEL, hs: number, wind: number): string {
  const l = WEATHER_LABEL[kind];
  return `${l.icon} ${l.name} · 파고 ${hs.toFixed(1)}m · 바람 ${Math.round(wind)}m/s`;
}

export function WeatherChip() {
  const { kind, hs, wind } = useWeatherUi();
  return (
    <div className="glass tabular inline-flex h-8 items-center !rounded-full px-3 text-caption text-foam" aria-live="polite">
      {weatherText(kind, hs, wind)}
    </div>
  );
}
