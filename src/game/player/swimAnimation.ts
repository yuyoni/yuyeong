/**
 * 아바타 영법/이모트 포즈(순수 로직, 05 문서 7절).
 * 포즈는 관절 각도(라디안) 배열이다. Swimmer가 이 값을 관절 Object3D에 적용한다.
 *
 * 모델 기준: 서 있는 자세(+Y가 머리), 앞쪽이 -Z.
 * - bodyPitch 0 = 수직(입영), -π/2 = 엎드려 앞으로 누운 자세
 * - 어깨 x: 팔이 아래로 늘어진 상태에서 +면 앞(-Z)으로 들어 올림(π = 머리 위)
 * - spread: 팔/다리를 옆으로 벌림(좌우 대칭으로 적용)
 * - 팔꿈치/무릎/발목은 굽힘 양(+)으로 저장한다.
 */
import { Stroke } from './PlayerController';

const FLOAT_TILT = (30 * Math.PI) / 180;

export const P = {
  bodyPitch: 0,
  bodyRoll: 1,
  rootY: 2,
  spine: 3,
  headX: 4,
  headY: 5,
  shLx: 6,
  shLspread: 7,
  shLtwist: 8,
  elL: 9,
  shRx: 10,
  shRspread: 11,
  shRtwist: 12,
  elR: 13,
  hipL: 14,
  knL: 15,
  hipR: 16,
  knR: 17,
  ankle: 18,
  hipSpread: 19,
} as const;
export const POSE_SIZE = 20;
export type Pose = Float32Array;

export const createPose = (): Pose => new Float32Array(POSE_SIZE);

export type EmoteKind = 'wave' | 'jump' | 'heart' | 'bubbles';
export const EMOTES: readonly EmoteKind[] = ['wave', 'jump', 'heart', 'bubbles'];
export const EMOTE_DURATION: Record<EmoteKind, number> = { wave: 1.8, jump: 1.3, heart: 1.6, bubbles: 1.2 };

const TAU = Math.PI * 2;
const HALF_PI = Math.PI / 2;

/** 영법별 사이클 길이(초, 속도 배율 1 기준) */
export function strokePeriod(stroke: Stroke, speed: number): number {
  switch (stroke) {
    case Stroke.Freestyle: {
      // 주기 = 1.2s / 속도배율(기본 속도 6 = 배율 1)
      const mul = Math.max(0.6, Math.min(2.2, speed / 6));
      return 1.2 / mul;
    }
    case Stroke.Dive: {
      const mul = Math.max(0.6, Math.min(2.0, speed / 6));
      return 1.4 / mul;
    }
    case Stroke.Cruise:
      return 0.5;
    case Stroke.Float:
      return 2.4;
    case Stroke.Tread:
    default:
      return 1.6;
  }
}

