import { describe, expect, it } from 'vitest';
import { DIFFS, SONG, barOf, beatOf, songChart, songEvents, songLength, type DiffIndex } from '@/src/space/rhythm/song';
import { RHYTHM_MAX, RHYTHM_NOTES, WINDOW, accuracy, advance, comboMul, createRhythm, finished, hit, maxScore, rank } from '@/src/space/rhythm/judge';
import { applyRecord, applySeen, emptySave, iAmChampion, iAmTotalChampion, mergeSave, sanitizeRhythm, updateChampion, validScore, type Champion } from '@/src/space/rhythm/rhythmStore';
import { SPACE, marsCenter, moonCenter, rhythmCenter, wakppuCenter, type Vec3 } from '@/src/space/spaceMath';
import { CONSTELLATIONS, fragmentPosition } from '@/src/space/constellations';
import { parseMsg } from '@/src/net/protocol';
import { headingOnMap, mapExtent, spaceTargets, topDown } from '@/src/space/map/spaceTargets';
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

describe('곡·채보(세 버전)', () => {
  it('곡 길이: 32마디, 빠른 버전일수록 짧다. 이벤트는 시간순', () => {
    for (const d of DIFFS) {
      const ev = songEvents(d.bpm);
      for (let i = 1; i < ev.length; i++) expect(ev[i].t).toBeGreaterThanOrEqual(ev[i - 1].t);
      expect(ev[ev.length - 1].t).toBeLessThan(songLength(d.bpm));
    }
    expect(songLength(DIFFS[0].bpm)).toBeCloseTo(32 * 4 * (60 / 128), 6);
    expect(songLength(DIFFS[2].bpm)).toBeLessThan(songLength(DIFFS[1].bpm));
  });
  it('결정적, 어려울수록 노트가 많다(보통 < 어려움 < 매우 어려움)', () => {
    for (const i of [0, 1, 2] as DiffIndex[]) expect(songChart(i)).toEqual(songChart(i));
    expect(RHYTHM_NOTES[0]).toBeGreaterThan(150);
    expect(RHYTHM_NOTES[1]).toBeGreaterThan(RHYTHM_NOTES[0] * 1.4);
    expect(RHYTHM_NOTES[2]).toBeGreaterThan(RHYTHM_NOTES[1] * 1.3);
    expect(RHYTHM_MAX[0]).toBeLessThan(RHYTHM_MAX[1]);
    expect(RHYTHM_MAX[1]).toBeLessThan(RHYTHM_MAX[2]);
  });
  for (const i of [0, 1, 2] as DiffIndex[]) {
    it(`${DIFFS[i].name}: 박자 칸 위(16분), 같은 줄 최소 간격, 동시 최대 두 줄, 네 줄 다 쓰기, 구간 시작 양손`, () => {
      const d = DIFFS[i];
      const chart = songChart(i);
      const e16 = beatOf(d.bpm) / 4;
      const lastAt = [-9, -9, -9, -9];
      for (let k = 0; k < chart.length; k++) {
        const n = chart[k];
        expect(Math.abs(n.t / e16 - Math.round(n.t / e16))).toBeLessThan(1e-6);
        expect(n.t - lastAt[n.lane]).toBeGreaterThanOrEqual(d.minGap - 1e-6);
        lastAt[n.lane] = n.t;
        if (k > 0) expect(n.t).toBeGreaterThanOrEqual(chart[k - 1].t);
        expect(chart.filter((m) => Math.abs(m.t - n.t) < 1e-6).length).toBeLessThanOrEqual(2);
      }
      expect(new Set(chart.map((n) => n.lane)).size).toBe(4);
      expect(chart.filter((n) => Math.abs(n.t - 12 * barOf(d.bpm)) < 1e-6).length).toBe(2);
    });
  }
  it('매우 어려움에만 16분 계단이 있다', () => {
    const off16 = (i: DiffIndex) =>
      songChart(i).filter((n) => {
        const k = n.t / (beatOf(DIFFS[i].bpm) / 2);
        return Math.abs(k - Math.round(k)) > 1e-3;
      }).length;
    expect(off16(0)).toBe(0);
    expect(off16(1)).toBe(0);
    expect(off16(2)).toBeGreaterThan(20);
  });
});

