/**
 * ASMR 해안 파도(순수 로직, 05 문서 9.5). Web Audio 노드 없이 테스트 가능한 부분만.
 * - 파도 스케줄: 해안 위상(shoreline.ts) 동기 + 8~14초 불규칙 간격 + 가끔 큰 세트
 * - 해안 쪽 패닝, 해안 거리 믹스, 그레인·자갈 스케줄, 생성 IR
 */

export const ASMR = {
  /** 파도 간격(초) */
  minGap: 8,
  maxGap: 14,
  /** 큰 세트: 확률, 세트 안 파도 수, 세기 배율 */
  setChance: 0.15,
  setSize: [2, 3] as const,
  setPower: 1.35,
  /** 밀려옴(wash-in) 선행 시간 = 어택(초). 쇄파 순간보다 이만큼 먼저 시작 */
  lead: 2.5,
  /** 그레인(쏴아 거품) 길이 ms */
  grainMs: [2, 8] as const,
  /** 자갈 클릭 밴드패스 Hz */
  pebbleHz: [3000, 6000] as const,
  /** 리버브 길이(초) */
  reverbSec: 2.5,
  /** ASMR 모드: 해안 +3dB, 바람 −6dB */
  shoreDb: 3,
  windDb: -6,
  /** 럼블 대역 */
  rumbleHz: [60, 200] as const,
} as const;

export const dbToGain = (db: number): number => Math.pow(10, db / 20);

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export interface AsmrMix {
  /** 해안 파도 레이어 전체 */
  shore: number;
  /** 바람 배율(기존 바람 게인에 곱함) */
  windMul: number;
  /** 수중 졸졸(trickle) */
  trickle: number;
  /** 젖은 리버브 비율 */
  wet: number;
}

/**
 * 해안 거리 믹스. coastUnits: +바다/−육지(u). 해변 위(−20u)까지는 들리고 400u에서 사라진다.
 * 수중이면 해안 레이어는 줄고 trickle이 커진다.
 */
export function asmrMix(coastUnits: number, underwaterT: number, asmrOn: boolean, out?: AsmrMix): AsmrMix {
  const o = out ?? { shore: 0, windMul: 1, trickle: 0, wet: 0 };
  const uw = clamp(underwaterT, 0, 1);
  const near = smooth(400, 15, coastUnits) * (coastUnits < -60 ? smooth(-160, -60, coastUnits) : 1);
  const boost = asmrOn ? dbToGain(ASMR.shoreDb) : 1;
  o.shore = near * (1 - uw) * boost;
  o.windMul = asmrOn ? dbToGain(ASMR.windDb) : 1;
  o.trickle = near * uw * 0.6;
  // 가까울수록 직접음, 멀수록 잔향
  o.wet = 0.18 + 0.22 * (1 - smooth(200, 10, coastUnits));
  return o;
}

/**
 * 해안 방향 스테레오 팬(−1 왼쪽 … +1 오른쪽).
 * yaw: 카메라 yaw(앞 = (−sin, −cos)), (gx, gz): 해안 SDF 기울기(바다 쪽 +, 단위벡터).
 * 해안 방향 = −g, 오른쪽 벡터 = (cos yaw, −sin yaw).
 */
export function coastPan(yaw: number, gx: number, gz: number): number {
  const len = Math.hypot(gx, gz);
  if (len < 1e-6) return 0;
  const cx = -gx / len;
  const cz = -gz / len;
  return clamp(0.8 * (Math.cos(yaw) * cx - Math.sin(yaw) * cz), -0.8, 0.8);
}

export interface WaveEvent {
  /** 쇄파 순간까지 남은 시간(초). 이 시간 동안 wash-in이 부푼다 */
  lead: number;
  power: number;
  big: boolean;
}

/**
 * 파도 스케줄러. 해안 위상 쇄파(offer)는 직전 파도에서 minGap 이상 지났을 때만 채택하고,
 * maxGap 동안 채택이 없으면(위상이 안 맞거나 해안 위상 구동이 없을 때) 스스로 하나 만든다.
 * 큰 세트가 시작되면 이어지는 2~3개 파도가 더 크다.
 */
export class WaveScheduler {
  private last = -Infinity;
  private nextAuto: number;
  private setLeft = 0;
  constructor(private rng: () => number = Math.random) {
    this.nextAuto = ASMR.minGap * 0.4;
  }

  private gap(): number {
    return ASMR.minGap + this.rng() * (ASMR.maxGap - ASMR.minGap);
  }

