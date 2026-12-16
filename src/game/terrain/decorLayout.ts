/**
 * 해저 장식(바위·해초) 배치(05 문서 6절). 지리 좌표 격자 셀마다 결정적 시드로 배치하므로
 * rebase·재접속·다른 피어와 무관하게 같은 자리에 같은 장식이 놓인다.
 */
import { mulberry32 } from '@/src/game/player/appearance';

/** 장식 셀 크기(도). 위도 방향 50u. 플레이어 주변 5×5 셀(약 250u)만 둔다 */
export const DECOR_CELL_DEG = 0.05;
export const DECOR_RADIUS = 2;
export const DECOR = {
  rocksMax: 12,
  kelpMax: 6,
  /** 해초는 이 수심(m) 미만에서만 */
  kelpMaxDepth: 40,
  kelpMinDepth: 2,
  /** 해안선에서 이 거리(u) 안쪽은 장식 없음(얕은 모래사장) */
  minCoastUnits: 4,
  /**
   * 해안 띠: 래스터 1px ≈ 44u라 해안 가까이의 수심이 이중선형 보간으로 과대평가된다.
   * 이 거리(u) 안에서는 coastKelpMaxDepth까지 얕은 바다로 본다
   */
  coastBand: 150,
  coastKelpMaxDepth: 80,
} as const;

/** 해초가 자랄 수 있는 곳인가(얕은 곳 < 40m, 해안 띠 보정 포함) */
export function kelpAllowed(depthM: number, coastUnits: number): boolean {
  if (coastUnits < DECOR.minCoastUnits || depthM < DECOR.kelpMinDepth) return false;
  if (depthM < DECOR.kelpMaxDepth) return true;
  return coastUnits < DECOR.coastBand && depthM < DECOR.coastKelpMaxDepth;
}

export interface DecorSampler {
  /** 해당 지점의 수심(m)과 해안 거리(u). 육지면 coastUnits < 0 */
  field(lon: number, lat: number, out: { depthM: number; coastUnits: number }): void;
}

export interface DecorItem {
  kind: 'rock' | 'kelp';
  lon: number;
  lat: number;
  /** 균일 크기 배율 */
  scale: number;
  /** y축 회전(rad) */
  yaw: number;
  /** 색 변형 인덱스 0..2 */
  tint: number;
  /** 0..1 추가 난수(비등방 크기 등) */
  r: number;
}

export function decorCellOf(lon: number, lat: number): { ix: number; iz: number } {
  return { ix: Math.floor(lon / DECOR_CELL_DEG), iz: Math.floor(lat / DECOR_CELL_DEG) };
}

/** 셀 좌표 → 32비트 시드 */
export function decorSeed(ix: number, iz: number): number {
  let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iz | 0, 0x165667b1) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

const tmpField = { depthM: 0, coastUnits: 0 };

/** 한 셀의 장식 목록. 같은 (ix, iz)·같은 데이터면 항상 같은 결과 */
export function decorForCell(ix: number, iz: number, sampler: DecorSampler, out: DecorItem[] = []): DecorItem[] {
  out.length = 0;
  const rnd = mulberry32(decorSeed(ix, iz));
  // 셀마다 바위 밀도가 다르다(0~12, 빈 셀도 흔함)
  const rockCount = Math.floor(rnd() ** 1.4 * (DECOR.rocksMax + 1));
  for (let i = 0; i < rockCount; i++) {
    const lon = (ix + rnd()) * DECOR_CELL_DEG;
    const lat = (iz + rnd()) * DECOR_CELL_DEG;
    const scale = 0.3 + rnd() ** 2 * 1.4;
    const yaw = rnd() * Math.PI * 2;
    const tint = Math.floor(rnd() * 3);
    const r = rnd();
    sampler.field(lon, lat, tmpField);
    if (tmpField.coastUnits < DECOR.minCoastUnits) continue;
    out.push({ kind: 'rock', lon, lat, scale, yaw, tint, r });
  }
  // 해초 군락: 셀 중심 근처에 몰리게(군락감)
  const kelpCount = rnd() < 0.35 ? 0 : 1 + Math.floor(rnd() * DECOR.kelpMax);
  const cx = ix + 0.2 + rnd() * 0.6;
  const cz = iz + 0.2 + rnd() * 0.6;
  for (let i = 0; i < kelpCount; i++) {
    const lon = (cx + (rnd() - 0.5) * 0.4) * DECOR_CELL_DEG;
    const lat = (cz + (rnd() - 0.5) * 0.4) * DECOR_CELL_DEG;
    const scale = 0.7 + rnd() * 0.8;
    const yaw = rnd() * Math.PI * 2;
    const tint = Math.floor(rnd() * 3);
    const r = rnd();
    sampler.field(lon, lat, tmpField);
    if (!kelpAllowed(tmpField.depthM, tmpField.coastUnits)) continue;
    out.push({ kind: 'kelp', lon, lat, scale, yaw, tint, r });
  }
  return out;
}
