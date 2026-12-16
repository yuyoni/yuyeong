/**
 * 왁뿌 껍질 균열(순수 로직, 테스트 대상).
 * 발자국·착지마다 "충격"을 하나 남긴다: 행성 중심 기준 방향, 생긴 시각, 크기(u), 무늬 시드.
 * 셰이더가 충격마다 보로노이 조각 금 + 방사형 긴 금을 그리고, 금 사이로 말랑한 속이 보인다.
 * 최근 CRACK_MAX개만 남긴다(가장 오래된 것부터 덮어쓴다). 그래서 걸어온 길이 갈라진 채로 남는다.
 */
import type { Vec3 } from '../spaceMath';

/** 셰이더 uniform 예산(모바일 최소 224 vec4) 안에 들도록 48개 */
export const CRACK_MAX = 48;

/** 충격 종류별 크기(u)와 소리 세기(0..1) */
export const IMPACT = {
  step: { r: 0.95, loud: 0.32 },
  run: { r: 1.3, loud: 0.5 },
  sprint: { r: 1.8, loud: 0.7 },
  jump: { r: 3.2, loud: 1 },
  land: { r: 4.8, loud: 1 },
  /** 다른 사람 발자국(소리 없음) */
  remote: { r: 1.1, loud: 0 },
} as const;
export type ImpactKind = keyof typeof IMPACT;

/** 걸음 속도(u/s) → 충격 종류 */
export function stepKind(speed: number): ImpactKind {
  return speed > 11 ? 'sprint' : speed > 5 ? 'run' : 'step';
}

export class CrackField {
  /** 셰이더 uniform으로 바로 넘긴다: a = (방향 xyz, 시각), b = (크기, 시드) */
  readonly a = new Float32Array(CRACK_MAX * 4);
  readonly b = new Float32Array(CRACK_MAX * 2);
  private next = 0;
  count = 0;
  /** 바뀐 뒤 셰이더에 다시 올려야 함 */
  dirty = true;

  /** dir: 행성 중심 → 표면 점(길이 무관) */
  add(dir: Vec3, radius: number, time: number, seed: number): number {
    const l = Math.hypot(dir.x, dir.y, dir.z) || 1;
    const i = this.next;
    this.a[i * 4] = dir.x / l;
    this.a[i * 4 + 1] = dir.y / l;
    this.a[i * 4 + 2] = dir.z / l;
    this.a[i * 4 + 3] = time;
    this.b[i * 2] = radius;
    this.b[i * 2 + 1] = seed;
    this.next = (i + 1) % CRACK_MAX;
    this.count = Math.min(CRACK_MAX, this.count + 1);
    this.dirty = true;
    return i;
  }

  clear(): void {
    this.a.fill(0);
    this.b.fill(0);
    this.next = 0;
    this.count = 0;
    this.dirty = true;
  }
}

/**
 * "빠지직" 소리 설계(순수): 날카로운 첫 "빠" + 잘게 부서지는 "지직" 딸깍들 + 마지막 말랑한 "뿍".
 * intensity 0..1: 클수록 딸깍이 많고 길고 낮아진다(큰 조각이 갈라지는 소리).
 */
export interface Click {
  /** 시작(초, 지금부터) */
  t: number;
  dur: number;
  /** 대역 통과 중심 주파수(Hz) */
  f: number;
  vol: number;
}
export interface CrackleSound {
  clicks: Click[];
  /** 첫 "빠"(고역 노이즈) 세기 */
  snap: number;
  /** 말랑한 속 "뿍"(저역): 시각, 세기 */
  squishAt: number;
  squish: number;
}

export function crackleSound(intensity: number, rng: () => number): CrackleSound {
  const k = Math.max(0, Math.min(1, intensity));
  const n = Math.round(5 + k * 22);
  const span = 0.07 + k * 0.3;
  const clicks: Click[] = [];
  for (let i = 0; i < n; i++) {
    // 앞쪽에 몰린다(처음 갈라질 때 가장 촘촘): t = span · u²
    const u = rng();
    const t = span * u * u;
    clicks.push({
      t,
      dur: 0.004 + rng() * 0.012,
      f: 1800 + rng() * (5200 - k * 1800),
      vol: (0.25 + rng() * 0.75) * (1 - (t / span) * 0.6) * (0.5 + k * 0.5),
    });
  }
  clicks.sort((a, b) => a.t - b.t);
  return { clicks, snap: 0.35 + k * 0.65, squishAt: span * 0.55, squish: 0.15 + k * 0.45 };
}
