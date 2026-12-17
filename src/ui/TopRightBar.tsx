'use client';
/**
 * 우측 상단 홈바: 세계 미니맵 + 바로 아래 줄(메인으로, 주변 N명, 위치 공유/우주로/지도/캐릭터/여권/별자리 도감/설정/도움말).
 * 우주에서도 같은 줄을 쓴다(realm='space'): 미니맵·나침반·위치 공유는 숨기고, 🚀 대신 🌍 지구로, 인원은 우주/바다로 나눠 보여 준다.
 */
import { Globe, House, Map as MapIcon, MapPin, Rocket, Settings, Shirt, Sparkles, Stamp } from 'lucide-react';
import { useGame } from '@/src/store/game';
import { useNet } from '@/src/store/net';
import { player } from '@/src/game/player/playerState';
import { Minimap } from './Minimap';
import { SpaceMinimap } from '@/src/space/map/SpaceMinimap';
import { Compass } from './Compass';
import { IconButton } from './components/controls';
import { HelpPopover } from './HelpPopover';
import { launchToSpace, returnToEarth } from '@/src/space/realm';
import { usePhoto } from '@/src/space/moonRabbits/rabbitState';
import type { Realm } from '@/src/space/flightState';

const DOT: Record<string, string> = { connected: 'bg-kelp', searching: 'bg-sun anim-pulse', offline: 'bg-mist' };

export function shareLink(lat: number, lon: number): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('lat', lat.toFixed(5));
  url.searchParams.set('lon', lon.toFixed(5));
  return url.toString();
}

export function TopRightBar({ compact, realm = 'ocean' }: { compact: boolean; realm?: Realm }) {
  const togglePanel = useGame((s) => s.togglePanel);
  const panels = useGame((s) => s.panels);
  const pushToast = useGame((s) => s.pushToast);
  const status = useNet((s) => s.status);
  const peers = useNet((s) => s.peerCount);
  const inSpace = useNet((s) => s.spaceCount);
  const photoBusy = usePhoto((s) => s.phase !== 'idle');
  const space = realm === 'space';
  const w = compact ? 140 : 200;
  const cs = compact ? 44 : 52;

  const share = async () => {
    const link = shareLink(player.geo.lat, player.geo.lon);
    try {
      await navigator.clipboard.writeText(link);
      pushToast({ title: '위치 링크를 복사했어요', key: 'share', ttl: 2500 });
    } catch {
      pushToast({ title: link, key: 'share', ttl: 5000 });
    }
  };

  return (
    <div className="pointer-events-none fixed right-0 top-0 z-10 flex flex-col items-end gap-2 p-[max(12px,env(safe-area-inset-top))] sm:p-5">
      {space && <SpaceMinimap size={Math.round(w * 0.82)} />}
      {!space && (
        <div className="relative">
          <Minimap width={w} height={w / 2} />
          {/* 나침반: 미니맵 왼쪽 아래 모서리에 겹침 */}
          <div className="absolute" style={{ right: `calc(100% - ${cs / 2}px)`, top: w / 2 - cs / 2 }}>
            <Compass size={cs} />
          </div>
        </div>
      )}
      <div className="flex items-center gap-1.5">
        <IconButton label="메인으로" active={panels.home} onClick={() => togglePanel('home')}>
          <House size={18} />
        </IconButton>
        <div className="glass flex h-9 items-center gap-2 !rounded-[10px] px-3 text-caption text-foam">
          <span className={`inline-block h-2 w-2 rounded-full ${DOT[status] ?? 'bg-mist'}`} />
          {status === 'searching'
            ? space
              ? '우주를 찾는 중…'
              : '주변을 찾는 중…'
            : space
              ? `우주 ${inSpace}명 · 바다 ${peers - inSpace}명`
              : `주변 ${peers}명${inSpace > 0 ? ` · 🚀 우주 ${inSpace}명` : ''}`}
        </div>
        {!space && (
          <IconButton label="위치 링크 복사" onClick={() => void share()}>
            <MapPin size={18} />
          </IconButton>
        )}
        {space ? (
          <IconButton label="지구로 돌아가기 (R)" onClick={() => !photoBusy && void returnToEarth()}>
            <Globe size={18} />
          </IconButton>
        ) : (
          <IconButton label="우주로 (R)" onClick={() => void launchToSpace()}>
            <Rocket size={18} />
          </IconButton>
        )}
        <IconButton label={space ? '우주 지도 (M)' : '세계 지도 (M)'} active={panels.map} onClick={() => togglePanel('map')}>
          <MapIcon size={18} />
        </IconButton>
        <IconButton label="캐릭터 (K)" active={panels.character} onClick={() => togglePanel('character')}>
          <Shirt size={18} />
        </IconButton>
        <IconButton label="여권 (P)" active={panels.passport} onClick={() => togglePanel('passport')}>
          <Stamp size={18} />
        </IconButton>
        <IconButton label="별자리 도감 (B)" active={panels.starbook} onClick={() => togglePanel('starbook')}>
          <Sparkles size={18} />
        </IconButton>
        <IconButton label="설정 (Esc)" active={panels.settings} onClick={() => togglePanel('settings')}>
          <Settings size={18} />
        </IconButton>
        <HelpPopover touch={compact} />
      </div>
    </div>
  );
}
