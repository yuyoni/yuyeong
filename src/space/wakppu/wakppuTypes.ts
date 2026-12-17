/**
 * 왁뿌 행성 데이터(순수, 테스트 대상).
 * 왁뿌볼 = 왁스(wax) + 뿌시기 + 볼: 얇고 단단한 왁스 껍질 속에 말랑한 속(말랑이·젤·크림)이 든 촉감 장난감.
 * 누르면 껍질이 "빠지직" 갈라지며 속이 보인다. 과일·디저트 테마, 반짝이·마블·오로라 등 종류가 많다.
 * 행성 표면은 지름 약 22u의 작은 칸(3D 보로노이)이 다닥다닥 붙어 있고 칸마다 16종 중 하나,
 * 커다란 왁뿌볼은 착륙 지점 둘레(16종 하나씩)와 행성 전체에 흩어져 있다.
 */
import type { Vec3 } from '../spaceMath';
import type { SoundProfile } from './crackSynth';

/** 껍질 무늬(셰이더 분기 번호와 같다) */
export const PATTERN = {
  gradient: 0,
  speckle: 1,
  marble: 2,
  glitter: 3,
  drip: 4,
  aurora: 5,
  rainbow: 6,
  stripe: 7,
} as const;
export type PatternName = keyof typeof PATTERN;

export interface WakppuType {
  id: string;
  name: string;
  emoji: string;
  /** 껍질 주 색 / 보조 색(무늬), 속(말랑한 속) 색. sRGB hex */
  shell: string;
  shell2: string;
  fill: string;
  pattern: PatternName;
  /** 밟을 때 소리 성격(종류마다 다르게) */
  sound: SoundProfile;
}

export const WAKPPU_TYPES: readonly WakppuType[] = [
  { id: 'greenapple', name: '풋사과', emoji: '🍏', shell: '#8fdc52', shell2: '#e6f7a0', fill: '#f2ffd9', pattern: 'gradient', sound: { pitch: 1.25, shell: 0.8, snap: 1.5, crackle: 0.6, crunch: 0.4, tinkle: 0, tok: 0 } },
  { id: 'peach', name: '복숭아', emoji: '🍑', shell: '#ffa592', shell2: '#ffe2c4', fill: '#ff8070', pattern: 'gradient', sound: { pitch: 0.95, shell: 1, snap: 0.6, crackle: 0.5, crunch: 0.8, tinkle: 0, tok: 0 } },
  { id: 'mango', name: '망고', emoji: '🥭', shell: '#ffb12a', shell2: '#ff6f1a', fill: '#ffd640', pattern: 'gradient', sound: { pitch: 0.9, shell: 1.1, snap: 0.8, crackle: 1, crunch: 0.6, tinkle: 0, tok: 0.4 } },
  { id: 'lemon', name: '레몬', emoji: '🍋', shell: '#ffe540', shell2: '#fff5a8', fill: '#fffbe0', pattern: 'speckle', sound: { pitch: 1.35, shell: 1, snap: 1.6, crackle: 0.8, crunch: 0.3, tinkle: 0, tok: 0 } },
  { id: 'egg', name: '달걀', emoji: '🥚', shell: '#fff4e2', shell2: '#e9d9bd', fill: '#ffbb18', pattern: 'speckle', sound: { pitch: 1, shell: 1.3, snap: 0.9, crackle: 0.5, crunch: 0.5, tinkle: 0, tok: 0 } },
  { id: 'strawberry', name: '딸기', emoji: '🍓', shell: '#ff4a68', shell2: '#ffe08a', fill: '#fff0f3', pattern: 'speckle', sound: { pitch: 1.1, shell: 0.9, snap: 1, crackle: 1.4, crunch: 0.6, tinkle: 0, tok: 0 } },
  { id: 'grape', name: '청포도', emoji: '🍇', shell: '#8a56d6', shell2: '#c9a6ff', fill: '#e2f7a8', pattern: 'marble', sound: { pitch: 1.2, shell: 0.5, snap: 1.4, crackle: 0.3, crunch: 0.2, tinkle: 0, tok: 0.7 } },
  { id: 'blueberry', name: '블루베리', emoji: '🫐', shell: '#3a4aa8', shell2: '#90a4ff', fill: '#b46cff', pattern: 'glitter', sound: { pitch: 1.3, shell: 0.4, snap: 1.3, crackle: 0.4, crunch: 0.2, tinkle: 0.6, tok: 0.6 } },
  { id: 'choco', name: '초코', emoji: '🍫', shell: '#5a321f', shell2: '#8c5c3c', fill: '#fff1dc', pattern: 'drip', sound: { pitch: 0.72, shell: 0.8, snap: 1.6, crackle: 1.2, crunch: 0.3, tinkle: 0, tok: 1 } },
  { id: 'mintchoco', name: '민트초코', emoji: '🌿', shell: '#7fe2cd', shell2: '#4a2a1c', fill: '#dcfff4', pattern: 'speckle', sound: { pitch: 0.85, shell: 1, snap: 1.2, crackle: 1.6, crunch: 0.4, tinkle: 0, tok: 0.5 } },
  { id: 'seasalt', name: '바다소금 눈뭉치', emoji: '❄️', shell: '#f2f8ff', shell2: '#bfe4ff', fill: '#4aa6ff', pattern: 'glitter', sound: { pitch: 1.05, shell: 0.5, snap: 0.4, crackle: 0.4, crunch: 2.4, tinkle: 0.3, tok: 0 } },
  { id: 'aurora', name: '오로라', emoji: '🌈', shell: '#cfe6ff', shell2: '#ffd0f4', fill: '#98ffe4', pattern: 'aurora', sound: { pitch: 1.08, shell: 0.45, snap: 0.12, crackle: 0.2, crunch: 0.8, tinkle: 0, tok: 0, crumble: 1.4 } },
  { id: 'rainbow', name: '무지개', emoji: '🦄', shell: '#ff9ab8', shell2: '#ffffff', fill: '#ffffff', pattern: 'rainbow', sound: { pitch: 1.2, shell: 0.9, snap: 0.8, crackle: 0.6, crunch: 0.4, tinkle: 1.1, tok: 0 } },
  { id: 'cottoncandy', name: '솜사탕', emoji: '🍭', shell: '#ffc4ea', shell2: '#bfe2ff', fill: '#ffffff', pattern: 'marble', sound: { pitch: 1, shell: 0.22, snap: 0.08, crackle: 0.15, crunch: 0.5, tinkle: 0, tok: 0, crumble: 1.8 } },
  { id: 'watermelon', name: '수박', emoji: '🍉', shell: '#3dac48', shell2: '#1c6828', fill: '#ff5468', pattern: 'stripe', sound: { pitch: 0.7, shell: 0.9, snap: 1.3, crackle: 1, crunch: 0.4, tinkle: 0, tok: 1.4 } },
  { id: 'bananamilk', name: '바나나우유', emoji: '🍌', shell: '#ffe178', shell2: '#fff3c4', fill: '#fffdf0', pattern: 'gradient', sound: { pitch: 0.92, shell: 1.1, snap: 0.5, crackle: 0.4, crunch: 1, tinkle: 0, tok: 0.3 } },
];

