'use client';
/**
 * 도감(B): 우측 패널 하나에 탭 두 개 — 바다생물 / 별자리.
 * - 바다생물: 진행도, 지역·희귀도 필터, 2열 카드(찾은 종은 그림·설명·횟수·최대 크기, 못 찾은 종은 실루엣과 힌트).
 * - 별자리: 진행도, 2열 카드(찾은 별자리는 별 그림·이야기·발견일, 못 찾은 별자리는 흐린 점과 힌트).
 * 각 탭에 초기화(확인 필요). 바다와 우주 어디서든 열 수 있다.
 */
import { BookOpen, Trash2, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useGame, type DexTab } from '@/src/store/game';
import { formatStampDate } from '@/src/store/passport';
import { useStarbook } from '@/src/store/starbook';
import { useDex } from '@/src/store/dex';
import { CONSTELLATIONS, projectStars, type Constellation } from '@/src/space/constellations';
import { CREATURES, RARITIES, RARITY_KO, type Creature, type Rarity } from '@/src/data/creatures';
import { AREAS, type AreaId } from '@/src/data/creatureRegions';
import { IconButton, useFocusTrap } from './components/controls';
import { CreatureIcon } from './CreatureIcon';

const TABS: { id: DexTab; label: string }[] = [
  { id: 'sea', label: '바다생물' },
  { id: 'stars', label: '별자리' },
];

const RARITY_TONE: Record<Rarity, string> = {
  common: 'text-mist border-mist/30',
  uncommon: 'text-kelp border-kelp/40',
  rare: 'text-shallow border-shallow/50',
  legendary: 'text-sun border-sun/60',
};

const AREA_TABS = (Object.values(AREAS) as (typeof AREAS)[AreaId][]).filter((a) => a.tab);
type AreaFilter = 'all' | 'wide' | AreaId;

function inArea(c: Creature, f: AreaFilter): boolean {
  if (f === 'all') return true;
  if (f === 'wide') return c.areas.some((a) => !AREAS[a].tab);
  return c.areas.includes(f);
}

