'use client';
/**
 * 조작 도움말 "?" (우상단 버튼 줄 끝).
 * - 데스크톱: 마우스를 올리면 팝오버, 클릭하면 고정/해제, H 키로 토글.
 * - 모바일: 탭으로 토글, 터치 조작표를 보여 준다.
 * - 입수 직후 5초 동안 자동으로 보여 준다("다시 보지 않기"를 누르면 그다음부터는 안 띄움).
 */
import { CircleHelp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { STORAGE_KEYS, storage } from '@/src/lib/storage';
import { useGame } from '@/src/store/game';

interface HelpState {
  pinned: boolean;
  /** 입수 직후 자동 표시 중 */
  auto: boolean;
  togglePinned: () => void;
  setAuto: (v: boolean) => void;
}

export const useHelp = create<HelpState>()((set, get) => ({
  pinned: false,
  auto: false,
  // 자동 표시 중에 누르면 "고정"으로 바꾼다(닫히지 않고 그대로 유지)
  togglePinned: () => set({ pinned: get().auto ? true : !get().pinned, auto: false }),
  setAuto: (auto) => set({ auto }),
}));

export const HELP_AUTO_MS = 5000;

/** 열림 여부(순수) */
export const helpVisible = (hover: boolean, pinned: boolean, auto: boolean): boolean => hover || pinned || auto;

/** 자동 표시 여부(순수): "다시 보지 않기"를 누른 적이 없을 때만 */
export const shouldAutoShow = (hintSeen: string | null): boolean => hintSeen !== '1';

type Row = [keys: string[], label: string];

export const DESKTOP_ROWS: Row[] = [
  [['↑', '↓', '←', '→'], '앞 / 뒤 / 왼쪽 / 오른쪽으로 헤엄'],
  [['마우스 드래그'], '시점 회전'],
  [['휠'], '가까이 / 멀리'],
  [['Space', 'C'], '떠오르기 / 잠수'],
  [['Shift'], '빠르게'],
  [['Q'], '물살 타기 (수면에서만) / 우주에선 돌진 / 달에선 질주'],
  [['1~4'], '이모트'],
  [['Enter'], '채팅'],
  [['R'], '바다 → 하늘 → 우주 순환'],
  [['E'], '물고기 잡기 (물속에서 가까이) / 달토끼에게 말 걸기 (달에서)'],
  [['F'], '달토끼와 같이 사진 (달에서)'],
  [['M', 'B', 'P', 'K', 'Esc'], '지도 / 도감 / 여권 / 캐릭터 / 설정'],
  [['H'], '이 도움말'],
];

export const TOUCH_ROWS: Row[] = [
  [['왼쪽 조이스틱'], '헤엄'],
  [['화면 드래그'], '시점 회전'],
  [['두 손가락'], '가까이 / 멀리'],
  [['⬆', '⬇'], '떠오르기 / 잠수'],
  [['⚡'], '빠르게'],
  [['🌊'], '물살 타기 (수면에서만)'],
  [['😊'], '이모트'],
  [['💬'], '채팅'],
];

export const SKY_DESKTOP_ROWS: Row[] = [
  [['W', 'A', 'S', 'D'], '바람을 가르며 앞뒤·좌우 비행'],
  [['마우스 드래그'], '시선과 비행 방향 조절'],
  [['Space', 'C'], '상승 / 하강'],
  [['Shift'], '속도 올려 활공'],
  [['R'], '바다 → 하늘 → 우주 순환'],
  [['M', 'B', 'P', 'K', 'Esc'], '지도 / 도감 / 여권 / 캐릭터 / 설정'],
  [['H'], '이 도움말'],
];

export const SKY_TOUCH_ROWS: Row[] = [
  [['왼쪽 조이스틱'], '이동'],
  [['화면 드래그'], '시선과 비행 방향 조절'],
  [['위 / 아래 버튼'], '상승 / 하강'],
  [['번개 버튼'], '빠르게 활공'],
];

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="inline-flex min-w-[26px] items-center justify-center rounded-md border border-foam/25 border-b-[3px] bg-deep/80 px-1.5 py-0.5 font-sans text-caption font-semibold text-foam">
      {children}
    </kbd>
  );
}

