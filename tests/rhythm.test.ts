import { describe, expect, it } from 'vitest';
import { BAR, BEAT, SONG, SONG_LEN, songChart, songEvents } from '@/src/space/rhythm/song';
import { RHYTHM_MAX, RHYTHM_NOTES, WINDOW, accuracy, advance, comboMul, createRhythm, finished, hit, maxScore, rank } from '@/src/space/rhythm/judge';
import { sanitizeRhythm, updateChampion, validScore, type Champion } from '@/src/space/rhythm/rhythmStore';
import { SPACE, marsCenter, moonCenter, rhythmCenter, wakppuCenter, type Vec3 } from '@/src/space/spaceMath';
import { CONSTELLATIONS, fragmentPosition } from '@/src/space/constellations';
import { parseMsg } from '@/src/net/protocol';
import { spaceTargets, radarPoint, radarRadius, topDown, type ViewBasis } from '@/src/space/map/spaceTargets';
import { SpaceController } from '@/src/space/SpaceController';

const v = (): Vec3 => ({ x: 0, y: 0, z: 0 });
const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe('리듬 행성 위치', () => {
  it('다른 천체와 떨어져 있고 별자리 조각을 삼키지 않는다', () => {
    const r = rhythmCenter(v());
    expect(Math.hypot(r.x, r.y, r.z)).toBeCloseTo(SPACE.rhythmDist, 3);
    for (const [c, R] of [
      [moonCenter(v()), SPACE.moonR],
      [marsCenter(v()), SPACE.marsR],
      [wakppuCenter(v()), SPACE.wakppuR],
    ] as const)
      expect(dist(r, c)).toBeGreaterThan(SPACE.rhythmR + R + 800);
    for (const c of CONSTELLATIONS) expect(dist(fragmentPosition(c, v()), r)).toBeGreaterThan(SPACE.rhythmR + 40);
  });
});

describe('곡·채보', () => {
  const ev = songEvents();
  const chart = songChart(ev);
  it('128 BPM 32마디 ≈ 60초, 이벤트는 시간순, 마지막 이벤트가 곡 안', () => {
    expect(SONG_LEN).toBeCloseTo(32 * 4 * (60 / 128), 6);
    for (let i = 1; i < ev.length; i++) expect(ev[i].t).toBeGreaterThanOrEqual(ev[i - 1].t);
    expect(ev[ev.length - 1].t).toBeLessThan(SONG_LEN);
  });
  it('결정적(두 번 만들어도 같다)', () => {
    expect(songChart()).toEqual(chart);
  });
  it('노트 수가 적당하고(150~400), 모두 박자 칸(8분) 위, 같은 줄 최소 0.18초, 동시에 최대 두 줄', () => {
    expect(chart.length).toBeGreaterThan(150);
    expect(chart.length).toBeLessThan(400);
    const e8 = BEAT / 2;
    const lastAt = [-9, -9, -9, -9];
    for (const n of chart) {
      expect(Math.abs(n.t / e8 - Math.round(n.t / e8))).toBeLessThan(1e-6);
      expect(n.lane).toBeGreaterThanOrEqual(0);
      expect(n.lane).toBeLessThan(4);
      expect(n.t - lastAt[n.lane]).toBeGreaterThanOrEqual(0.18 - 1e-6);
      lastAt[n.lane] = n.t;
      expect(chart.filter((m) => Math.abs(m.t - n.t) < 1e-6).length).toBeLessThanOrEqual(2);
    }
    // 네 줄 모두 쓰인다
    expect(new Set(chart.map((n) => n.lane)).size).toBe(4);
    // 구간 시작(12마디)은 양손
    expect(chart.filter((n) => Math.abs(n.t - 12 * BAR) < 1e-6).length).toBe(2);
  });
});

