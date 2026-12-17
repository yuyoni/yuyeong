import { damp, dampAngle } from '@/src/lib/math';
import { flagEmoji } from '@/src/lib/flags';
import { WEATHER_TABLE, hash3, mulberry32, type Weather, type WeatherKind, createWeather } from '@/src/weather/randomWeather';
import { weatherState } from '@/src/weather/weatherState';

export type SkyClimate = 'oceanic' | 'tropical' | 'monsoon' | 'arid' | 'polar' | 'temperate';

export interface SkyWeatherSnapshot extends Weather {
  countryIndex: number;
  countryCode: string;
  countryName: string;
  flag: string;
  climate: SkyClimate;
}

const current = createWeather();
const target = createWeather();
const COUNTRY_WEATHER_MS = 18 * 60 * 1000;
let activeKey = '';
let countryIndex = 0;
let countryCode = '';
let countryName = '공해';
let flag = '🌊';
let climate: SkyClimate = 'oceanic';

export const skyWeather: SkyWeatherSnapshot = {
  ...current,
  countryIndex,
  countryCode,
  countryName,
  flag,
  climate,
};

function classifyClimate(code: string, lat: number): SkyClimate {
  if (Math.abs(lat) >= 60 || ['ISL', 'NOR', 'SWE', 'FIN', 'CAN', 'RUS', 'GRL'].includes(code)) return 'polar';
  if (['SAU', 'ARE', 'OMN', 'QAT', 'KWT', 'JOR', 'EGY', 'DZA', 'LBY', 'MRT', 'MLI', 'NER'].includes(code)) return 'arid';
  if (['IDN', 'PHL', 'MYS', 'THA', 'VNM', 'KHM', 'LAO', 'MMR', 'BGD', 'LKA'].includes(code)) return 'monsoon';
  if (Math.abs(lat) < 23.5) return 'tropical';
  return 'temperate';
}

function hashCode(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  return h >>> 0;
}

function countryWeather(code: string, climateKind: SkyClimate, lat: number, bucket: number, out: Weather): Weather {
  const weights: Record<SkyClimate, readonly number[]> = {
    oceanic: [0.35, 0.25, 0.2, 0.14, 0.06],
    tropical: [0.24, 0.25, 0.2, 0.22, 0.09],
    monsoon: [0.16, 0.22, 0.23, 0.28, 0.11],
    arid: [0.58, 0.25, 0.12, 0.045, 0.005],
    polar: [0.18, 0.22, 0.34, 0.21, 0.05],
    temperate: [0.3, 0.27, 0.2, 0.16, 0.07],
  };
  const random = mulberry32(hash3(hashCode(code), bucket, Math.round(lat / 15) + 0x51a7));
  const kinds = ['clear', 'partly', 'cloudy', 'rain', 'storm'] as const;
  const roll = random();
  let sum = 0;
  let kind: WeatherKind = kinds[0];
  for (let i = 0; i < kinds.length; i++) {
    sum += weights[climateKind][i];
    if (roll < sum) {
      kind = kinds[i];
      break;
    }
  }
  const range = WEATHER_TABLE[kind];
  const between = (r: readonly [number, number]) => r[0] + (r[1] - r[0]) * random();
  out.kind = kind;
  out.hs = between(range.hs);
  out.period = between(range.period);
  out.wind = between(range.wind) * (climateKind === 'polar' ? 1.2 : 1);
  out.cloud = between(range.cloud);
  out.rain = between(range.rain);
  out.storm = between(range.storm);
  out.windDir = random() * Math.PI * 2;
  out.waveDir = out.windDir;
  return out;
}

/** Called before the player update so the air current immediately affects flight. */
export function updateSkyWeather(
  dt: number,
  index: number,
  lat: number,
  country: { a3: string; name: string; a2: string } | null,
  now = Date.now(),
): void {
  const nextClimate = country ? classifyClimate(country.a3, lat) : 'oceanic';
  const nextCode = country?.a3 ?? 'OCEAN';
  const nextKey = `${nextCode}:${nextClimate}:${Math.floor(now / COUNTRY_WEATHER_MS)}`;
  if (nextKey !== activeKey) {
    activeKey = nextKey;
    if (country) countryWeather(nextCode, nextClimate, lat, Math.floor(now / COUNTRY_WEATHER_MS), target);
    else Object.assign(target, weatherState.current);
    countryIndex = index;
    countryCode = nextCode;
    countryName = country?.name ?? '공해';
    flag = country ? flagEmoji(country.a2) : '🌊';
    climate = nextClimate;
    Object.assign(skyWeather, { countryIndex, countryCode, countryName, flag, climate });
  }
  if (!country) Object.assign(target, weatherState.current);

  current.hs = damp(current.hs, target.hs, 0.18, dt);
  current.period = damp(current.period, target.period, 0.18, dt);
  current.wind = damp(current.wind, target.wind, 0.24, dt);
  current.cloud = damp(current.cloud, target.cloud, 0.2, dt);
  current.rain = damp(current.rain, target.rain, 0.2, dt);
  current.storm = damp(current.storm, target.storm, 0.2, dt);
  current.windDir = dampAngle(current.windDir, target.windDir, 0.18, dt);
  current.waveDir = current.windDir;
  current.kind = target.kind;
  Object.assign(skyWeather, current);
}
