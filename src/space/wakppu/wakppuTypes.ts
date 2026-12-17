/**
 * 왁뿌 행성 데이터(순수, 테스트 대상).
 * 왁뿌볼 = 왁스(wax) + 뿌시기 + 볼: 얇고 단단한 왁스 껍질 속에 말랑한 속(말랑이·젤·크림)이 든 촉감 장난감.
 * 누르면 껍질이 "빠지직" 갈라지며 속이 보인다. 과일·디저트 테마, 반짝이·마블·오로라 등 종류가 많다.
 * 행성 표면은 여러 종류의 왁뿌 껍질 "구역"으로 나뉘고(구면 보로노이), 착륙 지점 둘레에는 커다란 왁뿌볼들이 놓여 있다.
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
  { id: 'aurora', name: '오로라', emoji: '🌈', shell: '#cfe6ff', shell2: '#ffd0f4', fill: '#98ffe4', pattern: 'aurora', sound: { pitch: 1.15, shell: 1, snap: 0.6, crackle: 0.5, crunch: 0.4, tinkle: 1.4, tok: 0 } },
  { id: 'rainbow', name: '무지개', emoji: '🦄', shell: '#ff9ab8', shell2: '#ffffff', fill: '#ffffff', pattern: 'rainbow', sound: { pitch: 1.2, shell: 0.9, snap: 0.8, crackle: 0.6, crunch: 0.4, tinkle: 1.1, tok: 0 } },
  { id: 'cottoncandy', name: '솜사탕', emoji: '🍭', shell: '#ffc4ea', shell2: '#bfe2ff', fill: '#ffffff', pattern: 'marble', sound: { pitch: 1.45, shell: 0.7, snap: 0.3, crackle: 0.3, crunch: 1.6, tinkle: 0.4, tok: 0 } },
  { id: 'watermelon', name: '수박', emoji: '🍉', shell: '#3dac48', shell2: '#1c6828', fill: '#ff5468', pattern: 'stripe', sound: { pitch: 0.7, shell: 0.9, snap: 1.3, crackle: 1, crunch: 0.4, tinkle: 0, tok: 1.4 } },
  { id: 'bananamilk', name: '바나나우유', emoji: '🍌', shell: '#ffe178', shell2: '#fff3c4', fill: '#fffdf0', pattern: 'gradient', sound: { pitch: 0.92, shell: 1.1, snap: 0.5, crackle: 0.4, crunch: 1, tinkle: 0, tok: 0.3 } },
];

export const typeIndex = (id: string): number => WAKPPU_TYPES.findIndex((t) => t.id === id);

/** 구역: 구면 위 중심 방향(행성 중심 기준 단위 벡터) + 종류 번호 */
export interface WakppuZone {
  dir: Vec3;
  type: number;
}

/** 구역 수 상한(셰이더 배열 크기) */
export const ZONE_COUNT = 30;

const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
};
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;

/** 지구 쪽 방향(face) 둘레 접평면 축 */
export function tangentAxes(face: Vec3): { right: Vec3; fwd: Vec3 } {
  const up = norm(face);
  let right = { x: up.z, y: 0, z: -up.x };
  if (Math.hypot(right.x, right.z) < 1e-4) right = { x: 0, y: -up.z, z: up.y };
  right = norm(right);
  const fwd = { x: right.y * up.z - right.z * up.y, y: right.z * up.x - right.x * up.z, z: right.x * up.y - right.y * up.x };
  return { right, fwd };
}

/**
 * 구역 배치(결정적). face = 지구 쪽 면 방향(착륙 지점). 착륙 지점 둘레 4곳에 서로 다른 종류를 두어
 * 내리자마자 여러 왁뿌가 보이게 하고, 나머지는 피보나치 구면 점에 모든 종류를 돌아가며 둔다.
 */
export function buildZones(face: Vec3, radius: number): WakppuZone[] {
  const up = norm(face);
  const { right, fwd } = tangentAxes(up);
  const out: WakppuZone[] = [];
  // 착륙 지점 둘레(약 30u 떨어진 네 방향)
  const a = 30 / radius;
  const hub = ['mango', 'strawberry', 'seasalt', 'mintchoco'];
  const dirs = [right, fwd, { x: -right.x, y: -right.y, z: -right.z }, { x: -fwd.x, y: -fwd.y, z: -fwd.z }];
  hub.forEach((id, i) => {
    const d = dirs[i];
    out.push({ dir: norm({ x: up.x * Math.cos(a) + d.x * Math.sin(a), y: up.y * Math.cos(a) + d.y * Math.sin(a), z: up.z * Math.cos(a) + d.z * Math.sin(a) }), type: typeIndex(id) });
  });
  // 나머지: 피보나치 구면 n점 중 하나 건너 하나(착륙 지점 가까운 점은 건너뛴다)
  const n = (ZONE_COUNT - out.length) * 2;
  const golden = Math.PI * (3 - Math.sqrt(5));
  let t = 0;
  for (let i = 0; i < n && out.length < ZONE_COUNT; i += 2) {
    const y = 1 - ((i + 0.5) / n) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = golden * i;
    const d = { x: Math.cos(th) * r, y, z: Math.sin(th) * r };
    if (dot(d, up) > Math.cos(0.32)) continue;
    out.push({ dir: d, type: (t * 7 + 3) % WAKPPU_TYPES.length });
    t++;
  }
  return out;
}

/** 이 방향(행성 중심 기준)에 있는 왁뿌 종류 번호 */
export function typeAt(zones: readonly WakppuZone[], dir: Vec3): number {
  const l = Math.hypot(dir.x, dir.y, dir.z) || 1;
  return zones[zoneAt(zones, { x: dir.x / l, y: dir.y / l, z: dir.z / l })].type;
}

/** 이 방향(행성 중심 기준)의 구역 번호 */
export function zoneAt(zones: readonly WakppuZone[], dir: Vec3): number {
  let best = 0;
  let bestD = -2;
  for (let i = 0; i < zones.length; i++) {
    const d = dot(zones[i].dir, dir);
    if (d > bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** 착륙 지점 둘레의 커다란 왁뿌볼(자리 로컬: x 오른쪽, z 앞, 반지름 u, 종류) */
export interface BallSpec {
  x: number;
  z: number;
  r: number;
  type: number;
}

/** 결정적 배치: 모든 종류가 한 번 이상, 착륙 지점(반경 6u)은 비운다 */
export function buildBalls(count = 24): BallSpec[] {
  const out: BallSpec[] = [];
  let seed = 12345;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  let guard = 0;
  while (out.length < count && guard++ < 2000) {
    const ang = rnd() * Math.PI * 2;
    const dist = 7 + Math.sqrt(rnd()) * 45;
    const r = 0.7 + rnd() * 1.6;
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    // 서로 겹치지 않게
    if (out.some((b) => Math.hypot(b.x - x, b.z - z) < b.r + r + 1.2)) continue;
    out.push({ x, z, r, type: out.length % WAKPPU_TYPES.length });
  }
  return out;
}