  private emit(t: number, power: number, lead: number): WaveEvent {
    this.last = t;
    this.nextAuto = t + this.gap();
    if (this.setLeft === 0 && this.rng() < ASMR.setChance) {
      this.setLeft = ASMR.setSize[0] + Math.floor(this.rng() * (ASMR.setSize[1] - ASMR.setSize[0] + 1));
    }
    const big = this.setLeft > 0;
    if (big) this.setLeft--;
    return { lead, power: Math.min(1.6, power * (big ? ASMR.setPower : 1)), big };
  }

  /** 해안 위상에서 lead초 뒤 쇄파 예정. 채택되면 이벤트 */
  offer(t: number, power: number, lead: number = ASMR.lead): WaveEvent | null {
    if (t - this.last < ASMR.minGap) return null;
    return this.emit(t, power, lead);
  }

  /** 매 갱신마다 호출: 간격이 차면 자동 파도 */
  tick(t: number, basePower: number): WaveEvent | null {
    if (t < this.nextAuto) return null;
    if (t - this.last < ASMR.minGap) {
      this.nextAuto = this.last + ASMR.minGap;
      return null;
    }
    return this.emit(t, basePower * (0.75 + this.rng() * 0.35), ASMR.lead);
  }
}

export interface Grain {
  /** 쇄파 순간 기준 시작(초) */
  at: number;
  /** 길이(초) */
  dur: number;
  pan: number;
  gain: number;
  /** 하이패스/밴드 중심 Hz */
  freq: number;
}

/**
 * 거품 쉬익(granular fizz): 2~8ms 그레인, 랜덤 팬. 쇄파 직후 촘촘하다가 ~3.5초에 걸쳐 성기게.
 */
export function fizzGrains(power: number, rng: () => number, seconds = 3.5): Grain[] {
  const out: Grain[] = [];
  let t = 0.05;
  while (t < seconds) {
    const k = t / seconds;
    const density = (1 - k) * (1 - k);
    out.push({
      at: t,
      dur: (ASMR.grainMs[0] + rng() * (ASMR.grainMs[1] - ASMR.grainMs[0])) / 1000,
      pan: rng() * 2 - 1,
      gain: power * (0.25 + 0.75 * rng()) * (0.3 + 0.7 * density),
      freq: 2500 + rng() * 5500,
    });
    // 평균 간격 6ms(처음) → 60ms(끝)
    t += (0.006 + 0.054 * k) * (0.5 + rng());
  }
  return out;
}

/** 자갈 클릭: 물이 빠질 때(쇄파 뒤 lead + 1.5 ~ +5.5초) 3~6kHz 짧은 클릭 */
export function pebbleClicks(power: number, rng: () => number): Grain[] {
  const n = Math.round(10 + 22 * clamp(power, 0, 1.6) * rng());
  const out: Grain[] = [];
  for (let i = 0; i < n; i++) {
    // 빠지는 물을 따라 뒤로 갈수록 성기게
    const at = 1.5 + 4 * Math.pow(rng(), 1.6);
    out.push({
      at,
      dur: 0.004 + rng() * 0.01,
      pan: rng() * 1.6 - 0.8,
      gain: power * (0.15 + 0.35 * rng()),
      freq: ASMR.pebbleHz[0] + rng() * (ASMR.pebbleHz[1] - ASMR.pebbleHz[0]),
    });
  }
  return out.sort((a, b) => a.at - b.at);
}

/**
 * 생성 임펄스 응답(스테레오, 좌우 무상관): 지수 감쇠 노이즈, −60dB @ seconds.
 * 고역이 빨리 줄도록 1차 로우패스를 시간에 따라 닫는다.
 */
export function impulseResponse(sampleRate: number, seconds: number, rng: () => number): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const n = Math.max(1, Math.floor(sampleRate * seconds));
  const ch: [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] = [new Float32Array(n), new Float32Array(n)];
  const decay = Math.log(1000) / seconds; // e^(−decay·t) = −60dB at seconds
  for (const c of ch) {
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sampleRate;
      const a = 0.9 - 0.85 * Math.min(1, t / seconds); // 계수가 작을수록 어둡다
      lp += a * (rng() * 2 - 1 - lp);
      // 첫 8ms 프리딜레이 페이드 인
      const fade = Math.min(1, t / 0.008);
      c[i] = lp * Math.exp(-decay * t) * fade;
    }
  }
  return ch;
}
