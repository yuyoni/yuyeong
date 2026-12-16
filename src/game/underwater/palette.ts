/**
 * 수중/밤 팔레트(순수 함수). 어떤 깊이·시각에도 완전한 검정이 되지 않고 "푸른 바다" 느낌을 유지한다.
 *
 * - 밝기 = mix(1.0, 0.38, smoothstep(0, 150, depth)), 채도 유지, 색상은 청록 → 남색으로만 이동.
 * - 하한(150m 이상): 낮 #0A3A5C, 밤 얕음 #0B3354, 밤 깊음 #061F38.
 * - 밤 계수 하한: 수중 0.45, 수면 0.35.
 */
import { smoothstep } from '@/src/lib/math';

export type RGB = [number, number, number];

export const hexToRgb = (hex: string): RGB => {
  const n = parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

export const PALETTE = {
  /** 수평 방향 안개색(얕은 낮). 위·아래는 UW_GRADIENT */
  dayShallow: hexToRgb('#12607A'),
  dayDeep: hexToRgb('#0A3A5C'),
  nightShallow: hexToRgb('#0B3354'),
  nightDeep: hexToRgb('#061F38'),
  /** 수면 물색 하한 */
  waterFloor: hexToRgb('#0A2D47'),
  nightSkyHorizon: hexToRgb('#13294A'),
  nightSkyZenith: hexToRgb('#050E1F'),
};

/**
 * 수중 안개의 시선 방향 그라데이션(화면 sRGB): 위(밝은 청록, 태양 쪽은 셰이더가 더 밝게) → 수평(PALETTE) → 아래(깊은 남색).
 * 낮/밤 × 얕음(0m)/깊음(150m) 네 모서리를 depth·daylight로 보간한다.
 */
export const UW_GRADIENT = {
  up: { dayShallow: hexToRgb('#2A9DB0'), dayDeep: hexToRgb('#164E72'), nightShallow: hexToRgb('#12406A'), nightDeep: hexToRgb('#0A2C4E') },
  down: { dayShallow: hexToRgb('#0A3550'), dayDeep: hexToRgb('#062640'), nightShallow: hexToRgb('#071F38'), nightDeep: hexToRgb('#041629') },
} as const;

type Corners = { dayShallow: RGB; dayDeep: RGB; nightShallow: RGB; nightDeep: RGB };

function corners(c: Corners, depth: number, day: number, flash: number, out: RGB): RGB {
  const s = smoothstep(0, DEEP_RANGE, depth);
  for (let i = 0; i < 3; i++) {
    const d = c.dayShallow[i] + (c.dayDeep[i] - c.dayShallow[i]) * s;
    const n = c.nightShallow[i] + (c.nightDeep[i] - c.nightShallow[i]) * s;
    out[i] = Math.min(1, n + (d - n) * day + flash * 0.25);
  }
  return out;
}

/** 위·수평·아래 안개색(sRGB) 한 번에 */
export function underwaterFogGradient(depth: number, day: number, flash: number, up: RGB, hor: RGB, down: RGB): void {
  corners(UW_GRADIENT.up, depth, day, flash, up);
  corners(PALETTE, depth, day, flash, hor);
  corners(UW_GRADIENT.down, depth, day, flash, down);
}

/**
 * 수중 가시거리(05 문서 5.2): 안개 90% 거리 = 얕은 곳(< 20m) 약 110u, 깊이 100에서 약 60u.
 * 안개 f = 1 − exp(−(d·k)²) = 0.9 → d·k = √ln10 ≈ 1.517
 */
export const FOG90 = Math.sqrt(Math.log(10));
export const UW_VIS = { shallow: 110, deep: 60, from: 20, to: 100 } as const;
export const uwFogDensity = (depth: number): number => {
  const t = smoothstep(UW_VIS.from, UW_VIS.to, depth);
  return FOG90 / (UW_VIS.shallow + (UW_VIS.deep - UW_VIS.shallow) * t);
};
export const uwVisibility = (depth: number): number => FOG90 / uwFogDensity(depth);
/** 아래 해저까지 거리가 가시거리를 넘으면 1(깊은 바다 연출: 아래쪽 안개를 더 어둡게) */
export const deepSeaFactor = (floorDist: number, depth: number): number => {
  const v = uwVisibility(depth);
  return smoothstep(v * 0.85, v * 1.25, floorDist);
};

export const NIGHT_FLOOR = { underwater: 0.45, surface: 0.35 };
export const DEEP_RANGE = 150;

/** 깊이별 밝기 계수 */
export const depthBrightness = (depth: number): number => 1 + (0.38 - 1) * smoothstep(0, DEEP_RANGE, depth);

/**
 * 하루 빛의 양(0=한밤, 1=맑은 낮). 태양 강도에 구름 감쇠를 곱한다.
 * 결과는 팔레트 보간 계수로만 쓰이므로, 밤 하한은 밤 팔레트 자체가 보장한다.
 */
export const daylight = (sunIntensity: number, cloud: number): number => Math.max(0, Math.min(1, sunIntensity * (1 - 0.45 * cloud)));

/**
 * 수중 안개색(sRGB 0..1). 낮 팔레트: 얕음 → 깊음을 밝기 공식으로, 밤 팔레트: 밤 얕음 → 밤 깊음.
 * 두 팔레트를 daylight로 섞는다. 번개(flash)는 잠깐 밝힌다.
 */
export function underwaterFogRgb(depth: number, day: number, flash = 0, out: RGB = [0, 0, 0]): RGB {
  const s = smoothstep(0, DEEP_RANGE, depth);
  for (let i = 0; i < 3; i++) {
    const d = PALETTE.dayShallow[i] + (PALETTE.dayDeep[i] - PALETTE.dayShallow[i]) * s;
    const n = PALETTE.nightShallow[i] + (PALETTE.nightDeep[i] - PALETTE.nightShallow[i]) * s;
    out[i] = Math.min(1, n + (d - n) * day + flash * 0.25);
  }
  return out;
}

/** 상대 휘도(sRGB 근사) */
export const luma = (c: RGB): number => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];