export const typeIndex = (id: string): number => WAKPPU_TYPES.findIndex((t) => t.id === id);

/**
 * 구역: 지름 약 CELL(u)의 작은 칸이 행성 표면에 다닥다닥(3D 보로노이). 칸마다 16종 중 하나.
 * 칸 계산은 셰이더(화면)와 여기(소리·HUD)가 똑같아야 해서, 정수 좌표만 쓰는 해시를 같은 상수로 양쪽에 쓴다
 * (float32 GPU에서도 정수 곱·mod는 정확하다: 좌표가 ±25 안이라 값이 수만 이하).
 */
export const CELL = 22;
/** 해시 다항식 계수(셰이더 문자열도 이 배열로 만든다) */
export const HASH_K = [3, 5, 7, 11, 13, 17, 19, 23, 29, 31] as const;

/** 정수 칸 좌표 해시(0 ≤ 값 < m). GLSL mod와 같은 식(x − m·floor(x/m)) */
export function cellHash(x: number, y: number, z: number, salt: number, m: number): number {
  const K = HASH_K;
  const v = x * x * K[0] + y * y * K[1] + z * z * K[2] + x * y * K[3] + y * z * K[4] + z * x * K[5] + x * K[6] + y * K[7] + z * K[8] + salt * K[9];
  return v - m * Math.floor(v / m);
}

/** 셰이더용 같은 해시·칸 함수(GLSL 문자열) */
export const cellGlsl = /* glsl */ `
#define WK_CELL ${CELL.toFixed(1)}
float wkCellHash(vec3 c, float salt, float m) {
  float v = c.x * c.x * ${HASH_K[0].toFixed(1)} + c.y * c.y * ${HASH_K[1].toFixed(1)} + c.z * c.z * ${HASH_K[2].toFixed(1)}
    + c.x * c.y * ${HASH_K[3].toFixed(1)} + c.y * c.z * ${HASH_K[4].toFixed(1)} + c.z * c.x * ${HASH_K[5].toFixed(1)}
    + c.x * ${HASH_K[6].toFixed(1)} + c.y * ${HASH_K[7].toFixed(1)} + c.z * ${HASH_K[8].toFixed(1)} + salt * ${HASH_K[9].toFixed(1)};
  return v - m * floor(v / m);
}
// p: 행성 중심 기준 위치(u). 반환 xyz = 칸 중심점, w = 종류. f1 = 중심까지, f2 = 두 번째로 가까운 중심까지(u)
vec4 wkCell(vec3 p, out float f1, out float f2) {
  vec3 g = floor(p / WK_CELL);
  f1 = 1e9;
  f2 = 1e9;
  vec3 bestFp = vec3(0.0);
  vec3 bestC = vec3(0.0);
  for (int k = -1; k <= 1; k++)
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++) {
    vec3 c = g + vec3(float(i), float(j), float(k));
    vec3 jit = vec3(wkCellHash(c, 1.0, 61.0), wkCellHash(c, 2.0, 61.0), wkCellHash(c, 3.0, 61.0)) / 61.0;
    vec3 fp = (c + 0.15 + jit * 0.7) * WK_CELL;
    float d = distance(p, fp);
    if (d < f1) {
      f2 = f1;
      f1 = d;
      bestFp = fp;
      bestC = c;
    } else if (d < f2) {
      f2 = d;
    }
  }
  return vec4(bestFp, mod(wkCellHash(bestC, 0.0, 251.0), ${WAKPPU_TYPES.length}.0));
}
`;

