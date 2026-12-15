/**
 * 결정적 랜덤 날씨(외부 API 없음). 같은 장소·같은 시각이면 모든 사람이 같은 날씨를 본다.
 * - 날씨 셀: 위경도 5° 격자, 시간 블록: UTC 2시간
 * - seed = hash(cellX, cellY, block) → mulberry32
 * - 위치 연속성: 주변 4개 셀 중심값을 bilinear 보간(아이콘/상태는 가장 가까운 셀)
 * - 시간 연속성: 블록이 바뀌면 이전 블록 → 새 블록 값을 90초에 걸쳐 보간
 */

export type WeatherKind = 'clear' | 'partly' | 'cloudy' | 'rain' | 'storm';
export const WEATHER_KINDS: readonly WeatherKind[] = ['clear', 'partly', 'cloudy', 'rain', 'storm'];

export const WEATHER_CELL_DEG = 5;
export const WEATHER_BLOCK_MS = 2 * 60 * 60 * 1000;
export const WEATHER_BLEND_MS = 90 * 1000;

export interface Weather {
  kind: WeatherKind;
  /** 유의 파고 Hs(m) */
  hs: number;
  /** 파도 주기 T(s) */
  period: number;
  /** 풍속(m/s) */
  wind: number;
  /** 구름량 0..1 */
  cloud: number;
  /** 비 세기 0..1 (비 ~0.6, 폭풍 1) */
  rain: number;
  /** 폭풍(번개/천둥) 0..1 */
  storm: number;
  /** 파향/풍향(라디안, 파도가 진행하는 방향. +X(동)에서 -Z(북)쪽으로 반시계) */
  waveDir: number;
  windDir: number;
}

export const createWeather = (): Weather => ({
  kind: 'clear',
  hs: 0.5,
  period: 6,
  wind: 2,
  cloud: 0.1,
  rain: 0,
  storm: 0,
  waveDir: 0,
  windDir: 0,
});

export const WEATHER_LABEL: Record<WeatherKind, { icon: string; name: string }> = {
  clear: { icon: '☀️', name: '맑음' },
  partly: { icon: '🌤️', name: '구름 조금' },
  cloudy: { icon: '☁️', name: '흐림' },
  rain: { icon: '🌧️', name: '비' },
  storm: { icon: '⛈️', name: '폭풍' },
};

interface Range {
  p: number;
  hs: [number, number];
  period: [number, number];
  wind: [number, number];
  cloud: [number, number];
  rain: [number, number];
  storm: [number, number];
}

/** 상태별 확률과 수치 범위(요구 명세 표) */
export const WEATHER_TABLE: Record<WeatherKind, Range> = {
  clear: { p: 0.35, hs: [0.3, 0.8], period: [5, 7], wind: [1, 4], cloud: [0, 0.2], rain: [0, 0], storm: [0, 0] },
  partly: { p: 0.25, hs: [0.6, 1.2], period: [6, 8], wind: [3, 6], cloud: [0.2, 0.5], rain: [0, 0], storm: [0, 0] },
  cloudy: { p: 0.2, hs: [1.0, 2.0], period: [7, 10], wind: [5, 9], cloud: [0.6, 0.9], rain: [0, 0], storm: [0, 0] },
  rain: { p: 0.14, hs: [1.2, 2.5], period: [7, 10], wind: [6, 11], cloud: [0.85, 1], rain: [0.5, 0.7], storm: [0, 0] },
  storm: { p: 0.06, hs: [3.0, 5.5], period: [10, 13], wind: [13, 20], cloud: [0.95, 1], rain: [0.9, 1], storm: [1, 1] },
};

