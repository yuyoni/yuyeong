/** 수중 연출 상태(모듈 싱글톤) */
export const underwaterState = {
  /** 0→1 블렌드(0.25초) */
  blend: 0,
  /** 카메라 수심 */
  depth: 0,
  /** 수면 복귀 물방울 오버레이 0..1 */
  droplets: 0,
};