/** phase: 0..1 사이클 위상, t: 경과 시간(초, 잔잔한 흔들림용) */
export function strokePose(stroke: Stroke, phase: number, t: number, out: Pose): Pose {
  out.fill(0);
  const a = phase * TAU;
  switch (stroke) {
    case Stroke.Tread: {
      // 몸 수직, 팔은 수평으로 젓고(스컬링) 다리는 자전거
      out[P.bodyPitch] = -0.12;
      out[P.rootY] = Math.sin(a * 2) * 0.03;
      out[P.shLx] = 1.15 + Math.sin(a) * 0.15;
      out[P.shRx] = 1.15 + Math.sin(a + Math.PI) * 0.15;
      out[P.shLspread] = 0.9 + Math.sin(a) * 0.35;
      out[P.shRspread] = 0.9 + Math.sin(a + Math.PI) * 0.35;
      out[P.shLtwist] = Math.cos(a) * 0.4;
      out[P.shRtwist] = -Math.cos(a + Math.PI) * 0.4;
      out[P.elL] = 0.5;
      out[P.elR] = 0.5;
      out[P.hipL] = 0.55 + Math.sin(a) * 0.45;
      out[P.hipR] = 0.55 + Math.sin(a + Math.PI) * 0.45;
      out[P.knL] = 0.9 + Math.cos(a) * 0.6;
      out[P.knR] = 0.9 + Math.cos(a + Math.PI) * 0.6;
      out[P.ankle] = 0.4;
      out[P.hipSpread] = 0.15;
      out[P.headX] = 0.1;
      break;
    }
    case Stroke.Freestyle: {
      // 몸 수평, 팔 교대 회전, 6비트 킥, 몸통 롤 ±25°, 호흡 시 머리 회전
      out[P.bodyPitch] = -HALF_PI + 0.08;
      // 수면 몸 중심(파도-0.25)보다 올려 등과 머리가 수면에 걸치게
      out[P.rootY] = 0.2;
      out[P.shLx] = Math.PI - a;
      out[P.shRx] = Math.PI - a - Math.PI;
      // 회복(물 밖) 구간에서 팔꿈치를 굽힌다: 각도가 π/2 아래(뒤쪽)로 지나간 뒤
      out[P.elL] = recoveryBend(phase);
      out[P.elR] = recoveryBend(phase + 0.5);
      out[P.shLspread] = 0.12 + recoveryBend(phase) * 0.25;
      out[P.shRspread] = 0.12 + recoveryBend(phase + 0.5) * 0.25;
      out[P.bodyRoll] = Math.sin(a) * ((25 * Math.PI) / 180);
      // 오른팔 회복 때(사이클 후반) 호흡: 머리를 옆으로
      out[P.headY] = Math.max(0, Math.sin(a + 0.6)) * 0.9;
      out[P.headX] = 0.25;
      // 6비트 킥 = 팔 한 사이클에 다리 3회씩
      out[P.hipL] = Math.sin(a * 3) * 0.32;
      out[P.hipR] = Math.sin(a * 3 + Math.PI) * 0.32;
      out[P.knL] = 0.15 + Math.max(0, Math.sin(a * 3 + 0.8)) * 0.35;
      out[P.knR] = 0.15 + Math.max(0, Math.sin(a * 3 + 0.8 + Math.PI)) * 0.35;
      out[P.ankle] = 1.3;
      break;
    }
    case Stroke.Dive: {
      // 평영식 팔 + 돌핀킥(몸 웨이브)
      out[P.bodyPitch] = -HALF_PI + Math.sin(a) * 0.06;
      // 팔: 앞으로 뻗음 → 옆으로 벌리며 당김 → 가슴 앞으로 모았다가 다시 뻗음
      const pull = smoothPulse(phase, 0.0, 0.45);
      const tuck = smoothPulse(phase, 0.35, 0.7);
      out[P.shLx] = Math.PI - pull * 0.9 - tuck * 0.4;
      out[P.shRx] = out[P.shLx];
      out[P.shLspread] = 0.1 + pull * 1.0 - tuck * 0.6;
      out[P.shRspread] = out[P.shLspread];
      out[P.elL] = tuck * 1.6 + pull * 0.3;
      out[P.elR] = out[P.elL];
      // 돌핀킥: 두 다리 함께 + 척추 웨이브
      const kick = Math.sin(a * 2);
      out[P.spine] = Math.sin(a * 2 + 1.2) * 0.12;
      out[P.hipL] = kick * 0.35;
      out[P.hipR] = kick * 0.35;
      out[P.knL] = 0.2 + Math.max(0, Math.sin(a * 2 + 1.0)) * 0.55;
      out[P.knR] = out[P.knL];
      out[P.ankle] = 1.35;
      out[P.headX] = 0.15;
      break;
    }
    case Stroke.Float: {
      // 수중 정지: 느린 개헤엄, 몸은 30° 비스듬히
      out[P.bodyPitch] = -FLOAT_TILT + Math.sin(t * 0.6) * 0.05;
      out[P.rootY] = Math.sin(t * 0.8) * 0.04;
      out[P.shLx] = 1.4 + Math.sin(a) * 0.35;
      out[P.shRx] = 1.4 + Math.sin(a + Math.PI) * 0.35;
      out[P.shLspread] = 0.35;
      out[P.shRspread] = 0.35;
      out[P.elL] = 0.7 + Math.cos(a) * 0.35;
      out[P.elR] = 0.7 + Math.cos(a + Math.PI) * 0.35;
      out[P.hipL] = 0.25 + Math.sin(a) * 0.2;
      out[P.hipR] = 0.25 + Math.sin(a + Math.PI) * 0.2;
      out[P.knL] = 0.5 + Math.cos(a) * 0.25;
      out[P.knR] = 0.5 + Math.cos(a + Math.PI) * 0.25;
      out[P.ankle] = 0.9;
      out[P.headX] = 0.45;
      break;
    }
    case Stroke.Cruise: {
      // 유선형: 팔은 머리 위로 쭉, 다리는 작은 킥
      out[P.bodyPitch] = -HALF_PI + 0.05;
      out[P.rootY] = 0.22;
      out[P.shLx] = Math.PI;
      out[P.shRx] = Math.PI;
      out[P.shLspread] = -0.08;
      out[P.shRspread] = -0.08;
      out[P.hipL] = Math.sin(a) * 0.12;
      out[P.hipR] = Math.sin(a + Math.PI) * 0.12;
      out[P.knL] = 0.1;
      out[P.knR] = 0.1;
      out[P.ankle] = 1.4;
      out[P.bodyRoll] = Math.sin(t * 1.3) * 0.08;
      break;
    }
    default:
      break;
  }
  return out;
}

