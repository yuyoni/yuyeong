import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { STORAGE_KEYS, storage } from '@/src/lib/storage';

export type GraphicsSetting = 'auto' | 'low' | 'medium' | 'high';
export type SkyMode = 'real' | 'day' | 'sunset' | 'night';
/** 날씨: 자동(결정적 랜덤) 또는 고정 */
export type WeatherSetting = 'auto' | 'clear' | 'cloudy' | 'rain' | 'storm';
export const WEATHER_SETTINGS: WeatherSetting[] = ['auto', 'clear', 'cloudy', 'rain', 'storm'];

export interface Settings {
  graphics: GraphicsSetting;
  volMaster: number;
  volAmbient: number;
  volSfx: number;
  mouseSens: number;
  invertY: boolean;
  sky: SkyMode;
  weather: WeatherSetting;
  reduceMotion: boolean;
  /** ASMR 파도 모드(해안 파도 레이어 확장, 해안 +3dB, 바람 −6dB) */
  asmr: boolean;
  /** 바람에 떠밀리기(표류) */
  drift: boolean;
  /** 화면 상단 방위 스트립(데스크톱 전용) */
  headingStrip: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  graphics: 'auto',
  volMaster: 80,
  volAmbient: 80,
  volSfx: 80,
  mouseSens: 50,
  invertY: false,
  sky: 'real',
  weather: 'auto',
  reduceMotion: false,
  asmr: true,
  drift: true,
  headingStrip: false,
};

const GRAPHICS: GraphicsSetting[] = ['auto', 'low', 'medium', 'high'];
const SKIES: SkyMode[] = ['real', 'day', 'sunset', 'night'];

/** 저장된 값 검증: 알 수 없는 키/잘못된 타입은 기본값으로 */
export function sanitizeSettings(raw: unknown): Settings {
  const s: Settings = { ...DEFAULT_SETTINGS };
  if (typeof raw !== 'object' || raw === null) return s;
  const r = raw as Record<string, unknown>;
  const num = (k: keyof Settings, lo: number, hi: number) => {
    const v = r[k];
    if (typeof v === 'number' && Number.isFinite(v)) (s as unknown as Record<string, unknown>)[k] = Math.min(hi, Math.max(lo, v));
  };
  const bool = (k: keyof Settings) => {
    if (typeof r[k] === 'boolean') (s as unknown as Record<string, unknown>)[k] = r[k];
  };
  if (GRAPHICS.includes(r.graphics as GraphicsSetting)) s.graphics = r.graphics as GraphicsSetting;
  if (SKIES.includes(r.sky as SkyMode)) s.sky = r.sky as SkyMode;
  if (WEATHER_SETTINGS.includes(r.weather as WeatherSetting)) s.weather = r.weather as WeatherSetting;
  num('volMaster', 0, 100);
  num('volAmbient', 0, 100);
  num('volSfx', 0, 100);
  num('mouseSens', 1, 100);
  bool('invertY');
  bool('reduceMotion');
  bool('asmr');
  bool('drift');
  bool('headingStrip');
  return s;
}

interface SettingsStore extends Settings {
  set: (patch: Partial<Settings>) => void;
}

const isObj = (v: unknown): v is object => typeof v === 'object' && v !== null;

export const useSettings = create<SettingsStore>()(
  subscribeWithSelector((set) => ({
    ...sanitizeSettings(storage.getJSON(STORAGE_KEYS.settings, isObj)),
    set: (patch) => set(patch),
  })),
);

useSettings.subscribe(
  (s) => s,
  (s) => {
    const { set: _omit, ...data } = s;
    void _omit;
    storage.setJSON(STORAGE_KEYS.settings, data);
  },
);
