'use client';
/**
 * 프로시저럴 사람 아바타(05 문서 7절): 작고 둥글둥글한 3.5등신. 본인/원격 플레이어 공용.
 *
 * 비율(키 1.8, 골반 = 원점):
 *   머리 지름 0.42 · 목 0.08 · 몸통 0.62(어깨 0.46 → 허리 0.34 → 골반 0.40) · 팔 0.62 · 다리 0.78
 * 계층:
 *   root → body(키 배율) → pelvis(아래 몸통+고관절 구) → spine(위 몸통+목+어깨 구)
 *     → head(머리 구 = 얼굴 텍스처, 머리카락/수영모/물안경)
 *     → shoulder → [위팔 + 팔꿈치 구] → elbow → [아래팔 + 손목 구 + 손]
 *   pelvis → hip → [허벅지 + 무릎 구] → knee → [종아리 + 발목 구] → ankle → [발]
 * 관절 틈 방지: 세그먼트는 "부모 관절 중심 → 자식 관절 중심" 길이로 만들고 pivot을 관절 중심에 둔다.
 * 자식 관절 구(지름 = 인접 굵기 × 1.05)를 부모 세그먼트 끝에 합쳐 두어 어떤 각도로 굽혀도 이음매가 덮인다.
 * 수영복은 몸 메시 위 2톤 셰이더(구간별 피부/수영복 색)로 칠한다 → 겹친 메시 없이 드로우 콜 ~20.
 */
import {
  BufferGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  Euler,
  Group,
  LatheGeometry,
  type Material,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  SphereGeometry,
  SplineCurve,
  TorusGeometry,
  Vector2,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { noiseGlsl, voronoiGlsl } from '@/src/game/shaders/common';
import { shared } from '@/src/game/shaders/uniforms';
import { P, type Pose } from './swimAnimation';
import { mulberry32, type Appearance, type BodyType, type CapLogo, type HairStyle, type SuitType } from './appearance';
import { capLogoTexture, logoPatchGeometry } from './capLogo';
import { FACE_LAYOUT, faceMaterial, type Expression } from './faceTexture';
import { HairSpring } from './hairSpring';
import { POSTURE } from './posture';

// ───── 치수(골반 원점, 미터) ─────
export const BODY = {
  headR: 0.21,
  /** 머리 관절(목 위) y와 머리 중심 오프셋 */
  neckTop: 0.62,
  spinePivot: 0.13,
  shoulderY: 0.45,
  shoulderX: 0.2,
  hipX: 0.095,
  upperArm: 0.28,
  foreArm: 0.25,
  thigh: 0.36,
  calf: 0.35,
} as const;

/** 몸통 회전체 프로파일(반지름, y): 골반 → 허리 → 가슴 → 어깨 → 목 밑 */
const TORSO_PROFILE: [number, number][] = [
  [0.001, -0.118],
  [0.09, -0.112],
  [0.16, -0.088],
  [0.196, -0.04],
  [0.2, 0.02],
  [0.186, 0.09],
  [0.17, 0.16],
  [0.178, 0.24],
  [0.2, 0.32],
  [0.222, 0.4],
  [0.226, 0.44],
  [0.207, 0.49],
  [0.15, 0.527],
  [0.07, 0.546],
  [0.001, 0.552],
];
/** 정면/측면 비율 */
const TORSO_XZ = [0.9, 0.75] as const;

const BODY_SHAPE: Record<BodyType, { w: number; limb: number }> = {
  thin: { w: 0.9, limb: 0.86 },
  normal: { w: 1, limb: 1 },
  sturdy: { w: 1.14, limb: 1.15 },
};

// ───── 지오메트리 도우미 ─────
function merge(list: BufferGeometry[]): BufferGeometry {
  const nonIndexed = list.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of nonIndexed) {
    // 속성 구성을 맞춘다(position/normal/uv)
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  }
  const m = mergeGeometries(nonIndexed, false);
  for (const g of list) g.dispose();
  return m ?? new BufferGeometry();
}

/** 원점(위 관절)에서 아래로 len. 열린 원뿔대 + 끝 관절 구 */
function segment(len: number, r0: number, r1: number, endR: number): BufferGeometry {
  const c = new CylinderGeometry(r0, r1, len, 14, 1, true).translate(0, -len / 2, 0);
  const s = new SphereGeometry(endR, 14, 10).translate(0, -len, 0);
  return merge([c, s]);
}