function StarChart({ c, found }: { c: Constellation; found: boolean }) {
  const pts = useMemo(() => projectStars(c), [c]);
  const P = 10;
  const S = 100 - P * 2;
  const at = (i: number) => ({ x: P + pts[i].x * S, y: P + pts[i].y * S });
  return (
    <svg viewBox="0 0 100 100" className="h-24 w-full" aria-hidden>
      {found &&
        c.lines.map(([i, j]) => {
          const a = at(i);
          const b = at(j);
          return <line key={`${i}-${j}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#9fd8ff" strokeOpacity={0.7} strokeWidth={0.9} />;
        })}
      {pts.map((p, i) => {
        const q = at(i);
        const r = Math.max(1.1, 3.4 - p.mag * 0.5);
        return <circle key={i} cx={q.x} cy={q.y} r={found ? r : r * 0.7} fill={found ? '#fff4d6' : '#9fc3cc'} fillOpacity={found ? 1 : 0.45} />;
      })}
    </svg>
  );
}

function Progress({ n, total, hint, tone }: { n: number; total: number; hint: string; tone: string }) {
  return (
    <div className="mt-3">
      <div className="mb-1 flex justify-between text-caption text-mist">
        <span className="tabular">
          {n} / {total}
        </span>
        <span>{hint}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-ocean" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={n}>
        <div className={`h-full rounded-full ${tone} transition-[width] duration-500`} style={{ width: `${(n / Math.max(1, total)) * 100}%` }} />
      </div>
    </div>
  );
}

function ResetRow({ label, disabled, onReset }: { label: string; disabled: boolean; onReset: () => void }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="mt-3 border-t border-foam/10 pt-3">
      {confirming ? (
        <div className="space-y-2">
          <p className="text-body text-foam">{label}을 모두 지울까요? 되돌릴 수 없어요.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setConfirming(false)} className="h-10 flex-1 rounded-xl bg-ocean text-body font-semibold text-foam hover:bg-ocean/70">
              취소
            </button>
            <button
              type="button"
              onClick={() => {
                onReset();
                setConfirming(false);
              }}
              className="h-10 flex-1 rounded-xl bg-coral text-body font-bold text-abyss hover:bg-coral/85"
            >
              모두 지우기
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => setConfirming(true)}
          className="flex items-center gap-1.5 text-caption text-mist hover:text-coral disabled:opacity-40 disabled:hover:text-mist"
        >
          <Trash2 size={14} /> 초기화
        </button>
      )}
    </div>
  );
}

function SeaTab() {
  const entries = useDex((s) => s.entries);
  const reset = useDex((s) => s.reset);
  const [area, setArea] = useState<AreaFilter>('all');
  const [rarity, setRarity] = useState<Rarity | 'all'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const byId = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries]);
  const list = CREATURES.filter((c) => inArea(c, area) && (rarity === 'all' || c.rarity === rarity));
  const foundInList = list.filter((c) => byId.has(c.id)).length;
  return (
    <>
      <Progress n={entries.length} total={CREATURES.length} hint="물속에서 E로 잡거나, 가까이 가서 만나요" tone="bg-lagoon" />
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <select
          value={area}
          onChange={(e) => setArea(e.target.value as AreaFilter)}
          aria-label="지역"
          className="glass h-8 px-2 text-caption text-foam focus:outline-none [&>option]:bg-deep [&>option]:text-foam"
        >
          <option value="all">모든 바다</option>
          {AREA_TABS.map((a) => (
            <option key={a.id} value={a.id}>
              {a.ko}
            </option>
          ))}
          <option value="wide">넓은 바다·심해</option>
        </select>
        {(['all', ...RARITIES] as const).map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={rarity === r}
            onClick={() => setRarity(r)}
            className={`h-8 rounded-full border px-2.5 text-caption font-semibold ${rarity === r ? 'border-lagoon bg-lagoon/20 text-foam' : 'border-foam/15 text-mist hover:text-foam'}`}
          >
            {r === 'all' ? '전체' : RARITY_KO[r]}
          </button>
        ))}
        <span className="tabular ml-auto text-caption text-mist">
          {foundInList}/{list.length}
        </span>
      </div>
      <ul className="mt-3 grid min-h-0 flex-1 grid-cols-2 gap-2 overflow-y-auto pr-1">
        {list.map((c) => {
          const e = byId.get(c.id);
          const expanded = open === c.id;
          return (
            <li key={c.id} className={`${expanded ? 'col-span-2' : ''}`}>
              <button
                type="button"
                onClick={() => setOpen(expanded ? null : c.id)}
                aria-expanded={expanded}
                className={`flex w-full flex-col rounded-xl border px-2 pb-2 pt-1 text-left ${e ? 'border-lagoon/30 bg-lagoon/5 hover:bg-lagoon/10' : 'border-foam/10 bg-abyss/40 hover:bg-abyss/60'}`}
              >
                <CreatureIcon c={c} found={!!e} />
                <span className="flex items-center gap-1.5">
                  <span className={`text-caption font-bold ${e ? 'text-foam' : 'text-mist'}`}>{e ? c.ko : '???'}</span>
                  <span className={`rounded-full border px-1.5 text-[10px] leading-4 ${RARITY_TONE[c.rarity]}`}>{RARITY_KO[c.rarity]}</span>
                </span>
                {e ? (
                  <>
                    <span className="tabular mt-0.5 text-[11px] text-mist">
                      {e.how === 'catch' ? `잡음 ${e.count}회 · 최대 ${e.best}cm` : `만남 ${e.count}회`} · {formatStampDate(e.at)}
                    </span>
                    {expanded && (
                      <>
                        <span className="mt-1 text-[11px] italic text-mist/80">
                          {c.en} · {c.sci}
                        </span>
                        <span className="mt-1 text-[12px] leading-5 text-foam/90">{c.desc}</span>
                      </>
                    )}
                  </>
                ) : (
                  <span className="mt-0.5 text-[11px] leading-4 text-mist/80">힌트: {c.hint}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <ResetRow label="바다생물 도감" disabled={entries.length === 0} onReset={reset} />
    </>
  );
}

function StarsTab() {
  const found = useStarbook((s) => s.found);
  const reset = useStarbook((s) => s.reset);
  const byId = new Map(found.map((f) => [f.id, f]));
  return (
    <>
      <Progress n={found.length} total={CONSTELLATIONS.length} hint="우주(R)에서 빛나는 조각에 닿으면 등록돼요" tone="bg-sun" />
      <ul className="mt-4 grid min-h-0 flex-1 grid-cols-2 gap-2 overflow-y-auto pr-1">
        {CONSTELLATIONS.map((c) => {
          const f = byId.get(c.id);
          return (
            <li key={c.id} className={`flex flex-col rounded-xl border px-2 pb-2 pt-1 ${f ? 'border-sun/30 bg-sun/5' : 'border-foam/10 bg-abyss/40'}`}>
              <StarChart c={c} found={!!f} />
              {f ? (
                <>
                  <span className="text-caption font-bold text-foam">{c.name}</span>
                  <span className="mt-0.5 text-[11px] leading-4 text-mist">{c.story}</span>
                  <span className="tabular mt-1 text-[11px] text-sun/80">{formatStampDate(f.at)} 발견</span>
                </>
              ) : (
                <>
                  <span className="text-caption font-bold text-mist">???</span>
                  <span className="mt-0.5 text-[11px] leading-4 text-mist/80">힌트: {c.hint}</span>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <ResetRow label="별자리 도감" disabled={found.length === 0} onReset={reset} />
    </>
  );
}

export function Dex() {
  const open = useGame((s) => s.panels.dex);
  const tab = useGame((s) => s.dexTab);
  const setTab = useGame((s) => s.setDexTab);
  const togglePanel = useGame((s) => s.togglePanel);
  const root = useRef<HTMLDivElement>(null);
  useFocusTrap(root, open);
  if (!open) return null;
  const close = () => togglePanel('dex', false);
  return (
    <div className="fixed inset-0 z-30" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <aside
        ref={root}
        role="dialog"
        aria-modal="true"
        aria-label="도감"
        className="glass anim-slide-in !bg-deep/95 absolute bottom-3 right-3 top-3 flex w-[440px] max-w-[calc(100vw-24px)] flex-col !rounded-2xl p-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-title font-bold text-foam">
            <BookOpen size={20} className="text-lagoon" /> 도감
          </h2>
          <IconButton label="닫기 (B)" onClick={close} side="left">
            <X size={18} />
          </IconButton>
        </div>
        <div role="tablist" aria-label="도감 탭" className="mt-3 flex gap-1 border-b border-foam/10">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`-mb-px border-b-2 px-3 py-2 text-body font-semibold transition-colors ${tab === t.id ? 'border-lagoon text-foam' : 'border-transparent text-mist hover:text-foam'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div role="tabpanel" className="flex min-h-0 flex-1 flex-col">
          {tab === 'sea' ? <SeaTab /> : <StarsTab />}
        </div>
      </aside>
    </div>
  );
}
