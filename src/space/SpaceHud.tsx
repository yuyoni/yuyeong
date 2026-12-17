'use client';
/**
 * 우주 HUD: 좌상단 비행 정보, 달토끼·일론 머스크 버튼, 레이스 초대·화면, 하단 조작 안내. 우상단 홈바는 바다와 같은 TopRightBar(realm='space')
 * 터치(compact): 좌상단 정보는 미니맵 왼쪽 작은 칩 하나(눌러서 펼치기). 펼친 내용은 홈바 아래에 놓아 버튼을 가리지 않는다.
 * 아래 버튼들은 조이스틱·조작 버튼 위(bottom-44)에 둔다.
 */
import { useEffect, useState } from 'react';
import { Camera, Car, ChevronDown, ChevronUp, MessageCircleHeart, Sparkles } from 'lucide-react';
import { anyModalOpen } from '@/src/ui/panelControl';
import { usePhoto } from './moonRabbits/rabbitState';
import { startRabbitPhoto, talkToRabbits } from './moonRabbits/actions';
import { PhotoOverlay } from './moonRabbits/PhotoOverlay';
import { useElon } from './mars/elonState';
import { closeOffer, startRace, talkToElon } from './mars/actions';
import { TeslaRace } from './mars/race/TeslaRace';
import { SpaceNav } from './map/SpaceNav';
import { groundName } from './SpaceClickTargets';
import { RhythmGame } from './rhythm/RhythmGame';
import { PhotoBooth } from './rhythm/PhotoBooth';
import { iAmChampion, useRhythm } from './rhythm/rhythmStore';
import { openBooth, rhythmActive, startRhythm, useRhythmUi } from './rhythm/rhythmUi';
import { TESLA_BIKINI_SCORE, TESLA_CAP_SCORE, useRewards } from '@/src/store/rewards';
import { useWakppu } from './wakppu/wakppuState';
import { WAKPPU_TYPES } from './wakppu/wakppuTypes';
import { useStarbook } from '@/src/store/starbook';
import { CONSTELLATIONS } from './constellations';
import { useGame } from '@/src/store/game';
import { useSpaceHud } from './hudStore';

const fmt = (n: number): string => n.toLocaleString('ko-KR');
/** 터치 화면 기준 위치: 홈바 여백(TopRightBar 패딩과 같게), 홈바 아래(미니맵 115 + 간격 + 버튼 줄) */
const TOUCH_TOP = 'top-[max(12px,env(safe-area-inset-top))]';
const TOUCH_BELOW_BAR = 'top-[calc(max(12px,env(safe-area-inset-top))+212px)]';
const WALK_NAME = { mars: '🔴 화성', wakppu: '🫧 왁뿌 행성', rhythm: '🎵 리듬 행성', moon: '🌙 달' } as const;
const walkName = (w: string): string => WALK_NAME[w as keyof typeof WALK_NAME] ?? WALK_NAME.moon;

function fmtGeo(lat: number, lon: number): string {
  const ns = lat >= 0 ? '북위' : '남위';
  const ew = lon >= 0 ? '동경' : '서경';
  return `${ns} ${Math.abs(lat).toFixed(1)}° · ${ew} ${Math.abs(lon).toFixed(1)}°`;
}