/** 정수 3개 해시(32비트) */
export function hash3(a: number, b: number, c: number): number {
  let h = 0x811c9dc5 ^ Math.imul(a | 0, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= Math.imul(b | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h ^= h >>> 13;
  return h >>> 0;
}

/** mulberry32 PRNG: 0..1 */
export function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 위도 보정된 상태별 확률(합 1) */
export function kindProbabilities(lat: number): Record<WeatherKind, number> {
  const p: Record<WeatherKind, number> = {
    clear: WEATHER_TABLE.clear.p,
    partly: WEATHER_TABLE.partly.p,
    cloudy: WEATHER_TABLE.cloudy.p,
    rain: WEATHER_TABLE.rain.p,
    storm: WEATHER_TABLE.storm.p,
  };
  const a = Math.abs(lat);
  if (a > 45) {
    // 고위도: 거친 날씨(흐림/비/폭풍) ×1.5
    p.cloudy *= 1.5;
    p.rain *= 1.5;
    p.storm *= 1.5;
  } else if (a <= 10) {
    // 적도: 맑음/비 위주
    p.clear *= 1.3;
    p.rain *= 1.6;
    p.partly *= 0.7;
    p.cloudy *= 0.5;
    p.storm *= 0.8;
  }
  const sum = WEATHER_KINDS.reduce((s, k) => s + p[k], 0);
  for (const k of WEATHER_KINDS) p[k] /= sum;
  return p;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const cellIndex = (lat: number, lon: number) => ({
  cx: Math.floor((((lon + 180) % 360) + 360) % 360 / WEATHER_CELL_DEG),
  cy: Math.floor((lat + 90) / WEATHER_CELL_DEG),
});

const CELLS_X = 360 / WEATHER_CELL_DEG;

/** 셀 하나, 시간 블록 하나의 날씨 */
export function cellWeather(cx: number, cy: number, block: number, out: Weather = createWeather()): Weather {
  const wx = ((cx % CELLS_X) + CELLS_X) % CELLS_X;
  const rnd = mulberry32(hash3(wx, cy, block));
  const lat = cy * WEATHER_CELL_DEG - 90 + WEATHER_CELL_DEG / 2;
  const probs = kindProbabilities(lat);
  const r = rnd();
  let acc = 0;
  let kind: WeatherKind = 'clear';
  for (const k of WEATHER_KINDS) {
    acc += probs[k];
    if (r < acc) {
      kind = k;
      break;
    }
    kind = k;
  }
  const t = WEATHER_TABLE[kind];
  out.kind = kind;
  out.hs = lerp(t.hs[0], t.hs[1], rnd());
  out.period = lerp(t.period[0], t.period[1], rnd());
  out.wind = lerp(t.wind[0], t.wind[1], rnd());
  out.cloud = lerp(t.cloud[0], t.cloud[1], rnd());
  out.rain = lerp(t.rain[0], t.rain[1], rnd());
  out.storm = lerp(t.storm[0], t.storm[1], rnd());
  // 파향은 셀마다 고정(블록과 무관) → 시간 블록이 바뀌어도 파도 방향이 크게 돌지 않게
  const dirRnd = mulberry32(hash3(wx, cy, 0x5eed));
  out.waveDir = dirRnd() * Math.PI * 2;
  out.windDir = out.waveDir + (rnd() * 2 - 1) * (Math.PI / 6);
  return out;
}

/** 고정 날씨(설정/디버그): 각 범위의 중간값, 방향은 셀 기준 */
export function presetWeather(kind: WeatherKind, lat: number, lon: number, out: Weather = createWeather()): Weather {
  const { cx, cy } = cellIndex(lat, lon);
  const t = WEATHER_TABLE[kind];
  const mid = (r: [number, number]) => (r[0] + r[1]) / 2;
  out.kind = kind;
  out.hs = mid(t.hs);
  out.period = mid(t.period);
  out.wind = mid(t.wind);
  out.cloud = mid(t.cloud);
  out.rain = mid(t.rain);
  out.storm = mid(t.storm);
  const dirRnd = mulberry32(hash3(cx, cy, 0x5eed));
  out.waveDir = dirRnd() * Math.PI * 2;
  out.windDir = out.waveDir + 0.2;
  return out;
}

/** 각도 보간(최단 경로) */
function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/** out = a + (b - a) * t (수치만, kind는 t<0.5면 a) */
export function lerpWeather(a: Weather, b: Weather, t: number, out: Weather): Weather {
  out.hs = lerp(a.hs, b.hs, t);
  out.period = lerp(a.period, b.period, t);
  out.wind = lerp(a.wind, b.wind, t);
  out.cloud = lerp(a.cloud, b.cloud, t);
  out.rain = lerp(a.rain, b.rain, t);
  out.storm = lerp(a.storm, b.storm, t);
  out.waveDir = lerpAngle(a.waveDir, b.waveDir, t);
  out.windDir = lerpAngle(a.windDir, b.windDir, t);
  out.kind = t < 0.5 ? a.kind : b.kind;
  return out;
}

const c00 = createWeather();
const c10 = createWeather();
const c01 = createWeather();
const c11 = createWeather();
const r0 = createWeather();
const r1 = createWeather();

/** 한 시간 블록 안에서 위치 보간된 날씨 */
export function weatherAtBlock(lat: number, lon: number, block: number, out: Weather): Weather {
  // 셀 중심 기준 좌표
  const gx = (lon + 180) / WEATHER_CELL_DEG - 0.5;
  const gy = (lat + 90) / WEATHER_CELL_DEG - 0.5;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const maxY = 180 / WEATHER_CELL_DEG - 1;
  const ya = Math.min(maxY, Math.max(0, y0));
  const yb = Math.min(maxY, Math.max(0, y0 + 1));
  cellWeather(x0, ya, block, c00);
  cellWeather(x0 + 1, ya, block, c10);
  cellWeather(x0, yb, block, c01);
  cellWeather(x0 + 1, yb, block, c11);
  lerpWeather(c00, c10, fx, r0);
  lerpWeather(c01, c11, fx, r1);
  lerpWeather(r0, r1, fy, out);
  // 아이콘/상태는 가장 가까운 셀
  const nearest = fx < 0.5 ? (fy < 0.5 ? c00 : c01) : fy < 0.5 ? c10 : c11;
  out.kind = nearest.kind;
  return out;
}

const prevW = createWeather();
const curW = createWeather();

/** 위치·시각(ms, UTC epoch)의 날씨. 블록 경계 직후 90초는 이전 블록에서 보간 */
export function weatherAt(lat: number, lon: number, timeMs: number, out: Weather = createWeather()): Weather {
  const block = Math.floor(timeMs / WEATHER_BLOCK_MS);
  const into = timeMs - block * WEATHER_BLOCK_MS;
  weatherAtBlock(lat, lon, block, curW);
  if (into >= WEATHER_BLEND_MS) {
    Object.assign(out, curW);
    return out;
  }
  weatherAtBlock(lat, lon, block - 1, prevW);
  const t = into / WEATHER_BLEND_MS;
  lerpWeather(prevW, curW, t * t * (3 - 2 * t), out);
  return out;
}
