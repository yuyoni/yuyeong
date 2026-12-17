'use client';
/**
 * 잡기 미니게임(B-2) UI와 만나기 기록.
 * - CatchPrompt: 물속에서 손이 닿는 생물이 있으면 아래 가운데에 "E 잡기 · 고등어"(터치는 버튼). 10Hz로 대상만 확인한다.
 *   보호종(만나기 대상) 곁에 2초 머물면 도감에 "만남"으로 기록한다.
 * - CatchGame: 원 위를 도는 바늘이 초록 구간에 있을 때 Space/E/클릭. 바늘은 rAF로 DOM을 직접 돌린다(리렌더 없음).
 */
import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { Fish, Heart } from 'lucide-react';
import { audio } from '@/src/audio/AudioEngine';
import { CREATURE_BY_ID, type Rarity } from '@/src/data/creatures';
import { CATCH_RULES, createCatchGame, pressCatch, stepCatch, type CatchGame as Game, type CatchResult } from '@/src/game/creatures/catchGame';
import { creatureControl, creatureTarget } from '@/src/game/creatures/Creatures';
import { useDex } from '@/src/store/dex';
import { useGame } from '@/src/store/game';
import { useRealm } from '@/src/space/flightState';
import { inputAllowed } from './panelControl';

interface Target {
  entity: string;
  member: number;
  species: string;
  kind: 'catch' | 'encounter';
  sizeCm: number;
  sizeU: number;
}

interface View {
  zoneAt: number;
  zone: number;
  hits: number;
  need: number;
  misses: number;
  flash: CatchResult | null;
}

function viewOf(g: Game, flash: CatchResult | null): View {
  return { zoneAt: g.zoneAt, zone: g.zone, hits: g.hits, need: g.need, misses: g.misses, flash };
}

interface CatchState {
  /** 지금 손이 닿는 대상(프롬프트용) */
  target: Target | null;
  /** 진행 중인 미니게임 대상 */
  session: Target | null;
  /** 진행 중인 게임 상태(바늘은 매 프레임 직접 바뀌고, 화면 표시는 view로만) */
  game: Game | null;
  view: View | null;
}

export const useCatch = create<CatchState>()(() => ({ target: null, session: null, game: null, view: null }));

const RARITY_KO: Record<Rarity, string> = { common: '흔함', uncommon: '조금 드묾', rare: '희귀', legendary: '전설' };
const ENCOUNTER_SEC = 2;

/** 받침 있으면 a, 없으면 b(이/가, 을/를, 과/와) */
export function josa(word: string, a: string, b: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return `${word}${b}`;
  return `${word}${code % 28 ? a : b}`;
}

const isTyping = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');

/** 미니게임 시작(E 키 또는 프롬프트 버튼) */
export function startCatch(): void {
  const g = useGame.getState();
  const t = useCatch.getState().target;
  if (!t || t.kind !== 'catch' || !inputAllowed(g.screen, g.panels) || useRealm.getState().realm !== 'ocean') return;
  const c = CREATURE_BY_ID.get(t.species);
  if (!c || !creatureControl.hold(t.entity)) return;
  const game = createCatchGame(c.rarity, t.sizeU);
  useCatch.setState({ session: t, game, view: viewOf(game, null) });
  g.togglePanel('catch', true);
}

function readTarget(): Target | null {
  if (creatureTarget.member < 0) return null;
  return {
    entity: creatureTarget.entity,
    member: creatureTarget.member,
    species: creatureTarget.species,
    kind: creatureTarget.kind,
    sizeCm: creatureTarget.sizeCm,
    sizeU: creatureTarget.sizeU,
  };
}

