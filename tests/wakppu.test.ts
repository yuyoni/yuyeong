import { describe, expect, it } from 'vitest';
import { SpaceController, type SpaceControls } from '@/src/space/SpaceController';
import { SPACE, marsCenter, moonCenter, wakppuCenter, type Vec3 } from '@/src/space/spaceMath';
import { CONSTELLATIONS, fragmentPosition } from '@/src/space/constellations';
import { CRACK_MAX, CrackField, IMPACT, crackleSound, stepKind } from '@/src/space/wakppu/crackField';
import { WAKPPU_TYPES, ZONE_COUNT, buildBalls, buildZones, zoneAt } from '@/src/space/wakppu/wakppuTypes';
import { pickVoice } from '@/src/space/voice';
import { mulberry32 } from '@/src/game/player/appearance';

const v = (): Vec3 => ({ x: 0, y: 0, z: 0 });
const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(a.x, a.y, a.z);
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};
const idle: SpaceControls = { forward: 0, strafe: 0, up: 0, fast: false, camYaw: 0, camPitch: 0 };
const rng = mulberry32(7);

describe('왁뿌 행성 위치', () => {
  it('달·화성·지구와 충분히 떨어져 있고 별자리 조각을 삼키지 않는다', () => {
    const w = wakppuCenter(v());
    expect(Math.hypot(w.x, w.y, w.z)).toBeCloseTo(SPACE.wakppuDist, 3);
    expect(dist(w, moonCenter(v()))).toBeGreaterThan(SPACE.wakppuR + SPACE.moonR + 800);
    expect(dist(w, marsCenter(v()))).toBeGreaterThan(SPACE.wakppuR + SPACE.marsR + 800);
    for (const c of CONSTELLATIONS) expect(dist(fragmentPosition(c, v()), w)).toBeGreaterThan(SPACE.wakppuR + 40);
  });
  it('내려앉으면 왁뿌 행성 걷기', () => {
    const c = new SpaceController();
    moonCenter(c.moon);
    marsCenter(c.mars);
    wakppuCenter(c.wakppu);
    const w = c.wakppu;
    const face = unit({ x: -w.x, y: -w.y, z: -w.z });
    const r = SPACE.wakppuR + 1.3;
    c.reset({ x: w.x + face.x * r, y: w.y + face.y * r, z: w.z + face.z * r });
    c.update(1 / 60, idle);
    expect(c.walking).toBe(true);
    expect(c.ground).toBe('wakppu');
    const ev: string[] = [];
    for (let i = 0; i < 120; i++) {
      c.update(1 / 60, { ...idle, forward: 1 });
      ev.push(...c.events);
    }
    expect(c.gap('wakppu')).toBeCloseTo(SPACE.walk.stand, 3);
    // 걸음 이벤트가 나와야 발밑이 갈라진다
    expect(ev.filter((e) => e === 'step').length).toBeGreaterThan(2);
  });
});

describe('왁뿌 종류·구역', () => {
  const face = unit({ x: 1, y: 0.3, z: -0.2 });
  const zones = buildZones(face, SPACE.wakppuR);
  it('종류가 16가지 이상이고 이름·색이 다 다르다', () => {
    expect(WAKPPU_TYPES.length).toBeGreaterThanOrEqual(16);
    expect(new Set(WAKPPU_TYPES.map((t) => t.id)).size).toBe(WAKPPU_TYPES.length);
    expect(new Set(WAKPPU_TYPES.map((t) => t.name)).size).toBe(WAKPPU_TYPES.length);
    expect(new Set(WAKPPU_TYPES.map((t) => t.pattern)).size).toBe(8);
  });
  it('구역이 셰이더 배열 크기 안, 모든 종류가 행성에 있다', () => {
    expect(zones.length).toBeLessThanOrEqual(ZONE_COUNT);
    expect(zones.length).toBeGreaterThanOrEqual(24);
    expect(new Set(zones.map((z) => z.type)).size).toBe(WAKPPU_TYPES.length);
    for (const z of zones) expect(Math.hypot(z.dir.x, z.dir.y, z.dir.z)).toBeCloseTo(1, 6);
  });
  it('착륙 지점 둘레 네 방향은 서로 다른 종류', () => {
    const { right, fwd } = { right: unit({ x: face.z, y: 0, z: -face.x }), fwd: v() };
    void fwd;
    const a = 25 / SPACE.wakppuR;
    const near = [0, 1, 2, 3].map((i) => {
      const th = (i / 4) * Math.PI * 2;
      const up = unit({ x: face.y * right.z - face.z * right.y, y: face.z * right.x - face.x * right.z, z: face.x * right.y - face.y * right.x });
      const d = { x: right.x * Math.cos(th) + up.x * Math.sin(th), y: right.y * Math.cos(th) + up.y * Math.sin(th), z: right.z * Math.cos(th) + up.z * Math.sin(th) };
      return zones[zoneAt(zones, unit({ x: face.x + d.x * a, y: face.y + d.y * a, z: face.z + d.z * a }))].type;
    });
    expect(new Set(near).size).toBe(4);
  });
  it('커다란 왁뿌볼: 모든 종류, 겹치지 않고, 착륙 지점은 비어 있다', () => {
    const balls = buildBalls();
    expect(new Set(balls.map((b) => b.type)).size).toBe(WAKPPU_TYPES.length);
    for (const b of balls) expect(Math.hypot(b.x, b.z)).toBeGreaterThan(6);
    for (let i = 0; i < balls.length; i++)
      for (let j = i + 1; j < balls.length; j++) expect(Math.hypot(balls[i].x - balls[j].x, balls[i].z - balls[j].z)).toBeGreaterThan(balls[i].r + balls[j].r);
  });
});

