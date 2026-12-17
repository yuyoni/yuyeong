'use client';
/**
 * 설정(Esc, 02 문서 3.7): 중앙 모달 480px, 탭 캐릭터 / 그래픽 / 사운드 / 조작 / 하늘 / 정보.
 * 캐릭터 탭: 미리보기·닉네임·내 색, "꾸미기"로 전체 편집기(K)를 연다.
 * 값은 설정 스토어에 즉시 반영되고 localStorage에 저장된다(store/settings.ts 구독).
 */
import { House, Shirt, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { useQuality } from '@/src/game/quality';
import { useGame } from '@/src/store/game';
import { DEFAULT_SETTINGS, useSettings, type GraphicsSetting, type SkyMode, type WeatherSetting } from '@/src/store/settings';
import { IconButton, Segmented, Slider, Toggle, useFocusTrap } from './components/controls';

type Tab = 'character' | 'graphics' | 'sound' | 'controls' | 'sky' | 'info';
const TABS: { id: Tab; label: string }[] = [
  { id: 'character', label: '캐릭터' },
  { id: 'graphics', label: '그래픽' },
  { id: 'sound', label: '사운드' },
  { id: 'controls', label: '조작' },
  { id: 'sky', label: '하늘' },
  { id: 'info', label: '정보' },
];

const GRAPHICS_OPTS: { value: GraphicsSetting; label: string }[] = [
  { value: 'auto', label: '자동' },
  { value: 'low', label: '낮음' },
  { value: 'medium', label: '보통' },
  { value: 'high', label: '높음' },
];
const SKY_OPTS: { value: SkyMode; label: string }[] = [
  { value: 'real', label: '실제 시간' },
  { value: 'day', label: '낮' },
  { value: 'sunset', label: '노을' },
  { value: 'night', label: '밤' },
];
const WEATHER_OPTS: { value: WeatherSetting; label: string }[] = [
  { value: 'auto', label: '자동(랜덤)' },
  { value: 'clear', label: '맑음' },
  { value: 'cloudy', label: '흐림' },
  { value: 'rain', label: '비' },
  { value: 'storm', label: '폭풍' },
];
const NAME_MAX = 12;

const PRESET_LABEL = { low: '낮음', medium: '보통', high: '높음' } as const;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-caption font-semibold text-mist">{title}</h3>
      {children}
    </section>
  );
}