export function CatchPrompt({ compact }: { compact: boolean }) {
  const target = useCatch((s) => s.target);
  const catching = useGame((s) => s.panels.catch);

  useEffect(() => {
    // 만나기: 같은 개체 곁에 머문 시간
    let dwellId = '';
    let dwell = 0;
    const met = new Set<string>();
    const TICK = 100;
    const id = window.setInterval(() => {
      const t = readTarget();
      const prev = useCatch.getState().target;
      if ((t?.entity ?? '') !== (prev?.entity ?? '') || t?.kind !== prev?.kind) useCatch.setState({ target: t });
      else if (t && prev && t.member !== prev.member) useCatch.setState({ target: t });
      if (t && t.kind === 'encounter' && !met.has(t.entity)) {
        if (dwellId === t.entity) dwell += TICK / 1000;
        else {
          dwellId = t.entity;
          dwell = 0;
        }
        if (dwell >= ENCOUNTER_SEC) {
          met.add(t.entity);
          recordEncounter(t);
        }
      } else {
        dwellId = '';
        dwell = 0;
      }
    }, TICK);
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyE' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      if (useGame.getState().panels.catch) return;
      if (useCatch.getState().target?.kind !== 'catch') return;
      e.preventDefault();
      startCatch();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('keydown', onKey);
      useCatch.setState({ target: null });
    };
  }, []);

  if (!target || catching) return null;
  const c = CREATURE_BY_ID.get(target.species);
  if (!c) return null;
  const pos = compact ? 'bottom-44' : 'bottom-24';
  if (target.kind === 'encounter') {
    return (
      <div className={`pointer-events-none fixed left-1/2 z-20 -translate-x-1/2 ${pos}`}>
        <div className="glass flex items-center gap-2 px-4 py-2 text-caption text-foam">
          <Heart size={14} className="text-coral" /> {c.ko} 곁에 머무는 중 · 보호종이라 잡지 않아요
        </div>
      </div>
    );
  }
  return (
    <div className={`fixed left-1/2 z-20 -translate-x-1/2 ${pos}`}>
      <button
        type="button"
        onClick={startCatch}
        aria-label={`${c.ko} 잡기`}
        className="glass flex items-center gap-2 px-4 py-2 text-body text-foam transition hover:border-lagoon"
      >
        {!compact && <kbd className="rounded-md border border-foam/30 bg-abyss/40 px-1.5 text-caption font-bold">E</kbd>}
        <Fish size={16} className="text-lagoon" />
        <span className="font-bold">잡기</span>
        <span className="text-mist">· {c.ko}</span>
      </button>
    </div>
  );
}

function recordEncounter(t: Target): void {
  const c = CREATURE_BY_ID.get(t.species);
  if (!c) return;
  const r = useDex.getState().record(t.species, t.sizeCm, 'encounter');
  const g = useGame.getState();
  if (r.isNew) g.pushToast({ title: `새로 만났어요! ${c.ko}`, sub: '도감에 기록했어요 (B)', tone: 'first', key: `meet-${t.species}` });
  else g.pushToast({ title: `${josa(c.ko, '과', '와')} 또 만났어요`, sub: '도감에 만남 횟수를 더했어요', key: `meet-${t.species}` });
}

// ---------------------------------------------------------------- 미니게임

const R = 84;
const C = 100;

function polar(a: number, r: number): [number, number] {
  return [C + r * Math.sin(a), C - r * Math.cos(a)];
}

