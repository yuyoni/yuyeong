'use client';
/** 우주 HUD: 좌상단 비행 정보, 우상단 복귀/설정 버튼, 하단 조작 안내 */
import { useEffect } from 'react';
import { Camera, Globe, MessageCircleHeart, Settings, Sparkles } from 'lucide-react';
import { anyModalOpen } from '@/src/ui/panelControl';
import { usePhoto } from './moonRabbits/rabbitState';
import { startRabbitPhoto, talkToRabbits } from './moonRabbits/actions';
import { PhotoOverlay } from './moonRabbits/PhotoOverlay';
import { useStarbook } from '@/src/store/starbook';
import { CONSTELLATIONS } from './constellations';
import { useGame } from '@/src/store/game';
import { useNet } from '@/src/store/net';
import { IconButton } from '@/src/ui/components/controls';
import { returnToEarth } from './realm';
import { useSpaceHud } from './hudStore';

const fmt = (n: number): string => n.toLocaleString('ko-KR');

function fmtGeo(lat: number, lon: number): string {
  const ns = lat >= 0 ? '북위' : '남위';
  const ew = lon >= 0 ? '동경' : '서경';
  return `${ns} ${Math.abs(lat).toFixed(1)}° · ${ew} ${Math.abs(lon).toFixed(1)}°`;
}

export function SpaceHud({ compact }: { compact: boolean }) {
  const hud = useSpaceHud();
  const settingsOpen = useGame((s) => s.panels.settings);
  const starbookOpen = useGame((s) => s.panels.starbook);
  const foundCount = useStarbook((s) => s.found.length);
  const rabbitNear = usePhoto((s) => s.near);
  const rabbitKm = usePhoto((s) => s.km);
  const photoPhase = usePhoto((s) => s.phase);
  // E: 달토끼에게 말 걸기, F: 같이 사진
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.code !== 'KeyE' && e.code !== 'KeyF') || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target;
      if (t instanceof HTMLElement && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      const g = useGame.getState();
      if (anyModalOpen(g.panels) || g.panels.chat) return;
      e.preventDefault();
      if (e.code === 'KeyE') talkToRabbits();
      else startRabbitPhoto();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const togglePanel = useGame((s) => s.togglePanel);
  const status = useNet((s) => s.status);
  const peers = useNet((s) => s.peerCount);
  const inSpace = useNet((s) => s.spaceCount);
  return (
    <>
      <div className="pointer-events-none fixed left-5 top-5 z-10">
        <div className="glass px-4 py-3 text-caption text-foam tabular">
          <div className="mb-1 text-body font-bold">🌌 우주</div>
          {!hud.onMoon && <div>고도 {fmt(hud.altKm)} km</div>}
          <div>속도 {fmt(hud.speedKps)} km/s</div>
          <div className="text-mist">아래: {fmtGeo(hud.lat, hud.lon)}</div>
          {hud.cruising && <div className="mt-1 font-bold text-sun">🚀 돌진 중 · Q로 멈추기</div>}
          {hud.onMoon && <div className="mt-1 font-bold text-sun">{hud.sprinting ? '🐇 질주 중 · Q로 멈추기' : '🌙 달 위를 걷는 중 · Q 질주 · Space 점프 · 꾹 누르면 우주로'}</div>}
          {hud.nearEarth && <div className="mt-1 text-sun">대기권이 가까워요</div>}
        </div>
        <div className="glass mt-2 px-4 py-3 text-caption text-foam tabular">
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
        </div>
      </div>
      <div className="pointer-events-none fixed right-0 top-0 z-10 flex items-center gap-1.5 p-[max(12px,env(safe-area-inset-top))] sm:p-5">
        <div className="glass flex h-9 items-center gap-2 !rounded-[10px] px-3 text-caption text-foam">
          <span className={`inline-block h-2 w-2 rounded-full ${status === 'connected' ? 'bg-kelp' : status === 'searching' ? 'bg-sun anim-pulse' : 'bg-mist'}`} />
          {status === 'searching' ? '우주를 찾는 중…' : `우주 ${inSpace}명 · 바다 ${peers - inSpace}명`}
        </div>
        <button
          type="button"
          disabled={photoPhase !== 'idle'}
          onClick={() => void returnToEarth()}
          className="glass pointer-events-auto flex h-9 items-center gap-2 !rounded-[10px] px-3 text-caption font-semibold text-foam hover:bg-ocean/60"
        >
          <Globe size={16} />
          지구로 돌아가기{compact ? '' : ' (R)'}
        </button>
        <IconButton label="별자리 도감 (B)" active={starbookOpen} onClick={() => togglePanel('starbook')}>
          <Sparkles size={18} />
        </IconButton>
        <IconButton label="설정 (Esc)" active={settingsOpen} onClick={() => togglePanel('settings')}>
          <Settings size={18} />
        </IconButton>
      </div>
      {rabbitNear && photoPhase === 'idle' && (
        <div className="pointer-events-none fixed inset-x-0 bottom-16 z-20 flex justify-center gap-2">
          <button type="button" onClick={talkToRabbits} className="glass pointer-events-auto flex h-11 items-center gap-2 !rounded-full px-4 text-body font-bold text-foam hover:bg-ocean/60">
            <MessageCircleHeart size={18} className="text-[#ffb3c1]" /> 말 걸기{compact ? '' : ' (E)'}
          </button>
          <button type="button" onClick={startRabbitPhoto} className="pointer-events-auto flex h-11 items-center gap-2 rounded-full bg-[#ffb3c1] px-4 text-body font-bold text-abyss hover:bg-[#ffc8d3]">
            <Camera size={18} /> 같이 사진 찍기{compact ? '' : ' (F)'}
          </button>
        </div>
      )}
      <PhotoOverlay />
      {!compact && (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-10 flex justify-center">
          <div className="glass px-4 py-2 text-caption text-mist">
            WASD 이동 · 드래그 시점 · Space/C 위/아래 · Shift 부스트 · Q 돌진 · 달에 내려 걷기 · 1~4 이모트 · Enter 채팅 · 별자리 조각 수집 (B) · 달에 토끼가 있어요
          </div>
        </div>
      )}
    </>
  );
}
