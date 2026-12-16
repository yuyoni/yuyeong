/**
 * 시각 검증용 디버그 URL 파라미터(순수 파서). `?debug=1`일 때만 의미가 있다.
 *  - scene=avatar            : 회색 배경 캐릭터 턴테이블(바다 없음)
 *  - depth=<m>|bottom        : 입수 후 이 깊이에 고정(bottom = 해저 위 1.5m)
 *  - pitch=<deg>             : 카메라 피치(+ 위 보기, − 아래 보기)
 *  - yaw=<deg>              : 카메라 방위(input.yaw, 라디안으로 변환)
 *  - time=<0~24>             : 시각 고정(/time과 같음)
 *  - autostart=1             : 시작 화면을 건너뛰고 바로 입수
 *  - seed=<uint32>           : 턴테이블 외형 시드
 *  - water=wire|normal|lod|fresnel|height|foam : 수면 진단 뷰(05 문서 4.6)
 */
export interface DebugView {
  scene: 'avatar' | null;
  depth: number | 'bottom' | null;
  pitchDeg: number | null;
  yawDeg: number | null;
  time: number | null;
  autostart: boolean;
  seed: number | null;
  water: WaterView;
}

export const WATER_VIEWS = ['wire', 'normal', 'lod', 'fresnel', 'height', 'foam'] as const;
export type WaterView = (typeof WATER_VIEWS)[number] | null;

/** 셰이더 uWaterView 값(0 = 일반, wire는 머티리얼 wireframe + 일반 셰이딩) */
export function waterViewIndex(v: WaterView): number {
  switch (v) {
    case 'normal':
      return 1;
    case 'lod':
      return 2;
    case 'fresnel':
      return 3;
    case 'height':
      return 4;
    case 'foam':
      return 5;
    default:
      return 0;
  }
}

/** 지금 URL의 수면 진단 뷰(서버 렌더/디버그 아님이면 null) */
export function currentWaterView(): WaterView {
  if (typeof window === 'undefined') return null;
  return parseDebugView(window.location.search).water;
}

const num = (v: string | null, lo: number, hi: number): number | null => {
  if (v === null || v.trim() === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.min(hi, Math.max(lo, n));
};

export function parseDebugView(search: string): DebugView {
  const q = new URLSearchParams(search);
  const debug = q.get('debug') === '1';
  const empty: DebugView = { scene: null, depth: null, pitchDeg: null, yawDeg: null, time: null, autostart: false, seed: null, water: null };
  if (!debug) return empty;
  const d = q.get('depth');
  const seed = num(q.get('seed'), 0, 0xffffffff);
  return {
    scene: q.get('scene') === 'avatar' ? 'avatar' : null,
    depth: d === 'bottom' ? 'bottom' : num(d, 0, 400),
    pitchDeg: num(q.get('pitch'), -85, 85),
    yawDeg: num(q.get('yaw'), -360, 360),
    time: num(q.get('time'), 0, 24),
    autostart: q.get('autostart') === '1',
    seed: seed === null ? null : Math.floor(seed),
    water: (WATER_VIEWS as readonly string[]).includes(q.get('water') ?? '') ? (q.get('water') as WaterView) : null,
  };
}

/** 위 보기 +deg → 카메라 리그 pitch(라디안, + = 카메라가 위에서 내려다봄) */
export const camPitchFromDeg = (deg: number): number => (-deg * Math.PI) / 180;
