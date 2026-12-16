'use client';
/**
 * 해역 판정(500ms 간격): 국가 해역 변경을 5초 디바운스로 확정 → 토스트 + 여권 도장.
 * 누적 유영 거리(실제 km)도 같은 주기로 더한다. React state는 확정 변경 때만 바뀐다.
 */
import { useEffect } from 'react';
import { REGION } from '@/src/lib/constants';
import { type Geo, haversineKm } from '@/src/world/geo';
import { RegionTracker } from '@/src/world/regions';
import { useGame } from '@/src/store/game';
import { usePassport } from '@/src/store/passport';
import { engine } from './engine';
import { player } from './player/playerState';
import { ORDER, registerSystem } from './systems';

export function RegionSystem() {
  useEffect(() => {
    const tracker = new RegionTracker();
    const last: Geo = { lat: player.geo.lat, lon: player.geo.lon };
    let acc = 0;
    return registerSystem(ORDER.hud, (dt) => {
      acc += dt * 1000;
      if (acc < REGION.checkIntervalMs) return;
      acc = 0;
      const game = useGame.getState();
      if (game.screen !== 'playing') {
        tracker.reset();
        last.lat = player.geo.lat;
        last.lon = player.geo.lon;
        return;
      }
      // 거리: 순간이동(origin 강제 재설정)은 distanceStep이 걸러 낸다
      usePassport.getState().addDistance(haversineKm(last, player.geo));
      last.lat = player.geo.lat;
      last.lon = player.geo.lon;

      const idx = player.sample.countryIndex;
      const change = tracker.update(idx, performance.now());
      if (!change) return;
      const info = engine.regions.info(change.to, player.geo.lon, player.geo.lat);
      game.setHud({ region: info });
      if (!info.a3) return;
      const place = player.skyMode ? '상공' : '해역';
      const first = usePassport.getState().stamp(info.a3);
      if (first) {
        game.pushToast({
          title: `${info.flag} ${info.name} ${place}에 처음 들어왔어요`,
          sub: '여권 도장 +1',
          tone: 'first',
          key: `region-${info.a3}`,
        });
      } else if (change.from !== -1) {
        game.pushToast({ title: `${info.flag} ${info.name} ${place}`, key: `region-${info.a3}` });
      }
    });
  }, []);
  return null;
}
