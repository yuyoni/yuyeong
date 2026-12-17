/**
 * 우주 지도·미니맵·길 안내가 쓰는 목표 목록과 투영(순수, 테스트 대상).
 *  - 미니맵: 나를 가운데 둔 레이더. 위 = 카메라가 보는 방향, 거리는 로그 눈금(가까운 것도 수천 km 밖 행성도 한 화면에)
 *  - 큰 지도: 지구 중심 위에서 내려다본 평면(XZ), 확대·이동
 */
import { create } from 'zustand';
import { CONSTELLATIONS, fragmentPosition } from '../constellations';
import { SPACE, groundRadius, type Ground, type Vec3 } from '../spaceMath';

export type TargetKind = 'planet' | 'star';

export interface SpaceTarget {
  id: string;
  kind: TargetKind;
  name: string;
  emoji: string;
  /** 점 색(미니맵·지도) */
  color: string;
  pos: Vec3;
  /** 천체 반지름(u, 조각은 0) */
  radius: number;
  /** 별자리: 도감에 등록했는지 */
  found?: boolean;
  /** 한 줄 설명 */
  hint: string;
}

const PLANETS: { g: Ground | 'earth'; name: string; emoji: string; color: string; hint: string }[] = [
  { g: 'earth', name: '지구', emoji: '🌍', color: '#5fb4ff', hint: '대기권으로 내려가면 바다로' },
  { g: 'moon', name: '달', emoji: '🌙', color: '#e9e4d6', hint: '달토끼 · 줴줴이야~' },
  { g: 'mars', name: '화성', emoji: '🔴', color: '#e0623c', hint: '일론 머스크 · 테슬라 레이스' },
  { g: 'wakppu', name: '왁뿌 행성', emoji: '🫧', color: '#ff8fc8', hint: '밟으면 바사삭' },
  { g: 'rhythm', name: '리듬 행성', emoji: '🎵', color: '#9b6bff', hint: '리듬 게임 · 1등 전광판' },
];

/** 천체 중심을 주는 쪽(SpaceController) */
export interface BodySource {
  groundCenter(g: Ground): Vec3;
}

/** 목표 목록: 행성 5개 + 별자리 조각 13개 */
export function spaceTargets(src: BodySource, found: ReadonlySet<string>): SpaceTarget[] {
  const out: SpaceTarget[] = PLANETS.map((p) => ({
    id: p.g,
    kind: 'planet' as const,
    name: p.name,
    emoji: p.emoji,
    color: p.color,
    pos: p.g === 'earth' ? { x: 0, y: 0, z: 0 } : { ...src.groundCenter(p.g) },
    radius: p.g === 'earth' ? SPACE.earthR : groundRadius(p.g),
    hint: p.hint,
  }));
  for (const c of CONSTELLATIONS) {
    const f = found.has(c.id);
    out.push({
      id: `star:${c.id}`,
      kind: 'star',
      name: c.name,
      emoji: f ? '⭐' : '✨',
      color: f ? '#ffd27a' : '#bfe4ff',
      pos: fragmentPosition(c, { x: 0, y: 0, z: 0 }),
      radius: 0,
      found: f,
      hint: f ? '도감에 등록함' : '별자리 조각',
    });
  }
  return out;
}

/** 표면까지 거리(u): 천체는 반지름을 뺀다 */
export function surfaceDist(t: SpaceTarget, me: Vec3): number {
  return Math.max(0, Math.hypot(t.pos.x - me.x, t.pos.y - me.y, t.pos.z - me.z) - t.radius);
}

/** 카메라 기준 축(SpaceNav가 매 프레임 채운다): 앞(시선), 오른쪽, 위 */
export interface ViewBasis {
  fwd: Vec3;
  right: Vec3;
  up: Vec3;
}

/** 로그 눈금 반지름: d0 안은 거의 선형, dmax에서 1 */
export function radarRadius(d: number, d0: number, dmax: number): number {
  return Math.min(1, Math.log1p(Math.max(0, d) / d0) / Math.log1p(dmax / d0));
}

/**
 * 레이더 투영: rel = 목표 − 나. 화면 위 = 시선을 수평면(위 축에 수직)에 내린 방향.
 * 반환: x, y는 −1..1(가운데 0, y는 아래가 +), elev = 위아래 각도(라디안, + 위)
 */
export function radarPoint(rel: Vec3, b: ViewBasis, d0: number, dmax: number): { x: number; y: number; elev: number; dist: number } {
  const u = b.up;
  // 시선의 수평 성분
  const fu = b.fwd.x * u.x + b.fwd.y * u.y + b.fwd.z * u.z;
  let fx = b.fwd.x - u.x * fu;
  let fy = b.fwd.y - u.y * fu;
  let fz = b.fwd.z - u.z * fu;
  const fl = Math.hypot(fx, fy, fz);
  if (fl < 1e-6) {
    // 바로 위/아래를 볼 때는 화면 위쪽 = 카메라 위(반대)
    fx = -b.right.y * u.z + b.right.z * u.y;
    fy = -b.right.z * u.x + b.right.x * u.z;
    fz = -b.right.x * u.y + b.right.y * u.x;
  } else {
    fx /= fl;
    fy /= fl;
    fz /= fl;
  }
  // 오른쪽 = 앞 × 위
  const rx = fy * u.z - fz * u.y;
  const ry = fz * u.x - fx * u.z;
  const rz = fx * u.y - fy * u.x;
  const a = rel.x * rx + rel.y * ry + rel.z * rz;
  const f = rel.x * fx + rel.y * fy + rel.z * fz;
  const h = rel.x * u.x + rel.y * u.y + rel.z * u.z;
  const flat = Math.hypot(a, f);
  const dist = Math.hypot(a, f, h);
  const r = radarRadius(dist, d0, dmax);
  const k = flat > 1e-9 ? r / flat : 0;
  return { x: a * k, y: -f * k, elev: Math.atan2(h, flat), dist };
}

/** 큰 지도 투영: 지구 중심 위(+Y)에서 내려다본 XZ 평면. 화면 오른쪽 = +X, 아래 = +Z */
export function topDown(p: Vec3, cx: number, cy: number, scale: number): { x: number; y: number } {
  return { x: cx + p.x * scale, y: cy + p.z * scale };
}

/** 길 안내 목표(지도에서 고른 것) */
interface NavState {
  target: string | null;
  set: (id: string | null) => void;
}

export const useSpaceNav = create<NavState>()((set) => ({ target: null, set: (target) => set({ target }) }));

/** 렌더 루프가 채우는 카메라 축(미니맵이 읽는다) */
export const viewBasis: ViewBasis = { fwd: { x: 0, y: 0, z: -1 }, right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 } };