export interface CellInfo {
  type: number;
  /** 칸 중심점(행성 중심 기준, u) */
  cx: number;
  cy: number;
  cz: number;
  f1: number;
  f2: number;
}

/** 행성 중심 기준 위치 p(u)의 칸(셰이더 wkCell과 같은 계산) */
export function wakppuCell(px: number, py: number, pz: number): CellInfo {
  const gx = Math.floor(px / CELL);
  const gy = Math.floor(py / CELL);
  const gz = Math.floor(pz / CELL);
  const out: CellInfo = { type: 0, cx: 0, cy: 0, cz: 0, f1: 1e9, f2: 1e9 };
  for (let k = -1; k <= 1; k++)
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const x = gx + i;
        const y = gy + j;
        const z = gz + k;
        const fx = (x + 0.15 + (cellHash(x, y, z, 1, 61) / 61) * 0.7) * CELL;
        const fy = (y + 0.15 + (cellHash(x, y, z, 2, 61) / 61) * 0.7) * CELL;
        const fz = (z + 0.15 + (cellHash(x, y, z, 3, 61) / 61) * 0.7) * CELL;
        const d = Math.hypot(px - fx, py - fy, pz - fz);
        if (d < out.f1) {
          out.f2 = out.f1;
          out.f1 = d;
          out.type = cellHash(x, y, z, 0, 251) % WAKPPU_TYPES.length;
          out.cx = fx;
          out.cy = fy;
          out.cz = fz;
        } else if (d < out.f2) out.f2 = d;
      }
  return out;
}

/** 이 방향(행성 중심 기준, 길이 무관)의 표면에 있는 왁뿌 종류 번호 */
export function typeAt(dir: Vec3, radius: number): number {
  const l = Math.hypot(dir.x, dir.y, dir.z) || 1;
  return wakppuCell((dir.x / l) * radius, (dir.y / l) * radius, (dir.z / l) * radius).type;
}

const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
};
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;

/** 지구 쪽 면 방향(face) 둘레 접평면 축 */
export function tangentAxes(face: Vec3): { right: Vec3; fwd: Vec3 } {
  const up = norm(face);
  let right = { x: up.z, y: 0, z: -up.x };
  if (Math.hypot(right.x, right.z) < 1e-4) right = { x: 0, y: -up.z, z: up.y };
  right = norm(right);
  const fwd = { x: right.y * up.z - right.z * up.y, y: right.z * up.x - right.x * up.z, z: right.x * up.y - right.y * up.x };
  return { right, fwd };
}

/** 커다란 왁뿌볼: 행성 중심 기준 방향(단위 벡터), 반지름(u), 종류 */
export interface BallSpec {
  dir: Vec3;
  r: number;
  type: number;
}

export const BALLS = {
  /** 착륙 지점 둘레(16종 하나씩) */
  hub: 16,
  /** 행성 전체에 고르게 */
  global: 104,
} as const;

/**
 * 결정적 배치: 착륙 지점 둘레 7~45u에 16종 하나씩(처음 내리면 다 보이게) + 행성 전체에 피보나치 구면 점으로 고르게.
 * 서로 겹치지 않고 착륙 지점(반경 6u)은 비운다.
 */
export function buildBalls(face: Vec3, radius: number): BallSpec[] {
  const up = norm(face);
  const { right, fwd } = tangentAxes(up);
  const out: BallSpec[] = [];
  let seed = 12345;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const free = (d: Vec3, r: number) => out.every((b) => Math.acos(Math.min(1, dot(b.dir, d))) * radius > b.r + r + 1.2) && Math.acos(Math.min(1, dot(up, d))) * radius > 6 + r;
  let guard = 0;
  while (out.length < BALLS.hub && guard++ < 4000) {
    const ang = rnd() * Math.PI * 2;
    const dist = 7 + Math.sqrt(rnd()) * 38;
    const r = 0.7 + rnd() * 1.6;
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    const d = norm({ x: up.x * radius + right.x * x + fwd.x * z, y: up.y * radius + right.y * x + fwd.y * z, z: up.z * radius + right.z * x + fwd.z * z });
    if (!free(d, r)) continue;
    out.push({ dir: d, r, type: out.length % WAKPPU_TYPES.length });
  }
  const n = BALLS.global;
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 2;
    const rr = Math.sqrt(1 - y * y);
    const th = golden * i + rnd() * 0.3;
    const d = norm({ x: Math.cos(th) * rr, y, z: Math.sin(th) * rr });
    const r = 0.9 + rnd() * 2.2;
    if (!free(d, r)) continue;
    out.push({ dir: d, r, type: (i * 5 + 3) % WAKPPU_TYPES.length });
  }
  return out;
}
