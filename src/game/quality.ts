/** 그래픽 프리셋(05 문서 2절) */
import { create } from 'zustand';

export type Preset = 'low' | 'medium' | 'high';

export interface PresetSpec {
  dpr: [number, number];
  oceanGrid: number;
  chunkRadius: number;
  waveCount: number;
  /** 수면 디테일 노멀 층 수 */
  detailLayers: number;
  smaa: boolean;
  bloom: boolean;
  chromatic: boolean;
  godRays: number;
  particles: number;
  fishSchools: number;
  fishPerSchool: number;
  /** 바다생물 인스턴스 총량(B-1) */
  creatureInstances: number;
  glassBlur: boolean;
}

export const PRESETS: Record<Preset, PresetSpec> = {
  low: {
    dpr: [1, 1],
    oceanGrid: 128,
    chunkRadius: 2,
    waveCount: 8,
    detailLayers: 2,
    smaa: false,
    bloom: false,
    chromatic: false,
    godRays: 0,
    particles: 600,
    fishSchools: 0,
    fishPerSchool: 0,
    creatureInstances: 150,
    glassBlur: false,
  },
  medium: {
    dpr: [1, 1.5],
    oceanGrid: 256,
    chunkRadius: 3,
    waveCount: 12,
    detailLayers: 4,
    smaa: true,
    bloom: true,
    chromatic: false,
    godRays: 8,
    particles: 1500,
    fishSchools: 3,
    fishPerSchool: 40,
    creatureInstances: 450,
    glassBlur: true,
  },
  high: {
    dpr: [1, 2],
    oceanGrid: 384,
    chunkRadius: 4,
    waveCount: 16,
    detailLayers: 4,
    smaa: true,
    bloom: true,
    chromatic: true,
    godRays: 14,
    particles: 3000,
    fishSchools: 5,
    fishPerSchool: 60,
    creatureInstances: 900,
    glassBlur: true,
  },
};

const ORDER: Preset[] = ['low', 'medium', 'high'];

export function stepPreset(p: Preset, dir: -1 | 1): Preset {
  const i = Math.max(0, Math.min(ORDER.length - 1, ORDER.indexOf(p) + dir));
  return ORDER[i];
}

export function isMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return ('ontouchstart' in window || navigator.maxTouchPoints > 0) && window.innerWidth < 900;
}

interface QualityState {
  /** 실제 적용 중인 프리셋 */
  preset: Preset;
  /** 자동 모드 전환 횟수(세션당 최대 4) */
  autoChanges: number;
  setPreset: (p: Preset) => void;
}

export const useQuality = create<QualityState>()((set) => ({
  preset: 'medium',
  autoChanges: 0,
  setPreset: (preset) => set({ preset }),
}));
