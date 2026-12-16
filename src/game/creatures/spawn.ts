/**
 * 바다생물 스폰(Phase A-2, 순수 함수 + 테스트).
 *
 * - 결정적: 0.05° 격자 셀 × 10분 슬롯마다 seed가 정해져서, 같은 곳 같은 시각이면 모든 플레이어가 같은 개체를 본다.
 *   슬롯 경계는 셀마다 어긋나게(오프셋) 해서 한꺼번에 바뀌지 않는다.
 * - 희귀도 먼저 굴림(60/28/10/2). 그 희귀도에 조건을 만족하는 종이 없으면 한 단계씩 내려간다.
 * - 조건: 지역 상자, 위도대, 해저 수심, 해안 거리(연안/외해), 낮/밤(태양 고도), 달(북반구 기준, 남반구는 6개월 뒤집기),
 *   날씨(폭풍 뒤), 달 위상(보름 ±1일).
 * - 밀도: 얕은 연안 > 외해 > 심해. 플레이어 반경 150u 안 최대 40개(무리는 1개로 셈).
 */
import { CREATURES, RARITIES, type Creature, type Rarity } from '@/src/data/creatures';
import { inAnyBox } from '@/src/data/creatureRegions';
import { isFullMoon } from '@/src/world/moon';
import { solarPosition } from '@/src/world/sun';
import { WEATHER_BLOCK_MS, cellIndex, cellWeather, createWeather, hash3, mulberry32 } from '@/src/weather/randomWeather';

export const SPAWN_CELL_DEG = 0.05;
export const SPAWN_SLOT_MS = 10 * 60 * 1000;
export const SPAWN_RADIUS_U = 150;
export const MAX_SPAWNS = 40;
/** 희귀도 확률(흔함, 조금 드묾, 희귀, 전설) */
export const RARITY_WEIGHTS: Record<Rarity, number> = { common: 0.6, uncommon: 0.28, rare: 0.1, legendary: 0.02 };
/** 연안: 해안까지 300u(≈33km) 이내 / 외해: 100u(≈11km) 이상 */
export const COASTAL_MAX_U = 300;
export const OFFSHORE_MIN_U = 100;
/** 낮: 태양 고도 > 0, 밤: < −3° */
const NIGHT_ELEV = (-3 * Math.PI) / 180;
const U_PER_DEG = 1000;

export interface SpawnEnv {
  /** 해저 수심 m(바다 양수, 육지 0 이하) */
  seafloorDepth(lat: number, lon: number): number;
  /** 해안까지 거리 u(바다 +, 육지 −) */
  coastDist(lat: number, lon: number): number;
}

export interface Conditions {
  lat: number;
  lon: number;
  /** 해저 수심 m */
  seafloor: number;
  /** 해안 거리 u */
  coast: number;
  /** 태양 고도(라디안) */
  sunElev: number;
  /** 1~12(UTC) */
  month: number;
  fullMoon: boolean;
  afterStorm: boolean;
}

export interface Spawn {
  /** 개체 id(셀.슬롯.번호): 네트워크 소진 메시지(cr)에 그대로 쓴다 */
  id: string;
  species: string;
  rarity: Rarity;
  lat: number;
  lon: number;
  /** 수심 m(+ 아래) */
  depth: number;
  /** 크기 cm */
  sizeCm: number;
  /** 플레이어까지 거리 u */
  dist: number;
}

export interface SpawnOptions {
  /** 폭풍 뒤 판정(기본: 그 날씨 셀이 직전 2시간 블록에 폭풍) */
  stormRecent?: (lat: number, lon: number, timeMs: number) => boolean;
  radius?: number;
  max?: number;
}

const weatherTmp = createWeather();

