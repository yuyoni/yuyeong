'use client';
/** 우측 상단: 세계 미니맵 + 바로 아래 줄(주변 N명, 위치 공유/지도/여권/설정) */
import { Map as MapIcon, MapPin, Settings, Stamp } from 'lucide-react';
import { useGame } from '@/src/store/game';
import { useNet } from '@/src/store/net';
import { player } from '@/src/game/player/playerState';
import { Minimap } from './Minimap';

const DOT: Record<string, string> = { connected: 'bg-kelp', searching: 'bg-sun anim-pulse', offline: 'bg-mist' };

export function shareLink(lat: number, lon: number): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('lat', lat.toFixed(5));
  url.searchParams.set('lon', lon.toFixed(5));
  return url.toString();
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="glass pointer-events-auto flex h-9 w-9 items-center justify-center !rounded-[10px] text-foam hover:bg-ocean/60"
    >
      {children}
    </button>
  );
}

export function TopRightBar({ compact }: { compact: boolean }) {
  const togglePanel = useGame((s) => s.togglePanel);
  const pushToast = useGame((s) => s.pushToast);
  const status = useNet((s) => s.status);
  const peers = useNet((s) => s.peerCount);
  const w = compact ? 140 : 200;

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
      <Minimap width={w} height={w / 2} />
      <div className="flex items-center gap-1.5">
        <div className="glass flex h-9 items-center gap-2 !rounded-[10px] px-3 text-caption text-foam">
          <span className={`inline-block h-2 w-2 rounded-full ${DOT[status] ?? 'bg-mist'}`} />
          {status === 'searching' ? '주변을 찾는 중…' : `주변 ${peers}명`}
        </div>
        <IconButton label="위치 공유" onClick={() => void share()}>
          <MapPin size={18} />
        </IconButton>
        <IconButton label="세계 지도 (M)" onClick={() => togglePanel('map')}>
          <MapIcon size={18} />
        </IconButton>
        <IconButton label="여권 (P)" onClick={() => togglePanel('passport')}>
          <Stamp size={18} />
        </IconButton>
        <IconButton label="설정 (Esc)" onClick={() => togglePanel('settings')}>
          <Settings size={18} />
        </IconButton>
      </div>
    </div>
  );
}