export function Settings() {
  const open = useGame((s) => s.panels.settings);
  const togglePanel = useGame((s) => s.togglePanel);
  const s = useSettings();
  const preset = useQuality((q) => q.preset);
  const [tab, setTab] = useState<Tab>('character');
  const profile = useGame((g) => g.profile);
  const setProfile = useGame((g) => g.setProfile);
  const [name, setName] = useState(profile.name);
  const root = useRef<HTMLDivElement>(null);
  useFocusTrap(root, open);

  if (!open) return null;
  const close = () => togglePanel('settings', false);

  return (
    <div className="anim-fade fixed inset-0 z-30 grid place-items-center bg-abyss/60 p-3" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div ref={root} role="dialog" aria-modal="true" aria-label="설정" className="glass !bg-deep/95 w-[480px] max-w-full p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-title font-bold text-foam">설정</h2>
          <IconButton label="닫기 (Esc)" onClick={close} side="left">
            <X size={18} />
          </IconButton>
        </div>
        <div role="tablist" aria-label="설정 탭" className="mt-3 flex gap-1 border-b border-foam/10">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`-mb-px border-b-2 px-3 py-2 text-body font-semibold transition-colors ${
                tab === t.id ? 'border-lagoon text-foam' : 'border-transparent text-mist hover:text-foam'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div role="tabpanel" className="mt-4 max-h-[60vh] min-h-[220px] space-y-5 overflow-y-auto pr-1">
          {tab === 'character' && (
            <div className="space-y-4">
              <label className="block space-y-1">
                <span className="text-caption font-semibold text-mist">닉네임</span>
                <div className="flex items-center gap-2">
                  <span className="h-6 w-6 shrink-0 rounded-full border-2 border-foam/40" style={{ background: profile.color }} aria-hidden />
                  <input
                    value={name}
                    maxLength={NAME_MAX}
                    onChange={(e) => setName(e.target.value)}
                    onBlur={() => {
                      const n = name.trim().slice(0, NAME_MAX);
                      if (n && n !== profile.name) setProfile({ name: n });
                      else setName(profile.name);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                    }}
                    className="glass h-10 w-full px-3 text-body text-foam focus:outline-none focus:ring-2 focus:ring-lagoon"
                  />
                </div>
              </label>
              <button
                type="button"
                onClick={() => togglePanel('character', true)}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-lagoon text-body font-bold text-abyss hover:bg-shallow active:scale-[0.98]"
              >
                <Shirt size={16} aria-hidden /> 캐릭터 꾸미기 (K)
              </button>
              <p className="text-caption text-mist">몸·머리·수영복·얼굴·소품을 3D로 보면서 바꿀 수 있어요. 저장하면 주변 사람에게도 바로 보여요</p>
            </div>
          )}
          {tab === 'graphics' && (
            <>
              <Section title="그래픽 품질">
                <Segmented label="그래픽 품질" value={s.graphics} options={GRAPHICS_OPTS} onChange={(v) => s.set({ graphics: v })} />
                <p className="text-caption text-mist">
                  {s.graphics === 'auto' ? `자동: 지금은 ${PRESET_LABEL[preset]} (프레임에 따라 조정)` : `${PRESET_LABEL[preset]} 품질로 고정`}
                </p>
              </Section>
              <Toggle label="움직임 줄이기" hint="스피드 라인과 화면 일렁임을 줄여요" checked={s.reduceMotion} onChange={(v) => s.set({ reduceMotion: v })} />
            </>
          )}
          {tab === 'sound' && (
            <>
              <Slider label="전체 볼륨" value={s.volMaster} onChange={(v) => s.set({ volMaster: v })} />
              <Slider label="환경음 (파도·바람·수중)" value={s.volAmbient} onChange={(v) => s.set({ volAmbient: v })} />
              <Slider label="효과음 (물보라·이모트·버튼)" value={s.volSfx} onChange={(v) => s.set({ volSfx: v })} />
              <Toggle label="ASMR 모드" hint="해안 파도를 더 가까이, 바람은 조용히. 헤드폰을 권장해요" checked={s.asmr} onChange={(v) => s.set({ asmr: v })} />
            </>
          )}
          {tab === 'controls' && (
            <>
              <Slider label="마우스 감도" min={1} max={100} value={s.mouseSens} onChange={(v) => s.set({ mouseSens: v })} />
              <Toggle label="Y축 반전" hint="위아래 시점 회전 방향을 뒤집어요" checked={s.invertY} onChange={(v) => s.set({ invertY: v })} />
              <Toggle label="바람에 떠밀리기" hint="가만히 있으면 바람이 불어가는 쪽으로 천천히 떠밀려요" checked={s.drift} onChange={(v) => s.set({ drift: v })} />
              <Toggle label="방위 스트립" hint="화면 위쪽에 방위 눈금과 주변 사람·해안 방향을 보여 줘요(데스크톱)" checked={s.headingStrip} onChange={(v) => s.set({ headingStrip: v })} />
            </>
          )}
          {tab === 'sky' && (
            <>
              <Section title="하늘">
                <Segmented label="하늘 모드" value={s.sky} options={SKY_OPTS} onChange={(v) => s.set({ sky: v })} />
                <p className="text-caption text-mist">실제 시간: 지금 있는 바다의 실제 해 위치를 따라요</p>
              </Section>
              <Section title="날씨">
                <Segmented label="날씨" value={s.weather} options={WEATHER_OPTS} onChange={(v) => s.set({ weather: v })} />
                <p className="text-caption text-mist">자동: 같은 시간, 같은 바다에서는 모두에게 같은 날씨예요</p>
              </Section>
            </>
          )}
          {tab === 'info' && (
            <div className="space-y-3 text-body text-foam">
              <p>
                <b>유영</b> — 지구의 바다를, 헤엄쳐서.
              </p>
              <ul className="space-y-1 text-caption text-mist">
                <li>지도 데이터: Natural Earth (퍼블릭 도메인)</li>
                <li>아바타·물고기·지형·소리는 모두 코드로 만들었어요</li>
                <li>회원가입도 서버 저장소도 없어요. 닉네임·여권·설정은 이 브라우저에만 저장돼요</li>
                <li>다른 사람과는 저장하지 않는 중계 서버(안 되면 P2P)로 실시간 연결돼요</li>
              </ul>
              <button
                type="button"
                onClick={() => s.set({ ...DEFAULT_SETTINGS })}
                className="h-9 rounded-xl bg-ocean px-4 text-caption font-semibold text-foam hover:bg-ocean/70"
              >
                설정 기본값으로 되돌리기
              </button>
            </div>
          )}
        </div>
        <div className="mt-4 border-t border-foam/10 pt-3">
          <button
            type="button"
            onClick={() => togglePanel('home', true)}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-xl text-body font-semibold text-mist hover:bg-ocean/50 hover:text-foam"
          >
            <House size={16} aria-hidden />
            메인 메뉴로
          </button>
        </div>
      </div>
    </div>
  );
}
