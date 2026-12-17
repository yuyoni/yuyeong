/**
 * 셀과 구독(06 문서 2절). 10° 셀, 내 위치 사분면 기준 2×2 구독, 발행은 현재 셀 하나.
 */
import { NET } from '@/src/lib/constants';

export const CELLS_X = 360 / NET.cellDeg; // 36
export const CELLS_Y = 180 / NET.cellDeg; // 18

/** 격리 테스트 방(?netdebug=1&room=test) */
export const TEST_ROOM = 'yuyeong-test';
/** 우주 방(전 세계 하나): 우주에 있는 사람끼리 */
export const SPACE_ROOM = 'space';

const wrapX = (ix: number): number => ((ix % CELLS_X) + CELLS_X) % CELLS_X;
const clampY = (iy: number): number => Math.max(0, Math.min(CELLS_Y - 1, iy));

/** 경도를 [-180, 180)로 */
export function normLon(lon: number): number {
  const l = ((((lon + 180) % 360) + 360) % 360) - 180;
  return Object.is(l, -0) ? 0 : l;
}

export function cellIndex(lon: number, lat: number): { ix: number; iy: number } {
  const ln = normLon(lon);
  return { ix: wrapX(Math.floor((ln + 180) / NET.cellDeg)), iy: clampY(Math.floor((lat + 90) / NET.cellDeg)) };
}

export const cellName = (ix: number, iy: number): string => `c_${wrapX(ix)}_${clampY(iy)}`;

export function cellOf(lon: number, lat: number): string {
  const c = cellIndex(lon, lat);
  return cellName(c.ix, c.iy);
}

/**
 * 구독 셀: 셀 안의 사분면 쪽 이웃 3개 + 현재 셀(경도 wrap, 위도 끝은 중복 제거 → 2개일 수 있음).
 * 첫 원소가 현재(발행) 셀.
 */
export function subscribeSet(lon: number, lat: number): string[] {
  const ln = normLon(lon);
  const { ix, iy } = cellIndex(ln, lat);
  const fx = (ln + 180) / NET.cellDeg - Math.floor((ln + 180) / NET.cellDeg);
  const fy = (lat + 90) / NET.cellDeg - Math.floor((lat + 90) / NET.cellDeg);
  const dx = fx >= 0.5 ? 1 : -1;
  const dy = fy >= 0.5 ? 1 : -1;
  const out: string[] = [];
  for (const [ox, oy] of [
    [0, 0],
    [dx, 0],
    [0, dy],
    [dx, dy],
  ] as const) {
    const id = cellName(ix + ox, iy + oy);
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/** 셀 ID 형식 검사(서버와 같은 규칙) */
export function isCellId(id: string): boolean {
  const m = /^c_(\d{1,2})_(\d{1,2})$/.exec(id);
  if (!m) return id === TEST_ROOM || id === SPACE_ROOM;
  return Number(m[1]) < CELLS_X && Number(m[2]) < CELLS_Y;
}

/**
 * 구독 관리(순수): 빠진 셀은 graceMs 유예 후 제거. 경계를 오갈 때 깜빡임 방지.
 * update()가 반환하는 active가 지금 join해 있어야 하는 방 목록.
 */
/** 이 세계에서 받을 상태 메시지인가(순수): 바다 상태 's'는 바다에서만, 우주 상태 'S'는 우주에서만 */
export function stateFitsRealm(realm: 'ocean' | 'space', t: string): boolean {
  if (t === 's') return realm === 'ocean';
  if (t === 'S') return realm === 'space';
  return true;
}

export class RoomSet {
  private leaving = new Map<string, number>();
  private current: string[] = [];

  constructor(private readonly graceMs = 3000) {}

  update(wanted: readonly string[], now: number): string[] {
    for (const r of this.current) if (!wanted.includes(r) && !this.leaving.has(r)) this.leaving.set(r, now + this.graceMs);
    for (const r of wanted) this.leaving.delete(r);
    for (const [r, until] of this.leaving) if (now >= until) this.leaving.delete(r);
    this.current = [...wanted];
    return [...wanted, ...this.leaving.keys()];
  }

  clear(): void {
    this.leaving.clear();
    this.current = [];
  }
}

export interface RealmRooms {
  /** 구독할 방(첫 원소가 주 발행 방) */
  rooms: string[];
  publish: string;
  /** 함께 발행할 방 */
  also: string[];
}

/**
 * 바다/우주별 방(순수). 바다(하늘 포함)와 우주는 서로 다른 세계라 섞지 않는다.
 *  - 바다·하늘: 내 위치 2×2 셀 구독, 현재 셀 발행
 *  - 우주: 우주 방 하나만 구독·발행 → 우주에 있는 사람끼리만 보이고 채팅한다
 */
export function realmRooms(realm: 'ocean' | 'space', lon: number, lat: number, testRoom = false): RealmRooms {
  if (testRoom) return { rooms: [TEST_ROOM], publish: TEST_ROOM, also: [] };
  if (realm === 'space') return { rooms: [SPACE_ROOM], publish: SPACE_ROOM, also: [] };
  const cells = subscribeSet(lon, lat);
  return { rooms: cells, publish: cells[0], also: [] };
}