/** 그 날씨 셀이 직전 시간 블록(또는 지금)에 폭풍이었나 */
export function wasStormy(lat: number, lon: number, timeMs: number): boolean {
  const { cx, cy } = cellIndex(lat, lon);
  const block = Math.floor(timeMs / WEATHER_BLOCK_MS);
  if (cellWeather(cx, cy, block - 1, weatherTmp).kind === 'storm') return true;
  return cellWeather(cx, cy, block, weatherTmp).kind === 'storm';
}

/** 남반구는 계절을 6개월 뒤집어 북반구 기준 달로 바꾼다 */
export function seasonalMonth(month: number, lat: number): number {
  return lat < 0 ? ((month + 5) % 12) + 1 : month;
}

/** 종이 이 조건에서 나타날 수 있나 */
export function eligible(c: Creature, k: Conditions): boolean {
  if (k.lat < c.latBand[0] || k.lat > c.latBand[1]) return false;
  if (!inAnyBox(k.lat, k.lon, c.regions)) return false;
  if (k.seafloor < Math.max(1, c.depth[0])) return false;
  if (c.coast === 'coastal' && k.coast > COASTAL_MAX_U) return false;
  if (c.coast === 'offshore' && k.coast < OFFSHORE_MIN_U) return false;
  if (c.time === 'day' && k.sunElev <= 0) return false;
  if (c.time === 'night' && k.sunElev >= NIGHT_ELEV) return false;
  if (c.months && !c.months.includes(seasonalMonth(k.month, k.lat))) return false;
  if (c.moon === 'full' && !k.fullMoon) return false;
  if (c.weather === 'afterStorm' && !k.afterStorm) return false;
  return true;
}

/** u(0..1) → 희귀도 */
export function rollRarity(u: number): Rarity {
  let acc = 0;
  for (const r of RARITIES) {
    acc += RARITY_WEIGHTS[r];
    if (u < acc) return r;
  }
  return 'common';
}

/** 희귀도 r부터 내려가며 조건을 만족하는 종을 고른다(없으면 null) */
export function pickSpecies(r: Rarity, k: Conditions, u: number, pool: readonly Creature[] = CREATURES): Creature | null {
  for (let i = RARITIES.indexOf(r); i >= 0; i--) {
    const rar = RARITIES[i];
    let n = 0;
    for (const c of pool) if (c.rarity === rar && eligible(c, k)) n++;
    if (n === 0) continue;
    let pick = Math.min(n - 1, Math.floor(u * n));
    for (const c of pool) {
      if (c.rarity !== rar || !eligible(c, k)) continue;
      if (pick-- === 0) return c;
    }
  }
  return null;
}

/** 셀 기대 개체 수: 얕은 연안 1.6 > 외해 0.9 > 심해 0.5 */
export function cellDensity(seafloor: number, coast: number): number {
  if (seafloor <= 1) return 0;
  if (seafloor > 200) return 0.5;
  if (coast <= COASTAL_MAX_U && seafloor <= 60) return 1.6;
  return 0.9;
}

/** 정규분포 크기(Box–Muller), 평균의 0.4~1.8배로 자름 */
export function sampleSize(mean: number, sd: number, u1: number, u2: number): number {
  const z = Math.sqrt(-2 * Math.log(Math.max(1e-12, u1))) * Math.cos(2 * Math.PI * u2);
  return Math.min(mean * 1.8, Math.max(mean * 0.4, mean + sd * z));
}

/** 셀의 현재 슬롯(셀마다 경계가 어긋남) */
export function cellSlot(cx: number, cy: number, timeMs: number): number {
  const offset = (hash3(cx, cy, 0x51a7) >>> 0) % SPAWN_SLOT_MS;
  return Math.floor((timeMs + offset) / SPAWN_SLOT_MS);
}

