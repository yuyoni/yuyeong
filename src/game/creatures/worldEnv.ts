/** 실제 지도(WorldData) → 스폰 환경. 타일이 아직 없으면 저해상도 지도로 판정된다 */
import type { WorldData } from '@/src/world/WorldData';
import type { SpawnEnv } from './spawn';

export function worldSpawnEnv(world: WorldData): SpawnEnv {
  const f = { coastUnits: 0, depthM: 0 };
  return {
    seafloorDepth(lat, lon) {
      world.sampleField(lon, lat, f);
      return f.coastUnits > 0 ? f.depthM : 0;
    },
    coastDist(lat, lon) {
      world.sampleField(lon, lat, f);
      return f.coastUnits;
    },
  };
}
