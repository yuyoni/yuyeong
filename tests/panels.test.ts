import { describe, expect, it } from 'vitest';
import { clampView, MAP_ZOOM, zoomAt } from '@/src/lib/mapView';
import { anyModalOpen, hotkeyAction, inputAllowed } from '@/src/ui/panelControl';
import { addStamp, distanceStep, formatKm, formatStampDate, isStampList, sortRecent } from '@/src/store/passport';
import type { Panels } from '@/src/store/game';
import { DESKTOP_ROWS, helpVisible, shouldAutoShow, TOUCH_ROWS, useHelp } from '@/src/ui/HelpPopover';

const closed: Panels = { map: false, passport: false, settings: false, home: false, character: false, dex: false, catch: false, chat: false };

describe('패널 단축키와 입력 잠금', () => {
  it('M/P는 토글, Esc는 열린 모달이 있으면 닫기, 없으면 설정 열기', () => {
    expect(hotkeyAction('KeyM', closed)).toEqual({ kind: 'toggle', panel: 'map' });
    expect(hotkeyAction('KeyP', closed)).toEqual({ kind: 'toggle', panel: 'passport' });
    expect(hotkeyAction('KeyB', closed)).toEqual({ kind: 'toggle', panel: 'dex' });
    expect(hotkeyAction('Escape', closed)).toEqual({ kind: 'toggle', panel: 'settings' });
    expect(hotkeyAction('Escape', { ...closed, map: true })).toEqual({ kind: 'close' });
    expect(hotkeyAction('KeyW', closed)).toBeNull();
    expect(hotkeyAction('KeyH', closed)).toEqual({ kind: 'help' });
  });
  it('패널이 열려 있거나 플레이 중이 아니면 이동/카메라 입력을 막는다', () => {
    expect(inputAllowed('playing', closed)).toBe(true);
    expect(inputAllowed('start', closed)).toBe(false);
    for (const k of ['map', 'passport', 'settings', 'dex', 'catch', 'chat'] as const) expect(inputAllowed('playing', { ...closed, [k]: true })).toBe(false);
    expect(anyModalOpen({ ...closed, chat: true })).toBe(false);
  });
});

describe('여권', () => {
  it('같은 나라는 한 번만 도장', () => {
    const a = addStamp([], 'KOR', 1);
    const b = addStamp(a, 'JPN', 2);
    expect(addStamp(b, 'KOR', 3)).toBe(b);
    expect(addStamp(b, '', 3)).toBe(b);
    expect(sortRecent(b).map((s) => s.a3)).toEqual(['JPN', 'KOR']);
  });
  it('저장값 검증', () => {
    expect(isStampList([{ a3: 'KOR', at: 1 }])).toBe(true);
    expect(isStampList([{ a3: 'KOR' }])).toBe(false);
    expect(isStampList('x')).toBe(false);
  });
  it('순간이동 같은 큰 점프는 거리로 세지 않는다', () => {
    expect(distanceStep(0.5)).toBe(0.5);
    expect(distanceStep(500)).toBe(0);
    expect(distanceStep(Number.NaN)).toBe(0);
    expect(distanceStep(-1)).toBe(0);
  });
  it('표시 포맷', () => {
    expect(formatKm(1284.7)).toBe('1,284km');
    expect(formatStampDate(new Date(2026, 11, 16).getTime())).toBe('2026.12.16');
  });
});

describe('세계 지도 보기', () => {
  it('줌은 1~6배, 보이는 영역은 지도 안', () => {
    const v = clampView({ zoom: 10, cx: 0, cy: 1 });
    expect(v.zoom).toBe(MAP_ZOOM.max);
    expect(v.cx).toBeCloseTo(0.5 / 6);
    expect(v.cy).toBeCloseTo(1 - 0.5 / 6);
    expect(clampView({ zoom: 0.2, cx: 0.9, cy: 0.1 })).toEqual({ zoom: 1, cx: 0.5, cy: 0.5 });
  });
  it('커서 아래 지점이 줌 후에도 같은 자리에 있다', () => {
    const v = { zoom: 2, cx: 0.5, cy: 0.5 };
    const sx = 0.7;
    const sy = 0.4;
    const before = { x: v.cx + (sx - 0.5) / v.zoom, y: v.cy + (sy - 0.5) / v.zoom };
    const n = zoomAt(v, 1.5, sx, sy);
    expect(n.cx + (sx - 0.5) / n.zoom).toBeCloseTo(before.x);
    expect(n.cy + (sy - 0.5) / n.zoom).toBeCloseTo(before.y);
  });
});

describe('조작 도움말', () => {
  it('hover/고정/자동 중 하나면 열린다', () => {
    expect(helpVisible(false, false, false)).toBe(false);
    expect(helpVisible(true, false, false)).toBe(true);
    expect(helpVisible(false, true, false)).toBe(true);
    expect(helpVisible(false, false, true)).toBe(true);
  });
  it('다시 보지 않기를 누른 뒤에는 자동 표시하지 않는다', () => {
    expect(shouldAutoShow(null)).toBe(true);
    expect(shouldAutoShow('1')).toBe(false);
  });
  it('H 토글: 자동 표시 중에 누르면 고정, 다시 누르면 해제', () => {
    useHelp.setState({ pinned: false, auto: true });
    useHelp.getState().togglePinned();
    expect(useHelp.getState()).toMatchObject({ pinned: true, auto: false });
    useHelp.getState().togglePinned();
    expect(useHelp.getState().pinned).toBe(false);
  });
  it('데스크톱 표에 요구한 단축키가 모두 있다', () => {
    const keys = DESKTOP_ROWS.flatMap(([k]) => k).join(' ');
    for (const k of ['↑', '↓', '←', '→', 'Space', 'C', 'Shift', 'Q', '1~4', 'Enter', 'M', 'P', 'Esc', 'H']) expect(keys).toContain(k);
    expect(TOUCH_ROWS.length).toBeGreaterThan(5);
  });
});
