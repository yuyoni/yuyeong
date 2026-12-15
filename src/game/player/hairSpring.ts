/**
 * 포니테일/긴 머리 흔들림: 2본 스프링 체인(순수).
 * 1번 뼈는 목표 각도(헤엄 속도만큼 뒤로 흩날림 + 물결)로, 2번 뼈는 1번 뼈를 지연되어 따라간다.
 */
export interface SpringParams {
  stiffness: number;
  damping: number;
}

export const HAIR_SPRING: SpringParams = { stiffness: 38, damping: 7 };

/** 속도(u/s) → 머리카락이 뒤로 눕는 각도(라디안). 정지 0, 빠르게 헤엄치면 약 1.25 */
export function hairTrailAngle(speed: number): number {
  return 1.25 * (1 - Math.exp(-Math.max(0, speed) / 5));
}

export class HairSpring {
  a1 = 0;
  v1 = 0;
  a2 = 0;
  v2 = 0;
  private t = 0;

  constructor(private readonly p: SpringParams = HAIR_SPRING) {}

  /** dt는 0.05로 잘라 안정성 유지. 할당 없음 */
  update(dt: number, speed: number, seed = 0): void {
    const h = Math.min(0.05, Math.max(0, dt));
    this.t += h;
    const sway = Math.sin(this.t * 2.1 + seed) * (0.12 + 0.05 * Math.min(1, speed / 6));
    const target1 = hairTrailAngle(speed) + sway;
    const { stiffness: k, damping: c } = this.p;
    this.v1 += (k * (target1 - this.a1) - c * this.v1) * h;
    this.a1 += this.v1 * h;
    // 2번 뼈: 1번 뼈의 움직임에 늦게 반응(상대 각도), 끝이 더 휘청인다
    const target2 = (target1 - this.a1) * 0.8 + sway * 0.6;
    this.v2 += (k * 0.7 * (target2 - this.a2) - c * 0.8 * this.v2) * h;
    this.a2 += this.v2 * h;
  }
}
