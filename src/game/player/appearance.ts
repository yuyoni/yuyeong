/**
 * 아바타 외형(순수). 32비트 시드 하나로 결정적으로 만든다(mulberry32).
 * 시드는 프로필과 함께 처음 한 번 무작위로 만들어 localStorage에 저장하고, 네트워크 Hello의 `ap`로 보낸다.
 * 같은 시드 → 모든 사람의 화면에서 같은 모습.
 */
import { hashString } from '@/src/lib/math';

export const BODY_TYPES = ['thin', 'normal', 'sturdy'] as const;
export type BodyType = (typeof BODY_TYPES)[number];

export const SKIN_TONES = ['#F5D7C3', '#EBC1A0', '#D9A27A', '#B97A55', '#8D5A3B', '#5E3B27'] as const;

export const HAIR_STYLES = ['short', 'buzz', 'bob', 'ponytail', 'curly', 'bun', 'long'] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];
export const HAIR_STYLE_LABEL: Record<HairStyle, string> = {
  short: '짧은 머리',
  buzz: '버즈컷',
  bob: '단발',
  ponytail: '포니테일',
  curly: '곱슬',
  bun: '똥머리',
  long: '긴 생머리',
};

/** 검정, 진갈색, 밝은 갈색, 금발, 적갈색, 회색, 염색(민트/분홍) */
export const HAIR_COLORS = ['#1B1714', '#3B2418', '#7A5232', '#E2C07A', '#8E3B22', '#A8A8A8', 'dyed'] as const;
export const DYED = ['#7FE0C4', '#FF9CC8'] as const;

export const SUITS = ['onepiece', 'trunks', 'rashguard'] as const;
export type SuitType = (typeof SUITS)[number];

/** 보조색(수영복 무늬/라인) */
export const ACCENT_COLORS = ['#F4F4F4', '#1E2A38', '#FFD27A', '#FF7A6B', '#5FD4D6', '#B88CFF', '#5BD68A', '#FF8CC6'] as const;

export const EYES = ['round', 'smile', 'sleepy', 'sparkle'] as const;
export type EyeType = (typeof EYES)[number];
export const MOUTHS = ['smile', 'grin', 'o', 'flat'] as const;
export type MouthType = (typeof MOUTHS)[number];
export const BROWS = ['soft', 'arched', 'straight'] as const;
export type BrowType = (typeof BROWS)[number];

export interface Face {
  eyes: EyeType;
  mouth: MouthType;
  brows: BrowType;
  /** 볼터치 */
  blush: boolean;
}

export interface Appearance {
  body: BodyType;
  /** 키 배율 0.92~1.08 */
  height: number;
  /** 피부색 hex */
  skin: string;
  hairStyle: HairStyle;
  /** 머리색 hex(염색이면 민트/분홍 중 하나) */
  hairColor: string;
  suit: SuitType;
  /** 보조색 hex. 주 색은 플레이어가 고른 수영모 색 */
  suitAccent: string;
  /** 이마에 올린 물안경(40%) */
  goggles: boolean;
  /** 수영모(25%, 머리카락을 가림) */
  swimCap: boolean;
  face: Face;
}

/** mulberry32: 32비트 상태 → [0, 1) */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(rnd: () => number, list: readonly T[]): T => list[Math.floor(rnd() * list.length) % list.length];

export function appearanceFromSeed(seed: number): Appearance {
  const rnd = mulberry32(seed);
  const body = pick(rnd, BODY_TYPES);
  const height = 0.92 + rnd() * 0.16;
  const skin = pick(rnd, SKIN_TONES);
  const hairStyle = pick(rnd, HAIR_STYLES);
  const hc = pick(rnd, HAIR_COLORS);
  const dyed = pick(rnd, DYED);
  const hairColor = hc === 'dyed' ? dyed : hc;
  const suit = pick(rnd, SUITS);
  const suitAccent = pick(rnd, ACCENT_COLORS);
  const goggles = rnd() < 0.4;
  const swimCap = rnd() < 0.25;
  const face: Face = {
    eyes: pick(rnd, EYES),
    mouth: pick(rnd, MOUTHS),
    brows: pick(rnd, BROWS),
    blush: rnd() < 0.5,
  };
  return { body, height, skin, hairStyle, hairColor, suit, suitAccent, goggles, swimCap, face };
}

/** 새 무작위 시드(32비트 부호 없는 정수) */
export function randomSeed(): number {
  if (typeof crypto !== 'undefined' && 'getRandomValues' in crypto) {
    return crypto.getRandomValues(new Uint32Array(1))[0];
  }
  return Math.floor(Math.random() * 4294967296) >>> 0;
}

/** 수신 값 검증: 0 ≤ ap < 2^32 정수만 */
export function parseSeed(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 0xffffffff) return null;
  return v;
}

/** `ap`가 없는 옛 메시지: id 해시로 대체(모두에게 같은 결과) */
export function seedFromId(id: string): number {
  return hashString(id) >>> 0;
}

export function resolveSeed(ap: unknown, id: string): number {
  return parseSeed(ap) ?? seedFromId(id);
}

/** 머티리얼/지오메트리 공유 키(같은 조합은 같은 리소스) */
export function materialKey(a: Appearance, mainColor: string): string {
  return `${a.skin}|${a.hairColor}|${mainColor}|${a.suitAccent}`;
}

/** 얼굴 텍스처 캐시 키 */
export function faceKey(f: Face, skin: string, expr: string): string {
  return `${f.eyes}|${f.mouth}|${f.brows}|${f.blush ? 1 : 0}|${skin}|${expr}`;
}
