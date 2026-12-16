/**
 * 헤엄 소리 파라미터(순수 함수, 05 문서 9.6): 무작위 변주, 속도 연동, 수면/수중 크로스페이드, 볼륨 규칙.
 */
import { clamp, smoothstep } from '@/src/lib/math';

export const SWIM_AUDIO = {
  /** 왼손/오른손 팬 */
  pan: 0.35,
  /** 볼륨 ±20%, 피치 ±12% */
  volVar: 0.2,
  pitchVar: 0.12,
  /** 리버브 wet 상한(가깝고 드라이하게) */
  maxWet: 0.08,
  /** 수면 ↔ 수중 크로스페이드(초) */
  crossfade: 0.25,
  /** 헤엄 이벤트 순간 파도 버스 덕킹 */
  duckDb: -3,
  duckSec: 0.15,
  /** 원격 플레이어 */
  remoteDb: -6,
  refDistance: 3,
  rolloff: 1.5,
  /** ASMR 모드 가산 */
  asmrDb: 2,
  /** 동시 활성 그레인 상한 */
  maxVoices: 64,
  /** 표류(정지) 찰랑임 간격 */
  lapMin: 4,
  lapMax: 7,
  /** 수중 기포 "보글보글" 간격과 개수 */
  exhaleMin: 3,
  exhaleMax: 5,
  exhaleCountMin: 3,
  exhaleCountMax: 8,
} as const;

export const dbToGain = (db: number): number => Math.pow(10, db / 20);

/** 매번 다르게: base × (1 ± pct) */
export const vary = (rnd: () => number, base: number, pct: number): number => base * (1 + (rnd() * 2 - 1) * pct);

/** 정수 범위 랜덤 [lo, hi] */
export const randInt = (rnd: () => number, lo: number, hi: number): number => lo + Math.floor(rnd() * (hi - lo + 1));

/** 이벤트 좌우 → 팬 값 */
export const sidePan = (side: -1 | 0 | 1): number => side * SWIM_AUDIO.pan;

/**
 * 속도 연동 세기: 기본(부드럽고 드문드문) 0.75 → Shift(빠르게) 1.25까지. speed는 u/s(기본 6, 빠르게 12)
 */
export function swimIntensity(speed: number, fast: boolean): number {
  const s = clamp(speed / 6, 0, 2.2);
  const base = 0.55 + 0.2 * Math.min(1, s);
  return fast ? Math.min(1.35, base + 0.5) : base;
}

/** 빠르게 헤엄일 때 그레인(물보라) 수 배율 */
export const grainMul = (fast: boolean): number => (fast ? 1.6 : 1);

/** 수면/수중 세트 게인(블렌드 0 = 수면, 1 = 수중): 등전력 크로스페이드 */
export function setGains(underT: number): { surface: number; under: number } {
  const t = clamp(underT, 0, 1);
  return { surface: Math.cos((t * Math.PI) / 2), under: Math.sin((t * Math.PI) / 2) };
}

/** 헤엄 버스 최종 게인(효과음 볼륨은 sfx 버스가 곱한다): ASMR +2dB, 원격 −6dB */
export function swimBusGain(asmr: boolean, remote = false): number {
  return (asmr ? dbToGain(SWIM_AUDIO.asmrDb) : 1) * (remote ? dbToGain(SWIM_AUDIO.remoteDb) : 1);
}

/** 수중 몸이 물을 가르는 "우우웅": 속도 비례 게인과 컷오프 */
export function glideLayer(speed: number, underT: number): { gain: number; cutoff: number } {
  const s = clamp(speed / 8, 0, 1);
  return { gain: 0.32 * s * smoothstep(0.3, 0.9, underT), cutoff: 180 + 320 * s };
}

/** 물살 타기 연속 "촤아아" 게인 */
export const cruiseRush = (cruising: boolean, underT: number): number => (cruising ? 0.55 * (1 - clamp(underT, 0, 1)) : 0);

/** 표류(정지) 찰랑임: 수면에서 거의 멈춰 있을 때만 */
export const lappingActive = (speed: number, underT: number, cruising: boolean): boolean => !cruising && speed < 0.4 && underT < 0.3;

/** 샘플 모드: manifest.swim에서 이벤트별 목록 */
export type SwimSampleKey = 'entry' | 'pull' | 'drip' | 'kick';
export function sampleKeyFor(type: string): SwimSampleKey | null {
  switch (type) {
    case 'handEntry':
      return 'entry';
    case 'pull':
      return 'pull';
    case 'recovery':
      return 'drip';
    case 'kick':
      return 'kick';
    default:
      return null;
  }
}

/** manifest JSON 검증: swim: { entry: string[], ... } 중 문자열 배열만 남긴다 */
export function parseSwimManifest(raw: unknown): Partial<Record<SwimSampleKey, string[]>> {
  const out: Partial<Record<SwimSampleKey, string[]>> = {};
  if (typeof raw !== 'object' || raw === null) return out;
  const swim = (raw as Record<string, unknown>).swim;
  if (typeof swim !== 'object' || swim === null) return out;
  for (const k of ['entry', 'pull', 'drip', 'kick'] as const) {
    const v = (swim as Record<string, unknown>)[k];
    if (Array.isArray(v)) {
      const list = v.filter((x): x is string => typeof x === 'string' && x.length > 0 && !x.includes('..'));
      if (list.length > 0) out[k] = list;
    }
  }
  return out;
}
