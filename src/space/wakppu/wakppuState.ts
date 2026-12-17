/** 왁뿌 행성 런타임(모듈 싱글톤 + HUD용 zustand) */
import { create } from 'zustand';
import { SPACE, wakppuCenter, type Vec3 } from '../spaceMath';
import { spaceSfx } from '../audio/spaceSfx';
import { CrackField, IMPACT, type ImpactKind } from './crackField';
import { buildBalls, buildZones, typeAt, type BallSpec, type WakppuZone } from './wakppuTypes';

const center = wakppuCenter({ x: 0, y: 0, z: 0 });
const cl = Math.hypot(center.x, center.y, center.z);
/** 지구 쪽 면 방향(착륙 지점) */
export const WAKPPU_FACE: Vec3 = { x: -center.x / cl, y: -center.y / cl, z: -center.z / cl };

export const wakppuRt = {
  field: new CrackField(),
  zones: buildZones(WAKPPU_FACE, SPACE.wakppuR) as WakppuZone[],
  balls: buildBalls() as BallSpec[],
  seed: 1,
  noticed: false,
};

interface WakppuUi {
  /** 왁뿌 행성 착륙 지점까지(km) */
  km: number;
  /** 걷고 있는 구역의 왁뿌 종류(걷지 않으면 −1) */
  zone: number;
  /** 이번에 밟아 본 종류 수(새로고침하면 처음부터) */
  seen: number;
}

export const useWakppu = create<WakppuUi>()(() => ({ km: 0, zone: -1, seen: 0 }));

/** 껍질에 충격 하나: 금을 남기고(소리 있는 종류면) 빠지직 */
export function wakppuImpact(dirFromCenter: Vec3, kind: ImpactKind, time: number): void {
  const im = IMPACT[kind];
  wakppuRt.seed = (wakppuRt.seed * 16807) % 2147483647;
  wakppuRt.field.add(dirFromCenter, im.r * (0.85 + ((wakppuRt.seed % 1000) / 1000) * 0.3), time, (wakppuRt.seed % 9973) / 9973);
  // 밟은 자리의 왁뿌 종류마다 소리가 다르다
  if (im.loud > 0) spaceSfx.emit(kind === 'jump' || kind === 'land' ? 'crackBig' : 'crack', im.loud, typeAt(wakppuRt.zones, dirFromCenter));
}
