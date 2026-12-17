'use client';
/**
 * 우측 상단 홈바: 세계 미니맵 + 바로 아래 줄(주변 N명 · 하늘로/우주로/바다로(R 순환) · 지도 · 도감 · 여권 · 설정 · 도움말).
 * 자주 쓰지 않는 것은 패널 안으로 옮겼다: 메인 메뉴로·캐릭터 꾸미기 → 설정, 위치 링크 복사 → 세계 지도.
 * 우주에서도 같은 줄을 쓴다(realm='space'): 미니맵·나침반은 숨기고 🚀 대신 🌍 지구로, 인원은 지금 세계(바다·하늘 / 우주)에 있는 사람만 센다.
 */
import { BookOpen, Cloud, Globe, Map as MapIcon, Rocket, Settings, Stamp } from 'lucide-react';
import { useGame } from '@/src/store/game';
import { useNet } from '@/src/store/net';
import { Minimap } from './Minimap';
import { SpaceMinimap } from '@/src/space/map/SpaceMinimap';
import { Compass } from './Compass';
import { IconButton } from './components/controls';
import { HelpPopover } from './HelpPopover';
import { usePhoto } from '@/src/space/moonRabbits/rabbitState';
import type { Realm } from '@/src/space/flightState';

const DOT: Record<string, string> = { connected: 'bg-kelp', searching: 'bg-sun anim-pulse', offline: 'bg-mist' };

export { shareLink } from './shareLink';

export function TopRightBar({ compact, realm = 'ocean', skyMode = false, onCycleRealm }: { compact: boolean; realm?: Realm; skyMode?: boolean; onCycleRealm: () => void }) {
  const togglePanel = useGame((s) => s.togglePanel);
  const openDex = useGame((s) => s.openDex);
  const panels = useGame((s) => s.panels);
  const status = useNet((s) => s.status);
  const peers = useNet((s) => s.peerCount);
  const photoBusy = usePhoto((s) => s.phase !== 'idle');
  const space = realm === 'space';
  const w = compact ? 140 : 200;
  const cs = compact ? 44 : 52;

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
        <div className="glass flex h-9 items-center gap-2 whitespace-nowrap !rounded-[10px] px-3 text-caption text-foam">
          <span className={`inline-block h-2 w-2 rounded-full ${DOT[status] ?? 'bg-mist'}`} />
          {status === 'searching'
            ? space
              ? '우주를 찾는 중…'
              : '주변을 찾는 중…'
            : space
              ? `우주 ${peers}명`
              : `주변 ${peers}명`}
        </div>
        {/* R 순환: 바다 → 하늘 → 우주 → 바다. 버튼은 "다음에 갈 곳"을 보여 준다 */}
        {space ? (
          <IconButton label="바다로 돌아가기 (R)" onClick={() => !photoBusy && onCycleRealm()}>
            <Globe size={18} />
          </IconButton>
        ) : skyMode ? (
          <IconButton label="우주로 (R)" onClick={() => onCycleRealm()}>
            <Rocket size={18} />
          </IconButton>
        ) : (
          <IconButton label="하늘로 (R)" onClick={() => onCycleRealm()}>
            <Cloud size={18} />
          </IconButton>
        )}
        <IconButton label={space ? '우주 지도 (M)' : '세계 지도 (M)'} active={panels.map} onClick={() => togglePanel('map')}>
          <MapIcon size={18} />
        </IconButton>
        <IconButton label="도감 (B)" active={panels.dex} onClick={() => (panels.dex ? togglePanel('dex', false) : openDex(space ? 'stars' : 'sea'))}>
          <BookOpen size={18} />
        </IconButton>
        <IconButton label="여권 (P)" active={panels.passport} onClick={() => togglePanel('passport')}>
          <Stamp size={18} />
        </IconButton>
        <IconButton label="설정 (Esc)" active={panels.settings} onClick={() => togglePanel('settings')}>
          <Settings size={18} />
        </IconButton>
        <HelpPopover touch={compact} sky={skyMode} />
      </div>
    </div>
  );
}
