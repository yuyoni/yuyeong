/**
 * 해안 파도 위상 함수(05 문서 4.4). 수면 셰이더, 해저/육지 셰이더, 사운드가 같은 식을 쓴다.
 *
 * - 해안 거리(coastUnits)를 저주파 지리 노이즈로 ±8u 도메인 워프 → 해안선이 자로 그은 듯 반듯하지 않게.
 * - 파면 3개, 주기 7.3 / 9.1 / 11.7초(서로 무리수 비율에 가까워 30초 안에 반복이 보이지 않음).
 *   파면마다 해안을 따라 노이즈로 위상이 달라서 비스듬히, 조각조각 밀려온다. 주기마다 크기도 무작위(가끔 큰 세트).
 * - 3단계: 가팔라짐(surf zone 60u → 쇄파점) → 부서짐(흰 물마루 + 뒤에 남는 거품) → 거품이 녹으며 해안으로 흘러감.
 * - 해변: 밀려 올라온 물막(swash)이 모래를 덮었다가 물러나고, 젖은 모래가 4초에 걸쳐 마른다.
 *
 * GLSL과 TS가 같은 상수·노이즈(hash12 포트)를 쓴다. TS는 사운드(쇄파 순간)와 테스트용.
 */

export const SHORE = {
  /** 파면 주기(초) */
  periods: [7.3, 9.1, 11.7] as const,
  /** 파면별 고정 위상 오프셋 */
  phase0: [0, 0.37, 0.71] as const,
  /** surf zone 폭(u): 파면이 여기서 생겨 해안선(0)까지 밀려온다 */
  zone: 60,
  /** 주기 중 접근(0..approach) / 스워시(approach..1) 비율 */
  approach: 0.6,
  /** 도메인 워프 진폭(u) */
  warp: 8,
  /** 젖은 모래가 마르는 시간 상수(초) */
  dryTau: 4,
};

const PI = Math.PI;

/** GLSL shoreStrength와 같은 식: 세트파 계수 × 날씨(최대 파고) */
export function shoreStrengthTs(setF: number, maxH: number): number {
  const t = Math.min(1, Math.max(0, (maxH - 0.2) / 1.8));
  return setF * (0.35 + 0.65 * t * t * (3 - 2 * t));
}

// ───── TS 미러(GLSL hash12/vnoise와 같은 식) ─────
const fract = (x: number) => x - Math.floor(x);
const mod256 = (x: number) => x - 256 * Math.floor(x / 256);

export function hash12(x: number, y: number): number {
  const px = mod256(x);
  const py = mod256(y);
  let a = fract(px * 0.1031);
  let b = fract(py * 0.1031);
  let c = fract(px * 0.1031);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d;
  b += d;
  c += d;
  return fract((a + b) * c);
}

export function vnoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash12(ix, iy);
  const b = hash12(ix + 1, iy);
  const c = hash12(ix, iy + 1);
  const d = hash12(ix + 1, iy + 1);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** 파면 i의 이번 주기 진행도 u(0..1)와 주기 번호, 크기(0.55..1) × strength */
export function shoreWaveState(i: number, px: number, pz: number, t: number, strength: number) {
  const T = SHORE.periods[i];
  const n = vnoise(px * 0.0035 + i * 17, pz * 0.0035 + i * 17);
  const cyc = t / T + n * 0.9 + SHORE.phase0[i];
  const u = fract(cyc);
  const k = Math.floor(cyc);
  const size = 0.55 + 0.45 * vnoise(px * 0.006 + i * 5 + k * 3.1, pz * 0.006 + i * 5);
  const amp = strength * size;
  return { u, cycle: k, amp, breakD: 10 + 10 * amp, T };
}

/** 쇄파 순간의 진행도(크레스트가 쇄파점에 닿는 u) */
export const breakU = (breakD: number): number => SHORE.approach * (1 - breakD / SHORE.zone);

export interface ShoreSample {
  /** 수면 높이 추가(u) */
  h: number;
  /** 거품 양 0..1 */
  foam: number;
  /** 지금 물막이 덮고 있음 0..1 */
  cover: number;
  /** 젖음 0..1(덮임 또는 최근에 덮였다 마르는 중) */
  wet: number;
}

