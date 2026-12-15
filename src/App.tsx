'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { input } from '@/src/input/state';
import { isDebug } from '@/src/lib/debug';
import { engine, loadStaticData, teleportOrigin } from '@/src/game/engine';
import { player } from '@/src/game/player/playerState';
import { cameraState, requestCameraSnap } from '@/src/game/player/CameraRig';
import { underwaterState } from '@/src/game/underwater/underwaterState';
import { DEFAULT_SPAWN, useGame } from '@/src/store/game';
import { useSettings } from '@/src/store/settings';
import { useQuality } from '@/src/game/quality';
import { ChatBox } from '@/src/ui/ChatBox';
import { audio } from '@/src/audio/AudioEngine';
import { weatherState } from '@/src/weather/weatherState';
import { remotePeers } from '@/src/net/peerRegistry';
import { shared } from '@/src/game/shaders/uniforms';
import { MobileControls } from '@/src/ui/MobileControls';
import { TopRightBar } from '@/src/ui/TopRightBar';
import { WeatherChip } from '@/src/ui/WeatherChip';
import { wantsTouchUi } from '@/src/input/touch';
import { DebugOverlay } from '@/src/ui/DebugOverlay';
import { Toasts } from '@/src/ui/Toasts';
import { WorldMap } from '@/src/ui/WorldMap';
import { Passport } from '@/src/ui/Passport';
import { Settings } from '@/src/ui/Settings';
import { usePanelControl } from '@/src/ui/panelControl';
import { usePassport } from '@/src/store/passport';
import type { Geo } from '@/src/world/geo';
import { randomSeed } from '@/src/game/player/appearance';

const GameCanvas = dynamic(() => import('@/src/game/GameCanvas'), { ssr: false });
const AvatarPreview = dynamic(() => import('@/src/ui/AvatarPreview').then((m) => m.AvatarPreview), { ssr: false });

function placeAt(g: Geo) {
  teleportOrigin(g, player.pos);
  player.placeAt(g);
  requestCameraSnap();
}

export default function App() {
  const screen = useGame((s) => s.screen);
  const setScreen = useGame((s) => s.setScreen);
  const profile = useGame((s) => s.profile);
  const setProfile = useGame((s) => s.setProfile);
  const [debug] = useState(isDebug);
  const [touchUi] = useState(wantsTouchUi);
  usePanelControl();

  useEffect(() => {
    if (debug) {
      // 디버그 전용 콘솔 핸들(자동 검증용)
      (window as unknown as Record<string, unknown>).__yy = { player, engine, input, useGame, useSettings, useQuality, usePassport, cameraState, underwaterState, audio, weatherState, remotePeers, shared };
    }
  }, [debug]);

  useEffect(() => {
    void loadStaticData().then(() => {
      const q = new URLSearchParams(window.location.search);
      const lat = Number(q.get('lat'));
      const lon = Number(q.get('lon'));
      const spawn = engine.spawns.find((s) => s.id === 'busan') ?? DEFAULT_SPAWN;
      let g: Geo = { lat: spawn.lat, lon: spawn.lon };
      let id = spawn.id;
      if (q.has('lat') && q.has('lon') && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90) {
        g = { lat, lon };
        id = 'shared';
      }
      useGame.getState().setSpawn(g, id);
      placeAt(g);
    });
  }, []);

  const dive = async () => {
    // 사용자 제스처 안에서 AudioContext 생성/재개
    void audio.start();
    setScreen('loading');
    const spawn = useGame.getState().spawn;
    await loadStaticData();
    await engine.world.preload(spawn, 1, (d, t) => useGame.getState().setLoadProgress(d / t));
    const sea = engine.world.findNearestSea(spawn.lon, spawn.lat);
    placeAt(sea);
    // 입력 허용은 panelControl이 screen/panels를 보고 켠다
    setScreen('playing');
  };

  return (
    <>
      <GameCanvas />
      {screen === 'start' && (
        <main className="fixed inset-0 grid place-items-center">
          <div className="text-center">
            <h1 className="anim-rise text-display font-extrabold tracking-[0.3em] text-foam">유영</h1>
            <p className="mb-4 text-body text-mist">지구의 바다를, 헤엄쳐서.</p>
            <div className="mb-4 flex flex-col items-center">
              <AvatarPreview seed={profile.ap} color={profile.color} />
              <button
                type="button"
                onClick={() => setProfile({ ap: randomSeed() })}
                className="glass -mt-2 h-9 !rounded-full px-4 text-caption font-semibold text-foam hover:bg-ocean/60"
              >
                🎲 다시 뽑기
              </button>
            </div>
            <button
              onClick={() => void dive()}
              className="h-[52px] rounded-xl bg-lagoon px-10 font-bold text-abyss hover:bg-shallow active:scale-[0.97]"
            >
              입수하기 🌊
            </button>
          </div>
        </main>
      )}
      {screen === 'loading' && (
        <div className="fixed inset-0 grid place-items-center bg-abyss/70 text-body">바다로 들어가는 중…</div>
      )}
      {screen === 'playing' && (
        <div className={`pointer-events-none fixed left-5 ${touchUi ? 'bottom-40' : 'bottom-5'}`}>
          <ChatBox />
        </div>
      )}
      {screen === 'playing' && touchUi && <MobileControls />}
      {screen === 'playing' && <TopRightBar compact={touchUi} />}
      {screen === 'playing' && (
        <div className={`pointer-events-none fixed left-5 z-10 ${debug ? 'top-40' : 'top-5'}`}>
          {/* 위치 패널(Phase 8)이 이 위에 들어간다 */}
          <WeatherChip />
        </div>
      )}
      {screen === 'playing' && (
        <>
          <WorldMap />
          <Passport />
          <Settings />
        </>
      )}
      <Toasts />
      {debug && <DebugOverlay />}
    </>
  );
}
