import { describe, expect, it } from 'vitest';
import { isLastPosition, makeLastPosition } from '@/src/game/lastPosition';
import { inputAllowed, hotkeyAction } from '@/src/ui/panelControl';
import type { Panels } from '@/src/store/game';

describe('마지막 위치', () => {
  it('반올림·경도 wrap·위도 클램프 후 검증 통과', () => {
    const p = makeLastPosition({ lat: 35.1234567, lon: 190 }, 1000);
    expect(p).toEqual({ lat: 35.12346, lon: -170, t: 1000 });
    expect(isLastPosition(p)).toBe(true);
    expect(makeLastPosition({ lat: 89, lon: 0 }, 0).lat).toBeLessThan(89);
  });
  it('잘못된 저장값은 거절', () => {
    expect(isLastPosition(null)).toBe(false);
    expect(isLastPosition({ lat: 'x', lon: 0, t: 0 })).toBe(false);
    expect(isLastPosition({ lat: 0, lon: 999, t: 0 })).toBe(false);
    expect(isLastPosition({ lat: Number.NaN, lon: 0, t: 0 })).toBe(false);
  });
});

describe('메인 메뉴 확인 모달', () => {
  const p: Panels = { map: false, passport: false, settings: false, home: true, character: false, dex: false, catch: false, chat: false };
  it('열려 있으면 입력을 막고 Esc로 닫힌다', () => {
    expect(inputAllowed('playing', p)).toBe(false);
    expect(hotkeyAction('Escape', p)).toEqual({ kind: 'close' });
  });
});
