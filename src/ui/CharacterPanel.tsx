'use client';
/**
 * 캐릭터 꾸미기(B-2, 02 문서 3.9). 시작 화면과 인게임(👕 버튼, K)에서 연다.
 * 왼쪽 미리보기(드래그 회전), 오른쪽 탭: 몸 / 머리 / 수영복 / 얼굴 / 소품.
 * 고르는 즉시 미리보기에 반영되고, "저장"해야 프로필(localStorage)에 들어간다. 닫으면 저장 안 한 변경은 버린다.
 */
import dynamic from 'next/dynamic';
import { Dice5, RotateCcw, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CAP_COLORS } from '@/src/lib/constants';
import { useGame } from '@/src/store/game';
import {
  ACCENT_COLORS,
  HAIR_PALETTE,
  HAIR_STYLES,
  HAIR_STYLE_LABEL,
  SKIN_TONES,
  TESLA_BIKINI,
  lookEquals,
  randomLook,
  type Look,
} from '@/src/game/player/appearance';
import { IconButton, Toggle, useFocusTrap } from './components/controls';
import { TESLA_BIKINI_SCORE, TESLA_CAP_SCORE, useRewards } from '@/src/store/rewards';

const CharacterPreview = dynamic(() => import('./CharacterPreview').then((m) => m.CharacterPreview), { ssr: false });

type Tab = 'body' | 'hair' | 'suit' | 'face' | 'acc';
const TABS: { id: Tab; label: string }[] = [
  { id: 'body', label: '몸' },
  { id: 'hair', label: '머리' },
  { id: 'suit', label: '수영복' },
  { id: 'face', label: '얼굴' },
  { id: 'acc', label: '소품' },
];
const BODY_LABEL = ['날씬', '보통', '튼튼'];
/** 마지막(테슬라 비키니)은 레이스 8000점 보상이라 받아야 보인다 */
const SUIT_LABEL = ['원피스', '트렁크', '래시가드', '👙 테슬라 비키니'];
const EYE_LABEL = ['동그란 눈', '웃는 눈', '졸린 눈', '반짝 눈'];
const MOUTH_LABEL = ['미소', '활짝', '오', '일자'];
const SKIN_LABEL = ['아주 밝은', '밝은', '중간', '갈색', '짙은 갈색', '아주 짙은'];
const HAIR_COLOR_LABEL = ['검정', '진한 갈색', '밝은 갈색', '금발', '적갈색', '회색', '민트', '분홍'];
const CAP_COLOR_LABEL = ['코랄', '선샤인', '켈프', '라군', '블루', '퍼플', '핑크', '화이트'];
const ACCENT_LABEL = ['흰색', '남색', '노랑', '코랄', '민트', '보라', '초록', '분홍'];

function EyeGlyph({ i }: { i: number }) {
  const s = { stroke: 'currentColor', strokeWidth: 2.2, fill: 'none', strokeLinecap: 'round' as const };
  return (
    <svg viewBox="0 0 40 20" width="40" height="20" aria-hidden>
      {[10, 30].map((x) =>
        i === 0 ? (
          <circle key={x} cx={x} cy={10} r={3.6} fill="currentColor" />
        ) : i === 1 ? (
          <path key={x} d={`M${x - 5} 12 Q${x} 5 ${x + 5} 12`} {...s} />
        ) : i === 2 ? (
          <path key={x} d={`M${x - 5} 10 L${x + 5} 10`} {...s} />
        ) : (
          <g key={x}>
            <circle cx={x} cy={10} r={4.2} fill="currentColor" />
            <circle cx={x + 1.4} cy={8.4} r={1.4} fill="#031b2e" />
          </g>
        ),
      )}
    </svg>
  );
}

function MouthGlyph({ i }: { i: number }) {
  const s = { stroke: 'currentColor', strokeWidth: 2.2, fill: 'none', strokeLinecap: 'round' as const };
  return (
    <svg viewBox="0 0 40 20" width="40" height="20" aria-hidden>
      {i === 0 && <path d="M13 8 Q20 15 27 8" {...s} />}
      {i === 1 && <path d="M12 7 Q20 18 28 7 Z" fill="currentColor" />}
      {i === 2 && <ellipse cx={20} cy={10} rx={3.6} ry={4.2} {...s} />}
      {i === 3 && <path d="M14 10 L26 10" {...s} />}
    </svg>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-caption font-semibold text-mist">{title}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

function Chip({ selected, onClick, children, label }: { selected: boolean; onClick: () => void; children: React.ReactNode; label?: string }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`flex min-h-10 items-center justify-center gap-1 rounded-xl border px-3 text-body transition-colors ${
        selected ? 'border-shallow bg-lagoon/30 text-foam' : 'border-foam/10 bg-deep/40 text-mist hover:bg-ocean/50 hover:text-foam'
      }`}
    >
      {children}
    </button>
  );
}

