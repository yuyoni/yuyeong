/**
 * 밤 생물발광 플랑크톤: 플레이어가 지나간 자리(최근 0.3초 궤적)의 입자가 청록으로 반짝인다.
 * 궤적은 고정 크기 링 버퍼(할당 없음). 셰이더는 vec4(x, y, z, 남은 세기 0..1) 배열로 받는다.
 */
export const TRAIL_LEN = 6;
export const SPARKLE_SEC = 0.3;
/** 이 속도(u/s) 이상 움직일 때만 자극 */
export const SPARKLE_MIN_SPEED = 1.2;

export class PlanktonTrail {
  /** [x, y, z, age] × TRAIL_LEN */
  readonly pts = new Float32Array(TRAIL_LEN * 4).fill(999);
  private head = 0;
  private acc = 0;

  constructor() {
    for (let i = 0; i < TRAIL_LEN; i++) this.pts[i * 4 + 3] = SPARKLE_SEC;
  }

  /** 매 프레임: 나이를 더하고, 일정 간격으로 움직이는 중이면 새 점을 기록 */
  update(dt: number, x: number, y: number, z: number, speed: number): void {
    for (let i = 0; i < TRAIL_LEN; i++) this.pts[i * 4 + 3] = Math.min(SPARKLE_SEC, this.pts[i * 4 + 3] + dt);
    this.acc += dt;
    if (this.acc < SPARKLE_SEC / TRAIL_LEN) return;
    this.acc = 0;
    if (speed < SPARKLE_MIN_SPEED) return;
    const o = this.head * 4;
    this.pts[o] = x;
    this.pts[o + 1] = y;
    this.pts[o + 2] = z;
    this.pts[o + 3] = 0;
    this.head = (this.head + 1) % TRAIL_LEN;
  }

  /** floating origin 이동 보정 */
  rebase(dx: number, dz: number): void {
    for (let i = 0; i < TRAIL_LEN; i++) {
      this.pts[i * 4] -= dx;
      this.pts[i * 4 + 2] -= dz;
    }
  }

  /** i번째 점의 남은 세기(1=방금, 0=0.3초 지남) */
  strength(i: number): number {
    return Math.max(0, 1 - this.pts[i * 4 + 3] / SPARKLE_SEC);
  }

  /** 지점에서의 반짝임(셰이더와 같은 식, 테스트용) */
  glowAt(x: number, y: number, z: number, radius = 2.5): number {
    let g = 0;
    for (let i = 0; i < TRAIL_LEN; i++) {
      const o = i * 4;
      const d = Math.hypot(x - this.pts[o], y - this.pts[o + 1], z - this.pts[o + 2]);
      g += this.strength(i) * Math.max(0, 1 - d / radius);
    }
    return Math.min(1, g);
  }
}