/** 셀 하나의 개체들(결정적). 조건 계산에 쓸 태양 고도·달·폭풍은 호출자가 셀 중심 기준으로 넘긴다 */
export function spawnCell(
  cx: number,
  cy: number,
  timeMs: number,
  env: SpawnEnv,
  ctx: { sunElev: number; month: number; fullMoon: boolean; afterStorm: boolean },
  out: Spawn[],
): void {
  const slot = cellSlot(cx, cy, timeMs);
  const rnd = mulberry32(hash3(cx, cy, slot));
  const latC = (cy + 0.5) * SPAWN_CELL_DEG - 90;
  const lonC = (cx + 0.5) * SPAWN_CELL_DEG - 180;
  const density = cellDensity(env.seafloorDepth(latC, lonC), env.coastDist(latC, lonC));
  const n = Math.floor(density + rnd());
  for (let k = 0; k < n; k++) {
    // 셀 안 위치, 희귀도, 종, 깊이, 크기 순서로 항상 같은 개수의 난수를 쓴다(결정성)
    const lat = (cy + rnd()) * SPAWN_CELL_DEG - 90;
    const lon = (cx + rnd()) * SPAWN_CELL_DEG - 180;
    const uR = rnd();
    const uS = rnd();
    const uD = rnd();
    const u1 = rnd();
    const u2 = rnd();
    const seafloor = env.seafloorDepth(lat, lon);
    if (seafloor <= 1) continue;
    const cond: Conditions = { lat, lon, seafloor, coast: env.coastDist(lat, lon), ...ctx };
    const c = pickSpecies(rollRarity(uR), cond, uS);
    if (!c) continue;
    const dMax = Math.min(c.depth[1], seafloor - 0.5);
    const dMin = Math.min(c.depth[0], dMax);
    out.push({
      id: `${cx}.${cy}.${slot}.${k}`,
      species: c.id,
      rarity: c.rarity,
      lat,
      lon,
      depth: dMin + (dMax - dMin) * uD,
      sizeCm: sampleSize(c.size.mean, c.size.sd, u1, u2),
      dist: 0,
    });
  }
}

/**
 * 플레이어 주변 개체(가까운 순, 최대 40).
 * @param lat,lon 플레이어 위치
 */
export function spawnsNear(lat: number, lon: number, timeMs: number, env: SpawnEnv, opts: SpawnOptions = {}): Spawn[] {
  const radius = opts.radius ?? SPAWN_RADIUS_U;
  const max = opts.max ?? MAX_SPAWNS;
  const storm = opts.stormRecent ?? wasStormy;
  const cosLat = Math.max(0.05, Math.cos((lat * Math.PI) / 180));
  const dLat = radius / U_PER_DEG;
  const dLon = dLat / cosLat;
  const cy0 = Math.floor((lat - dLat + 90) / SPAWN_CELL_DEG);
  const cy1 = Math.floor((lat + dLat + 90) / SPAWN_CELL_DEG);
  const cx0 = Math.floor((lon - dLon + 180) / SPAWN_CELL_DEG);
  const cx1 = Math.floor((lon + dLon + 180) / SPAWN_CELL_DEG);
  const date = new Date(timeMs);
  const month = date.getUTCMonth() + 1;
  const fullMoon = isFullMoon(timeMs);
  const sunElev = solarPosition(date, lat, lon).elevation;
  const afterStorm = storm(lat, lon, timeMs);
  const ctx = { sunElev, month, fullMoon, afterStorm };
  const all: Spawn[] = [];
  const cells = 360 / SPAWN_CELL_DEG;
  for (let cy = cy0; cy <= cy1; cy++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      spawnCell(((cx % cells) + cells) % cells, cy, timeMs, env, ctx, all);
    }
  }
  const res: Spawn[] = [];
  for (const s of all) {
    let dl = s.lon - lon;
    if (dl > 180) dl -= 360;
    if (dl < -180) dl += 360;
    const dx = dl * U_PER_DEG * cosLat;
    const dz = (s.lat - lat) * U_PER_DEG;
    s.dist = Math.hypot(dx, dz);
    if (s.dist <= radius) res.push(s);
  }
  res.sort((a, b) => a.dist - b.dist || (a.id < b.id ? -1 : 1));
  return res.slice(0, max);
}
