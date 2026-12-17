import { describe, expect, it } from 'vitest';
import { SpaceController, type SpaceControls } from '@/src/space/SpaceController';
import { MARS_GEO, SPACE, marsCenter, moonCenter, type Vec3 } from '@/src/space/spaceMath';
import { CONSTELLATIONS, fragmentPosition } from '@/src/space/constellations';
import { bodySpot, moonSpot, type MoonSpot } from '@/src/space/moonRabbits/rabbitState';
import { RACE, createRace, raceScore, stepRace, type RaceState } from '@/src/space/mars/race/raceLogic';
import { EMPTY_REWARDS, TESLA_BIKINI_SCORE, TESLA_CAP_SCORE, applyRaceScore, sanitizeRewards } from '@/src/store/rewards';
import { DEFAULT_LOOK, RANDOM_SUITS, TESLA_BIKINI, apWithLogo, lookFromSeed, unpackLook, appearanceFromAp, lookKey, lookToAppearance, packLook, sanitizeLook } from '@/src/game/player/appearance';
import { parseMsg } from '@/src/net/protocol';

const idle: SpaceControls = { forward: 0, strafe: 0, up: 0, fast: false, camYaw: 0, camPitch: 0 };
const v = (): Vec3 => ({ x: 0, y: 0, z: 0 });
const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const spot = (): MoonSpot => ({ p: v(), up: v(), right: v(), fwd: v() });

describe('화성 위치', () => {
  it('지구 중심 3600u, 남위 12°·서경 60° 방향, 달과 멀리 떨어짐', () => {
    const m = marsCenter(v());
    expect(Math.hypot(m.x, m.y, m.z)).toBeCloseTo(SPACE.marsDist, 3);
    expect(Math.asin(m.y / SPACE.marsDist) * (180 / Math.PI)).toBeCloseTo(MARS_GEO.lat, 3);
    expect(dist(m, moonCenter(v()))).toBeGreaterThan(SPACE.marsR + SPACE.moonR + 1500);
  });
  it('별자리 조각이 화성 속에 묻히지 않는다', () => {
    const m = marsCenter(v());
    for (const c of CONSTELLATIONS) expect(dist(fragmentPosition(c, v()), m)).toBeGreaterThan(SPACE.marsR + 40);
  });
  it('일론 자리는 화성의 지구 쪽 표면, 달토끼 자리 계산과 같은 식', () => {
    const m = marsCenter(v());
    const s = bodySpot(m, SPACE.marsR, spot());
    expect(dist(s.p, m)).toBeCloseTo(SPACE.marsR, 3);
    // 지구 쪽 = 표면 중 지구에 가장 가까운 점
    expect(Math.hypot(s.p.x, s.p.y, s.p.z)).toBeCloseTo(SPACE.marsDist - SPACE.marsR, 3);
    const moon = moonCenter(v());
    expect(moonSpot(moon, spot()).p).toEqual(bodySpot(moon, SPACE.moonR, spot()).p);
  });
});