/** HSV 색상(0..360) */
export function hue(c: RGB): number {
  const [r, g, b] = c;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return 0;
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/** HSV 채도 */
export function saturation(c: RGB): number {
  const max = Math.max(...c);
  return max === 0 ? 0 : (max - Math.min(...c)) / max;
}

// ───── 톤매핑 보정 ─────
// 화면은 마지막에 ACES Filmic(three 구현, exposure 0.9)을 거친다. ACES의 toe가 어두운 남색을 거의 검정으로 누르므로,
// 위 팔레트 색은 "화면에 보일 색"으로 보고, 씬에 넣을 선형 값은 ACES 역함수로 구한다.

export const TONE_EXPOSURE = 0.9;

const srgbToLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

// three tonemapping_pars_fragment의 행렬(GLSL mat3 열 우선 → 여기서는 행 우선으로 풀어 씀)
const IN = [
  [0.59719, 0.35458, 0.04823],
  [0.076, 0.90834, 0.01566],
  [0.0284, 0.13383, 0.83777],
];
const OUT = [
  [1.60475, -0.53108, -0.07367],
  [-0.10208, 1.10813, -0.00605],
  [-0.00327, -0.07276, 1.07602],
];
/** 3×3 행렬 × 벡터(out 재사용, v와 out이 같아도 안전) */
function mul(m: number[][], v: RGB, out: RGB = [0, 0, 0]): RGB {
  const x = v[0];
  const y = v[1];
  const z = v[2];
  out[0] = m[0][0] * x + m[0][1] * y + m[0][2] * z;
  out[1] = m[1][0] * x + m[1][1] * y + m[1][2] * z;
  out[2] = m[2][0] * x + m[2][1] * y + m[2][2] * z;
  return out;
}
const rrt = (v: number): number => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);

/** 씬 선형 RGB → 화면 선형 RGB(three ACESFilmicToneMapping과 같은 식) */
export function acesForward(lin: RGB, exposure = TONE_EXPOSURE): RGB {
  const k = exposure / 0.6;
  const a = mul(IN, [lin[0] * k, lin[1] * k, lin[2] * k]);
  const b = mul(OUT, [rrt(a[0]), rrt(a[1]), rrt(a[2])]);
  return [Math.min(1, Math.max(0, b[0])), Math.min(1, Math.max(0, b[1])), Math.min(1, Math.max(0, b[2]))];
}

function inv3(m: number[][]): number[][] {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [C / det, -(a * h - b * g) / det, (a * e - b * d) / det],
  ];
}
const IN_INV = inv3(IN);
const OUT_INV = inv3(OUT);

/** rrt(v) = y 의 양의 해(단조 증가 구간) */
function rrtInv(y: number): number {
  // (yC - 1)v² + (yD - A)v + (yE + B) = 0, A=0.0245786, B=0.000090537, C=0.983729, D=0.432951, E=0.238081
  const qa = y * 0.983729 - 1;
  const qb = y * 0.432951 - 0.0245786;
  const qc = y * 0.238081 + 0.000090537;
  if (Math.abs(qa) < 1e-9) return -qc / qb;
  const disc = Math.max(0, qb * qb - 4 * qa * qc);
  // qa < 0(y < 1.0166)이므로 큰 양의 해는 (-qb - sqrt)/(2qa)
  return (-qb - Math.sqrt(disc)) / (2 * qa);
}

/**
 * 화면에 보일 sRGB 색 → 씬에 넣을 선형 RGB(ACES 해석적 역함수).
 * 아주 진한 남색처럼 ACES 색역 밖인 성분은 0으로 잘린다(오차는 8bit 몇 단계).
 */
export function sceneLinearForDisplay(srgb: RGB, exposure = TONE_EXPOSURE, out: RGB = [0, 0, 0]): RGB {
  out[0] = srgbToLinear(srgb[0]);
  out[1] = srgbToLinear(srgb[1]);
  out[2] = srgbToLinear(srgb[2]);
  mul(OUT_INV, out, out);
  out[0] = rrtInv(out[0]);
  out[1] = rrtInv(out[1]);
  out[2] = rrtInv(out[2]);
  mul(IN_INV, out, out);
  const k = 0.6 / exposure;
  out[0] = Math.max(0, out[0] * k);
  out[1] = Math.max(0, out[1] * k);
  out[2] = Math.max(0, out[2] * k);
  return out;
}
