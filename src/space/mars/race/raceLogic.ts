/**
 * 테슬라 레이스(순수 로직, 렌더 의존 없음, 단위 테스트 대상).
 * 화성 사막 3차선 도로를 달리며 바위를 피하고 배터리를 줍는다.
 * 갈수록 빨라진다: 가속도 자체가 시간에 따라 커지고(최고 150m/s = 540km/h), 빠를수록 바위 두 개 줄이 많아지고 줄 간격이 짧아진다.
 *  - 점수: 1m마다 RACE.pointsPerM × (지금 속도 / 시작 속도) + 배터리 하나당 RACE.battery. 빠를수록 점수가 빨리 오른다
 *  - 바위에 부딪히면 목숨 −1, 속도가 줄고 잠깐 무적. 목숨이 0이면 끝
 *  - 좌표: x = 도로 가로(−1 왼쪽 끝 ~ 1 오른쪽 끝), z = 차 앞쪽 거리(m)
 */

export const RACE = {
  /** 차선 중심(x) */
  lanes: [-0.62, 0, 0.62] as readonly number[],
  /** 차가 갈 수 있는 x 범위 */
  maxX: 0.86,
  /** 핸들(입력 1일 때 x 속도, /s) */
  steer: 2.4,
  /** 속도(m/s): 시작 → 최고. 초당 가속 = accel + accelGrow × 경과(초) */
  startSpeed: 32,
  maxSpeed: 150,
  accel: 1.3,
  accelGrow: 0.012,
  /** 부딪히면 속도 배율, 무적 시간(초) */
  crashSlow: 0.6,
  invulnSec: 1.6,
  lives: 3,
  pointsPerM: 0.25,
  battery: 50,
  /** 물체가 생기는 거리(m, 앞쪽) */
  spawnZ: 160,
  /** 줄 간격: 최소 거리(m)와 최소 시간(초, 느릴 때 → 가장 빠를 때). 가장 빠를 때도 두 차선을 옮길 시간(약 0.52초)은 남긴다 */
  rowGapM: 26,
  rowGapSec: 0.72,
  rowGapSecHard: 0.54,
  /** 충돌 판정: 앞뒤 거리(m), 가로 거리(x) */
  hitZ: 2.2,
  hitX: 0.27,
  /** 배터리 줍는 가로 거리(x, 조금 넉넉하게) */
  pickX: 0.32,
} as const;

export type RaceObjKind = 'rock' | 'battery';

export interface RaceObj {
  id: number;
  kind: RaceObjKind;
  x: number;
  z: number;
  /** 이미 부딪혔거나 주웠음(그리지 않는다) */
  done: boolean;
}

export type RaceEvent = 'crash' | 'battery' | 'over' | 'goal';

export interface RaceState {
  /** 경과(초) */
  t: number;
  /** 차 가로 위치 */
  x: number;
  speed: number;
  /** 달린 거리(m) */
  dist: number;
  /** 배터리로 얻은 점수 */
  bonus: number;
  /** 달려서 얻은 점수(속도 배율 포함) */
  points: number;
  lives: number;
  /** 남은 무적 시간(초) */
  invuln: number;
  objs: RaceObj[];
  /** 다음 줄이 생기는 거리(dist 기준) */
  nextRow: number;
  over: boolean;
  /** 'goal' 이벤트를 마지막으로 낸 목표 점수(0 = 아직 없음). 목표를 더 높이면 그 목표에서 다시 한 번 낸다 */
  goalAt: number;
  /** 이번 step에서 생긴 일 */
  events: RaceEvent[];
  seed: number;
  nextId: number;
}