describe('판정·점수', () => {
  it('판정 창과 콤보 배율', () => {
    const s = createRhythm([{ t: 1, lane: 0 }, { t: 2, lane: 1 }, { t: 3, lane: 2 }, { t: 4, lane: 3 }]);
    expect(hit(s, 0, 1 + WINDOW.perfect * 0.9)).toBe('perfect');
    expect(hit(s, 1, 2 - WINDOW.great * 0.95)).toBe('great');
    expect(hit(s, 2, 3 + WINDOW.good * 0.95)).toBe('good');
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
  for (const i of [0, 1, 2] as DiffIndex[]) {
    it(`${DIFFS[i].name}: 전부 PERFECT = 만점(RHYTHM_MAX), 랭크 S`, () => {
      const s = createRhythm(songChart(i));
      for (const n of s.notes) {
        advance(s, n.t);
        hit(s, n.lane, n.t);
      }
      advance(s, songLength(DIFFS[i].bpm) + 1);
      expect(s.score).toBe(RHYTHM_MAX[i]);
      expect(maxScore(RHYTHM_NOTES[i])).toBe(RHYTHM_MAX[i]);
      expect(rank(accuracy(s), s.counts.miss)).toBe('S');
    });
  }
  it('아무것도 안 치면 0점, 전부 MISS', () => {
    const s = createRhythm(songChart(0));
    advance(s, songLength(DIFFS[0].bpm) + 1);
    expect(s.score).toBe(0);
    expect(s.counts.miss).toBe(RHYTHM_NOTES[0]);
    expect(rank(accuracy(s), s.counts.miss)).toBe('D');
  });
  it('준비 시간이 있다(첫 노트 전 최소 2초)', () => {
    expect(SONG.leadIn).toBeGreaterThanOrEqual(2);
  });
});

describe('1등(전광판·행성 얼굴)', () => {
  const ME = { name: '나', ap: 1, color: '#fff' };
  const other = (score: number, who = 'aaaaaaaa-1111'): Champion => ({ who, name: '고래', ap: 2, color: '#000', score, pose: 2, at: 2 });
  it('더 높은 점수가 1등, 같은 점수면 먼저 세운 사람, 같은 사람이면 최신 정보로', () => {
    expect(updateChampion(other(20), { ...other(0, 'me'), who: 'me', score: 20 }).who).toBe(other(0).who);
    expect(updateChampion(other(20), { ...other(0), who: 'me', score: 21 }).who).toBe('me');
    expect(updateChampion(other(50), { ...other(30), name: '새이름', pose: 4 })).toMatchObject({ name: '새이름', pose: 4, score: 50 });
  });
  it('최고 점수는 내려가지 않는다: 높은 점수 뒤 낮은 점수를 받아도 전광판은 높은 점수', () => {
    let s = emptySave();
    const hi = Math.floor(RHYTHM_MAX[0] * 0.9);
    const lo = Math.floor(RHYTHM_MAX[0] * 0.8);
    s = applyRecord(s, 0, hi, ME, 1).next;
    const r = applyRecord(s, 0, lo, ME, 2);
    expect(r.r.newBest).toBe(false);
    expect(r.next.best[0]).toBe(hi);
    expect(r.next.champ[0]?.score).toBe(hi);
    expect(r.next.total?.score).toBe(hi);
  });
  it('탭 두 개: 늦게 연 탭(옛 값)이 낮은 점수를 기록해도 저장소의 높은 점수와 합쳐진다', () => {
    const hi = Math.floor(RHYTHM_MAX[0] * 0.9);
    const lo = Math.floor(RHYTHM_MAX[0] * 0.8);
    const stored = applyRecord(emptySave(), 0, hi, ME, 1).next; // 탭 A가 저장
    const staleB = emptySave(); // 탭 B는 열 때 빈 값
    const fromB = applyRecord(mergeSave(staleB, stored), 0, lo, ME, 2).next;
    const saved = mergeSave(fromB, stored);
    expect(saved.best[0]).toBe(hi);
    expect(saved.champ[0]?.score).toBe(hi);
  });
  it('버전별 1등과 종합 1등(세 버전 최고점 합)은 따로', () => {
    let s = emptySave();
    s = applyRecord(s, 0, 30000, ME, 1).next;
    s = applyRecord(s, 1, 40000, ME, 1).next;
    expect(s.total?.score).toBe(70000);
    // 다른 사람: 매우 어려움만 50000 → 그 버전 1등, 합계는 내가 위
    s = applySeen(s, { who: 'aaaaaaaa-1111', name: '고래', ap: 2, color: '#000', pose: 1, at: 3, scores: [0, 0, 50000] });
    expect(s.champ[2]?.name).toBe('고래');
    expect(s.champ[0]?.who).toBe('me');
    expect(s.total?.who).toBe('me');
    // 합계로도 나를 넘으면 종합 1등(행성 얼굴)이 바뀐다
    s = applySeen(s, { who: 'aaaaaaaa-1111', name: '고래', ap: 2, color: '#000', pose: 1, at: 4, scores: [10000, 20000, 50000] });
    expect(s.total?.who).toBe('aaaaaaaa-1111');
    expect(s.total?.score).toBe(80000);
    expect(iAmTotalChampion(s)).toBe(false);
    expect(iAmChampion(s)).toBe(true);
  });
  it('저장값 검증과 예전 형식 옮기기', () => {
    const old = sanitizeRhythm({ best: 1234, pose: 2, champ: { who: 'me', name: '나', ap: 1, color: '#fff', score: 1234, pose: 2, at: 1 } });
    expect(old.best).toEqual([1234, 0, 0]);
    expect(old.champ[0]?.score).toBe(1234);
    expect(old.total?.score).toBe(1234);
    expect(sanitizeRhythm({ best: [RHYTHM_MAX[0] + 1, 5, -1] }).best).toEqual([0, 5, 0]);
    expect(validScore(RHYTHM_MAX[2], 2)).toBe(true);
    expect(validScore(RHYTHM_MAX[2], 0)).toBe(false);
  });
  it('Hello: rb·rb2·rb3·rp 검증', () => {
    const base = { t: 'h', id: 'aaaaaaaa-1111', n: '고래고래', c: '#FF7A6B', ap: 1, v: 1 };
    const ok = parseMsg({ ...base, rb: 1234, rb2: 2345, rb3: 3456, rp: 3 });
    expect(ok.ok && ok.msg.t === 'h' && [ok.msg.rb, ok.msg.rb2, ok.msg.rb3, ok.msg.rp]).toEqual([1234, 2345, 3456, 3]);
    const bad = parseMsg({ ...base, rb: RHYTHM_MAX[0] + 1, rb2: -1, rb3: 1.5, rp: 7 });
    expect(bad.ok && bad.msg.t === 'h' && [bad.msg.rb, bad.msg.rb2, bad.msg.rb3, bad.msg.rp]).toEqual([0, 0, 0, 0]);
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
  it('지도는 고정: 화살표 각도 = 시선을 XZ에 내린 방향(오른쪽 0, 아래 +90°), 바로 위·아래는 null', () => {
    expect(headingOnMap({ x: 1, y: 0, z: 0 })).toBeCloseTo(0, 6);
    expect(headingOnMap({ x: 0, y: 0, z: 1 })).toBeCloseTo(Math.PI / 2, 6);
    expect(headingOnMap({ x: -1, y: 0.9, z: 0 })).toBeCloseTo(Math.PI, 6);
    expect(headingOnMap({ x: 0, y: -1, z: 0 })).toBeNull();
  });
  it('미니맵 범위: 가장 먼 행성(가장자리 포함)이 들어간다', () => {
    const t = spaceTargets(ctrl, new Set());
    const ext = mapExtent(t);
    for (const p of t.filter((x) => x.kind === 'planet')) expect(Math.hypot(p.pos.x, p.pos.z) + p.radius).toBeLessThan(ext);
  });
  it('큰 지도: 위에서 내려다본 XZ', () => {
    expect(topDown({ x: 100, y: 999, z: -50 }, 10, 20, 0.1)).toEqual({ x: 20, y: 15 });
  });
});