export function SpaceHud({ compact }: { compact: boolean }) {
  const hud = useSpaceHud();
  const foundCount = useStarbook((s) => s.found.length);
  const rabbitNear = usePhoto((s) => s.near);
  const rabbitKm = usePhoto((s) => s.km);
  const photoPhase = usePhoto((s) => s.phase);
  const wakKm = useWakppu((s) => s.km);
  const wakZone = useWakppu((s) => s.zone);
  const elonNear = useElon((s) => s.near);
  const elonKm = useElon((s) => s.km);
  const offer = useElon((s) => s.offer);
  const racing = useElon((s) => s.race);
  const raceBest = useRewards((s) => s.raceBest);
  const hasCap = useRewards((s) => s.teslaCap);
  const hasBikini = useRewards((s) => s.teslaBikini);
  const rhNear = useRhythmUi((s) => s.near);
  const rhKm = useRhythmUi((s) => s.km);
  const rhBusy = useRhythmUi((s) => s.game || s.booth);
  const rhChamp = useRhythm((s) => s.total);
  const amChamp = useRhythm((s) => iAmChampion(s));
  const [open, setOpen] = useState(false);
  const bottom = compact ? 'bottom-44' : 'bottom-16';
  // E: 달토끼·일론에게 말 걸기, F: 토끼와 사진 / 일론 옆이면 테슬라 레이스(각자 가까울 때만 동작)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.code !== 'KeyE' && e.code !== 'KeyF' && e.code !== 'KeyG') || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target;
      if (t instanceof HTMLElement && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      const g = useGame.getState();
      if (anyModalOpen(g.panels) || g.panels.chat) return;
      e.preventDefault();
      if (useElon.getState().race || rhythmActive()) return;
      // 리듬 행성 무대: E·F = 리듬 게임, G = 금메달 사진(1등만)
      if (useRhythmUi.getState().near) {
        if (e.code === 'KeyG') {
          if (iAmChampion(useRhythm.getState())) openBooth();
        } else startRhythm();
        return;
      }
      if (e.code === 'KeyG') return;
      if (e.code === 'KeyE') {
        talkToRabbits();
        talkToElon();
      } else if (useElon.getState().near) startRace();
      else startRabbitPhoto();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  /** 별자리 조각 + 가 볼 곳까지 거리(데스크톱 좌상단 / 터치는 펼쳤을 때) */
  const targets = (
    <div className="glass px-4 py-3 text-caption text-foam tabular">
      <div className="mb-1 flex items-center gap-1.5 font-bold">
        <Sparkles size={14} className="text-sun" /> 별자리 {foundCount} / {CONSTELLATIONS.length}
      </div>
      {hud.fragmentId ? (
        <div className="text-mist">
          가까운 조각: <span className="text-sun">{hud.fragmentName}</span> · {fmt(hud.fragmentKm)} km
        </div>
      ) : (
        <div className="text-sun">도감을 모두 채웠어요 🌌</div>
      )}
      {!rabbitNear && <div className="mt-1 text-mist">🐰 달토끼까지 {fmt(rabbitKm)} km</div>}
      {!elonNear && <div className="text-mist">🚀 일론 머스크(화성)까지 {fmt(elonKm)} km</div>}
      {hud.walkOn !== 'wakppu' && <div className="text-mist">🫧 왁뿌 행성까지 {fmt(wakKm)} km</div>}
      {!rhNear && (
        <div className="text-mist">
          🎵 리듬 행성까지 {fmt(rhKm)} km{rhChamp ? ` · 1등 ${rhChamp.who === 'me' ? '나' : rhChamp.name}` : ''}
        </div>
      )}
    </div>
  );
  return (
    <>
      {compact ? (
        <>
          {/* 미니맵(115px) 왼쪽 칩: 핵심만. 누르면 홈바 아래에 자세히 */}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className={`glass fixed left-3 ${TOUCH_TOP} z-10 max-w-[calc(100vw-160px)] px-3 py-2 text-left text-caption text-foam tabular`}
          >
            <div className="flex items-center gap-1 font-bold">
              🌌 {hud.walkOn ? walkName(hud.walkOn) : `${fmt(hud.speedKps)} km/s`}
              {open ? <ChevronUp size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}
            </div>
            {hud.autoTarget ? (
              <div className="truncate font-bold text-sun">🚀 {groundName(hud.autoTarget)} 자동 돌진</div>
            ) : hud.cruising ? (
              <div className="font-bold text-sun">🚀 돌진 중</div>
            ) : hud.walkOn === 'wakppu' && wakZone >= 0 ? (
              <div className="truncate text-sun">
                {WAKPPU_TYPES[wakZone].emoji} {WAKPPU_TYPES[wakZone].name} 왁뿌 위
              </div>
            ) : hud.sprinting ? (
              <div className="text-sun">🐇 질주 중</div>
            ) : (
              hud.nearEarth && <div className="text-sun">대기권이 가까워요</div>
            )}
            <div className="flex items-center gap-1 text-mist">
              <Sparkles size={12} className="text-sun" /> 별자리 {foundCount} / {CONSTELLATIONS.length}
            </div>
          </button>
          {open && (
            <div className={`pointer-events-none fixed left-3 ${TOUCH_BELOW_BAR} z-10 max-w-[calc(100vw-24px)]`}>
              <div className="glass mb-2 px-4 py-3 text-caption text-foam tabular">
                {!hud.walkOn && <div>고도 {fmt(hud.altKm)} km</div>}
                <div>속도 {fmt(hud.speedKps)} km/s</div>
                <div className="text-mist">아래: {fmtGeo(hud.lat, hud.lon)}</div>
              </div>
              {targets}
            </div>
          )}
        </>
      ) : (
        <div className="pointer-events-none fixed left-5 top-5 z-10">
          <div className="glass px-4 py-3 text-caption text-foam tabular">
            <div className="mb-1 text-body font-bold">🌌 우주</div>
            {!hud.walkOn && <div>고도 {fmt(hud.altKm)} km</div>}
            <div>속도 {fmt(hud.speedKps)} km/s</div>
            <div className="text-mist">아래: {fmtGeo(hud.lat, hud.lon)}</div>
            {hud.autoTarget ? (
              <div className="mt-1 font-bold text-sun">🚀 {groundName(hud.autoTarget)}(으)로 자동 돌진 · Q나 S로 멈추기</div>
            ) : (
              hud.cruising && <div className="mt-1 font-bold text-sun">🚀 돌진 중 · Q로 멈추기</div>
            )}
            {hud.walkOn && (
              <div className="mt-1 font-bold text-sun">
                {hud.walkOn === 'wakppu' && wakZone >= 0 && (
                  <div>
                    {WAKPPU_TYPES[wakZone].emoji} {WAKPPU_TYPES[wakZone].name} 왁뿌 위 · 걸으면 빠지직!
                  </div>
                )}
                {hud.sprinting
                  ? '🐇 질주 중 · Q로 멈추기'
                  : `${walkName(hud.walkOn)} 위를 걷는 중 · Q 질주 · Space 점프 · 꾹 누르면 우주로`}
              </div>
            )}
            {hud.nearEarth && <div className="mt-1 text-sun">대기권이 가까워요</div>}
          </div>
          <div className="mt-2">{targets}</div>
        </div>
      )}
      {rabbitNear && photoPhase === 'idle' && (
        <div className={`pointer-events-none fixed inset-x-0 ${bottom} z-20 flex justify-center gap-2`}>
          <button type="button" onClick={talkToRabbits} className="glass pointer-events-auto flex h-11 items-center gap-2 !rounded-full px-4 text-body font-bold text-foam hover:bg-ocean/60">
            <MessageCircleHeart size={18} className="text-[#ffb3c1]" /> 말 걸기{compact ? '' : ' (E)'}
          </button>
          <button type="button" onClick={startRabbitPhoto} className="pointer-events-auto flex h-11 items-center gap-2 rounded-full bg-[#ffb3c1] px-4 text-body font-bold text-abyss hover:bg-[#ffc8d3]">
            <Camera size={18} /> 같이 사진 찍기{compact ? '' : ' (F)'}
          </button>
        </div>
      )}
      {elonNear && !offer && !racing && (
        <div className={`pointer-events-none fixed inset-x-0 ${bottom} z-20 flex justify-center gap-2`}>
          <button type="button" onClick={talkToElon} className="glass pointer-events-auto flex h-11 items-center gap-2 !rounded-full px-4 text-body font-bold text-foam hover:bg-ocean/60">
            <MessageCircleHeart size={18} className="text-[#ff9b7a]" /> 말 걸기{compact ? '' : ' (E)'}
          </button>
          <button type="button" onClick={startRace} className="pointer-events-auto flex h-11 items-center gap-2 rounded-full bg-[#E31937] px-4 text-body font-bold text-white hover:brightness-110">
            <Car size={18} /> 테슬라 레이스{compact ? '' : ' (F)'}
          </button>
        </div>
      )}
      {offer && !racing && (
        <div className={`fixed inset-x-0 ${bottom} z-30 flex justify-center px-4`}>
          <div className="glass w-[min(92vw,420px)] px-5 py-4 text-foam">
            <div className="text-body font-bold">🚀 일론 머스크</div>
            <p className="mt-1 text-body">
              화성 갈끄니까~ 온 김에 테슬라 레이스 한 판 할래? 갈수록 빨라져! {fmt(TESLA_CAP_SCORE)}점 넘기면 <b className="text-[#ff8a8a]">테슬라 로고 수모</b>, {fmt(TESLA_BIKINI_SCORE)}점 넘기면{' '}
              <b className="text-[#ff8a8a]">테슬라 비키니</b> 줄게!
            </p>
            <p className="mt-1 text-caption text-mist">{hasBikini ? `👙 비키니 받음 · 최고 ${fmt(raceBest)}점` : hasCap ? `🏆 수모 받음 · 최고 ${fmt(raceBest)}점` : raceBest > 0 ? `최고 ${fmt(raceBest)}점` : '← → 로 바위를 피하고 ⚡배터리를 주워요'}</p>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={startRace} className="h-10 flex-1 rounded-xl bg-[#E31937] text-body font-bold text-white hover:brightness-110">
                레이스 시작{compact ? '' : ' (F)'}
              </button>
              <button type="button" onClick={closeOffer} className="glass h-10 !rounded-xl px-4 text-body font-semibold text-foam hover:bg-ocean/60">
                다음에
              </button>
            </div>
          </div>
        </div>
      )}
      {rhNear && !rhBusy && (
        <div className={`pointer-events-none fixed inset-x-0 ${bottom} z-20 flex justify-center gap-2`}>
          <button type="button" onClick={startRhythm} className="pointer-events-auto flex h-11 items-center gap-2 rounded-full bg-[#9b6bff] px-4 text-body font-bold text-white hover:brightness-110">
            🎵 리듬 게임{compact ? '' : ' (F)'}
          </button>
          {amChamp && (
            <button type="button" onClick={openBooth} className="pointer-events-auto flex h-11 items-center gap-2 rounded-full bg-[#ffc83a] px-4 text-body font-bold text-abyss hover:brightness-110">
              🥇 금메달 사진{compact ? '' : ' (G)'}
            </button>
          )}
        </div>
      )}
      <SpaceNav compact={compact} />
      <RhythmGame />
      <PhotoBooth />
      <TeslaRace />
      <PhotoOverlay />
      {!compact && (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-10 flex justify-center">
          <div className="glass px-4 py-2 text-caption text-mist">
            WASD 이동 · 드래그 시점 · Space/C 위/아래 · Shift 부스트 · Q 돌진 · 달에 내려 걷기 · 1~4 이모트 · Enter 채팅 · 별자리 조각 수집 (B) · 행성을 누르면 돌진 · M 우주 지도 · 달 토끼 · 화성 일론 · 왁뿌 바사삭 · 리듬 행성
          </div>
        </div>
      )}
    </>
  );
}
