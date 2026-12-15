/**
 * 게임 런타임 싱글톤: WorldData, 해역 판정, floating origin(rebase), 정적 데이터.
 */
import { REBASE_DIST } from '@/src/lib/constants';
import { type Geo, geoToLocal, localToGeo } from '@/src/world/geo';
import { Regions, isCountryList, isMarine, type NameOverrides } from '@/src/world/regions';
import { WorldData } from '@/src/world/WorldData';
import { loadLowresBrowser, loadTileBrowser, worldUrl } from '@/src/world/tiles';
import type { SpawnOption } from '@/src/store/game';

export type RebaseListener = (dx: number, dz: number) => void;

let tileErrorNotified = false;

export const engine = {
  world: new WorldData({
    loadTile: (c, r) => loadTileBrowser(c, r),
    onTileError: () => {
      if (tileErrorNotified) return;
      tileErrorNotified = true;
      engine.onTileErrorOnce?.();
    },
  }),
  onTileErrorOnce: null as null | (() => void),
  regions: new Regions(),
  origin: { lon: 129.353, lat: 34.9585 } as Geo,
  /** rebase 누적 이동량(로컬 u). 수면 위상 등에 사용 */
  originShift: { x: 0, z: 0 },
  rebaseCount: 0,
  spawns: [] as SpawnOption[],
  stats: { fps: 0, calls: 0, triangles: 0, geometries: 0, textures: 0 },
  /** 셰이더 공통 시간(초) */
  time: 0,
  /** 로컬 xz의 수면 높이(Phase 3에서 Gerstner로 교체) */
  waveHeightAt: (_x: number, _z: number): number => 0,
};

const listeners = new Set<RebaseListener>();

export function onRebase(cb: RebaseListener): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** origin을 새 지리 좌표로 옮기고, 기존 로컬 좌표를 (dx, dz)만큼 빼서 보정하도록 알린다 */
export function setOrigin(geo: Geo, dx: number, dz: number): void {
  engine.origin = { lon: geo.lon, lat: geo.lat };
  engine.originShift.x += dx;
  engine.originShift.z += dz;
  engine.rebaseCount++;
  for (const l of listeners) l(dx, dz);
}

const tmpGeo: Geo = { lon: 0, lat: 0 };

/** 플레이어 로컬 위치가 REBASE_DIST를 넘으면 rebase. 플레이어 pos는 호출자가 보정 */
export function maybeRebase(pos: { x: number; z: number }): boolean {
  if (Math.abs(pos.x) <= REBASE_DIST && Math.abs(pos.z) <= REBASE_DIST) return false;
  localToGeo(pos.x, pos.z, engine.origin, tmpGeo);
  const dx = pos.x;
  const dz = pos.z;
  setOrigin(tmpGeo, dx, dz);
  pos.x = 0;
  pos.z = 0;
  return true;
}

/** 순간이동 등: origin을 그 지점으로 강제 재설정 */
export function teleportOrigin(geo: Geo, pos: { x: number; z: number }): void {
  const p = { x: 0, z: 0 };
  geoToLocal(geo, engine.origin, p);
  setOrigin(geo, p.x, p.z);
  pos.x = 0;
  pos.z = 0;
}

async function fetchJson(file: string): Promise<unknown> {
  const res = await fetch(worldUrl(file));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

let staticPromise: Promise<void> | null = null;

function isSpawns(v: unknown): v is SpawnOption[] {
  return (
    Array.isArray(v) &&
    v.every(
      (s: unknown) =>
        typeof s === 'object' &&
        s !== null &&
        typeof (s as SpawnOption).id === 'string' &&
        typeof (s as SpawnOption).lat === 'number' &&
        typeof (s as SpawnOption).lon === 'number',
    )
  );
}

/** 정적 데이터(국가, 해양, 이름 덮어쓰기, 스폰, lowres) 1회 로드. 실패해도 진행 */
export function loadStaticData(): Promise<void> {
  if (staticPromise) return staticPromise;
  staticPromise = (async () => {
    const [countries, marine, overrides, spawns] = await Promise.all([
      fetchJson('countries.json').catch(() => []),
      fetchJson('marine.json').catch(() => null),
      fetchJson('name-overrides.json').catch(() => ({})),
      fetchJson('spawns.json').catch(() => []),
    ]);
    engine.regions.load(
      isCountryList(countries) ? countries : [],
      isMarine(marine) ? marine : null,
      typeof overrides === 'object' && overrides !== null ? (overrides as NameOverrides) : null,
    );
    if (isSpawns(spawns)) engine.spawns = spawns;
    try {
      engine.world.setLowres(await loadLowresBrowser());
    } catch {
      /* lowres 없이도 기본값으로 동작 */
    }
  })();
  return staticPromise;
}