/** 자유형 회복 구간(사이클 0.5~1.0)에 팔꿈치를 굽히는 양 */
function recoveryBend(phase: number): number {
  const p = phase - Math.floor(phase);
  if (p < 0.5) return 0.15;
  return 0.15 + Math.sin((p - 0.5) * TAU) * 1.2;
}

function smoothPulse(x: number, a: number, b: number): number {
  const p = x - Math.floor(x);
  if (p <= a || p >= b) return 0;
  const u = (p - a) / (b - a);
  return Math.sin(u * Math.PI);
}

/** 이모트 가중치(시작 0.2초 페이드인, 끝 0.3초 페이드아웃) */
export function emoteWeight(kind: EmoteKind, te: number): number {
  const d = EMOTE_DURATION[kind];
  if (te < 0 || te >= d) return 0;
  const fin = Math.min(1, te / 0.2);
  const fout = Math.min(1, (d - te) / 0.3);
  const w = Math.min(fin, fout);
  return w * w * (3 - 2 * w);
}

/** 이모트 포즈(가중치 1 기준). base는 현재 영법 포즈(다리 등 유지할 부분 복사용) */
export function emotePose(kind: EmoteKind, te: number, base: Pose, out: Pose): Pose {
  out.set(base);
  switch (kind) {
    case 'wave': {
      // 몸을 세우고 오른팔을 들어 흔들기
      out[P.bodyPitch] = -0.15;
      out[P.bodyRoll] = 0;
      out[P.shRx] = 2.7;
      out[P.shRspread] = 0.45 + Math.sin(te * 11) * 0.35;
      out[P.shRtwist] = 0;
      out[P.elR] = 0.35 + Math.sin(te * 11 + 0.5) * 0.2;
      out[P.headY] = 0;
      out[P.headX] = 0;
      break;
    }
    case 'jump': {
      // 돌고래 점프: 수평 유선형 + 아치(피치는 Player가 속도 방향으로 더함)
      out[P.bodyPitch] = -HALF_PI;
      out[P.bodyRoll] = 0;
      out[P.shLx] = Math.PI;
      out[P.shRx] = Math.PI;
      out[P.shLspread] = -0.05;
      out[P.shRspread] = -0.05;
      out[P.elL] = 0;
      out[P.elR] = 0;
      out[P.spine] = -0.2;
      out[P.hipL] = -0.15 + Math.sin(te * 9) * 0.1;
      out[P.hipR] = -0.15 + Math.sin(te * 9) * 0.1;
      out[P.knL] = 0.1;
      out[P.knR] = 0.1;
      out[P.ankle] = 1.4;
      out[P.headY] = 0;
      break;
    }
    case 'heart': {
      // 머리 위로 두 팔을 모아 하트
      out[P.bodyPitch] = -0.12;
      out[P.bodyRoll] = 0;
      out[P.shLx] = 2.55;
      out[P.shRx] = 2.55;
      out[P.shLspread] = 0.55;
      out[P.shRspread] = 0.55;
      out[P.shLtwist] = 0.4;
      out[P.shRtwist] = 0.4;
      out[P.elL] = 1.75;
      out[P.elR] = 1.75;
      out[P.headX] = -0.1;
      out[P.headY] = 0;
      break;
    }
    case 'bubbles': {
      // 몸을 살짝 웅크렸다가 거품을 내뿜으며 펴기
      const k = Math.min(1, te / 0.35);
      out[P.spine] = 0.35 * (1 - k) - 0.1 * k;
      out[P.headX] = -0.35 * k;
      out[P.shLspread] = 0.5 + 0.6 * k;
      out[P.shRspread] = 0.5 + 0.6 * k;
      out[P.shLx] = 0.9;
      out[P.shRx] = 0.9;
      out[P.elL] = 1.2 * (1 - k) + 0.3;
      out[P.elR] = 1.2 * (1 - k) + 0.3;
      out[P.headY] = 0;
      break;
    }
    default:
      break;
  }
  return out;
}

