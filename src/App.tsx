'use client';

import { spawnsNear } from '@/src/game/creatures/spawn';
import { worldSpawnEnv } from '@/src/game/creatures/worldEnv';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useState } from 'react';
import { input } from '@/src/input/state';
import { debugState, isDebug } from '@/src/lib/debug';
import { camPitchFromDeg, parseDebugView, type DebugView } from '@/src/lib/debugParams';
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
import { decorStats } from '@/src/game/terrain/SeabedDecor';
import { creatureDebug, creatureStats, creatureTarget } from '@/src/game/creatures/Creatures';
import { CatchGame, CatchPrompt, startCatch, useCatch } from '@/src/ui/CatchGame';
import { useDex } from '@/src/store/dex';
import { bubbleApi } from '@/src/game/underwater/Bubbles';
import { MobileControls } from '@/src/ui/MobileControls';
import { TopRightBar } from '@/src/ui/TopRightBar';
import { WeatherChip } from '@/src/ui/WeatherChip';
import { DeepCaption } from '@/src/ui/DeepCaption';
import { wantsTouchUi } from '@/src/input/touch';
import { DebugOverlay } from '@/src/ui/DebugOverlay';
import { NetDebugPanel } from '@/src/ui/NetDebugPanel';
import { net } from '@/src/net/NetClient';
import { Toasts } from '@/src/ui/Toasts';
import { WorldMap } from '@/src/ui/WorldMap';
import { SpaceMap } from '@/src/space/map/SpaceMap';
import { Passport } from '@/src/ui/Passport';
import { Settings } from '@/src/ui/Settings';
import { Dex } from '@/src/ui/Dex';
import { HomeConfirm } from '@/src/ui/HomeConfirm';
import { HeadingStrip } from '@/src/ui/HeadingStrip';
import { loadLastPosition, saveLastPosition } from '@/src/game/lastPosition';
import { anyModalOpen, usePanelControl } from '@/src/ui/panelControl';
import { usePassport } from '@/src/store/passport';
import type { Geo } from '@/src/world/geo';
import { lookKey } from '@/src/game/player/appearance';
import { wakppuRt } from '@/src/space/wakppu/wakppuState';
import { rhythmActive } from '@/src/space/rhythm/rhythmUi';
import { CharacterPanel } from '@/src/ui/CharacterPanel';
import { resolveRandomSpawn, spawnToastTitle } from '@/src/game/spawn';
import type { SpawnOption } from '@/src/store/game';
import { FLOAT_OFFSET } from '@/src/game/player/PlayerController';
import { SkyStatus } from '@/src/ui/SkyStatus';
import { resetSkyRoute } from '@/src/game/sky/airRoute';
import { spaceFlight, useRealm } from '@/src/space/flightState';
import { launchToSpace, returnToEarth } from '@/src/space/realm';
import { photoActive } from '@/src/space/moonRabbits/rabbitState';
import { raceActive, useElon } from '@/src/space/mars/elonState';
import { useRewards } from '@/src/store/rewards';
import { useStarbook } from '@/src/store/starbook';
import { RealmFade } from '@/src/space/RealmFade';
import { SpaceHud } from '@/src/space/SpaceHud';

/** 출발지 드롭다운 값: 'random' | spawns.json id | 'shared' | 'last' */
const RANDOM_ID = 'random';
const LAST_ID = 'last';

const GameCanvas = dynamic(() => import('@/src/game/GameCanvas'), { ssr: false });
const AvatarScene = dynamic(() => import('@/src/ui/debug/AvatarScene').then((m) => m.AvatarScene), { ssr: false });
const AvatarPreview = dynamic(() => import('@/src/ui/AvatarPreview').then((m) => m.AvatarPreview), { ssr: false });

function placeAt(g: Geo) {
  teleportOrigin(g, player.pos);
  player.placeAt(g);
  requestCameraSnap();
}

export default function App() {
  const [view] = useState(() => (typeof window === 'undefined' ? null : parseDebugView(window.location.search)));
  if (view?.scene === 'avatar') return <AvatarScene initialSeed={view.seed} />;
  return <Game />;
}