function profileSlice(lo: number, hi: number, w: number): BufferGeometry {
  const curve = new SplineCurve(TORSO_PROFILE.map(([r, y]) => new Vector2(r, y)));
  const pts = curve.getSpacedPoints(80).filter((p) => p.y >= lo && p.y <= hi);
  const g = new LatheGeometry(pts, 28);
  g.scale(TORSO_XZ[0] * w, 1, TORSO_XZ[1] * w);
  return g;
}

/** 머리 중심 기준 껍질. 정면(−Z)은 phi = 3π/2. front=true면 정면 섹터만, 아니면 정면 섹터를 비움 */
function shell(rMul: number, thetaStart: number, thetaLen: number, frontHalf = 0, frontOnly = false): BufferGeometry {
  const r = BODY.headR * rMul;
  const F = (3 * Math.PI) / 2;
  if (frontHalf <= 0) return new SphereGeometry(r, 32, 14, 0, Math.PI * 2, thetaStart, thetaLen);
  if (frontOnly) return new SphereGeometry(r, 14, 8, F - frontHalf, frontHalf * 2, thetaStart, thetaLen);
  return new SphereGeometry(r, 28, 12, F + frontHalf, Math.PI * 2 - frontHalf * 2, thetaStart, thetaLen);
}

const F = (3 * Math.PI) / 2;
/** 앞머리 하단(정수리에서 라디안). 눈썹(1.27)보다 위 */
const BANG = 1.12;

/**
 * 곱슬머리: 작은 구 ~110개를 머리 표면에 고르게(피보나치) 깔고, 크기·높이를 결정적 노이즈로 흩뿌려
 * 하나의 덩어리로 병합한다. 정면은 앞머리 선(BANG) 위만, 뒤·옆은 목덜미까지. 안쪽 껍질이 틈을 메운다.
 */