/** 결정적 난수(mulberry32 한 단계). state.seed를 바꾼다 */
function rand(s: RaceState): number {
  s.seed = (s.seed + 0x6d2b79f5) >>> 0;
  let t = s.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function createRace(seed = 1): RaceState {
  return {
    t: 0,
    x: 0,
    speed: RACE.startSpeed,
    dist: 0,
    bonus: 0,
    points: 0,
    lives: RACE.lives,
    invuln: 0,
    objs: [],
    // 처음 몇 초는 비어 있는 도로(적응 시간)
    nextRow: 60,
    over: false,
    goalAt: 0,
    events: [],
    seed: seed >>> 0,
    nextId: 1,
  };
}

/** 현재 점수 */
export const raceScore = (s: RaceState): number => Math.floor(s.points + s.bonus);

/** 어려움 0(시작)..1(최고 속도) */
export const raceHard = (speed: number): number => Math.max(0, Math.min(1, (speed - RACE.startSpeed) / (RACE.maxSpeed - RACE.startSpeed)));

/**
 * 한 줄 만들기: 바위 1~2개(세 차선을 다 막지 않는다), 남은 차선에 가끔 배터리.
 * 처음엔 바위 1개, 빨라질수록 2개가 자주 나온다.
 */
function spawnRow(s: RaceState, z: number): void {
  const lanes = [0, 1, 2];
  // 섞기
  for (let i = lanes.length - 1; i > 0; i--) {
    const j = Math.floor(rand(s) * (i + 1));
    [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
  }
  const hard = raceHard(s.speed);
  const rocks = rand(s) < 0.25 + hard * 0.6 ? 2 : 1;
  for (let i = 0; i < rocks; i++) {
    // 차선 중심에서 살짝 흩뜨린다
    const x = RACE.lanes[lanes[i]] + (rand(s) - 0.5) * 0.12;
    s.objs.push({ id: s.nextId++, kind: 'rock', x, z: z + (rand(s) - 0.5) * 4, done: false });
  }
  if (rand(s) < 0.55) {
    s.objs.push({ id: s.nextId++, kind: 'battery', x: RACE.lanes[lanes[rocks]], z: z + 6, done: false });
  }
}

/**
 * 1프레임. steer: −1(왼쪽) ~ 1(오른쪽), goal: 이 점수를 처음 넘으면 'goal' 이벤트(목표마다 한 번, 예: 1000 → 8000)
 */
export function stepRace(s: RaceState, dt: number, steer: number, goal: number): RaceState {
  s.events.length = 0;
  if (s.over) return s;
  const d = Math.min(0.05, Math.max(0, dt));
  s.t += d;
  // 가속(최고 속도까지)
  s.speed = Math.min(RACE.maxSpeed, s.speed + (RACE.accel + RACE.accelGrow * s.t) * d);
  // 핸들
  const st = Math.max(-1, Math.min(1, steer));
  s.x = Math.max(-RACE.maxX, Math.min(RACE.maxX, s.x + st * RACE.steer * d));
  // 전진: 물체가 다가온다
  const move = s.speed * d;
  s.dist += move;
  s.points += move * RACE.pointsPerM * (s.speed / RACE.startSpeed);
  if (s.invuln > 0) s.invuln = Math.max(0, s.invuln - d);
  for (const o of s.objs) {
    const prevZ = o.z;
    o.z -= move;
    if (o.done) continue;
    // 이번 프레임에 차 앞뒤 판정 구간을 지났는지(빠를 때 건너뛰지 않게 구간으로 본다)
    const inZ = o.z < RACE.hitZ && prevZ > -RACE.hitZ;
    if (!inZ) continue;
    if (o.kind === 'rock' && Math.abs(o.x - s.x) < RACE.hitX && s.invuln <= 0) {
      o.done = true;
      s.lives--;
      s.speed = Math.max(RACE.startSpeed * 0.7, s.speed * RACE.crashSlow);
      s.invuln = RACE.invulnSec;
      s.events.push('crash');
      if (s.lives <= 0) {
        s.over = true;
        s.events.push('over');
      }
    } else if (o.kind === 'battery' && Math.abs(o.x - s.x) < RACE.pickX) {
      o.done = true;
      s.bonus += RACE.battery;
      s.events.push('battery');
    }
  }
  // 지나간 물체 정리
  if (s.objs.length && s.objs[0].z < -10) s.objs = s.objs.filter((o) => o.z >= -10);
  // 새 줄
  while (s.dist + RACE.spawnZ >= s.nextRow) {
    spawnRow(s, s.nextRow - s.dist);
    const hard = raceHard(s.speed);
    const gapSec = RACE.rowGapSec + (RACE.rowGapSecHard - RACE.rowGapSec) * hard;
    s.nextRow += Math.max(RACE.rowGapM, s.speed * gapSec) + rand(s) * (4 + 10 * (1 - hard));
  }
  if (s.goalAt < goal && raceScore(s) >= goal) {
    s.goalAt = goal;
    s.events.push('goal');
  }
  return s;
}