describe('화성 걷기', () => {
  /** 화성 지구 쪽 표면 바로 위에서 시작 */
  function onMars(): SpaceController {
    const c = new SpaceController();
    marsCenter(c.mars);
    moonCenter(c.moon);
    const s = bodySpot(c.mars, SPACE.marsR, spot());
    c.reset({ x: s.p.x + s.up.x * 1.3, y: s.p.y + s.up.y * 1.3, z: s.p.z + s.up.z * 1.3 });
    c.update(1 / 60, idle);
    return c;
  }
  it('표면에 닿으면 화성 걷기, 서 있는 높이 유지', () => {
    const c = onMars();
    expect(c.walking).toBe(true);
    expect(c.ground).toBe('mars');
    for (let i = 0; i < 120; i++) c.update(1 / 60, { ...idle, forward: 1 });
    expect(c.gap('mars')).toBeCloseTo(SPACE.walk.stand, 3);
    expect(c.speed).toBeGreaterThan(2);
  });
  it('Space를 계속 누르면 다시 우주 유영', () => {
    const c = onMars();
    const ev: string[] = [];
    c.update(1 / 60, { ...idle, jump: true, up: 1 });
    for (let i = 0; i < 60 * 8 && c.walking; i++) {
      c.update(1 / 60, { ...idle, up: 1 });
      ev.push(...c.events);
    }
    expect(c.walking).toBe(false);
    expect(ev).toContain('liftoff');
  });
  it('화성 쪽으로 돌진하면 가까이서 멈춘다(cruiseMars)', () => {
    const c = new SpaceController();
    marsCenter(c.mars);
    moonCenter(c.moon);
    // 화성 지구 쪽 700u 바깥에서 화성 중심을 향해
    const m = c.mars;
    const len = Math.hypot(m.x, m.y, m.z);
    const r = SPACE.marsR + 700;
    c.reset({ x: m.x - (m.x / len) * r, y: m.y - (m.y / len) * r, z: m.z - (m.z / len) * r });
    // 카메라 시선 = 화성 쪽: fx = −sin yaw·cos p, fy = −sin p, fz = −cos yaw·cos p
    const d = { x: m.x / len, y: m.y / len, z: m.z / len };
    const camPitch = Math.asin(-d.y);
    const camYaw = Math.atan2(-d.x, -d.z);
    const ctl = { ...idle, camYaw, camPitch, forward: 1 };
    const ev: string[] = [];
    c.update(1 / 60, { ...ctl, cruiseToggle: true });
    ev.push(...c.events);
    for (let i = 0; i < 60 * 6; i++) {
      c.update(1 / 60, ctl);
      ev.push(...c.events);
    }
    expect(ev[0]).toBe('cruiseOn');
    expect(ev).toContain('cruiseMars');
    // 표면 밖에 있다(통과하지 않음)
    expect(c.gap('mars')).toBeGreaterThan(0);
  });
});

/** 앞 줄 바위를 피해서 배터리 쪽 차선으로 가는 간단한 자동 운전 */
function bot(s: RaceState): number {
  const ahead = s.objs.filter((o) => !o.done && o.z > 0 && o.z < 30);
  const blocked = (x: number) => ahead.some((o) => o.kind === 'rock' && Math.abs(o.x - x) < 0.35);
  let target = RACE.lanes.find((x) => ahead.some((o) => o.kind === 'battery' && Math.abs(o.x - x) < 0.1) && !blocked(x));
  if (target === undefined) target = [...RACE.lanes].sort((a, b) => Math.abs(a - s.x) - Math.abs(b - s.x)).find((x) => !blocked(x)) ?? s.x;
  const d = target - s.x;
  return Math.abs(d) < 0.03 ? 0 : Math.sign(d);
}