export const CURLY = { points: 190, rMin: 0.034, rMax: 0.056, lift: 0.045, seed: 0x5eed } as const;
export function curlyGeometry(): BufferGeometry {
  const rnd = mulberry32(CURLY.seed);
  const R = BODY.headR;
  const parts: BufferGeometry[] = [shell(1.04, 0, BANG), shell(1.03, 0.9, 1.2, 1.05)];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < CURLY.points; i++) {
    // 피보나치 구: y = 1 → −1
    const y = 1 - ((i + 0.5) / CURLY.points) * 2;
    const theta = Math.acos(y); // 정수리에서 각도
    const phi = i * golden;
    const dFront = Math.abs(((phi - F + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    // 정면(얼굴): 앞머리 선 위만. 옆: 귀 위 높이까지, 뒤: 목덜미까지
    const limit = dFront < 0.95 ? BANG - 0.05 : dFront < 1.7 ? 1.75 : 2.1;
    if (theta > limit) continue;
    const n = rnd();
    const r = CURLY.rMin + (CURLY.rMax - CURLY.rMin) * (0.35 + 0.65 * n);
    // 가장자리일수록 덜 부풀게(머리에 붙은 실루엣), 정수리·뒤통수는 볼륨
    const edge = Math.max(0, 1 - (limit - theta) / 0.35);
    const lift = CURLY.lift * (0.4 + 0.6 * rnd()) * (1 - 0.6 * edge);
    const rr = R * 0.98 + lift;
    const jt = (rnd() - 0.5) * 0.08;
    const jp = (rnd() - 0.5) * 0.08;
    const t = theta + jt;
    const ph = phi + jp;
    const sph = new SphereGeometry(r, 7, 5);
    sph.translate(-Math.cos(ph) * Math.sin(t) * rr, Math.cos(t) * rr, Math.sin(ph) * Math.sin(t) * rr);
    parts.push(sph);
  }
  return merge(parts);
}

function hairGeometry(style: HairStyle): BufferGeometry {
  switch (style) {
    case 'buzz':
      return merge([shell(1.03, 0, 1.15), shell(1.03, 1.0, 0.95, 1.1)]);
    case 'short':
      return merge([shell(1.06, 0, BANG), shell(1.05, 0.9, 1.25, 1.05)]);
    case 'ponytail':
      return merge([shell(1.06, 0, BANG), shell(1.05, 0.9, 1.25, 1.05), new SphereGeometry(0.035, 8, 6).translate(0, 0.1, 0.205)]);
    case 'bun':
      return merge([shell(1.06, 0, BANG), shell(1.05, 0.9, 1.25, 1.05), new SphereGeometry(0.085, 14, 10).translate(0, 0.16, 0.13)]);
    case 'bob':
      return merge([shell(1.07, 0, BANG), shell(1.08, 0.9, 1.25, 1.0)]);
    case 'long':
      return merge([shell(1.07, 0, BANG), shell(1.08, 0.9, 1.3, 1.0)]);
    case 'curly':
      return curlyGeometry();
  }
}

function capGeometry(): BufferGeometry {
  const r = BODY.headR * 1.05;
  const theta = Math.PI * 0.52;
  const tilt = 0.42; // 앞은 이마 위, 뒤는 뒤통수 아래까지
  const cap = new SphereGeometry(r, 32, 14, 0, Math.PI * 2, 0, theta);
  const rim = new TorusGeometry(r * Math.sin(theta), 0.011, 6, 40).rotateX(Math.PI / 2).translate(0, r * Math.cos(theta), 0);
  const g = merge([cap, rim]);
  g.rotateX(tilt);
  return g;
}

function goggleGeometry(): BufferGeometry {
  const R = BODY.headR * 1.02;
  const t = FACE_LAYOUT.eyeTheta;
  const parts: BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const d = s * FACE_LAYOUT.eyePhi;
    const phi = F + d;
    const x = -Math.cos(phi) * Math.sin(t) * R;
    const y = Math.cos(t) * R;
    const z = Math.sin(phi) * Math.sin(t) * R;
    const lens = new TorusGeometry(0.046, 0.014, 6, 16);
    // 토러스 축(z)을 표면 노멀 방향으로
    const o = new Object3D();
    o.position.set(x, y, z);
    o.lookAt(x * 2, y * 2, z * 2);
    o.updateMatrix();
    lens.applyMatrix4(o.matrix);
    parts.push(lens);
  }
  // 머리를 두르는 끈(눈 높이, 살짝 기울게)
  const strap = new TorusGeometry(R * 1.005, 0.009, 4, 40).rotateX(Math.PI / 2).translate(0, Math.cos(t) * R, 0);
  parts.push(strap);
  return merge(parts);
}

interface BodyGeo {
  lower: BufferGeometry;
  upper: BufferGeometry;
  upperArm: BufferGeometry;
  foreArm: BufferGeometry;
  thigh: BufferGeometry;
  calf: BufferGeometry;
  foot: BufferGeometry;
}

/** 체형별 지오메트리(3종, 모든 아바타가 공유) */
const bodyGeoCache = new Map<BodyType, BodyGeo>();
function bodyGeo(type: BodyType): BodyGeo {
  const hit = bodyGeoCache.get(type);
  if (hit) return hit;
  const { w, limb: k } = BODY_SHAPE[type];
  const J = 1.05;
  const shX = BODY.shoulderX * w;
  const hipX = BODY.hipX * w;
  // 아래 몸통(골반) + 고관절 구
  const lower = merge([
    profileSlice(-1, 0.18, w),
    ...[-1, 1].map((s) => new SphereGeometry(0.082 * k * J, 14, 10).translate(s * hipX, 0, 0)),
  ]);
  // 위 몸통 + 목 + 어깨 구 (spine 피벗 기준이 아니라 골반 좌표 그대로 → 메시를 -pivot에 둔다)
  const upper = merge([
    profileSlice(0.09, 1, w),
    new CapsuleGeometry(0.074, 0.1, 4, 14).translate(0, 0.585, 0),
    ...[-1, 1].map((s) => new SphereGeometry(0.06 * k * J, 14, 10).translate(s * shX, BODY.shoulderY, 0)),
  ]);
  const handLen = 0.12;
  const hand = new SphereGeometry(1, 14, 10).scale(0.028 * k, handLen / 2, 0.05 * k).translate(0, -BODY.foreArm - handLen / 2 + 0.01, 0);
  const foot = new SphereGeometry(1, 14, 10).scale(0.052 * k, 0.034 * k, 0.11).translate(0, -0.045, -0.05);
  const g: BodyGeo = {
    lower,
    upper,
    upperArm: segment(BODY.upperArm, 0.06 * k, 0.052 * k, 0.052 * k * J),
    foreArm: merge([segment(BODY.foreArm, 0.05 * k, 0.042 * k, 0.042 * k * J), hand]),
    thigh: segment(BODY.thigh, 0.082 * k, 0.067 * k, 0.067 * k * J),
    calf: segment(BODY.calf, 0.066 * k, 0.048 * k, 0.048 * k * J),
    foot,
  };
  bodyGeoCache.set(type, g);
  return g;
}

const sharedGeo = {
  head: new SphereGeometry(BODY.headR, 48, 32),
  cap: capGeometry(),
  goggles: goggleGeometry(),
  /** 체인 조각: 원점이 위쪽 끝 */
  ponySeg: new CapsuleGeometry(0.042, 0.12, 4, 8).translate(0, -0.1, 0),
  longSeg: new CapsuleGeometry(0.08, 0.16, 4, 10).scale(1.55, 1, 0.45).translate(0, -0.13, 0),
};
const hairGeoCache = new Map<HairStyle, BufferGeometry>();
const hairGeo = (s: HairStyle) => {
  let g = hairGeoCache.get(s);
  if (!g) {
    g = hairGeometry(s);
    hairGeoCache.set(s, g);
  }
  return g;
};

// ───── 머티리얼 ─────
/** 2톤(피부/수영복) 구간: y가 [lo, hi]면 수영복, 원피스 어깨끈. bikini면 구간 대신 셰이더의 비키니 모양(BIKINI_GLSL) */
interface Tone {
  lo: number;
  hi: number;
  strap: boolean;
  bikini?: boolean;
}
const ALL_SKIN: Tone = { lo: 9, hi: 9, strap: false };
const ALL_SUIT: Tone = { lo: -9, hi: 9, strap: false };
const BIKINI_TONE: Tone = { lo: -9, hi: 9, strap: false, bikini: true };
/** 테슬라 비키니 색(플레이어 색과 상관없이 고정): 테슬라 레드 + 흰 끈·로고 */
export const TESLA_BIKINI_COLORS = { main: '#E31937', accent: '#FFFFFF' } as const;

/**
 * 테슬라 비키니 모양(골반 좌표, 정면 −Z). 몸통 메시 두 개(lower/upper)가 같은 식을 쓴다.
 *  - 위: 세모 컵 두 개(가슴선 0.25~0.375, |x| 0.085 중심) + 가슴 밑 흰 밴드 + 목으로 올라가는 흰 홀터 끈 + 목 끈
 *  - 아래: 로우라이즈(옆 0.012, 앞 가운데는 V로 살짝 내려감) + 흰 허리 테두리 + 앞 가운데 흰 테슬라 T
 * 결과: yyMain(빨강), yyTrim(흰색)
 */
const BIKINI_GLSL = `
  float ax = abs(x);
  float front = 1.0 - smoothstep(-0.07, -0.01, z);
  // 아래
  float top = 0.012 - 0.024 * front * exp(-(x * x) / 0.0049);
  float bottom = 1.0 - step(top, y);
  float waist = bottom * (1.0 - smoothstep(0.007, 0.013, top - y));
  // 앞 가운데 테슬라 T(가로 휜 띠 + 아래로 좁아지는 기둥)
  float ls = 0.032;
  float lv = y + 0.062;
  float bar = step(abs(lv - (0.78 * ls - 0.3 * x * x / ls)), 0.17 * ls) * step(ax, ls);
  float stem = step(ax, ls * mix(0.13, 0.24, clamp((lv + ls) / (1.5 * ls), 0.0, 1.0))) * step(-ls, lv) * step(lv, 0.5 * ls);
  float logo = max(bar, stem) * front * step(z, -0.05);
  // 위
  float t = clamp((y - 0.252) / 0.123, 0.0, 1.0);
  float hw = mix(0.066, 0.008, t);
  float cup = step(0.252, y) * step(y, 0.375) * step(abs(ax - 0.085), hw) * front;
  float band = step(0.236, y) * step(y, 0.254);
  float sx = mix(0.085, 0.05, clamp((y - 0.375) / 0.155, 0.0, 1.0));
  float halter = step(0.37, y) * step(y, 0.55) * step(abs(ax - sx), 0.008) * front;
  float neck = step(abs(y - 0.548), 0.007);
  yyMain = max(bottom, cup);
  yyTrim = max(max(waist, logo), max(band, max(halter, neck)));
`;

/** 수영복 종류별 부위 구간(골반 좌표/세그먼트 로컬 y) */
export function suitTones(kind: SuitType): { lower: Tone; upper: Tone; thigh: Tone; upperArm: Tone } {
  switch (kind) {
    case 'trunks':
      // 허리선 아래 + 허벅지 위쪽 0.14
      return { lower: { lo: -9, hi: 0.1, strap: false }, upper: { lo: -9, hi: 0.1, strap: false }, thigh: { lo: -0.14, hi: 9, strap: false }, upperArm: ALL_SKIN };
    case 'onepiece':
      // 가슴 위(0.38)까지 + 어깨끈, 다리는 노출
      return { lower: { lo: -9, hi: 0.38, strap: true }, upper: { lo: -9, hi: 0.38, strap: true }, thigh: { lo: -0.03, hi: 9, strap: false }, upperArm: ALL_SKIN };
    case 'rashguard':
      // 목 아래 몸통 전체 + 위팔 + 반바지
      return { lower: { lo: -9, hi: 0.53, strap: false }, upper: { lo: -9, hi: 0.53, strap: false }, thigh: { lo: -0.14, hi: 9, strap: false }, upperArm: ALL_SUIT };
    case 'tesla_bikini':
      // 몸통은 셰이더 비키니 모양, 허벅지는 맨 위 0.015만(다리 라인을 높게)
      return { lower: BIKINI_TONE, upper: BIKINI_TONE, thigh: { lo: -0.015, hi: 9, strap: false }, upperArm: ALL_SKIN };
  }
}

/**
 * 공통 셰이더 패치:
 * - 2톤(피부/수영복) + 수영복 가장자리 보조색 띠
 * - 수중 코스틱(얕을수록 강함)
 * - 검은 실루엣 방지: 알베도 6% 자체 발광 하한 + 수중 산란광 + 카메라 기준 역광 림(청록 #7FE0E6, 0.25)
 */
function patch(m: MeshStandardMaterial, tone: Tone | null, skin: Color | null, suit: Color | null, accent: Color | null): MeshStandardMaterial {
  const toned = tone !== null && skin !== null && suit !== null;
  const u = {
    uSkinCol: { value: skin ?? new Color() },
    uSuitCol: { value: suit ?? new Color() },
    uAccent: { value: accent ?? new Color() },
    uTone: { value: new Vector2(tone?.lo ?? 9, tone?.hi ?? 9) },
    uStrap: { value: tone?.strap ? 1 : 0 },
    uBikini: { value: tone?.bikini ? 1 : 0 },
  };
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = shared.uTime;
    s.uniforms.uCaustics = shared.uCaustics;
    s.uniforms.uNoiseOffset = shared.uNoiseOffset;
    s.uniforms.uSunColor = shared.uSunColor;
    s.uniforms.uSunIntensity = shared.uSunIntensity;
    s.uniforms.uUwFogColor = shared.uUwFogColor;
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCWorld;\nvarying float vCUp;\nvarying vec3 vCLocal;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvCWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvCUp = normalize(mat3(modelMatrix) * objectNormal).y;\nvCLocal = transformed;',
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
uniform float uCaustics;
uniform vec2 uNoiseOffset;
uniform vec3 uSunColor;
uniform float uSunIntensity;
uniform vec3 uUwFogColor;
uniform vec3 uSkinCol;
uniform vec3 uSuitCol;
uniform vec3 uAccent;
uniform vec2 uTone;
uniform float uStrap;
uniform float uBikini;
varying vec3 vCWorld;
varying float vCUp;
varying vec3 vCLocal;
${noiseGlsl}
${voronoiGlsl}`,
      )
      .replace(
        '#include <color_fragment>',
        toned
          ? `#include <color_fragment>
float yySuit = 0.0;
float yyMain = 0.0;
{
  float y = vCLocal.y;
  if (uBikini > 0.5) {
    float x = vCLocal.x;
    float z = vCLocal.z;
    float yyTrim = 0.0;
    ${BIKINI_GLSL}
    yySuit = max(yyMain, yyTrim);
    diffuseColor.rgb = mix(mix(uSkinCol, uSuitCol, yyMain), uAccent, yyTrim);
    yyMain *= 1.0 - yyTrim;
  } else {
    float suit = step(uTone.x, y) * step(y, uTone.y);
    // 원피스 어깨끈: 가슴선 위 ~ 어깨, |x| ≈ 0.11
    float strap = uStrap * step(uTone.y, y) * step(y, 0.53) * (1.0 - smoothstep(0.018, 0.028, abs(abs(vCLocal.x) - 0.11)));
    suit = max(suit, strap);
    // 가장자리 보조색 띠(경계에서 0.02)
    float edge = suit * (1.0 - smoothstep(0.012, 0.022, min(abs(y - uTone.x), abs(y - uTone.y))));
    vec3 c = mix(uSkinCol, uSuitCol, suit);
    c = mix(c, uAccent, edge * (1.0 - strap));
    diffuseColor.rgb = c;
    yySuit = suit;
  }
}`
          : '#include <color_fragment>',
      )
      .replace(
        '#include <roughnessmap_fragment>',
        toned
          ? `#include <roughnessmap_fragment>
roughnessFactor = mix(0.6, uBikini > 0.5 ? 0.3 : 0.5, yySuit);`
          : '#include <roughnessmap_fragment>',
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
{
  // 수중: 직사광·환경광을 깊이에 따라 줄이고 물빛으로 물들인다(하얗게 뜨는 현상 방지, 색은 유지)
  float under = max(0.0, -vCWorld.y);
  float uwk = smoothstep(0.0, 0.6, under);
  vec3 atten = mix(vec3(1.0), vec3(0.62, 0.86, 0.92) * mix(0.7, 0.3, smoothstep(0.0, 60.0, under)), uwk);
  reflectedLight.directDiffuse *= atten;
  reflectedLight.directSpecular *= atten;
  reflectedLight.indirectDiffuse *= atten;
  reflectedLight.indirectSpecular *= atten;
}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
{
  float uw = step(0.0, -vCWorld.y);
  // 역광 림: 시선과 노멀이 직각에 가까울수록(실루엣)
  float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
  totalEmissiveRadiance += diffuseColor.rgb * (0.06 + uUwFogColor * 0.6 * uw) + vec3(0.498, 0.878, 0.902) * rim * 0.25;
}${
          toned
            ? `
{
  // 테슬라 비키니 반짝이: 빨간 천 위 작은 점들이 따로따로 깜박인다
  vec3 gc = floor(vCLocal * 220.0);
  float gh = fract(sin(dot(gc, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  float tw = 0.5 + 0.5 * sin(uTime * 4.0 + gh * 60.0);
  totalEmissiveRadiance += vec3(1.0, 0.85, 0.85) * uBikini * yyMain * step(0.965, gh) * tw * tw * 0.9;
}`
            : ''
        }`,
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
{
  float under = -vCWorld.y; // 해수면 y=0 기준(파도 무시)
  if (under > 0.0) {
    float c = caustics((vCWorld.xz + uNoiseOffset) * 0.35, uTime);
    float up = clamp(vCUp * 0.6 + 0.4, 0.0, 1.0);
    gl_FragColor.rgb += uSunColor * c * uCaustics * uSunIntensity * exp(-under / 35.0) * up * 0.35 * smoothstep(0.0, 0.4, under);
  }
}`,
      );
  };
  m.customProgramCacheKey = () => `yy-swimmer-${m.map ? 1 : 0}-${toned ? 1 : 0}`;
  return m;
}

const mats = new Map<string, MeshStandardMaterial>();
function cached(key: string, make: () => MeshStandardMaterial): MeshStandardMaterial {
  let m = mats.get(key);
  if (!m) {
    m = make();
    mats.set(key, m);
  }
  return m;
}
/** 피부/수영복 2톤 몸 머티리얼 */
const toneMat = (skin: string, suit: string, accent: string, t: Tone) =>
  cached(`tone|${skin}|${suit}|${accent}|${t.lo}|${t.hi}|${t.strap}|${t.bikini ? 1 : 0}`, () =>
    patch(new MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }), t, new Color(skin), new Color(suit), new Color(accent)),
  );
const skinMat = (tone: string) => cached(`skin|${tone}`, () => patch(new MeshStandardMaterial({ color: tone, roughness: 0.6 }), null, null, null, null));
const hairMat = (c: string) => cached(`hair|${c}`, () => patch(new MeshStandardMaterial({ color: c, roughness: 0.45 }), null, null, null, null));
const capMat = (c: string) => cached(`cap|${c}`, () => patch(new MeshStandardMaterial({ color: c, roughness: 0.25 }), null, null, null, null));
/** 수영모 로고: 알파 테스트로 투명 처리(정렬 문제 없음), 수영모보다 살짝 바깥 구면 */
const logoMat = (kind: CapLogo) =>
  cached(`logo|${kind}`, () => {
    const m = patch(new MeshStandardMaterial({ map: capLogoTexture(kind), alphaTest: 0.5, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2 }), null, null, null, null);
    return m;
  });
let logoGeo: BufferGeometry | null = null;
const goggleMat = patch(new MeshStandardMaterial({ color: '#25364A', roughness: 0.25, metalness: 0.3 }), null, null, null, null);
const headPatch = (m: MeshStandardMaterial) => patch(m, null, null, null, null);

function part(g: BufferGeometry, m: Material, x = 0, y = 0, z = 0): Mesh {
  const mesh = new Mesh(g, m);
  mesh.position.set(x, y, z);
  return mesh;
}

function joint(parent: Object3D, x: number, y: number, z: number, order: 'XYZ' | 'YXZ' | 'YZX' | 'ZXY' = 'XYZ'): Group {
  const g = new Group();
  g.position.set(x, y, z);
  g.rotation.order = order;
  parent.add(g);
  return g;
}

export interface FaceState {
  speed: number;
  /** 수면에서 숨쉬는 중(입 "o") */
  breathing: boolean;
  /** 하트 이모트 등(웃는 눈) */
  happy: boolean;
}

export interface SwimmerRig {
  root: Group;
  /** 머리 꼭대기 근처(이모트/태그 기준점) */
  headTop: Object3D;
  /** 가슴 앞(메달 등 장식 기준점, 척추를 따라 움직인다). 정면 −Z */
  chest: Object3D;
  /** 포즈 적용(바디 방향은 별도 setBody). rootY는 월드 위 방향 */
  applyPose(p: Pose): void;
  /**
   * 몸 위치·방향. pitch는 포즈의 bodyPitch에 더해진다.
   * dt를 주면 방향을 0.4초 slerp로 따라가고, 생략하면 즉시 맞춘다.
   */
  setBody(x: number, y: number, z: number, yaw: number, pitch: number, dt?: number): void;
  /** 머리카락 스프링, 눈 깜박임, 표정 */
  update(dt: number, s: FaceState): void;
  setColor(color: string): void;
  /** 메시 수(드로우 콜 예산 확인용) */
  meshCount: number;
  dispose(): void;
}

const tmpEuler = new Euler(0, 0, 0, 'YXZ');
const tmpQuat = new Quaternion();

/** 외형(appearance)과 주 색(color: 플레이어가 고른 수영복/수영모 색)으로 아바타를 만든다 */
export function createSwimmer(ap: Appearance, color: string): SwimmerRig {
  const geo = bodyGeo(ap.body);
  const shape = BODY_SHAPE[ap.body];
  const tones = suitTones(ap.suit);
  const skin = skinMat(ap.skin);

  const root = new Group();
  const body = new Group();
  body.scale.setScalar(ap.height);
  root.add(body);

  const pelvis = joint(body, 0, 0, 0, 'YXZ');
  const lowerMesh = part(geo.lower, skin);
  pelvis.add(lowerMesh);
  const spine = joint(pelvis, 0, BODY.spinePivot, 0);
  const upperMesh = part(geo.upper, skin, 0, -BODY.spinePivot, 0);
  spine.add(upperMesh);
  // 가슴 앞 표면(몸통 프로파일 y 0.32, 반지름 0.2 × 앞뒤 비율 0.75)
  const chest = new Object3D();
  chest.position.set(0, 0.32 - BODY.spinePivot, -0.155 * shape.w);
  spine.add(chest);

  // 머리: 구 자체에 얼굴 텍스처(정면 −Z = UV u 0.75)
  const head = joint(spine, 0, BODY.neckTop - BODY.spinePivot, 0);
  const headCenter = joint(head, 0, BODY.headR, 0);
  let expr: Expression = 'normal';
  const headMesh = part(sharedGeo.head, faceMaterial(ap.face, ap.skin, expr, headPatch));
  headCenter.add(headMesh);

  // 머리카락 / 수영모(25%: 머리카락을 가림). 모두 머리 중심 공유
  const hairChain: Group[] = [];
  let capMesh: Mesh | null = null;
  if (ap.swimCap) {
    capMesh = part(sharedGeo.cap, capMat(color));
    headCenter.add(capMesh);
    if (ap.capLogo) {
      logoGeo ??= logoPatchGeometry(BODY.headR * 1.05 * 1.012);
      headCenter.add(part(logoGeo, logoMat(ap.capLogo)));
    }
  } else {
    const hm = hairMat(ap.hairColor);
    headCenter.add(part(hairGeo(ap.hairStyle), hm));
    if (ap.hairStyle === 'ponytail' || ap.hairStyle === 'long') {
      const long = ap.hairStyle === 'long';
      const seg = long ? sharedGeo.longSeg : sharedGeo.ponySeg;
      const b1 = joint(headCenter, 0, long ? -0.02 : 0.1, long ? 0.18 : 0.215);
      b1.add(part(seg, hm));
      const b2 = joint(b1, 0, long ? -0.24 : -0.19, 0);
      b2.add(part(seg, hm));
      hairChain.push(b1, b2);
    }
  }
  if (ap.goggles) headCenter.add(part(sharedGeo.goggles, goggleMat));
  const headTop = new Object3D();
  headTop.position.set(0, BODY.headR + 0.12, 0);
  headCenter.add(headTop);

  const toned: { mesh: Mesh; tone: Tone }[] = [
    { mesh: lowerMesh, tone: tones.lower },
    { mesh: upperMesh, tone: tones.upper },
  ];

  const mkArm = (side: -1 | 1) => {
    const sh = joint(spine, side * BODY.shoulderX * shape.w, BODY.shoulderY - BODY.spinePivot, 0, 'YZX');
    const up = part(geo.upperArm, skin);
    sh.add(up);
    toned.push({ mesh: up, tone: tones.upperArm });
    const el = joint(sh, 0, -BODY.upperArm, 0);
    el.add(part(geo.foreArm, skin));
    return { sh, el };
  };
  const mkLeg = (side: -1 | 1) => {
    const hip = joint(pelvis, side * BODY.hipX * shape.w, 0, 0, 'ZXY');
    const th = part(geo.thigh, skin);
    hip.add(th);
    toned.push({ mesh: th, tone: tones.thigh });
    const kn = joint(hip, 0, -BODY.thigh, 0);
    kn.add(part(geo.calf, skin));
    const ft = joint(kn, 0, -BODY.calf, 0);
    ft.add(part(geo.foot, skin));
    return { hip, kn, ft };
  };
  const armL = mkArm(-1);
  const armR = mkArm(1);
  const legL = mkLeg(-1);
  const legR = mkLeg(1);

  const applySuit = (c: string) => {
    // 테슬라 비키니는 색이 고정(수영모는 그대로 내 색)
    const bk = ap.suit === 'tesla_bikini';
    const sc = bk ? TESLA_BIKINI_COLORS.main : c;
    const ac = bk ? TESLA_BIKINI_COLORS.accent : ap.suitAccent;
    for (const t of toned) t.mesh.material = t.tone === ALL_SKIN ? skin : toneMat(ap.skin, sc, ac, t.tone);
    if (capMesh) capMesh.material = capMat(c);
  };
  applySuit(color);

  let meshCount = 0;
  root.traverse((o) => {
    if (o instanceof Mesh) meshCount++;
  });

  let bodyPitch = 0;
  let rootY = 0;
  let oriented = false;
  const spring = new HairSpring();
  const springSeed = ap.height * 37;
  let blinkIn = 2 + Math.random() * 3;
  let blinkLeft = 0;

  const setExpr = (e: Expression) => {
    if (e === expr) return;
    expr = e;
    headMesh.material = faceMaterial(ap.face, ap.skin, e, headPatch);
  };

  return {
    root,
    headTop,
    chest,
    meshCount,
    applyPose(p) {
      bodyPitch = p[P.bodyPitch];
      rootY = p[P.rootY];
      pelvis.rotation.set(0, p[P.bodyRoll], 0);
      spine.rotation.x = p[P.spine];
      head.rotation.set(p[P.headX], p[P.headY], 0);
      armL.sh.rotation.set(p[P.shLx], p[P.shLtwist], -p[P.shLspread]);
      armR.sh.rotation.set(p[P.shRx], -p[P.shRtwist], p[P.shRspread]);
      armL.el.rotation.x = p[P.elL];
      armR.el.rotation.x = p[P.elR];
      legL.hip.rotation.set(p[P.hipL], 0, -p[P.hipSpread]);
      legR.hip.rotation.set(p[P.hipR], 0, p[P.hipSpread]);
      legL.kn.rotation.x = -p[P.knL];
      legR.kn.rotation.x = -p[P.knR];
      legL.ft.rotation.x = -p[P.ankle];
      legR.ft.rotation.x = -p[P.ankle];
    },
    setBody(x, y, z, yaw, pitchAdd, dt) {
      root.position.set(x, y + rootY, z);
      tmpEuler.set(bodyPitch + pitchAdd, yaw, 0, 'YXZ');
      tmpQuat.setFromEuler(tmpEuler);
      if (dt === undefined || !oriented) {
        root.quaternion.copy(tmpQuat);
        oriented = true;
      } else {
        // 0.4초에 약 95% 도달(지수 slerp)
        root.quaternion.slerp(tmpQuat, 1 - Math.exp((-3 * dt) / POSTURE.slerpSec));
      }
    },
    update(dt, s) {
      if (hairChain.length === 2) {
        spring.update(dt, s.speed, springSeed);
        // +x 회전 = 뒤(+Z)로 젖혀짐
        hairChain[0].rotation.x = 0.15 + spring.a1;
        hairChain[1].rotation.x = spring.a2;
      }
      // 3~6초마다 0.12초 깜박임
      if (blinkLeft > 0) blinkLeft -= dt;
      else {
        blinkIn -= dt;
        if (blinkIn <= 0) {
          blinkLeft = 0.12;
          blinkIn = 3 + Math.random() * 3;
        }
      }
      setExpr(s.happy ? 'happy' : blinkLeft > 0 ? 'blink' : s.breathing ? 'breath' : 'normal');
    },
    setColor(c) {
      applySuit(c);
    },
    dispose() {
      // 지오메트리/머티리얼은 공유되므로 해제하지 않는다
      root.removeFromParent();
    },
  };
}
