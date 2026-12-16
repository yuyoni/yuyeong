/**
 * 바다생물 형태 프리셋 16종(B-1). 외부 모델 없이 코드로 만든다.
 * 좌표: 몸길이 1(z −0.5 꼬리 → +0.5 머리, 전방 +Z), 위 +Y, 오른쪽 +X.
 * 정점 속성:
 *  - aBody (t, side, up): t = 꼬리 0 → 머리 1, side/up = 단면 방향(−1..1). 무늬와 몸 굽힘에 쓴다.
 *  - aPart (part, s): part = 0 몸통, 1 꼬리지느러미, 2 가슴지느러미·날개·발(s = 몸에서 바깥으로 0→1),
 *    3 촉수·팔(s = 뿌리 0 → 끝 1), 4 등지느러미. 셰이더가 부위마다 다르게 움직인다.
 */
import { BufferGeometry, Float32BufferAttribute } from 'three';
import type { Shape } from '@/src/data/creatures';

export const PART = { body: 0, tail: 1, side: 2, arm: 3, dorsal: 4 } as const;

/** 셰이더 움직임 종류(define CREATURE_MOTION) */
export const MOTION = { fish: 0, cetacean: 1, ray: 2, flipper: 3, jelly: 4, cephalopod: 5, eel: 6, crawl: 7 } as const;
export type Motion = (typeof MOTION)[keyof typeof MOTION];

export interface ShapeSpec {
  motion: Motion;
  /** 몸이 세로로 서 있다(해파리·해마): 진행 방향으로 기울이지 않는다 */
  upright: boolean;
  /** 기본 순항 속도(몸길이/초) */
  cruise: number;
  /** 꼬리 박동 빈도(Hz, 몸길이 1u 기준 — 클수록 느려진다) */
  beat: number;
}

export const SHAPE_SPECS: Record<Shape, ShapeSpec> = {
  fusiform: { motion: MOTION.fish, upright: false, cruise: 1.2, beat: 2.6 },
  compressed: { motion: MOTION.fish, upright: false, cruise: 0.9, beat: 2.2 },
  ray: { motion: MOTION.ray, upright: false, cruise: 0.5, beat: 0.7 },
  eel: { motion: MOTION.eel, upright: false, cruise: 0.6, beat: 1.4 },
  puffer: { motion: MOTION.fish, upright: false, cruise: 0.5, beat: 3.2 },
  shark: { motion: MOTION.fish, upright: false, cruise: 0.7, beat: 1.1 },
  whale: { motion: MOTION.cetacean, upright: false, cruise: 0.35, beat: 0.45 },
  dolphin: { motion: MOTION.cetacean, upright: false, cruise: 1.4, beat: 1.6 },
  turtle: { motion: MOTION.flipper, upright: false, cruise: 0.5, beat: 0.6 },
  jelly: { motion: MOTION.jelly, upright: true, cruise: 0.15, beat: 0.8 },
  octopus: { motion: MOTION.cephalopod, upright: false, cruise: 0.4, beat: 0.9 },
  squid: { motion: MOTION.cephalopod, upright: false, cruise: 0.9, beat: 1.2 },
  crustacean: { motion: MOTION.crawl, upright: false, cruise: 0.4, beat: 4.0 },
  seahorse: { motion: MOTION.fish, upright: true, cruise: 0.1, beat: 6.0 },
  penguin: { motion: MOTION.flipper, upright: false, cruise: 1.6, beat: 2.0 },
  seal: { motion: MOTION.cetacean, upright: false, cruise: 1.1, beat: 1.2 },
};

class Builder {
  pos: number[] = [];
  body: number[] = [];
  part: number[] = [];
  idx: number[] = [];

  vert(x: number, y: number, z: number, side: number, up: number, part: number, s: number): number {
    this.pos.push(x, y, z);
    this.body.push(Math.min(1, Math.max(0, z + 0.5)), side, up);
    this.part.push(part, s);
    return this.pos.length / 3 - 1;
  }

  tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }

  /**
   * 몸통 로프트: t(0 꼬리 → 1 머리)마다 타원 단면 (w, h), 중심 (cy, cz 오프셋 함수).
   * z = t − 0.5 + dz(t), y = cy(t).
   */
  loft(
    rings: number,
    segs: number,
    w: (t: number) => number,
    h: (t: number) => number,
    opts: { cy?: (t: number) => number; dz?: (t: number) => number; zOf?: (t: number) => number; part?: number; t0?: number; t1?: number } = {},
  ): void {
    const t0 = opts.t0 ?? 0;
    const t1 = opts.t1 ?? 1;
    const base = this.pos.length / 3;
    for (let r = 0; r <= rings; r++) {
      const t = t0 + ((t1 - t0) * r) / rings;
      const z = opts.zOf ? opts.zOf(t) : t - 0.5 + (opts.dz ? opts.dz(t) : 0);
      const cy = opts.cy ? opts.cy(t) : 0;
      const ww = Math.max(1e-4, w(t));
      const hh = Math.max(1e-4, h(t));
      for (let s = 0; s < segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        this.vert(ca * ww, cy + sa * hh, z, ca, sa, opts.part ?? PART.body, (t - t0) / Math.max(1e-6, t1 - t0));
      }
    }
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const a = base + r * segs + s;
        const b = base + r * segs + ((s + 1) % segs);
        const c = a + segs;
        const d = b + segs;
        this.tri(a, c, b);
        this.tri(b, c, d);
      }
    }
    // 양 끝 마개
    const capT = (ring: number, flip: boolean) => {
      const t = t0 + ((t1 - t0) * ring) / rings;
      const z = opts.zOf ? opts.zOf(t) : t - 0.5 + (opts.dz ? opts.dz(t) : 0);
      const cy = opts.cy ? opts.cy(t) : 0;
      const c = this.vert(0, cy, z, 0, 0, opts.part ?? PART.body, ring === 0 ? 0 : 1);
      for (let s = 0; s < segs; s++) {
        const a = base + ring * segs + s;
        const b = base + ring * segs + ((s + 1) % segs);
        if (flip) this.tri(c, a, b);
        else this.tri(c, b, a);
      }
    };
    capT(0, false);
    capT(rings, true);
  }

  /** 평평한 지느러미(다각형 부채꼴). pts는 [x, y, z], 첫 점이 뿌리. s는 뿌리에서 거리 비율 */
  fin(pts: readonly (readonly [number, number, number])[], part: number, side = 0): void {
    const root = pts[0];
    let maxD = 1e-6;
    for (const p of pts) maxD = Math.max(maxD, Math.hypot(p[0] - root[0], p[1] - root[1], p[2] - root[2]));
    const ids = pts.map((p) => this.vert(p[0], p[1], p[2], side || Math.sign(p[0]), Math.sign(p[1]), part, Math.hypot(p[0] - root[0], p[1] - root[1], p[2] - root[2]) / maxD));
    for (let i = 1; i < ids.length - 1; i++) this.tri(ids[0], ids[i], ids[i + 1]);
  }

  /** 가는 관(촉수·팔·더듬이): 뿌리 → 끝 경로 함수, 반지름 r(s) */
  tube(path: (s: number) => readonly [number, number, number], r: (s: number) => number, rings = 6, segs = 4, part: number = PART.arm, side = 0): void {
    const base = this.pos.length / 3;
    for (let i = 0; i <= rings; i++) {
      const s = i / rings;
      const p = path(s);
      const rr = Math.max(1e-4, r(s));
      for (let k = 0; k < segs; k++) {
        const a = (k / segs) * Math.PI * 2;
        this.vert(p[0] + Math.cos(a) * rr, p[1] + Math.sin(a) * rr, p[2], side, Math.sin(a), part, s);
      }
    }
    for (let i = 0; i < rings; i++) {
      for (let k = 0; k < segs; k++) {
        const a = base + i * segs + k;
        const b = base + i * segs + ((k + 1) % segs);
        this.tri(a, a + segs, b);
        this.tri(b, a + segs, b + segs);
      }
    }
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('aBody', new Float32BufferAttribute(this.body, 3));
    g.setAttribute('aPart', new Float32BufferAttribute(this.part, 2));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

/** 꼬리 0 → 머리 1에서 앞쪽이 둥글고 꼬리가 가는 방추형 반지름 */
const spindle = (t: number, peak = 0.62, tail = 0.08) => {
  const a = t < peak ? Math.sin(((t / peak) * Math.PI) / 2) : Math.cos((((t - peak) / (1 - peak)) * Math.PI) / 2);
  return tail + (1 - tail) * Math.pow(Math.max(0, a), 0.75);
};

function tailFin(b: Builder, span: number, len: number, vertical = true, z = -0.5): void {
  if (vertical) {
    b.fin([[0, 0, z + 0.04], [0, span, z - len], [0, span * 0.2, z - len * 0.55], [0, -span * 0.2, z - len * 0.55], [0, -span, z - len]], PART.tail);
  } else {
    b.fin([[0, 0, z + 0.04], [span, 0, z - len], [span * 0.25, 0, z - len * 0.6], [-span * 0.25, 0, z - len * 0.6], [-span, 0, z - len]], PART.tail);
  }
}

function sideFins(b: Builder, z: number, y: number, x: number, span: number, len: number, droop = 0.3): void {
  for (const sx of [-1, 1]) {
    b.fin([[sx * x, y, z], [sx * (x + span), y - span * droop, z - len * 0.6], [sx * (x + span * 0.5), y - span * droop * 0.5, z - len]], PART.side, sx);
  }
}

const BUILDERS: Record<Shape, (b: Builder) => void> = {
  fusiform(b) {
    b.loft(14, 10, (t) => 0.1 * spindle(t), (t) => 0.13 * spindle(t));
    tailFin(b, 0.17, 0.16);
    b.fin([[0, 0.11, 0.05], [0, 0.2, -0.05], [0, 0.1, -0.15]], PART.dorsal);
    sideFins(b, 0.18, -0.03, 0.08, 0.1, 0.1);
  },
  compressed(b) {
    b.loft(14, 10, (t) => 0.05 * spindle(t, 0.55), (t) => 0.27 * spindle(t, 0.55, 0.1));
    tailFin(b, 0.2, 0.14);
    b.fin([[0, 0.25, 0.15], [0, 0.34, -0.15], [0, 0.12, -0.4]], PART.dorsal);
    b.fin([[0, -0.25, 0.05], [0, -0.32, -0.2], [0, -0.1, -0.4]], PART.dorsal);
    sideFins(b, 0.15, 0, 0.04, 0.09, 0.08);
  },
  ray(b) {
    // 납작한 마름모 원반 + 가는 꼬리. 날개(옆)는 part 2로 펄럭인다
    b.loft(12, 12, (t) => 0.06 * spindle(t, 0.6, 0.2), (t) => 0.035 * spindle(t, 0.6, 0.2), { t0: 0.35, t1: 1 });
    for (const sx of [-1, 1]) {
      b.fin([[sx * 0.04, 0, 0.45], [sx * 0.04, 0, -0.15], [sx * 0.55, 0, 0.05]], PART.side, sx);
    }
    b.tube((s) => [0, 0, -0.15 - s * 0.55], (s) => 0.015 * (1 - s), 6, 4, PART.tail);
  },
  eel(b) {
    b.loft(24, 8, (t) => 0.035 * spindle(t, 0.85, 0.3), (t) => 0.04 * spindle(t, 0.85, 0.3));
    b.fin([[0, 0.03, 0.3], [0, 0.06, -0.45], [0, 0.0, -0.5]], PART.dorsal);
  },
  puffer(b) {
    b.loft(12, 12, (t) => 0.26 * Math.sin(Math.PI * Math.min(1, t * 1.05)) + 0.02, (t) => 0.25 * Math.sin(Math.PI * Math.min(1, t * 1.05)) + 0.02, { t0: 0.05, t1: 1 });
    tailFin(b, 0.1, 0.1, true, -0.45);
    sideFins(b, 0.2, 0, 0.22, 0.07, 0.06, 0);
  },
  shark(b) {
    b.loft(16, 10, (t) => 0.08 * spindle(t, 0.6, 0.12), (t) => 0.095 * spindle(t, 0.6, 0.12), { cy: (t) => (t > 0.9 ? -(t - 0.9) * 0.2 : 0) });
    // 위가 긴 꼬리(이형미)
    b.fin([[0, 0, -0.46], [0, 0.22, -0.62], [0, 0.03, -0.55], [0, -0.1, -0.58]], PART.tail);
    b.fin([[0, 0.08, 0.15], [0, 0.24, -0.02], [0, 0.08, -0.08]], PART.dorsal);
    sideFins(b, 0.2, -0.05, 0.07, 0.2, 0.14, 0.4);
  },
  whale(b) {
    b.loft(16, 10, (t) => 0.1 * spindle(t, 0.7, 0.1), (t) => 0.09 * spindle(t, 0.7, 0.1), { cy: (t) => -0.02 * Math.sin(t * Math.PI) });
    tailFin(b, 0.2, 0.1, false);
    sideFins(b, 0.25, -0.05, 0.09, 0.16, 0.08, 0.5);
    b.fin([[0, 0.07, -0.2], [0, 0.1, -0.26], [0, 0.07, -0.3]], PART.dorsal);
  },
  dolphin(b) {
    b.loft(16, 10, (t) => 0.085 * spindle(t, 0.6, 0.1), (t) => 0.095 * spindle(t, 0.6, 0.1));
    b.tube((s) => [0, -0.01, 0.48 + s * 0.08], (s) => 0.03 * (1 - s * 0.5), 3, 6, PART.body);
    tailFin(b, 0.15, 0.09, false);
    b.fin([[0, 0.08, 0.05], [0, 0.2, -0.12], [0, 0.08, -0.12]], PART.dorsal);
    sideFins(b, 0.25, -0.05, 0.07, 0.12, 0.08, 0.5);
  },
  turtle(b) {
    // 납작한 등딱지 + 머리 + 앞발 2(큰 날개) + 뒷발 2
    b.loft(12, 12, (t) => 0.3 * Math.sin(Math.PI * t) + 0.02, (t) => 0.1 * Math.sin(Math.PI * t) + 0.01, { t0: 0.05, t1: 0.85, cy: () => 0.02 });
    b.tube((s) => [0, 0.01, 0.35 + s * 0.15], (s) => 0.06 * (1 - s * 0.3), 4, 6, PART.body);
    for (const sx of [-1, 1]) {
      b.fin([[sx * 0.2, 0, 0.2], [sx * 0.62, -0.03, 0.05], [sx * 0.5, -0.02, -0.05], [sx * 0.2, 0, 0.1]], PART.side, sx);
      b.fin([[sx * 0.15, 0, -0.25], [sx * 0.32, -0.02, -0.42], [sx * 0.16, 0, -0.36]], PART.side, sx);
    }
  },
  jelly(b) {
    // upright: 몸 z축이 위(종 꼭대기 = 머리 t 1). 종(반구) + 촉수 8개가 아래(꼬리 쪽)로 늘어진다
    const bell = (t: number) => 0.32 * Math.sqrt(Math.max(0.002, 1 - ((t - 0.55) / 0.45) ** 2));
    b.loft(8, 14, bell, bell, { t0: 0.55, t1: 1 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const x = Math.cos(a) * 0.24;
      const y = Math.sin(a) * 0.24;
      b.tube((s) => [x * (1 - s * 0.5), y * (1 - s * 0.5), 0.05 - s * 0.55], (s) => 0.012 * (1 - s * 0.7), 6, 3, PART.arm);
    }
  },
  octopus(b) {
    // 머리(외투막)는 뒤쪽 위, 팔 8개는 앞쪽으로 뻗음
    b.loft(10, 10, (t) => 0.17 * Math.sin(Math.PI * t) + 0.01, (t) => 0.15 * Math.sin(Math.PI * t) + 0.01, { t0: 0, t1: 1, zOf: (t) => -0.45 + t * 0.4, cy: () => 0.06 });
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      const dx = Math.cos(a);
      const dy = Math.sin(a) * 0.4;
      b.tube((s) => [dx * (0.08 + s * 0.25), -0.04 + dy * 0.1 - s * 0.05, -0.05 + s * 0.5], (s) => 0.035 * (1 - s * 0.85), 7, 4, PART.arm, Math.sign(dx));
    }
  },
  squid(b) {
    // 외투막(뒤 = 꼬리) + 삼각 지느러미 + 팔 8 + 긴 촉완 2
    b.loft(12, 10, (t) => 0.08 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.55 + 0.45)), 0.6) * (0.3 + 0.7 * t), (t) => 0.08 * (0.3 + 0.7 * t), { t0: 0, t1: 0.7 });
    for (const sx of [-1, 1]) b.fin([[0, 0, -0.32], [sx * 0.16, 0, -0.45], [0, 0, -0.5]], PART.side, sx);
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      b.tube((s) => [Math.cos(a) * 0.03 * (1 - s * 0.5), Math.sin(a) * 0.03 * (1 - s * 0.5), 0.2 + s * 0.25], (s) => 0.012 * (1 - s * 0.8), 5, 3, PART.arm);
    }
    for (const sx of [-1, 1]) b.tube((s) => [sx * 0.02, 0, 0.2 + s * 0.42], (s) => 0.008 + (s > 0.85 ? 0.01 : 0), 6, 3, PART.arm);
  },
  crustacean(b) {
    // 마디 몸통 + 다리 10 + 더듬이 2(새우·가재·게 공용 단순형)
    b.loft(10, 8, (t) => 0.09 * (0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.1))) * (1 + 0.08 * Math.sin(t * 40)), (t) => 0.07 * (0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.1))));
    tailFin(b, 0.1, 0.08, false);
    for (let i = 0; i < 5; i++) {
      const z = 0.25 - i * 0.08;
      for (const sx of [-1, 1]) b.tube((s) => [sx * (0.06 + s * 0.12), -0.03 - s * 0.08, z], (s) => 0.01 * (1 - s * 0.5), 3, 3, PART.side, sx);
    }
    for (const sx of [-1, 1]) b.tube((s) => [sx * (0.02 + s * 0.1), 0.02 + s * 0.05, 0.48 + s * 0.45], () => 0.005, 5, 3, PART.arm, sx);
  },
  seahorse(b) {
    // upright: 몸 z축이 위(머리 t 1), 몸 +Y가 앞(주둥이 방향). 꼬리는 아래에서 앞으로 말린다
    const r = (t: number) => 0.07 * (0.25 + 0.75 * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.95)));
    b.loft(16, 8, r, r, { cy: (t) => (t < 0.3 ? 0.25 * (0.3 - t) * (0.3 - t) * 10 : -0.03 * Math.sin((t - 0.3) * 4)) });
    b.tube((s) => [0, 0.05 + s * 0.17, 0.4 - s * 0.03], (s) => 0.025 * (1 - s * 0.4), 3, 5, PART.body);
    b.fin([[0, -0.06, 0.1], [0, -0.15, 0.02], [0, -0.07, -0.05]], PART.dorsal);
  },
  penguin(b) {
    b.loft(14, 10, (t) => 0.13 * spindle(t, 0.5, 0.15), (t) => 0.14 * spindle(t, 0.5, 0.15));
    b.tube((s) => [0, 0.02, 0.48 + s * 0.08], (s) => 0.025 * (1 - s), 3, 5, PART.body);
    for (const sx of [-1, 1]) b.fin([[sx * 0.12, 0.02, 0.2], [sx * 0.34, -0.04, -0.05], [sx * 0.12, 0, -0.02]], PART.side, sx);
    tailFin(b, 0.06, 0.05, false);
  },
  seal(b) {
    b.loft(16, 10, (t) => 0.12 * spindle(t, 0.55, 0.12), (t) => 0.11 * spindle(t, 0.55, 0.12));
    tailFin(b, 0.12, 0.1, false);
    sideFins(b, 0.25, -0.06, 0.1, 0.12, 0.08, 0.4);
  },
};

const cache = new Map<Shape, BufferGeometry>();

/** 형태 지오메트리(공유·캐시). 몸길이 1 */
export function shapeGeometry(shape: Shape): BufferGeometry {
  let g = cache.get(shape);
  if (!g) {
    const b = new Builder();
    BUILDERS[shape](b);
    g = b.build();
    cache.set(shape, g);
  }
  return g;
}

export function disposeShapeGeometries(): void {
  for (const g of cache.values()) g.dispose();
  cache.clear();
}