/** GLSL shoreWave와 같은 식(사운드/테스트용). c = coastUnits(+바다, −육지) */
export function shoreWave(px: number, pz: number, c: number, t: number, strength: number, out: ShoreSample = { h: 0, foam: 0, cover: 0, wet: 0 }): ShoreSample {
  const cw = c + (vnoise(px * 0.012, pz * 0.012) * 2 - 1) * SHORE.warp;
  let h = 0;
  let foam = 0;
  let cover = 0;
  let wet = 0;
  const A = SHORE.approach;
  for (let i = 0; i < 3; i++) {
    const s = shoreWaveState(i, px, pz, t, strength);
    const { u, amp, breakD, T } = s;
    const ua = Math.min(1, u / A);
    const d = SHORE.zone * (1 - ua);
    const x = cw - d;
    const grow = smooth(SHORE.zone, breakD, d);
    const broken = 1 - smooth(breakD - 4, breakD + 2, d);
    const width = 6 + (3 - 6) * grow;
    const prof = x < 0 ? Math.exp((-x * x) / (width * width * 0.35)) : Math.exp((-x * x) / (width * width * 2.5));
    const approaching = u < A ? 1 : 0;
    h += amp * 0.45 * prof * (0.3 + 0.7 * grow) * (1 - 0.6 * broken) * approaching;
    const bore = broken * Math.exp((-x * x) / 9);
    const trail = broken * (x >= 0 ? 1 : 0) * Math.exp((-Math.max(0, x) / 11) * 0.9);
    let f = Math.max(bore, trail * 0.85) * approaching * (cw > -2 ? 1 : 0);
    if (u >= A) {
      const post = (u - A) / (1 - A);
      f = Math.max(f, Math.exp(-post * 3) * (1 - smooth(0, breakD + 4, cw)) * (cw >= 0 ? 1 : 0) * 0.6);
    }
    foam = Math.max(foam, f * Math.min(1, amp * 1.2));
    // 스워시: 해안선(0)에서 육지 쪽 R까지 올라갔다 내려온다
    const R = -(6 + 12 * amp);
    const us = Math.min(1, Math.max(0, (u - A) / (1 - A)));
    const front = u >= A ? R * Math.sin(PI * us ** 0.7) : 0;
    if (u >= A && cw >= front && cw <= 0) cover = Math.max(cover, 1 - us * 0.3);
    if (cw < 0 && cw > R) {
      const ub = (1 - Math.asin(Math.min(1, Math.max(0, cw / R))) / PI) ** (1 / 0.7);
      let since = 99;
      if (u >= A && us > ub) since = (us - ub) * (1 - A) * T;
      else if (u < A) since = (1 - ub) * (1 - A) * T + u * T;
      wet = Math.max(wet, Math.exp(-since / SHORE.dryTau));
    }
  }
  out.h = h;
  out.foam = Math.min(1, foam);
  out.cover = cover;
  out.wet = Math.max(wet, cover);
  return out;
}

// ───── GLSL(사용처에서 noiseGlsl + voronoiGlsl 뒤에 넣는다) ─────
const f1 = (v: number) => v.toFixed(4);