describe('테슬라 레이스', () => {
  it('같은 시드면 같은 판(결정적)', () => {
    const a = createRace(42);
    const b = createRace(42);
    for (let i = 0; i < 600; i++) {
      stepRace(a, 1 / 60, Math.sin(i / 30), TESLA_CAP_SCORE);
      stepRace(b, 1 / 60, Math.sin(i / 30), TESLA_CAP_SCORE);
    }
    expect(raceScore(a)).toBe(raceScore(b));
    expect(a.objs.map((o) => o.x)).toEqual(b.objs.map((o) => o.x));
  });
  it('한 줄에 바위가 세 차선을 다 막지 않는다', () => {
    const s = createRace(7);
    for (let i = 0; i < 60 * 90; i++) stepRace(s, 1 / 60, 0, 1e9);
    const rocks = s.objs.filter((o) => o.kind === 'rock');
    for (const r of rocks) {
      const row = rocks.filter((o) => Math.abs(o.z - r.z) < 4.5);
      const lanes = new Set(row.map((o) => RACE.lanes.findIndex((x) => Math.abs(x - o.x) < 0.1)));
      expect(lanes.size).toBeLessThan(3);
    }
  });
  it('가만히 있으면 바위에 부딪혀 목숨 3개를 잃고 끝난다', () => {
    const s = createRace(3);
    const ev: string[] = [];
    for (let i = 0; i < 60 * 300 && !s.over; i++) {
      stepRace(s, 1 / 60, 0, 1e9);
      ev.push(...s.events);
    }
    expect(s.over).toBe(true);
    expect(s.lives).toBe(0);
    expect(ev.filter((e) => e === 'crash').length).toBe(RACE.lives);
    expect(ev).toContain('over');
    // 끝난 뒤엔 멈춘다
    const d = s.dist;
    stepRace(s, 1 / 60, 0, 1e9);
    expect(s.dist).toBe(d);
  });
  it('갈수록 빨라진다: 가속이 점점 커지고, 빠를수록 같은 거리에 점수가 더 오른다', () => {
    const s = createRace(1);
    s.objs.length = 0;
    const speedAt: number[] = [];
    for (let i = 1; i <= 60 * 90; i++) {
      s.nextRow = Infinity;
      stepRace(s, 1 / 60, 0, 1e9);
      if (i % (60 * 30) === 0) speedAt.push(s.speed);
    }
    // 0~30초보다 30~60초에 더 많이 빨라진다
    expect(speedAt[1] - speedAt[0]).toBeGreaterThan(speedAt[0] - RACE.startSpeed);
    expect(speedAt[2]).toBeGreaterThan(RACE.startSpeed * 3.5);
    expect(speedAt[2]).toBeLessThanOrEqual(RACE.maxSpeed);
    const fast = createRace(1);
    fast.speed = RACE.maxSpeed;
    fast.nextRow = Infinity;
    stepRace(fast, 0.05, 0, 1e9);
    const slow = createRace(1);
    slow.nextRow = Infinity;
    stepRace(slow, 0.05, 0, 1e9);
    expect(raceScore(fast) / fast.dist).toBeGreaterThan((raceScore(slow) / slow.dist) * 3);
  });
  it('목표 이벤트는 목표마다 한 번(1000 → 8000)', () => {
    const s = createRace(1);
    s.objs.length = 0;
    const hits: number[] = [];
    let goal = TESLA_CAP_SCORE;
    for (let i = 0; i < 60 * 200 && hits.length < 2; i++) {
      s.nextRow = Infinity;
      stepRace(s, 1 / 60, 0, goal);
      if (s.events.includes('goal')) {
        hits.push(raceScore(s));
        goal = TESLA_BIKINI_SCORE;
      }
    }
    expect(hits.length).toBe(2);
    expect(hits[0]).toBeGreaterThanOrEqual(TESLA_CAP_SCORE);
    expect(hits[0]).toBeLessThan(TESLA_CAP_SCORE + 50);
    expect(hits[1]).toBeGreaterThanOrEqual(TESLA_BIKINI_SCORE);
  });
  it('바위를 피하고 배터리를 주우면 1분 안에 1000점(목표 이벤트는 한 번)', () => {
    let reached = 0;
    for (const seed of [1, 2, 3, 4, 5]) {
      const s = createRace(seed);
      const goals: number[] = [];
      for (let i = 0; i < 60 * 60 && !s.over; i++) {
        stepRace(s, 1 / 60, bot(s), TESLA_CAP_SCORE);
        if (s.events.includes('goal')) goals.push(s.t);
      }
      if (goals.length) reached++;
      expect(goals.length).toBeLessThanOrEqual(1);
    }
    expect(reached).toBeGreaterThanOrEqual(4);
  });
  it('배터리 하나 = +100, 무적 시간엔 다시 부딪히지 않는다', () => {
    const s = createRace(1);
    s.objs.push({ id: 900, kind: 'battery', x: 0, z: 1, done: false });
    stepRace(s, 1 / 60, 0, 1e9);
    expect(s.events).toContain('battery');
    expect(s.bonus).toBe(RACE.battery);
    s.objs.push({ id: 901, kind: 'rock', x: 0, z: 1, done: false }, { id: 902, kind: 'rock', x: 0, z: 2, done: false });
    stepRace(s, 1 / 30, 0, 1e9);
    stepRace(s, 1 / 30, 0, 1e9);
    expect(s.lives).toBe(RACE.lives - 1);
  });
});

