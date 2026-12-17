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

/**
 * 수영복 종류. 'tesla_bikini'(3)는 화성 테슬라 레이스 8000점 보상이라 무작위 외형에는 나오지 않는다(RANDOM_SUITS).
 * 패킹 2비트(0~3)에 딱 맞는다. 이 값을 모르는 예전 클라이언트는 범위 밖이라 기본값(원피스)으로 본다.
 */
export const SUITS = ['onepiece', 'trunks', 'rashguard', 'tesla_bikini'] as const;
export type SuitType = (typeof SUITS)[number];
/** 무작위(시드) 외형에서 고르는 수영복 수. 보상 수영복은 빼고, 예전 시드의 모습도 그대로 유지한다 */
export const RANDOM_SUITS = 3;
/** 테슬라 비키니 SUITS 인덱스 */
export const TESLA_BIKINI = 3;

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
  /** 수영모 앞 로고(보상으로 얻는 것. 수영모를 쓸 때만 보인다) */
  capLogo?: CapLogo | null;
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
  const suit = pick(rnd, SUITS.slice(0, RANDOM_SUITS));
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

// ───────────── 명시적 외형(B-2): 캐릭터 패널에서 고르고 localStorage에 필드로 저장 ─────────────

/** 캐릭터 패널의 머리색 8개(예전 '염색'은 민트·분홍 두 개로 분리) */
export const HAIR_PALETTE = ['#1B1714', '#3B2418', '#7A5232', '#E2C07A', '#8E3B22', '#A8A8A8', DYED[0], DYED[1]] as const;
/** 키 단계(0~7) → 배율 0.92~1.08 */
export const HEIGHT_STEPS = 8;
export const heightFromStep = (i: number): number => 0.92 + (0.16 * i) / (HEIGHT_STEPS - 1);

/** 수영모 로고: 0 = 없음, 1 = 테슬라(화성 테슬라 레이스 1000점 보상) */
export const CAP_LOGOS = ['none', 'tesla'] as const;
export type CapLogo = Exclude<(typeof CAP_LOGOS)[number], 'none'>;
/** 명시적 외형 필드(인덱스는 위 목록 기준). 주 색(수영복·수영모)은 프로필 color */
export interface Look {
  body: number;
  height: number;
  skin: number;
  hairStyle: number;
  hairColor: number;
  suit: number;
  accent: number;
  eyes: number;
  mouth: number;
  brows: number;
  blush: boolean;
  goggles: boolean;
  cap: boolean;
  /**
   * 수영모 로고(CAP_LOGOS 인덱스). `ap` 28비트가 꽉 차서 패킹에 넣지 않고 Hello의 `cl`로 따로 보낸다.
   * 없던 예전 저장값은 0.
   */
  capLogo?: number;
}

export const LOOK_RANGES = {
  body: BODY_TYPES.length,
  height: HEIGHT_STEPS,
  skin: SKIN_TONES.length,
  hairStyle: HAIR_STYLES.length,
  hairColor: HAIR_PALETTE.length,
  suit: SUITS.length,
  accent: ACCENT_COLORS.length,
  eyes: EYES.length,
  mouth: MOUTHS.length,
  brows: BROWS.length,
} as const;
type IndexField = keyof typeof LOOK_RANGES;
const INDEX_FIELDS = Object.keys(LOOK_RANGES) as IndexField[];

export const DEFAULT_LOOK: Look = {
  body: 1,
  height: 4,
  skin: 1,
  hairStyle: 0,
  hairColor: 1,
  suit: 0,
  accent: 0,
  eyes: 0,
  mouth: 0,
  brows: 0,
  blush: true,
  goggles: true,
  cap: false,
};

/**
 * 네트워크 `ap` 비트 패킹(32비트 부호 없는 정수). 상위 4비트 태그 0xA = 패킹된 외형.
 * 태그가 없으면 예전 시드로 본다(lookFromSeed).
 */
export const LOOK_TAG = 0xa;
export const LOOK_BITS: readonly [Exclude<keyof Look, 'capLogo'>, number][] = [
  ['body', 2],
  ['height', 3],
  ['skin', 3],
  ['hairStyle', 3],
  ['hairColor', 3],
  ['suit', 2],
  ['accent', 3],
  ['eyes', 2],
  ['mouth', 2],
  ['brows', 2],
  ['blush', 1],
  ['goggles', 1],
  ['cap', 1],
];