export const shorelineGlsl = /* glsl */ `
float shorePeriod(int i) { return i == 0 ? ${f1(SHORE.periods[0])} : (i == 1 ? ${f1(SHORE.periods[1])} : ${f1(SHORE.periods[2])}); }
float shorePhase0(int i) { return i == 0 ? ${f1(SHORE.phase0[0])} : (i == 1 ? ${f1(SHORE.phase0[1])} : ${f1(SHORE.phase0[2])}); }

// x: 수면 높이 추가, y: 거품, z: 물막 덮임, w: 젖음
vec4 shoreWave(vec2 p, float c, float t, float strength) {
  float cw = c + (vnoise(p * 0.012) * 2.0 - 1.0) * ${f1(SHORE.warp)};
  float h = 0.0, foam = 0.0, cover = 0.0, wet = 0.0;
  const float A = ${f1(SHORE.approach)};
  const float Z = ${f1(SHORE.zone)};
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float T = shorePeriod(i);
    float n = vnoise(p * 0.0035 + fi * 17.0);
    float cyc = t / T + n * 0.9 + shorePhase0(i);
    float u = fract(cyc);
    float k = floor(cyc);
    float amp = strength * (0.55 + 0.45 * vnoise(vec2(p.x * 0.006 + fi * 5.0 + k * 3.1, p.y * 0.006 + fi * 5.0)));
    float breakD = 10.0 + 10.0 * amp;
    float ua = min(1.0, u / A);
    float d = Z * (1.0 - ua);
    float x = cw - d;
    float grow = smoothstep(Z, breakD, d);
    float broken = 1.0 - smoothstep(breakD - 4.0, breakD + 2.0, d);
    float width = mix(6.0, 3.0, grow);
    float prof = x < 0.0 ? exp(-x * x / (width * width * 0.35)) : exp(-x * x / (width * width * 2.5));
    float approaching = u < A ? 1.0 : 0.0;
    h += amp * 0.45 * prof * (0.3 + 0.7 * grow) * (1.0 - 0.6 * broken) * approaching;
    float bore = broken * exp(-x * x / 9.0);
    float trail = broken * step(0.0, x) * exp(-max(0.0, x) / 11.0 * 0.9);
    float f = max(bore, trail * 0.85) * approaching * step(-2.0, cw);
    if (u >= A) {
      float post = (u - A) / (1.0 - A);
      f = max(f, exp(-post * 3.0) * (1.0 - smoothstep(0.0, breakD + 4.0, cw)) * step(0.0, cw) * 0.6);
    }
    foam = max(foam, f * min(1.0, amp * 1.2));
    float R = -(6.0 + 12.0 * amp);
    float us = clamp((u - A) / (1.0 - A), 0.0, 1.0);
    float front = u >= A ? R * sin(3.14159265 * pow(us, 0.7)) : 0.0;
    if (u >= A && cw >= front && cw <= 0.0) cover = max(cover, 1.0 - us * 0.3);
    if (cw < 0.0 && cw > R) {
      float ub = pow(1.0 - asin(clamp(cw / R, 0.0, 1.0)) / 3.14159265, 1.0 / 0.7);
      float since = 99.0;
      if (u >= A && us > ub) since = (us - ub) * (1.0 - A) * T;
      else if (u < A) since = (1.0 - ub) * (1.0 - A) * T + u * T;
      wet = max(wet, exp(-since / ${f1(SHORE.dryTau)}));
    }
  }
  return vec4(h, min(1.0, foam), cover, max(wet, cover));
}

// 거품 무늬: 워리 2층 + fbm, 해안 쪽으로 천천히 흐른다(drift = 해안 방향 단위벡터)
float shoreFoamPattern(vec2 p, float t, vec2 drift) {
  vec2 q = p - drift * t * 0.6;
  // 도메인 워프로 셀 모양을 찌그러뜨려 동그란 반점을 없앤다
  q += vec2(fbm3(q * 0.08 + 3.0), fbm3(q * 0.08 - 5.0)) * 5.0 - 2.5;
  // 셀 중심이 아니라 셀 경계(거리 큰 곳)에 거품 → 그물/레이스 무늬
  float w1 = smoothstep(0.12, 0.75, voronoi(q * 0.42, t * 0.35));
  float w2 = smoothstep(0.1, 0.7, voronoi(q * 1.15 + 7.0, t * 0.6));
  float f = fbm3(q * 0.3 + t * 0.015);
  return clamp(w1 * 0.5 + w2 * 0.3 + f * 0.4 - 0.08, 0.0, 1.0);
}
// 부드러운 임계값: 양이 줄수록 레이스처럼 성기게 녹는다
float shoreFoamMask(float amount, float pattern) {
  float th = 1.0 - amount;
  return smoothstep(th - 0.18, th + 0.12, pattern) * smoothstep(0.0, 0.08, amount);
}
// 해안 근처 파도 세기: 세트파 × 날씨
float shoreStrength(vec2 xz, float maxH) {
  return setFactor(xz) * (0.35 + 0.65 * smoothstep(0.2, 2.0, maxH));
}
// 해안선 근처 바닥 높이(04 문서 4.3과 같은 식, 노이즈 제외)
float shoreFloorY(float c, float depthM) {
  if (c < 0.0) return min(45.0, -1.5 + (-c / 43.9453125) * 7.0);
  float y = -(8.0 + 160.0 * (1.0 - exp(-depthM / 1800.0)));
  if (c < 60.0) y = -1.5 + (y + 1.5) * smoothstep(0.0, 60.0, c);
  return y;
}
`;

/**
 * 사운드용: 파면이 쇄파점을 지나는 순간을 찾는다(셰이더 거품이 터지는 순간과 같은 위상).
 * update()가 0보다 큰 값을 돌려주면 그 세기로 쇄파음을 낸다.
 */
export class ShoreBreakDetector {
  private lastU = [-1, -1, -1];
  private lastCycle = [0, 0, 0];

  update(px: number, pz: number, t: number, strength: number): number {
    let hit = 0;
    for (let i = 0; i < 3; i++) {
      const s = shoreWaveState(i, px, pz, t, strength);
      const bu = breakU(s.breakD);
      const prev = this.lastU[i];
      const sameCycle = s.cycle === this.lastCycle[i];
      if (prev >= 0 && sameCycle && prev < bu && s.u >= bu) hit = Math.max(hit, s.amp);
      this.lastU[i] = s.u;
      this.lastCycle[i] = s.cycle;
    }
    return hit;
  }
}
