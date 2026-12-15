'use client';
/** 공통 UI 조각: 툴팁 아이콘 버튼, 세그먼트, 슬라이더, 토글, 포커스 트랩 */
import { useEffect, type ReactNode, type RefObject } from 'react';

/**
 * 아이콘 버튼 + 툴팁("세계 지도 (M)"). 툴팁은 hover/키보드 포커스 때 버튼 아래(side='bottom') 또는 위에 뜬다.
 * aria-label에 이름과 단축키를 함께 넣는다.
 */
export function IconButton({
  label,
  onClick,
  children,
  active = false,
  side = 'bottom',
  className = '',
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  active?: boolean;
  side?: 'bottom' | 'top' | 'left';
  className?: string;
}) {
  const pos =
    side === 'bottom'
      ? 'top-full mt-2 left-1/2 -translate-x-1/2'
      : side === 'top'
        ? 'bottom-full mb-2 left-1/2 -translate-x-1/2'
        : 'right-full mr-2 top-1/2 -translate-y-1/2';
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active || undefined}
      onClick={onClick}
      className={`group glass pointer-events-auto relative flex h-9 w-9 items-center justify-center !rounded-[10px] text-foam transition-colors hover:bg-ocean/60 focus-visible:outline-2 focus-visible:outline-shallow ${active ? '!bg-lagoon/40' : ''} ${className}`}
    >
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none absolute z-50 whitespace-nowrap rounded-md bg-abyss/90 px-2 py-1 text-caption text-foam opacity-0 shadow transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 ${pos}`}
      >
        {label}
      </span>
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-xl bg-abyss/50 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-lg px-2 py-1.5 text-caption font-semibold transition-colors ${
            value === o.value ? 'bg-lagoon text-abyss' : 'text-mist hover:text-foam'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Slider({
  label,
  value,
  min = 0,
  max = 100,
  onChange,
  suffix = '',
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (v: number) => void;
  suffix?: string;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <label className="block">
      <div className="mb-1.5 flex justify-between text-body">
        <span>{label}</span>
        <span className="tabular text-mist">
          {value}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="sea-range w-full"
        style={{ ['--fill' as string]: `${pct}%` }}
      />
    </label>
  );
}

export function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4">
      <span>
        <span className="block text-body">{label}</span>
        {hint && <span className="block text-caption text-mist">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? 'bg-lagoon' : 'bg-ocean'}`}
      >
        <span className={`absolute top-1 h-4 w-4 rounded-full bg-foam transition-all ${checked ? 'left-6' : 'left-1'}`} />
      </button>
    </label>
  );
}

/** 열려 있는 동안 Tab 포커스를 컨테이너 안에 가두고, 열릴 때 첫 요소에 포커스, 닫힐 때 원래 위치로 되돌린다 */
export function useFocusTrap(ref: RefObject<HTMLElement | null>, open: boolean): void {
  useEffect(() => {
    if (!open) return;
    const el = ref.current;
    if (!el) return;
    const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusables = () =>
      Array.from(el.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter(
        (n) => !n.hasAttribute('disabled'),
      );
    (focusables()[0] ?? el).focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const f = focusables();
      if (f.length === 0) return;
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    el.addEventListener('keydown', onKey);
    return () => {
      el.removeEventListener('keydown', onKey);
      prev?.focus({ preventScroll: true });
    };
  }, [ref, open]);
}