describe('균열', () => {
  it('최근 CRACK_MAX개만 남는다(오래된 것부터 덮어씀), 방향은 단위 벡터', () => {
    const f = new CrackField();
    for (let i = 0; i < CRACK_MAX + 5; i++) f.add({ x: 3, y: 4, z: 0 }, 1 + i, i, 0.5);
    expect(f.count).toBe(CRACK_MAX);
    // 0번 칸은 CRACK_MAX번째(=시각 CRACK_MAX) 충격으로 바뀌었다
    expect(f.a[3]).toBe(CRACK_MAX);
    expect(Math.hypot(f.a[0], f.a[1], f.a[2])).toBeCloseTo(1, 6);
    expect(f.b[0]).toBe(CRACK_MAX + 1);
  });
  it('빨리 걸을수록 큰 금, 점프 착지가 가장 크다', () => {
    expect(stepKind(3)).toBe('step');
    expect(stepKind(7)).toBe('run');
    expect(stepKind(15)).toBe('sprint');
    expect(IMPACT.step.r).toBeLessThan(IMPACT.run.r);
    expect(IMPACT.run.r).toBeLessThan(IMPACT.sprint.r);
    expect(IMPACT.sprint.r).toBeLessThan(IMPACT.jump.r);
    expect(IMPACT.remote.loud).toBe(0);
  });
  it('빠지직 소리: 셀수록 딸깍이 많고 길다, 시간순, 앞쪽에 몰린다', () => {
    const soft = crackleSound(0.2, rng);
    const hard = crackleSound(1, rng);
    expect(hard.clicks.length).toBeGreaterThan(soft.clicks.length);
    const end = (s: typeof soft) => s.clicks[s.clicks.length - 1].t;
    expect(end(hard)).toBeGreaterThan(end(soft));
    for (const s of [soft, hard]) {
      for (let i = 1; i < s.clicks.length; i++) expect(s.clicks[i].t).toBeGreaterThanOrEqual(s.clicks[i - 1].t);
      const half = s.clicks.filter((c) => c.t < end(s) / 2).length;
      expect(half).toBeGreaterThan(s.clicks.length / 2);
      for (const c of s.clicks) expect(c.f).toBeGreaterThan(1000);
    }
    expect(hard.snap).toBeGreaterThan(soft.snap);
  });
});

describe('TTS 목소리 고르기', () => {
  const mac = ['유나', 'Eddy (한국어(대한민국))', 'Flo (한국어(대한민국))', 'Grandma (한국어(대한민국))', 'Grandpa (한국어(대한민국))', 'Reed (한국어(대한민국))', 'Rocko (한국어(대한민국))', 'Sandy (한국어(대한민국))', 'Shelley (한국어(대한민국))'].map((name) => ({ name, lang: 'ko-KR' }));
  it('macOS 크롬: 남자 = Reed, 여자 = 유나(목록 첫 번째가 유나여도)', () => {
    expect(pickVoice([{ name: 'Samantha', lang: 'en-US' }, ...mac], 'male')).toMatchObject({ voice: { name: 'Reed (한국어(대한민국))' }, exact: true });
    expect(pickVoice(mac, 'female')).toMatchObject({ voice: { name: '유나' }, exact: true });
  });
  it('엣지: 자연스러운 남자 목소리 InJoon', () => {
    const edge = ['Microsoft SunHi Online (Natural) - Korean (Korea)', 'Microsoft InJoon Online (Natural) - Korean (Korea)', 'Microsoft Hyunsu Online (Natural) - Korean (Korea)'].map((name) => ({ name, lang: 'ko-KR' }));
    expect(pickVoice(edge, 'male').voice?.name).toContain('InJoon');
    expect(pickVoice(edge, 'female').voice?.name).toContain('SunHi');
  });
  it('안드로이드 구글 TTS: 이름 대신 voiceURI로 성별 구분', () => {
    const android = ['ko-kr-x-kob-local', 'ko-kr-x-koc-local', 'ko-kr-x-kod-network'].map((n) => ({ name: n, lang: 'ko_KR', voiceURI: n }));
    expect(pickVoice(android, 'male').voice?.name).toBe('ko-kr-x-kod-network');
  });
  it('남자 목소리가 없으면(윈도우 크롬) exact = false로 알려 음높이를 낮춘다', () => {
    const win = [{ name: 'Google 한국의', lang: 'ko-KR' }, { name: 'Microsoft Heami - Korean (Korean)', lang: 'ko-KR' }];
    const r = pickVoice(win, 'male');
    expect(r.exact).toBe(false);
    expect(r.voice).not.toBeNull();
    expect(pickVoice([{ name: 'Alex', lang: 'en-US' }], 'male')).toEqual({ voice: null, exact: false });
  });
});