describe('보상(테슬라 수모)', () => {
  it('1000점 이상 처음이면 수모, 최고 점수 갱신', () => {
    const a = applyRaceScore(EMPTY_REWARDS, 999);
    expect(a).toMatchObject({ newBest: true, newCap: false, next: { raceBest: 999, teslaCap: false } });
    const b = applyRaceScore(a.next, 1000);
    expect(b).toMatchObject({ newCap: true, next: { teslaCap: true, raceBest: 1000 } });
    const c = applyRaceScore(b.next, 500);
    expect(c).toMatchObject({ newBest: false, newCap: false, next: { raceBest: 1000, teslaCap: true } });
  });
  it('8000점 이상 처음이면 비키니(수모가 없으면 같이), 두 번은 안 준다', () => {
    const a = applyRaceScore({ raceBest: 3000, teslaCap: true, teslaBikini: false }, TESLA_BIKINI_SCORE - 1);
    expect(a).toMatchObject({ newBikini: false, next: { teslaBikini: false } });
    const b = applyRaceScore(a.next, TESLA_BIKINI_SCORE);
    expect(b).toMatchObject({ newBikini: true, newCap: false, next: { teslaBikini: true, teslaCap: true } });
    expect(applyRaceScore(b.next, 9000)).toMatchObject({ newBikini: false, newBest: true });
    expect(applyRaceScore(EMPTY_REWARDS, 8500)).toMatchObject({ newCap: true, newBikini: true });
  });
  it('저장값 검증(예전 저장값엔 비키니가 없다)', () => {
    expect(sanitizeRewards(null)).toEqual(EMPTY_REWARDS);
    expect(sanitizeRewards({ raceBest: -3, teslaCap: 'yes', teslaBikini: 1 })).toEqual(EMPTY_REWARDS);
    expect(sanitizeRewards({ raceBest: 1234.7, teslaCap: true })).toEqual({ raceBest: 1234, teslaCap: true, teslaBikini: false });
    expect(sanitizeRewards({ raceBest: 9000, teslaCap: true, teslaBikini: true }).teslaBikini).toBe(true);
  });
});
describe('테슬라 비키니(수영복 3번)', () => {
  const look = { ...DEFAULT_LOOK, suit: TESLA_BIKINI };
  it('패킹 2비트에 들어가고 되살아난다', () => {
    expect(unpackLook(packLook(look)).suit).toBe(TESLA_BIKINI);
    expect(appearanceFromAp(packLook(look)).suit).toBe('tesla_bikini');
    expect(sanitizeLook({ ...look })?.suit).toBe(TESLA_BIKINI);
  });
  it('무작위(시드) 외형에는 나오지 않는다', () => {
    for (let s = 0; s < 3000; s++) expect(lookFromSeed((s * 2654435761) >>> 0).suit).toBeLessThan(RANDOM_SUITS);
  });
});

describe('수영모 로고', () => {
  const look = { ...DEFAULT_LOOK, cap: true, capLogo: 1 };
  it('로고는 패킹(ap)을 바꾸지 않고 외형 키만 바꾼다', () => {
    expect(packLook(look)).toBe(packLook({ ...look, capLogo: 0 }));
    expect(lookKey(look)).not.toBe(lookKey({ ...look, capLogo: 0 }));
    expect(lookToAppearance(look).capLogo).toBe('tesla');
    expect(lookToAppearance({ ...look, capLogo: 0 }).capLogo).toBeNull();
  });
  it('원격 키(ap + cl)로 되살린다', () => {
    const key = apWithLogo(packLook(look), 1);
    expect(key).toBe(lookKey(look));
    expect(appearanceFromAp(key).capLogo).toBe('tesla');
    expect(appearanceFromAp(key).swimCap).toBe(true);
    expect(appearanceFromAp(packLook(look)).capLogo).toBeNull();
    // 모르는 로고 번호는 없음
    expect(apWithLogo(packLook(look), 9)).toBe(packLook(look));
  });
  it('저장값 검증: 잘못된 로고 번호는 0', () => {
    expect(sanitizeLook({ ...look })?.capLogo).toBe(1);
    expect(sanitizeLook({ ...look, capLogo: 5 })?.capLogo).toBe(0);
    expect(sanitizeLook({ ...look, capLogo: undefined })?.capLogo).toBe(0);
  });
  it('Hello의 cl: 검증, 없으면 0(옛 클라이언트)', () => {
    const base = { t: 'h', id: 'aaaaaaaa-1111', n: '유영이', c: '#FF7A6B', ap: packLook(look), v: 1 };
    const ok = parseMsg({ ...base, cl: 1 });
    expect(ok.ok && ok.msg.t === 'h' && ok.msg.cl).toBe(1);
    const old = parseMsg(base);
    expect(old.ok && old.msg.t === 'h' && old.msg.cl).toBe(0);
    const bad = parseMsg({ ...base, cl: 7 });
    expect(bad.ok && bad.msg.t === 'h' && bad.msg.cl).toBe(0);
  });
});
