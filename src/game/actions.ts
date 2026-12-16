/** 게임 동작(순간이동, 디버그 명령, 입수) — UI와 게임 루프 사이의 얇은 계층 */
import { parseCommand } from '@/src/lib/commands';
import { debugState, isDebug } from '@/src/lib/debug';
import { wrapLon } from '@/src/lib/math';
import { LAT_LIMIT } from '@/src/lib/constants';
import { useGame } from '@/src/store/game';
import { useSettings } from '@/src/store/settings';
import type { Geo } from '@/src/world/geo';
import { engine, teleportOrigin } from './engine';
import { player } from './player/playerState';
import { requestCameraSnap } from './player/CameraRig';
import { saveLastPosition } from './lastPosition';
import { audio } from '@/src/audio/AudioEngine';

/** 지리 좌표로 순간이동. 타일을 먼저 받고 육지면 가장 가까운 바다로 보정 */
export async function teleportTo(target: Geo): Promise<Geo> {
  const lat = Math.max(-LAT_LIMIT + 0.5, Math.min(LAT_LIMIT - 0.5, target.lat));
  const lon = wrapLon(target.lon);
  await engine.world.preload({ lon, lat }, 1);
  const sea = engine.world.findNearestSea(lon, lat);
  teleportOrigin(sea, player.pos);
  player.placeAt(sea);
  requestCameraSnap();
  return sea;
}

/** 채팅 입력 처리: 디버그 명령이면 실행 후 true */
export function runDebugCommand(text: string): boolean {
  if (!isDebug()) return false;
  const cmd = parseCommand(text);
  if (!cmd) return false;
  const toast = useGame.getState().pushToast;
  switch (cmd.kind) {
    case 'tp':
      void teleportTo({ lat: cmd.lat, lon: cmd.lon }).then((g) =>
        toast({ title: `순간이동 ${g.lat.toFixed(3)}, ${g.lon.toFixed(3)}`, ttl: 2000 }),
      );
      break;
    case 'time':
      debugState.timeOverride = cmd.hour;
      toast({ title: cmd.hour == null ? '시간 고정 해제' : `시간 고정 ${cmd.hour}시`, ttl: 2000 });
      break;
    case 'speed':
      debugState.speedMul = cmd.mul;
      toast({ title: `속도 배율 ×${cmd.mul}`, ttl: 2000 });
      break;
    case 'weather': {
      useSettings.getState().set({ weather: cmd.mode });
      const names = { auto: '자동(랜덤)', clear: '맑음', cloudy: '흐림', rain: '비', storm: '폭풍' } as const;
      toast({ title: `날씨: ${names[cmd.mode]}`, ttl: 2000 });
      break;
    }
    case 'error':
      toast({ title: cmd.message, tone: 'warn', ttl: 2500 });
      break;
  }
  return true;
}

/**
 * 메인 메뉴로(B-1): 마지막 위치 저장 → 소리 1초 페이드아웃 → 시작 화면.
 * 화면이 start가 되면 NetSync가 net.stop()으로 leave를 보내고 방을 나간다(상대 화면에서 즉시 사라짐).
 * 캔버스는 유지되고 카메라는 시작 화면 회전 모드가 된다.
 */
export function returnToMenu(): void {
  const g = useGame.getState();
  if (g.screen !== 'playing') return;
  saveLastPosition(player.geo);
  audio.park(1);
  g.closePanels();
  g.setSpawn({ lat: player.geo.lat, lon: player.geo.lon }, 'last');
  g.setScreen('start');
}