function arcPath(center: number, width: number, r: number): string {
  const [x0, y0] = polar(center - width / 2, r);
  const [x1, y1] = polar(center + width / 2, r);
  const large = width > Math.PI ? 1 : 0;
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

export function CatchGame() {
  const open = useGame((s) => s.panels.catch);
  const session = useCatch((s) => s.session);
  const game = useCatch((s) => s.game);
  const view = useCatch((s) => s.view);
  const needleRef = useRef<SVGGElement>(null);
  const timeRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef(false);
  const setView = (v: View) => useCatch.setState({ view: v });
  const pressRef = useRef<(() => void) | null>(null);

  // 세션 시작: 게임 만들고 rAF 루프
  useEffect(() => {
    if (!open || !session || !game) return;
    const g = game;
    const total = CATCH_RULES[CREATURE_BY_ID.get(session.species)?.rarity ?? 'common'].time;
    doneRef.current = false;
    let raf = 0;
    let last = performance.now();
    let finishTimer = 0;

    const finish = (won: boolean) => {
      if (doneRef.current) return;
      doneRef.current = true;
      audio.catchSfx(won ? 'win' : 'lose');
      finishTimer = window.setTimeout(() => {
        settle(session, won);
        useGame.getState().togglePanel('catch', false);
      }, won ? 1100 : 900);
    };

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (g.phase === 'play') {
        if (stepCatch(g, dt) === 'lose') {
          setView(viewOf(g, 'lose'));
          finish(false);
        }
      }
      if (needleRef.current) needleRef.current.setAttribute('transform', `rotate(${((g.needle * 180) / Math.PI).toFixed(2)} ${C} ${C})`);
      if (timeRef.current) timeRef.current.style.transform = `scaleX(${Math.max(0, g.timeLeft / total).toFixed(3)})`;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    const press = () => {
      const r = pressCatch(g);
      if (!r) return;
      if (r === 'hit' || r === 'miss') audio.catchSfx(r);
      setView(viewOf(g, r));
      if (r === 'win') finish(true);
      else if (r === 'lose') finish(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.code !== 'Space' && e.code !== 'KeyE') || e.repeat) return;
      e.preventDefault();
      press();
    };
    window.addEventListener('keydown', onKey);
    pressRef.current = press;

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(finishTimer);
      window.removeEventListener('keydown', onKey);
      pressRef.current = null;
    };
  }, [open, session, game]);

  // Esc 등으로 도중에 닫히면 놓친 것으로(StrictMode 재실행에 안전하게 열림→닫힘 전환에서만)
  useEffect(() => {
    if (open) return;
    const s = useCatch.getState().session;
    if (s && !doneRef.current) {
      doneRef.current = true;
      settle(s, false);
    }
  }, [open]);

  if (!open || !session || !view) return null;
  const c = CREATURE_BY_ID.get(session.species);
  if (!c) return null;
  const won = view.flash === 'win';
  const lost = view.flash === 'lose';
  const msg = won ? '잡았다!' : lost ? '놓쳤어요…' : view.flash === 'hit' ? '좋아요!' : view.flash === 'miss' ? '아깝다!' : '초록 구간에서 누르세요';

  return (
    <div
      className="fixed inset-0 z-40 grid place-items-center bg-abyss/30"
      role="dialog"
      aria-modal="true"
      aria-label={`${c.ko} 잡기`}
      onPointerDown={(e) => {
        e.preventDefault();
        pressRef.current?.();
      }}
    >
      <div className="glass !bg-deep/90 flex w-[300px] select-none flex-col items-center gap-3 px-6 py-5 text-foam">
        <div className="text-center">
          <div className="text-title font-bold">{c.ko}</div>
          <div className="text-caption text-mist">
            {RARITY_KO[c.rarity]} · 약 {Math.round(session.sizeCm)}cm
          </div>
        </div>
        <svg viewBox="0 0 200 200" width={200} height={200} aria-hidden>
          <circle cx={C} cy={C} r={R} fill="none" stroke="currentColor" strokeOpacity={0.18} strokeWidth={14} />
          <path d={arcPath(view.zoneAt, view.zone, R)} fill="none" stroke="#5EE6C8" strokeWidth={14} strokeLinecap="round" opacity={lost ? 0.3 : 1} />
          <g ref={needleRef}>
            <line x1={C} y1={C} x2={C} y2={C - R - 10} stroke={won ? '#FFD27A' : '#F4F8FB'} strokeWidth={4} strokeLinecap="round" />
            <circle cx={C} cy={C - R} r={6} fill={won ? '#FFD27A' : '#F4F8FB'} />
          </g>
          <circle cx={C} cy={C} r={8} fill="#F4F8FB" />
        </svg>
        <div aria-live="polite" className={`-mt-1 text-body font-bold ${won ? 'text-sun' : lost ? 'text-coral' : view.flash === 'hit' ? 'text-lagoon' : 'text-foam'}`}>
          {msg}
        </div>
        <div className="flex items-center gap-1.5" aria-label={`맞춤 ${view.hits} / ${view.need}`}>
          {Array.from({ length: view.need }, (_, i) => (
            <span key={i} className={`h-2.5 w-2.5 rounded-full ${i < view.hits ? 'bg-lagoon' : 'bg-foam/20'}`} />
          ))}
          <span className="ml-3 text-caption text-mist">빗나감 {view.misses}/3</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-foam/15">
          <div ref={timeRef} className="h-full w-full origin-left rounded-full bg-sun" />
        </div>
        <div className="text-caption text-mist">Space · E · 화면 터치 · Esc 놓아주기</div>
      </div>
    </div>
  );
}

/** 결과 반영: 성공이면 도감 기록·그 개체 빼기, 실패면 놀라서 도망 */
function settle(s: Target, won: boolean): void {
  creatureControl.release(s.entity, s.member, won);
  useCatch.setState({ session: null, game: null, view: null });
  const c = CREATURE_BY_ID.get(s.species);
  if (!c) return;
  const g = useGame.getState();
  if (!won) {
    g.pushToast({ title: `${josa(c.ko, '이', '가')} 도망갔어요`, sub: '천천히 다가가 다시 해 보세요', key: 'catch-lose' });
    return;
  }
  const r = useDex.getState().record(s.species, s.sizeCm, 'catch');
  const size = `${Math.round(s.sizeCm * 10) / 10}cm`;
  if (r.isNew) g.pushToast({ title: `새로 발견! ${c.ko}`, sub: `${size} · 도감에 기록했어요 (B)`, tone: 'first' });
  else if (r.isRecord) g.pushToast({ title: `${c.ko} 최대 기록!`, sub: `${size} · 도감 기록을 새로 썼어요`, tone: 'first' });
  else g.pushToast({ title: `${josa(c.ko, '을', '를')} 잡았어요`, sub: `${size} · 도감에 횟수를 더했어요` });
}