/** 시작 화면에서 고른 목적지: 바다로 입수 / 하늘로 날기 / 우주로 출발(고른 출발지 상공) */
export type Entry = 'ocean' | 'sky' | 'space';

async function diveNow(view: DebugView | null, entry: Entry = 'ocean') {
  const mode: 'sea' | 'sky' = entry === 'sky' ? 'sky' : 'sea';
  // 사용자 제스처 안에서 AudioContext 생성/재개
  void audio.start();
  const game = useGame.getState();
  game.setEntry(entry);
  game.setScreen('loading');
  await loadStaticData();
  const random = useGame.getState().spawnId === RANDOM_ID;
  const spawn = random ? await resolveRandomSpawn() : useGame.getState().spawn;
  await engine.world.preload(spawn, 1, (d, t) => useGame.getState().setLoadProgress(d / t));
  // 디버그 시각 검증은 해안 가까운 얕은 바다도 그대로 쓴다(기본은 해안에서 1.5px 이상)
  const sea = engine.world.findNearestSea(spawn.lon, spawn.lat, view ? 0.3 : 1.5);
  placeAt(sea);
  player.skyMode = mode === 'sky';
  if (player.skyMode) {
    resetSkyRoute();
    player.airborne = true;
    player.pos.y = player.waveH + 28;
    player.vel.x = player.vel.y = player.vel.z = 0;
  }
  // 디버그 시각 검증: 깊이·카메라 피치·시각 고정
  if (view) {
    if (view.time !== null) debugState.timeOverride = view.time;
    debugState.holdDepth = view.depth;
    if (view.pitchDeg !== null) input.pitch = camPitchFromDeg(view.pitchDeg);
    if (view.yawDeg !== null) input.yaw = (view.yawDeg * Math.PI) / 180;
  }
  // 우주로 바로 갈 때는 바다 장면이 비치지 않게 페이드부터 덮는다
  if (entry === 'space') useRealm.setState({ fading: true });
  // 입력 허용은 panelControl이 screen/panels를 보고 켠다
  useGame.getState().setScreen('playing');
  if (entry === 'space') {
    await launchToSpace();
    return;
  }
  if (random) {
    if (mode === 'sky') useGame.getState().pushToast({ title: '하늘 유영을 시작했어요', sub: '바람을 타고 나라 상공을 탐험해 보세요', key: 'spawn', ttl: 5000 });
    else useGame.getState().pushToast({ title: spawnToastTitle(sea), key: 'spawn', ttl: 5000 });
  }
}