export function HelpPopover({ touch, sky = false }: { touch: boolean; sky?: boolean }) {
  const screen = useGame((s) => s.screen);
  const pinned = useHelp((s) => s.pinned);
  const auto = useHelp((s) => s.auto);
  const togglePinned = useHelp((s) => s.togglePinned);
  const setAuto = useHelp((s) => s.setAuto);
  const [hover, setHover] = useState(false);
  const leaveTimer = useRef(0);

  // 입수 직후 5초 자동 표시
  useEffect(() => {
    if (screen !== 'playing' || !shouldAutoShow(storage.get(STORAGE_KEYS.hintSeen))) return;
    setAuto(true);
    const id = window.setTimeout(() => setAuto(false), HELP_AUTO_MS);
    return () => window.clearTimeout(id);
  }, [screen, setAuto]);

  const open = helpVisible(hover, pinned, auto);
  const rows = sky ? (touch ? SKY_TOUCH_ROWS : SKY_DESKTOP_ROWS) : touch ? TOUCH_ROWS : DESKTOP_ROWS;

  const enter = () => {
    if (touch) return;
    window.clearTimeout(leaveTimer.current);
    setHover(true);
  };
  // 버튼 → 팝오버로 마우스를 옮기는 동안 닫히지 않게 약간 늦게 닫는다
  const leave = () => {
    if (touch) return;
    leaveTimer.current = window.setTimeout(() => setHover(false), 150);
  };

  return (
    <div className="relative" onMouseEnter={enter} onMouseLeave={leave}>
      <button
        type="button"
        aria-label="조작 도움말 (H)"
        aria-expanded={open}
        aria-pressed={pinned}
        onClick={togglePinned}
        className={`group glass pointer-events-auto relative flex h-9 w-9 items-center justify-center !rounded-[10px] text-foam transition-colors hover:bg-ocean/60 focus-visible:outline-2 focus-visible:outline-shallow ${pinned ? '!bg-lagoon/40' : ''}`}
      >
        <CircleHelp size={18} />
        {!open && (
          <span
            role="tooltip"
            className="pointer-events-none absolute left-1/2 top-full z-50 mt-2 -translate-x-1/2 whitespace-nowrap rounded-md bg-abyss/90 px-2 py-1 text-caption text-foam opacity-0 shadow transition-opacity duration-150 group-focus-visible:opacity-100"
          >
            조작 도움말 (H)
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="조작 방법"
          className="glass anim-fade pointer-events-auto absolute right-0 top-full z-50 mt-2 w-[min(400px,calc(100vw-24px))] p-4"
        >
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-body font-bold text-foam">조작 방법</h2>
            {pinned && <span className="text-caption text-mist">{touch ? '?를 다시 누르면 닫혀요' : '고정됨 · H로 닫기'}</span>}
          </div>
          <table className="w-full border-separate border-spacing-y-1.5 text-body">
            <tbody>
              {rows.map(([keys, label]) => (
                <tr key={label}>
                  <td className="whitespace-nowrap pr-3 align-middle">
                    <span className="flex gap-1">
                      {keys.map((k) => (
                        <Kbd key={k}>{k}</Kbd>
                      ))}
                    </span>
                  </td>
                  <td className="align-middle text-mist">{label}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {auto && (
            <div className="mt-3 flex items-center justify-between border-t border-foam/10 pt-2">
              <span className="text-caption text-mist">5초 뒤 사라져요</span>
              <button
                type="button"
                onClick={() => {
                  storage.set(STORAGE_KEYS.hintSeen, '1');
                  setAuto(false);
                }}
                className="text-caption font-semibold text-shallow hover:text-foam"
              >
                다시 보지 않기
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
