'use client';
/**
 * 날씨 칩: "🌧️ 비 · 파고 1.8m · 바람 8m/s ↗" (초당 2회 갱신되는 요약 store).
 * 화살표는 바람이 불어가는 방향을 카메라 기준으로 돌려 화면상 방향을 보여 준다(초당 5회).
 * 입력 없이 2초 이상 표류 중이면 아래에 "🍃 바람에 떠밀리는 중".
 */
import { useEffect, useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { useWeatherUi, weatherState } from '@/src/weather/weatherState';
import { WEATHER_LABEL } from '@/src/weather/randomWeather';
import { input } from '@/src/input/state';
import { player } from '@/src/game/player/playerState';
import { DRIFT, screenArrowAngle } from '@/src/game/player/drift';

export function weatherText(kind: keyof typeof WEATHER_LABEL, hs: number, wind: number): string {
  const l = WEATHER_LABEL[kind];
  return `${l.icon} ${l.name} · 파고 ${hs.toFixed(1)}m · 바람 ${Math.round(wind)}m/s`;
}

export function WeatherChip() {
  const { kind, hs, wind } = useWeatherUi();
  const arrowRef = useRef<SVGSVGElement>(null);
  const [drifting, setDrifting] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => {
      const a = screenArrowAngle(weatherState.current.windDir, input.yaw);
      if (arrowRef.current) arrowRef.current.style.transform = `rotate(${a}rad)`;
      setDrifting(player.driftIdleSec >= DRIFT.captionSec);
    }, 200);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div>
      <div className="glass tabular inline-flex h-8 items-center gap-1.5 !rounded-full px-3 text-caption text-foam" aria-live="polite">
        {weatherText(kind, hs, wind)}
        <ArrowUp ref={arrowRef} size={14} strokeWidth={2.2} aria-label="화면 기준 바람 방향" className="transition-transform duration-200" />
      </div>
      {drifting && <p className="anim-slide-in mt-2 pl-1 text-caption text-mist drop-shadow">🍃 바람에 떠밀리는 중</p>}
    </div>
  );
}