function Game() {
  const screen = useGame((s) => s.screen);
  const profile = useGame((s) => s.profile);
  const [debug] = useState(isDebug);
  const [netDebug] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('netdebug') === '1');
  const [view] = useState(() => (typeof window === 'undefined' ? null : parseDebugView(window.location.search)));
  const [touchUi] = useState(wantsTouchUi);
  const [flightMode, setFlightMode] = useState<'sea' | 'sky'>('sea');
  const spawnId = useGame((s) => s.spawnId);
  const [spawns, setSpawns] = useState<SpawnOption[]>([]);
  const [sharedGeo, setSharedGeo] = useState<Geo | null>(null);
  const [lastGeo, setLastGeo] = useState<Geo | null>(null);
  const headingStrip = useSettings((s) => s.headingStrip);
  usePanelControl();
  const realm = useRealm((s) => s.realm);

  // 시작 화면이 될 때마다 마지막 위치를 다시 읽는다(메인 메뉴로 돌아온 직후 포함)
  useEffect(() => {
    const read = () => {
      const l = loadLastPosition();
      setLastGeo(l ? { lat: l.lat, lon: l.lon } : null);
    };
    const t = window.setTimeout(read, 0);
    const off = useGame.subscribe(
      (s) => s.screen,
      (sc) => {
        if (sc === 'start') read();
      },
    );
    return () => {
      window.clearTimeout(t);
      off();
    };
  }, []);

  // 플레이 중 페이지를 떠나면 위치 저장
  useEffect(() => {
    const onHide = () => {
      if (useGame.getState().screen === 'playing') saveLastPosition(player.geo);
    };
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, []);

  useEffect(() => {
    if (debug || netDebug) {
      // 디버그 전용 콘솔 핸들(자동 검증용)
      (window as unknown as Record<string, unknown>).__yy = { player, engine, input, useGame, useSettings, useQuality, usePassport, cameraState, underwaterState, audio, weatherState, remotePeers, shared, decorStats, creatureStats, creatureList: () => creatureDebug.list(), creatureTarget, useCatch, startCatch, useDex, bubbleApi, net, spaceFlight, useStarbook, wakppuRt, useElon, useRewards,
        // 디버그: 지금 위치 주변 바다생물 스폰(Phase A)
        creaturesNear: () => spawnsNear(player.geo.lat, player.geo.lon, Date.now(), worldSpawnEnv(engine.world)) };
    }
  }, [debug, netDebug]);

  useEffect(() => {
    void loadStaticData().then(() => {
      const q = new URLSearchParams(window.location.search);
      const lat = Number(q.get('lat'));
      const lon = Number(q.get('lon'));
      setSpawns(engine.spawns);
      // 기본은 랜덤 출발(배경 장면은 부산), ?lat=&lon=이 있으면 그 좌표가 우선
      const spawn = engine.spawns.find((s) => s.id === DEFAULT_SPAWN.id) ?? DEFAULT_SPAWN;
      let g: Geo = { lat: spawn.lat, lon: spawn.lon };
      let id = RANDOM_ID;
      if (q.has('lat') && q.has('lon') && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90) {
        g = { lat, lon };
        id = 'shared';
        setSharedGeo(g);
      }
      useGame.getState().setSpawn(g, id);
      placeAt(g);
      if (view?.autostart) void diveNow(view, 'ocean');
    });
  }, [view]);

  const entry = useGame((s) => s.entry);
  const dive = (to: Entry) => {
    setFlightMode(to === 'sky' ? 'sky' : 'sea');
    void diveNow(view, to);
  };
  const setOceanFlightMode = useCallback((mode: 'sea' | 'sky') => {
    setFlightMode(mode);
    player.skyMode = mode === 'sky';
    player.airborne = player.skyMode;
    player.cruising = false;
    player.vel.x = player.vel.y = player.vel.z = 0;
    player.pos.y = player.waveH + (mode === 'sky' ? 28 : FLOAT_OFFSET);
  }, []);

  const cycleTravelMode = useCallback(() => {
    if (spaceFlight.busy) return;
    if (realm === 'space') {
      void returnToEarth().then(() => setFlightMode('sea'));
      return;
    }
    if (flightMode === 'sea') {
      setOceanFlightMode('sky');
      return;
    }
    // Keep the current sky scene visible under the transition fade. Switching
    // to sea before launchToSpace completes causes a brief ocean flash.
    void launchToSpace();
  }, [flightMode, realm, setOceanFlightMode]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.code !== 'KeyR' && event.key.toLowerCase() !== 'r') || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      const game = useGame.getState();
      if (game.screen !== 'playing' || anyModalOpen(game.panels) || game.panels.chat || photoActive() || raceActive() || rhythmActive() || spaceFlight.busy) return;
      event.preventDefault();
      cycleTravelMode();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [cycleTravelMode]);

  return (
    <>
      <GameCanvas />
      {screen === 'start' && (
        <main className="fixed inset-0 grid place-items-center">
          <div className="w-full max-w-[460px] px-4 text-center">
            <h1 className="anim-rise text-display font-extrabold tracking-[0.3em] text-foam">유영</h1>
            <p className="mb-4 text-body text-mist">지구의 바다를, 헤엄쳐서.</p>
            <div className="mb-4 flex flex-col items-center">
              <AvatarPreview seed={lookKey(profile.look)} color={profile.color} />
              <button
                type="button"
                onClick={() => useGame.getState().togglePanel('character', true)}
                className="glass -mt-2 h-9 !rounded-full px-4 text-caption font-semibold text-foam hover:bg-ocean/60"
              >
                👕 캐릭터 꾸미기
              </button>
            </div>
            <label className="mb-3 block">
              <span className="sr-only">출발 해변</span>
              <select
                value={spawnId}
                onChange={(e) => {
                  const id = e.target.value;
                  const b = spawns.find((x) => x.id === id);
                  const g =
                    id === 'shared' && sharedGeo
                      ? sharedGeo
                      : id === LAST_ID && lastGeo
                        ? lastGeo
                        : b
                          ? { lat: b.lat, lon: b.lon }
                          : useGame.getState().spawn;
                  useGame.getState().setSpawn(g, id);
                  if (b || id === 'shared' || id === LAST_ID) placeAt(g);
                }}
                aria-label="출발 해변"
                className="glass h-10 w-[240px] px-3 text-body text-foam focus:outline-none [&>option]:bg-deep [&>option]:text-foam"
              >
                <option value={RANDOM_ID}>🎲 랜덤</option>
                {lastGeo && <option value={LAST_ID}>📍 마지막 위치에서 이어서</option>}
                {sharedGeo && <option value="shared">📍 공유받은 위치</option>}
                {spawns.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            {/* 좁은 화면(폰): 세 버튼이 화면 폭을 나눠 쓴다 */}
            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={() => dive('ocean')}
                className="h-[52px] min-w-0 flex-1 rounded-xl px-1 max-sm:text-caption sm:w-[132px] sm:flex-none bg-lagoon font-bold text-abyss hover:bg-shallow active:scale-[0.97]"
              >
                바다로 입수 🌊
              </button>
              <button
                type="button"
                onClick={() => dive('sky')}
                className="h-[52px] min-w-0 flex-1 rounded-xl px-1 max-sm:text-caption sm:w-[132px] sm:flex-none border border-foam/40 bg-deep/80 font-bold text-foam hover:bg-ocean active:scale-[0.97]"
              >
                하늘로 날기 ☁️
              </button>
              <button
                type="button"
                onClick={() => dive('space')}
                className="h-[52px] min-w-0 flex-1 rounded-xl px-1 max-sm:text-caption sm:w-[132px] sm:flex-none border border-sun/50 bg-deep/80 font-bold text-foam hover:bg-ocean active:scale-[0.97]"
              >
                우주로 출발 🚀
              </button>
            </div>
            <p className="mt-2 text-caption text-mist">하늘과 우주는 고른 출발지 바로 위에서 시작해요. 언제든 R로 바다 → 하늘 → 우주를 오갈 수 있어요</p>
          </div>
        </main>
      )}
      {screen === 'loading' && (
        <div className="fixed inset-0 grid place-items-center bg-abyss/70 text-body">
          {entry === 'space' ? '우주로 올라가는 중…' : entry === 'sky' ? '하늘로 올라가는 중…' : '바다로 들어가는 중…'}
        </div>
      )}
      {screen === 'playing' && (
        <div className={`pointer-events-none fixed left-5 z-20 ${touchUi ? 'bottom-40' : realm === 'space' ? 'bottom-16' : 'bottom-5'}`}>
          <ChatBox />
        </div>
      )}
      {screen === 'playing' && touchUi && <MobileControls />}
      {screen === 'playing' && <TopRightBar compact={touchUi} realm={realm} skyMode={flightMode === 'sky'} onCycleRealm={cycleTravelMode} />}
      {screen === 'playing' && realm === 'space' && <SpaceHud compact={touchUi} />}
      {screen === 'playing' && realm === 'ocean' && headingStrip && !touchUi && <HeadingStrip />}
      {screen === 'playing' && realm === 'ocean' && flightMode === 'sea' && <CatchPrompt compact={touchUi} />}
      {screen === 'playing' && <CatchGame />}
      {screen === 'playing' && realm === 'ocean' && (
        <div className={`pointer-events-none fixed left-5 z-10 ${debug ? 'top-40' : 'top-5'}`}>
          {/* 위치 패널(Phase 8)이 이 위에 들어간다 */}
          {flightMode === 'sky' ? <SkyStatus /> : <WeatherChip />}
          {flightMode === 'sea' && <DeepCaption />}
        </div>
      )}
      {screen === 'playing' && (
        <>
          <WorldMap />
          <SpaceMap />
          <Passport />
          <Dex />
          <Settings />
          <HomeConfirm />
        </>
      )}
      {(screen === 'start' || screen === 'playing') && <CharacterPanel />}
      <Toasts />
      <RealmFade />
      {debug && <DebugOverlay />}
      {netDebug && screen === 'playing' && <NetDebugPanel />}
    </>
  );
}