function Swatch({ color, selected, onClick, label }: { color: string; selected: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`h-9 w-9 rounded-full border-2 transition-transform hover:scale-110 ${selected ? 'border-foam ring-2 ring-shallow ring-offset-2 ring-offset-deep' : 'border-foam/20'}`}
      style={{ background: color }}
    />
  );
}

interface Draft {
  look: Look;
  color: string;
}

export function CharacterPanel() {
  const open = useGame((s) => s.panels.character);
  const togglePanel = useGame((s) => s.togglePanel);
  const profile = useGame((s) => s.profile);
  const setProfile = useGame((s) => s.setProfile);
  const pushToast = useGame((s) => s.pushToast);
  const root = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<Tab>('body');
  const [draft, setDraft] = useState<Draft>({ look: profile.look, color: profile.color });
  const [openedWith, setOpenedWith] = useState<Draft | null>(null);
  useFocusTrap(root, open);

  // 열 때마다 현재 프로필에서 시작(렌더 중 상태 동기화: 열림 전환 감지)
  if (open && openedWith === null) {
    const start = { look: profile.look, color: profile.color };
    setOpenedWith(start);
    setDraft(start);
  } else if (!open && openedWith !== null) {
    setOpenedWith(null);
  }

  // 시작 화면에서는 panelControl이 키를 처리하지 않으므로 Esc를 여기서
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && useGame.getState().screen !== 'playing') togglePanel('character', false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, togglePanel]);
  const teslaCap = useRewards((r) => r.teslaCap);
  const teslaBikini = useRewards((r) => r.teslaBikini);

  if (!open) return null;
  const close = () => togglePanel('character', false);
  const set = (patch: Partial<Look>) => setDraft((d) => ({ ...d, look: { ...d.look, ...patch } }));
  const l = draft.look;
  const dirty = !lookEquals(l, profile.look) || draft.color !== profile.color;

  const save = () => {
    setProfile({ look: draft.look, color: draft.color });
    pushToast({ title: '캐릭터를 저장했어요', key: 'character-save', ttl: 2000 });
    close();
  };

  return (
    <div className="anim-fade fixed inset-0 z-30 grid place-items-center bg-abyss/60 p-3" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div
        ref={root}
        role="dialog"
        aria-modal="true"
        aria-label="캐릭터 꾸미기"
        className="glass flex max-h-[calc(100dvh-24px)] w-[760px] max-w-full flex-col overflow-hidden p-0 sm:flex-row"
      >
        <div className="relative h-[230px] shrink-0 bg-gradient-to-b from-ocean/40 to-deep/60 sm:h-auto sm:w-[280px]">
          <CharacterPreview look={l} color={draft.color} />
          <p className="pointer-events-none absolute bottom-2 left-0 right-0 text-center text-caption text-mist">드래그해서 돌려 보기</p>
        </div>
        <div className="flex min-h-0 flex-1 flex-col p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-title font-bold text-foam">캐릭터 꾸미기</h2>
            <IconButton label="닫기 (Esc)" onClick={close} side="left">
              <X size={18} />
            </IconButton>
          </div>
          <div role="tablist" aria-label="캐릭터 탭" className="mt-3 flex gap-1 border-b border-foam/10">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`-mb-px border-b-2 px-3 py-2 text-body font-semibold transition-colors ${tab === t.id ? 'border-shallow text-foam' : 'border-transparent text-mist hover:text-foam'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div role="tabpanel" className="mt-4 min-h-[220px] flex-1 space-y-5 overflow-y-auto pr-1">
            {tab === 'body' && (
              <>
                <Group title="체형">
                  {BODY_LABEL.map((name, i) => (
                    <Chip key={name} selected={l.body === i} onClick={() => set({ body: i })}>
                      {name}
                    </Chip>
                  ))}
                </Group>
                <Group title="피부">
                  {SKIN_TONES.map((c, i) => (
                    <Swatch key={c} color={c} selected={l.skin === i} onClick={() => set({ skin: i })} label={`피부 ${SKIN_LABEL[i]}`} />
                  ))}
                </Group>
              </>
            )}
            {tab === 'hair' && (
              <>
                <Group title="머리 스타일">
                  {HAIR_STYLES.map((h, i) => (
                    <Chip key={h} selected={l.hairStyle === i} onClick={() => set({ hairStyle: i, cap: false })}>
                      {HAIR_STYLE_LABEL[h]}
                    </Chip>
                  ))}
                </Group>
                <Group title="머리색">
                  {HAIR_PALETTE.map((c, i) => (
                    <Swatch key={c} color={c} selected={l.hairColor === i} onClick={() => set({ hairColor: i, cap: false })} label={`머리색 ${HAIR_COLOR_LABEL[i]}`} />
                  ))}
                </Group>
                {l.cap && <p className="text-caption text-mist">수영모를 쓰면 머리카락이 가려져요(소품 탭)</p>}
              </>
            )}
            {tab === 'suit' && (
              <>
                <Group title="수영복 종류">
                  {SUIT_LABEL.map((name, i) =>
                    i === TESLA_BIKINI && !teslaBikini && l.suit !== i ? null : (
                      <Chip key={name} selected={l.suit === i} onClick={() => set({ suit: i })}>
                        {name}
                      </Chip>
                    ),
                  )}
                </Group>
                {l.suit === TESLA_BIKINI ? (
                  <p className="text-caption text-mist">테슬라 비키니는 테슬라 레드 + 흰 끈, 앞에 T 로고가 있어요(색은 바뀌지 않아요)</p>
                ) : (
                  !teslaBikini && (
                    <p className="text-caption text-mist">🔒 테슬라 비키니: 화성의 일론 머스크에게 말 걸고 테슬라 레이스 {TESLA_BIKINI_SCORE.toLocaleString('ko-KR')}점 넘기기</p>
                  )
                )}
                <Group title="수영복 색 (내 색)">
                  {CAP_COLORS.map((c, i) => (
                    <Swatch key={c} color={c} selected={draft.color === c} onClick={() => setDraft((d) => ({ ...d, color: c }))} label={`수영복 색 ${CAP_COLOR_LABEL[i] ?? i + 1}`} />
                  ))}
                </Group>
                <Group title="포인트 색">
                  {ACCENT_COLORS.map((c, i) => (
                    <Swatch key={c} color={c} selected={l.accent === i} onClick={() => set({ accent: i })} label={`포인트 색 ${ACCENT_LABEL[i]}`} />
                  ))}
                </Group>
              </>
            )}
            {tab === 'face' && (
              <>
                <Group title="눈">
                  {EYE_LABEL.map((name, i) => (
                    <Chip key={name} selected={l.eyes === i} onClick={() => set({ eyes: i })} label={name}>
                      <EyeGlyph i={i} />
                    </Chip>
                  ))}
                </Group>
                <Group title="입">
                  {MOUTH_LABEL.map((name, i) => (
                    <Chip key={name} selected={l.mouth === i} onClick={() => set({ mouth: i })} label={name}>
                      <MouthGlyph i={i} />
                    </Chip>
                  ))}
                </Group>
                <Toggle label="볼터치" checked={l.blush} onChange={(v) => set({ blush: v })} />
              </>
            )}
            {tab === 'acc' && (
              <div className="space-y-4">
                <Toggle label="물안경" hint="이마 위에 올려 둔 물안경" checked={l.goggles} onChange={(v) => set({ goggles: v })} />
                <Toggle label="수영모" hint="수영복 색과 같은 색. 머리카락을 가려요" checked={l.cap} onChange={(v) => set({ cap: v })} />
                {teslaCap ? (
                  <Toggle
                    label="테슬라 로고"
                    hint="화성 테슬라 레이스 1000점 보상. 수영모 앞에 붙어요"
                    checked={l.cap && l.capLogo === 1}
                    onChange={(v) => set(v ? { cap: true, capLogo: 1 } : { capLogo: 0 })}
                  />
                ) : (
                  <p className="text-caption text-mist">🔒 테슬라 로고 수모: 화성의 일론 머스크에게 말 걸고 테슬라 레이스 {TESLA_CAP_SCORE.toLocaleString('ko-KR')}점 넘기기</p>
                )}
              </div>
            )}
          </div>
          <div className="mt-4 flex items-center gap-2 border-t border-foam/10 pt-4">
            <button
              type="button"
              onClick={() => setDraft({ look: randomLook(), color: CAP_COLORS[Math.floor(Math.random() * CAP_COLORS.length)] })}
              className="glass flex h-10 items-center gap-1.5 !rounded-xl px-3 text-body font-semibold text-foam hover:bg-ocean/60"
            >
              <Dice5 size={16} aria-hidden /> 랜덤
            </button>
            <button
              type="button"
              disabled={!openedWith || (lookEquals(l, openedWith.look) && draft.color === openedWith.color)}
              onClick={() => openedWith && setDraft(openedWith)}
              className="glass flex h-10 items-center gap-1.5 !rounded-xl px-3 text-body font-semibold text-foam hover:bg-ocean/60 disabled:opacity-40"
            >
              <RotateCcw size={16} aria-hidden /> 되돌리기
            </button>
            <button
              type="button"
              disabled={!dirty}
              onClick={save}
              className="ml-auto h-10 rounded-xl bg-lagoon px-6 text-body font-bold text-abyss hover:bg-shallow active:scale-[0.97] disabled:opacity-40"
            >
              저장
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