describe('판정·점수', () => {
  it('판정 창과 콤보 배율', () => {
    const s = createRhythm([{ t: 1, lane: 0 }, { t: 2, lane: 1 }, { t: 3, lane: 2 }, { t: 4, lane: 3 }]);
    expect(hit(s, 0, 1 + WINDOW.perfect * 0.9)).toBe('perfect');
    expect(hit(s, 1, 2 - WINDOW.great * 0.95)).toBe('great');
    expect(hit(s, 2, 3 + WINDOW.good * 0.95)).toBe('good');
    // 창 밖이거나 줄이 다르면 아무 일 없음
    expect(hit(s, 3, 4 - 0.3)).toBeNull();
    expect(hit(s, 0, 4)).toBeNull();
    advance(s, 4 + WINDOW.good + 0.01);
    expect(s.counts).toEqual({ perfect: 1, great: 1, good: 1, miss: 1 });
    expect(s.combo).toBe(0);
    expect(s.maxCombo).toBe(3);
    expect(finished(s)).toBe(true);
    expect(comboMul(9)).toBe(1);
    expect(comboMul(10)).toBeCloseTo(1.1);
    expect(comboMul(999)).toBeCloseTo(1.5);
  });
  it('한 음표는 한 번만 판정', () => {
    const s = createRhythm([{ t: 1, lane: 0 }]);
    expect(hit(s, 0, 1)).toBe('perfect');
    expect(hit(s, 0, 1.01)).toBeNull();
  });
  it('전부 PERFECT로 치면 RHYTHM_MAX, 랭크 S', () => {
    const s = createRhythm();
    for (const n of s.notes) {
      advance(s, n.t);
      hit(s, n.lane, n.t);
    }
    advance(s, SONG_LEN + 1);
    expect(s.notes.length).toBe(RHYTHM_NOTES);
    expect(s.score).toBe(RHYTHM_MAX);
    expect(maxScore(RHYTHM_NOTES)).toBe(RHYTHM_MAX);
    expect(accuracy(s)).toBe(1);
    expect(rank(accuracy(s), s.counts.miss)).toBe('S');
  });
  it('아무것도 안 치면 0점, 전부 MISS', () => {
    const s = createRhythm();
    advance(s, SONG_LEN + 1);
    expect(s.score).toBe(0);
    expect(s.counts.miss).toBe(RHYTHM_NOTES);
    expect(rank(accuracy(s), s.counts.miss)).toBe('D');
  });
  it('준비 시간이 있다(첫 노트 전 최소 2초)', () => {
    expect(SONG.leadIn).toBeGreaterThanOrEqual(2);
  });
});

describe('1등(전광판)', () => {
  const me = (score: number): Champion => ({ who: 'me', name: '나', ap: 1, color: '#fff', score, pose: 0, at: 1 });
  const other = (score: number, who = 'aaaaaaaa-1111'): Champion => ({ who, name: '고래', ap: 2, color: '#000', score, pose: 2, at: 2 });
  it('더 높은 점수가 1등, 같은 점수면 먼저 세운 사람', () => {
    expect(updateChampion(null, me(10)).who).toBe('me');
    expect(updateChampion(me(10), other(20)).who).toBe(other(0).who);
    expect(updateChampion(other(20), me(20)).who).toBe(other(0).who);
    expect(updateChampion(other(20), me(21)).who).toBe('me');
  });
  it('같은 사람이면 최신 정보로, 점수는 높은 쪽', () => {
    const c = updateChampion(other(50), { ...other(30), name: '새이름', pose: 4 });
    expect(c).toMatchObject({ name: '새이름', pose: 4, score: 50 });
  });
  it('저장값·네트워크 값 검증: RHYTHM_MAX 넘는 점수는 버린다', () => {
    expect(validScore(RHYTHM_MAX)).toBe(true);
    expect(validScore(RHYTHM_MAX + 1)).toBe(false);
    expect(sanitizeRhythm({ best: RHYTHM_MAX + 5, pose: 9, champ: { who: 'x', name: 'y', ap: 1, color: '#fff', score: 3, pose: 1, at: 1 } })).toEqual({
      best: 0,
      pose: 0,
      champ: { who: 'x', name: 'y', ap: 1, color: '#fff', score: 3, pose: 1, at: 1 },
    });
    expect(sanitizeRhythm({ champ: { who: 'x', name: 'y', ap: 1, color: '#fff', score: RHYTHM_MAX * 2, pose: 1, at: 1 } }).champ).toBeNull();
    const base = { t: 'h', id: 'aaaaaaaa-1111', n: '고래고래', c: '#FF7A6B', ap: 1, v: 1 };
    const ok = parseMsg({ ...base, rb: 1234, rp: 3 });
    expect(ok.ok && ok.msg.t === 'h' && [ok.msg.rb, ok.msg.rp]).toEqual([1234, 3]);
    const bad = parseMsg({ ...base, rb: RHYTHM_MAX + 1, rp: 7 });
    expect(bad.ok && bad.msg.t === 'h' && [bad.msg.rb, bad.msg.rp]).toEqual([0, 0]);
  });
});

