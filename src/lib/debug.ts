/** ?debug=1 디버그 모드와 디버그 전용 런타임 값 */
export const isDebug = (): boolean => {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('debug') === '1';
};

export const debugState = {
  /** /time 고정 시각(0~24, null이면 설정 따름) */
  timeOverride: null as number | null,
  /** /speed 배율 */
  speedMul: 1,
  /** ?depth= 깊이 고정(m, 'bottom' = 해저 위 1.5m, null이면 해제) */
  holdDepth: null as number | 'bottom' | null,
};