/** a += b * w */
export function addWeighted(acc: Pose, p: Pose, w: number): void {
  for (let i = 0; i < POSE_SIZE; i++) acc[i] += p[i] * w;
}

/** out = a + (b - a) * w */
export function lerpPose(a: Pose, b: Pose, w: number, out: Pose): Pose {
  for (let i = 0; i < POSE_SIZE; i++) out[i] = a[i] + (b[i] - a[i]) * w;
  return out;
}

export const STROKE_COUNT = 5;
/** 영법 전환(0.4초, 몸 방향 slerp와 같은 길이) */
export const CROSSFADE = 0.4;

/**
 * 영법 크로스페이드(0.4초)와 사이클 위상을 관리한다. 할당 없음.
 */
export class SwimAnimator {
  readonly weights = new Float32Array(STROKE_COUNT);
  readonly pose = createPose();
  phase = 0;
  /** 누적 사이클 수(손젓기 소리 등 이벤트 동기화) */
  cycles = 0;
  time = 0;
  emote: EmoteKind | null = null;
  emoteTime = 0;
  private readonly tmp = createPose();
  private readonly tmp2 = createPose();
  private current: Stroke = Stroke.Tread;

  constructor(initial: Stroke = Stroke.Tread) {
    this.current = initial;
    this.weights[initial] = 1;
  }

  playEmote(kind: EmoteKind): void {
    this.emote = kind;
    this.emoteTime = 0;
  }

  /** 영법 목표를 바꾸고 dt만큼 진행. 반환: 이번 프레임에 사이클이 넘어갔는지 */
  update(dt: number, stroke: Stroke, speed: number): boolean {
    this.time += dt;
    this.current = stroke;
    const step = dt / CROSSFADE;
    let sum = 0;
    for (let i = 0; i < STROKE_COUNT; i++) {
      const target = i === stroke ? 1 : 0;
      const w = this.weights[i];
      this.weights[i] = target > w ? Math.min(target, w + step) : Math.max(target, w - step);
      sum += this.weights[i];
    }
    if (sum > 0) for (let i = 0; i < STROKE_COUNT; i++) this.weights[i] /= sum;

    const prevCycle = Math.floor(this.phase);
    this.phase += dt / strokePeriod(stroke, speed);
    let wrapped = false;
    if (Math.floor(this.phase) !== prevCycle) {
      this.cycles++;
      wrapped = true;
    }
    if (this.phase > 1000) this.phase -= 1000;

    const out = this.pose;
    out.fill(0);
    const ph = this.phase - Math.floor(this.phase);
    for (let i = 0; i < STROKE_COUNT; i++) {
      const w = this.weights[i];
      if (w < 1e-4) continue;
      strokePose(i as Stroke, ph, this.time, this.tmp);
      addWeighted(out, this.tmp, w);
    }

    if (this.emote) {
      this.emoteTime += dt;
      const ew = emoteWeight(this.emote, this.emoteTime);
      if (this.emoteTime >= EMOTE_DURATION[this.emote]) this.emote = null;
      else if (ew > 0) {
        emotePose(this.emote, this.emoteTime, out, this.tmp2);
        lerpPose(out, this.tmp2, ew, out);
      }
    }
    return wrapped;
  }

  get stroke(): Stroke {
    return this.current;
  }

  /** 현재 이모트 가중치(0..1) */
  get emoteBlend(): number {
    return this.emote ? emoteWeight(this.emote, this.emoteTime) : 0;
  }
}
