/**
 * 달 위 걷기·점프 포즈(순수). 헤엄 포즈 대신 쓰는 직립 자세: 팔다리를 엇갈려 흔들고,
 * 공중에서는 무릎을 굽힌다. 본인·원격 플레이어 공용.
 */
import { P, type Pose } from '@/src/game/player/swimAnimation';

/** stride: 걸음 위상(1 = 한 걸음), speed: u/s, air: 0..1(공중) */
export function walkPose(stride: number, speed: number, air: number, t: number, out: Pose): Pose {
  out.fill(0);
  const amt = Math.min(1, speed / 3.2);
  const a = stride * Math.PI;
  const s = Math.sin(a);
  // 3.2 걷기 → 7 달리기 → 15 질주(팔다리 더 크게, 몸 더 숙임)
  const run = Math.min(1, Math.max(0, (speed - 3.2) / 3.8));
  const dash = Math.min(1, Math.max(0, (speed - 7) / 8));
  const swing = (0.5 + run * 0.35 + dash * 0.3) * amt;
  out[P.hipL] = s * swing;
  out[P.hipR] = -s * swing;
  out[P.knL] = Math.max(0, -s) * 0.9 * amt + 0.05;
  out[P.knR] = Math.max(0, s) * 0.9 * amt + 0.05;
  // 팔은 다리와 반대로(앞 = +x 회전)
  out[P.shLx] = -s * swing * 0.9;
  out[P.shRx] = s * swing * 0.9;
  out[P.shLspread] = out[P.shRspread] = 0.14;
  out[P.elL] = out[P.elR] = 0.25 + run * 0.6;
  // 숨쉬듯 살짝 들썩
  out[P.rootY] = Math.abs(Math.cos(a)) * 0.04 * amt + Math.sin(t * 2) * 0.008;
  out[P.spine] = run * 0.12 + dash * 0.18;
  // 공중: 무릎 굽히고 팔 벌리기(달 점프!)
  if (air > 0) {
    out[P.hipL] = out[P.hipR] = out[P.hipL] * (1 - air) + 0.55 * air;
    out[P.knL] = out[P.knR] = out[P.knL] * (1 - air) + 1.0 * air;
    out[P.shLspread] = out[P.shRspread] = 0.14 + 0.9 * air;
    out[P.elL] = out[P.elR] = 0.25 + 0.3 * air;
  }
  return out;
}
