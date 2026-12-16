import { describe, expect, it } from 'vitest';
import { Stroke } from '@/src/game/player/PlayerController';
import { swimEventsBetween, isSurfaceEvent, type SwimEvent } from '@/src/audio/swim/events';
import {
  SWIM_AUDIO,
  dbToGain,
  lappingActive,
  parseSwimManifest,
  sampleKeyFor,
  setGains,
  sidePan,
  swimBusGain,
  swimIntensity,
  vary,
} from '@/src/audio/swim/swimParams';
import { mulberry32 } from '@/src/game/player/appearance';

/** 한 사이클을 n단계로 진행하며 이벤트 수집 */
function cycleEvents(stroke: Stroke, cycle: number, steps = 60): SwimEvent[] {
  const all: SwimEvent[] = [];
  const out: SwimEvent[] = [];
  let prev = 0.999;
  for (let i = 0; i < steps; i++) {
    const cur = (i / steps) % 1;
    // 래핑 직후(cur=0)는 다음 사이클 번호
    swimEventsBetween(stroke, prev, cur, cycle, out);
    all.push(...out);
    prev = cur;
  }
  return all;
}
const count = (list: SwimEvent[], t: string, side?: number) => list.filter((e) => e.type === t && (side === undefined || e.side === side)).length;

describe('헤엄 이벤트 타이밍(위상 → 이벤트)', () => {
  it('자유형 한 사이클: 입수·당기기·회복 좌우 각 1회, 6비트 킥', () => {
    const ev = cycleEvents(Stroke.Freestyle, 0);
    expect(count(ev, 'handEntry', -1)).toBe(1);
    expect(count(ev, 'handEntry', 1)).toBe(1);
    expect(count(ev, 'pull', -1)).toBe(1);
    expect(count(ev, 'pull', 1)).toBe(1);
    expect(count(ev, 'recovery')).toBe(2);
    expect(count(ev, 'kick')).toBe(6);
    // 킥은 좌우 교대
    const kicks = ev.filter((e) => e.type === 'kick').map((e) => e.side);
    for (let i = 1; i < kicks.length; i++) expect(kicks[i]).not.toBe(kicks[i - 1]);
  });
  it('호흡은 2사이클마다', () => {
    expect(count(cycleEvents(Stroke.Freestyle, 0), 'breath')).toBe(1);
    expect(count(cycleEvents(Stroke.Freestyle, 1), 'breath')).toBe(0);
    expect(count(cycleEvents(Stroke.Freestyle, 2), 'breath')).toBe(1);
  });
  it('왼손 입수는 위상 0, 오른손은 0.5', () => {
    const out: SwimEvent[] = [];
    swimEventsBetween(Stroke.Freestyle, 0.45, 0.55, 0, out);
    expect(out.some((e) => e.type === 'handEntry' && e.side === 1)).toBe(true);
    expect(out.some((e) => e.type === 'handEntry' && e.side === -1)).toBe(false);
    // 래핑 0.95 → 0.05: 왼손 입수
    swimEventsBetween(Stroke.Freestyle, 0.95, 0.05, 1, out);
    expect(out.some((e) => e.type === 'handEntry' && e.side === -1)).toBe(true);
  });
  it('위상이 그대로면 이벤트 없음', () => {
    expect(swimEventsBetween(Stroke.Freestyle, 0.3, 0.3, 0, [])).toEqual([]);
  });
  it('입영은 사이클마다 좌우 교대로 slosh 1번', () => {
    const a = cycleEvents(Stroke.Tread, 0);
    const b = cycleEvents(Stroke.Tread, 1);
    expect(count(a, 'tread')).toBe(1);
    expect(count(b, 'tread')).toBe(1);
    expect(a.find((e) => e.type === 'tread')?.side).not.toBe(b.find((e) => e.type === 'tread')?.side);
  });
  it('잠영은 수중 세트만(당기기 1 + 돌핀킥 2), 물살 타기는 개별 이벤트 없음', () => {
    const d = cycleEvents(Stroke.Dive, 0);
    expect(count(d, 'uwPull')).toBe(1);
    expect(count(d, 'uwKick')).toBe(2);
    expect(d.every((e) => !isSurfaceEvent(e.type))).toBe(true);
    expect(cycleEvents(Stroke.Cruise, 0)).toEqual([]);
  });
});

describe('헤엄 소리 파라미터', () => {
  it('왼손 −0.35, 오른손 +0.35, 가운데 0', () => {
    expect(sidePan(-1)).toBe(-0.35);
    expect(sidePan(1)).toBe(0.35);
    expect(sidePan(0)).toBe(0);
  });
  it('변주: 볼륨 ±20% 범위, 연속 두 번이 같지 않다', () => {
    const r = mulberry32(7);
    let prev = -1;
    for (let i = 0; i < 200; i++) {
      const v = vary(r, 1, SWIM_AUDIO.volVar);
      expect(v).toBeGreaterThanOrEqual(0.8);
      expect(v).toBeLessThanOrEqual(1.2);
      expect(v).not.toBe(prev);
      prev = v;
    }
  });
  it('빠르게 헤엄치면 더 세게', () => {
    expect(swimIntensity(12, true)).toBeGreaterThan(swimIntensity(6, false));
    expect(swimIntensity(2, false)).toBeLessThan(swimIntensity(6, false));
  });
  it('수면/수중 등전력 크로스페이드', () => {
    expect(setGains(0)).toEqual({ surface: 1, under: 0 });
    const m = setGains(0.5);
    expect(m.surface ** 2 + m.under ** 2).toBeCloseTo(1);
    expect(setGains(1).under).toBeCloseTo(1);
  });
  it('ASMR +2dB, 원격 −6dB', () => {
    expect(swimBusGain(false)).toBe(1);
    expect(swimBusGain(true)).toBeCloseTo(dbToGain(2));
    expect(swimBusGain(false, true)).toBeCloseTo(0.501, 2);
  });
  it('표류 찰랑임은 수면에서 거의 멈춰 있을 때만', () => {
    expect(lappingActive(0.1, 0, false)).toBe(true);
    expect(lappingActive(3, 0, false)).toBe(false);
    expect(lappingActive(0.1, 1, false)).toBe(false);
    expect(lappingActive(0.1, 0, true)).toBe(false);
  });
  it('샘플 매니페스트: 문자열 배열만, 상위 경로 금지', () => {
    expect(parseSwimManifest({ swim: { entry: ['a.ogg', 3, '../x.ogg'], pull: [], kick: 'no' } })).toEqual({ entry: ['a.ogg'] });
    expect(parseSwimManifest(null)).toEqual({});
    expect(sampleKeyFor('recovery')).toBe('drip');
    expect(sampleKeyFor('breath')).toBeNull();
  });
});
