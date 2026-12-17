/** 내 위치 링크(?lat=&lon=) 만들기·복사. 세계 지도 패널에서 쓴다 */
import { player } from '@/src/game/player/playerState';
import { useGame } from '@/src/store/game';

export function shareLink(lat: number, lon: number): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('lat', lat.toFixed(5));
  url.searchParams.set('lon', lon.toFixed(5));
  return url.toString();
}

export async function copyMyLocation(): Promise<void> {
  const link = shareLink(player.geo.lat, player.geo.lon);
  const pushToast = useGame.getState().pushToast;
  try {
    await navigator.clipboard.writeText(link);
    pushToast({ title: '위치 링크를 복사했어요', key: 'share', ttl: 2500 });
  } catch {
    pushToast({ title: link, key: 'share', ttl: 5000 });
  }
}
