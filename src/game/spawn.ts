/**
 * 랜덤 출발지 결정(런타임): lowres 후보 → 고해상도 타일로 재검증 → 실패 시 다시 뽑기.
 * 해변(spawns.json)을 고르면 검증 없이 그대로 쓴다(빌드 때 검증됨).
 */
import { RASTER } from '@/src/lib/constants';
import type { Geo } from '@/src/world/geo';
import { createSample } from '@/src/world/WorldData';
import { RANDOM_SPAWN, buildSpawnCandidates, isGoodSpawn, pickRandomSpawn } from '@/src/world/randomSpawn';
import { DEFAULT_SPAWN } from '@/src/store/game';
import { engine } from './engine';

let candidates: Uint32Array | null = null;

function getCandidates(): Uint32Array {
  if (candidates) return candidates;
  const px = engine.world.lowresPixels();
  candidates = px ? buildSpawnCandidates(px, RASTER.lowresWidth, RASTER.lowresHeight) : new Uint32Array(0);
  return candidates;
}

export async function resolveRandomSpawn(rng: () => number = Math.random): Promise<Geo> {
  const cands = getCandidates();
  for (let i = 0; i < RANDOM_SPAWN.retries; i++) {
    const pick = pickRandomSpawn(cands, engine.spawns, rng);
    if (!pick) break;
    if (pick.beachId) return pick.geo;
    await engine.world.preload(pick.geo, 0);
    if (isGoodSpawn(engine.world.sampleCoast(pick.geo.lon, pick.geo.lat), pick.geo.lat)) return pick.geo;
  }
  const b = engine.spawns.find((s) => s.id === DEFAULT_SPAWN.id) ?? DEFAULT_SPAWN;
  return { lat: b.lat, lon: b.lon };
}

/** 출발지 토스트 문구: "🎲 오늘의 출발지: 🇵🇹 포르투갈 해역" */
export function spawnToastTitle(g: Geo): string {
  const sample = createSample();
  engine.world.sample(g.lon, g.lat, sample);
  const info = engine.regions.info(sample.countryIndex, g.lon, g.lat);
  const where = info.a3 ? info.label : info.sea ? `🌊 ${info.sea}` : info.label;
  return `🎲 오늘의 출발지: ${where}`;
}