describe('우주 지도', () => {
  const ctrl = new SpaceController();
  moonCenter(ctrl.moon);
  marsCenter(ctrl.mars);
  wakppuCenter(ctrl.wakppu);
  rhythmCenter(ctrl.rhythm);
  it('목표: 행성 5개 + 별자리 13개, 찾은 별자리 표시', () => {
    const t = spaceTargets(ctrl, new Set([CONSTELLATIONS[0].id]));
    expect(t.filter((x) => x.kind === 'planet').map((x) => x.id)).toEqual(['earth', 'moon', 'mars', 'wakppu', 'rhythm']);
    expect(t.filter((x) => x.kind === 'star').length).toBe(CONSTELLATIONS.length);
    expect(t.find((x) => x.id === `star:${CONSTELLATIONS[0].id}`)?.found).toBe(true);
    expect(t.find((x) => x.id === 'rhythm')?.pos).toEqual(ctrl.rhythm);
  });
  const b: ViewBasis = { fwd: { x: 0, y: 0, z: -1 }, right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 } };
  it('레이더: 보는 방향이 화면 위, 오른쪽이 오른쪽, 위아래 각도', () => {
    const front = radarPoint({ x: 0, y: 0, z: -100 }, b, 60, 6000);
    expect(front.x).toBeCloseTo(0, 6);
    expect(front.y).toBeLessThan(0);
    const right = radarPoint({ x: 100, y: 0, z: 0 }, b, 60, 6000);
    expect(right.x).toBeGreaterThan(0);
    expect(Math.abs(right.y)).toBeLessThan(1e-6);
    expect(radarPoint({ x: 0, y: 100, z: -1 }, b, 60, 6000).elev).toBeGreaterThan(1.4);
  });
  it('레이더: 로그 눈금(가까울수록 칸이 넓고 가장자리 1에서 멈춤), 고개를 돌려도 거리는 같다', () => {
    expect(radarRadius(0, 60, 6000)).toBe(0);
    expect(radarRadius(6000, 60, 6000)).toBeCloseTo(1, 6);
    expect(radarRadius(99999, 60, 6000)).toBe(1);
    expect(radarRadius(600, 60, 6000)).toBeGreaterThan(0.4);
    const turned: ViewBasis = { fwd: { x: 1, y: 0, z: 0 }, right: { x: 0, y: 0, z: 1 }, up: { x: 0, y: 1, z: 0 } };
    const a = radarPoint({ x: 300, y: 0, z: 0 }, turned, 60, 6000);
    const c = radarPoint({ x: 0, y: 0, z: -300 }, b, 60, 6000);
    expect(Math.hypot(a.x, a.y)).toBeCloseTo(Math.hypot(c.x, c.y), 6);
    expect(a.y).toBeLessThan(0);
  });
  it('큰 지도: 위에서 내려다본 XZ', () => {
    expect(topDown({ x: 100, y: 999, z: -50 }, 10, 20, 0.1)).toEqual({ x: 20, y: 15 });
  });
});
