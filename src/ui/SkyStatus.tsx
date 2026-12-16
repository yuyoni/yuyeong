'use client';

import { useEffect, useState } from 'react';
import { player } from '@/src/game/player/playerState';
import { skyWeather } from '@/src/game/sky/skyWeather';
import { skyIsland } from '@/src/game/sky/islandState';
import { WEATHER_LABEL } from '@/src/weather/randomWeather';
import { skyRoute } from '@/src/game/sky/airRoute';

interface Snapshot {
  countryName: string;
  flag: string;
  climate: string;
  kind: keyof typeof WEATHER_LABEL;
  wind: number;
  altitude: number;
  speed: number;
  rings: number;
  treasures: number;
  onIsland: boolean;
}

const CLIMATE_NAMES: Record<string, string> = {
  oceanic: '해양성', tropical: '열대', monsoon: '몬순', arid: '건조', polar: '극지', temperate: '온대',
};

function readSnapshot(): Snapshot {
  return {
    countryName: skyWeather.countryName,
    flag: skyWeather.flag,
    climate: skyWeather.climate,
    kind: skyWeather.kind,
    wind: skyWeather.wind,
    altitude: Math.round(player.pos.y - player.waveH),
    speed: Math.round(Math.hypot(player.vel.x, player.vel.y, player.vel.z, player.drift.x, player.drift.z)),
    rings: skyRoute.rings,
    treasures: skyIsland.treasuresFound,
    onIsland: skyIsland.grounded,
  };
}

export function SkyStatus() {
  const [snapshot, setSnapshot] = useState<Snapshot>(readSnapshot);
  useEffect(() => {
    const id = window.setInterval(() => setSnapshot(readSnapshot()), 250);
    return () => window.clearInterval(id);
  }, []);

  const weather = WEATHER_LABEL[snapshot.kind];
  return (
    <div className="glass inline-flex max-w-[min(92vw,520px)] flex-col gap-1.5 px-4 py-3 text-foam">
      <div className="flex items-center gap-2 text-body font-semibold">
        <span>{snapshot.flag} {snapshot.countryName} 상공</span>
        <span className="rounded-full bg-white/10 px-2 py-0.5 text-tag text-mist">{CLIMATE_NAMES[snapshot.climate] ?? '기후'}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-foam/90">
        <span>{weather.icon} {weather.name}</span>
        <span className="text-mist">바람 {Math.round(snapshot.wind)}m/s</span>
        <span className="text-mist">고도 {snapshot.altitude}m</span>
        <span className="text-mist">속도 {snapshot.speed}m/s</span>
        <span className="text-sun">기류 고리 {snapshot.rings}</span>
        <span className="text-amber-200">보물 {snapshot.treasures}</span>
      </div>
      <p className="text-[11px] leading-4 text-mist">
        {snapshot.onIsland
          ? 'Ctrl 한 번: 지면 고정 · 다시 누르면 이륙 · WASD 걷기 · Shift 달리기 · 보물 획득'
          : 'WASD 비행 · Space 상승 · C 하강 · 하늘섬에서 Ctrl로 고정, 다시 눌러 이륙 · 보물 찾기'}
      </p>
    </div>
  );
}