export const isCapLogo = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < CAP_LOGOS.length;
/** 2^32: 패킹 외형(uint32) 위에 로고 번호를 얹어 하나의 숫자 키로 만든다(안전 정수 범위 안) */
const AP_SPAN = 0x100000000;
/** 외형 전체 키(로고 포함). 아바타를 다시 만들지 판단하는 데 쓴다 */
export const lookKey = (l: Look): number => packLook(l) + (l.capLogo ?? 0) * AP_SPAN;
/** 원격 피어의 `ap` + `cl` → 하나의 키(appearanceFromAp가 다시 나눈다) */
export const apWithLogo = (ap: number, cl: number): number => (ap >>> 0) + (isCapLogo(cl) ? cl : 0) * AP_SPAN;
export function isPackedLook(ap: number): boolean {
  return ap >>> 28 === LOOK_TAG;
}

export function packLook(l: Look): number {
  let v = 0;
  let shift = 0;
  for (const [k, bits] of LOOK_BITS) {
    const raw = l[k];
    const n = typeof raw === 'boolean' ? (raw ? 1 : 0) : raw;
    v |= (n & ((1 << bits) - 1)) << shift;
    shift += bits;
  }
  return ((LOOK_TAG << 28) | v) >>> 0;
}

/** 패킹 해제. 범위 밖 인덱스(예: 체형 3, 머리 7)는 그 필드만 기본값 */
export function unpackLook(ap: number): Look {
  const out: Look = { ...DEFAULT_LOOK };
  let shift = 0;
  for (const [k, bits] of LOOK_BITS) {
    const n = (ap >>> shift) & ((1 << bits) - 1);
    shift += bits;
    if (k === 'blush' || k === 'goggles' || k === 'cap') out[k] = n === 1;
    else if (n < LOOK_RANGES[k as IndexField]) out[k as IndexField] = n;
  }
  return out;
}

/** localStorage 값 검증(필드별 기본값 대체) */
export function sanitizeLook(raw: unknown): Look | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const out: Look = { ...DEFAULT_LOOK };
  for (const k of INDEX_FIELDS) {
    const v = r[k];
    if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < LOOK_RANGES[k]) out[k] = v;
  }
  for (const k of ['blush', 'goggles', 'cap'] as const) if (typeof r[k] === 'boolean') out[k] = r[k];
  out.capLogo = isCapLogo(r.capLogo) ? r.capLogo : 0;
  return out;
}

/** 예전 시드 → 같은 모습의 명시적 외형(appearanceFromSeed와 같은 난수 순서) */
export function lookFromSeed(seed: number): Look {
  const rnd = mulberry32(seed);
  const idx = (n: number) => Math.floor(rnd() * n) % n;
  const body = idx(BODY_TYPES.length);
  const h = rnd();
  const skin = idx(SKIN_TONES.length);
  const hairStyle = idx(HAIR_STYLES.length);
  const hc = idx(HAIR_COLORS.length);
  const dyed = idx(DYED.length);
  const hairColor = HAIR_COLORS[hc] === 'dyed' ? 6 + dyed : hc;
  const suit = idx(RANDOM_SUITS);
  const accent = idx(ACCENT_COLORS.length);
  const goggles = rnd() < 0.4;
  const cap = rnd() < 0.25;
  const eyes = idx(EYES.length);
  const mouth = idx(MOUTHS.length);
  const brows = idx(BROWS.length);
  const blush = rnd() < 0.5;
  return { body, height: Math.round(h * (HEIGHT_STEPS - 1)), skin, hairStyle, hairColor, suit, accent, eyes, mouth, brows, blush, goggles, cap };
}

export function randomLook(): Look {
  return lookFromSeed(randomSeed());
}

export function lookToAppearance(l: Look): Appearance {
  return {
    body: BODY_TYPES[l.body],
    height: heightFromStep(l.height),
    skin: SKIN_TONES[l.skin],
    hairStyle: HAIR_STYLES[l.hairStyle],
    hairColor: HAIR_PALETTE[l.hairColor],
    suit: SUITS[l.suit],
    suitAccent: ACCENT_COLORS[l.accent],
    goggles: l.goggles,
    swimCap: l.cap,
    capLogo: l.capLogo ? (CAP_LOGOS[l.capLogo] as CapLogo) : null,
    face: { eyes: EYES[l.eyes], mouth: MOUTHS[l.mouth], brows: BROWS[l.brows], blush: l.blush },
  };
}

/** 네트워크 `ap` → 외형(패킹이면 해제, 아니면 예전 시드) */
export function appearanceFromAp(key: number): Appearance {
  const ap = key % AP_SPAN >>> 0;
  const cl = Math.floor(key / AP_SPAN);
  const look = isPackedLook(ap) ? unpackLook(ap) : lookFromSeed(ap);
  look.capLogo = isCapLogo(cl) ? cl : 0;
  return lookToAppearance(look);
}
export const lookEquals = (a: Look, b: Look): boolean => lookKey(a) === lookKey(b);
