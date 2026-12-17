import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { CAP_COLORS } from '@/src/lib/constants';
import { randomNickname } from '@/src/lib/nickname';
import { STORAGE_KEYS, storage } from '@/src/lib/storage';
import type { Geo } from '@/src/world/geo';
import { OPEN_SEA, type RegionInfo } from '@/src/world/regions';
import { lookFromSeed, parseSeed, randomLook, sanitizeLook, type Look } from '@/src/game/player/appearance';

export type Screen = 'start' | 'loading' | 'playing';

export interface Profile {
  id: string;
  name: string;
  color: string;
  /** 명시적 외형(캐릭터 패널). 네트워크 Hello의 `ap`는 packLook(look) */
  look: Look;
}

export interface Toast {
  id: number;
  title: string;
  sub?: string;
  tone: 'normal' | 'first' | 'warn';
  ttl: number;
  key?: string;
}

export interface Hud {
  geo: Geo;
  diveDepth: number;
  seabedMeters: number;
  region: RegionInfo;
  cruising: boolean;
  underwater: boolean;
  /** 수중인데 아래 해저까지 거리가 가시거리보다 멂("수심이 깊어 바닥이 보이지 않아요") */
  noFloor: boolean;
}

export interface Panels {
  map: boolean;
  passport: boolean;
  settings: boolean;
  /** 도감(B): 바다생물 · 별자리 탭 */
  dex: boolean;
  /** 잡기 미니게임(E) 진행 중 */
  catch: boolean;
  /** 메인 메뉴로 돌아가기 확인 */
  home: boolean;
  /** 캐릭터 꾸미기(K) */
  character: boolean;
  chat: boolean;
}

export type DexTab = 'sea' | 'stars';

export interface SpawnOption {
  id: string;
  name: string;
  lat: number;
  lon: number;
}

interface GameState {
  screen: Screen;
  /** 시작 화면에서 고른 목적지(로딩 문구용) */
  entry: 'ocean' | 'sky' | 'space';
  setEntry: (e: 'ocean' | 'sky' | 'space') => void;
  profile: Profile;
  spawn: Geo;
  spawnId: string;
  hud: Hud;
  panels: Panels;
  /** 도감 탭 */
  dexTab: DexTab;
  setDexTab: (t: DexTab) => void;
  /** 도감을 특정 탭으로 연다 */
  openDex: (t: DexTab) => void;
  toasts: Toast[];
  loadProgress: number;
  setScreen: (s: Screen) => void;
  setProfile: (p: Partial<Profile>) => void;
  setSpawn: (g: Geo, id: string) => void;
  setHud: (h: Partial<Hud>) => void;
  setLoadProgress: (p: number) => void;
  togglePanel: (k: keyof Panels, open?: boolean) => void;
  closePanels: () => void;
  pushToast: (t: Omit<Toast, 'id' | 'ttl' | 'tone'> & Partial<Pick<Toast, 'ttl' | 'tone'>>) => void;
  dismissToast: (id: number) => void;
}

function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function isProfile(v: unknown): v is Profile {
  return (
    typeof v === 'object' &&
    v !== null &&
    typeof (v as Profile).id === 'string' &&
    typeof (v as Profile).name === 'string' &&
    typeof (v as Profile).color === 'string'
  );
}

/**
 * 프로필 불러오기. 외형은 명시적 필드(look)로 저장한다.
 * 예전 저장값(ap 시드만 있음)은 같은 모습의 look으로 바꿔 저장한다.
 */
export function migrateProfile(saved: Partial<Profile> & { ap?: unknown } | null, newId: () => string): { profile: Profile; changed: boolean } {
  const color = saved && (CAP_COLORS as readonly string[]).includes(saved.color ?? '') ? (saved.color as string) : CAP_COLORS[3];
  const fromLook = sanitizeLook(saved?.look);
  const seed = parseSeed(saved?.ap);
  const look = fromLook ?? (seed !== null ? lookFromSeed(seed) : randomLook());
  const profile: Profile = { id: saved?.id || newId(), name: saved?.name || randomNickname(), color, look };
  const changed = !saved || !fromLook || saved.ap !== undefined;
  return { profile, changed };
}

function loadProfile(): Profile {
  const saved = storage.getJSON(STORAGE_KEYS.profile, isProfile);
  const { profile, changed } = migrateProfile(saved as (Profile & { ap?: unknown }) | null, uuid);
  // 새로 만들었거나 옮긴 값은 바로 저장(새로고침해도 같은 모습)
  if (changed) storage.setJSON(STORAGE_KEYS.profile, profile);
  return profile;
}

let toastSeq = 1;
const recentToastKeys = new Map<string, number>();

export const DEFAULT_SPAWN: SpawnOption = { id: 'busan', name: '부산 해운대', lat: 34.9585, lon: 129.353 };

export const useGame = create<GameState>()(
  subscribeWithSelector((set, get) => ({
    screen: 'start',
    entry: 'ocean',
    setEntry: (entry) => set({ entry }),
    profile: loadProfile(),
    spawn: { lat: DEFAULT_SPAWN.lat, lon: DEFAULT_SPAWN.lon },
    spawnId: DEFAULT_SPAWN.id,
    hud: {
      geo: { lat: DEFAULT_SPAWN.lat, lon: DEFAULT_SPAWN.lon },
      diveDepth: 0,
      seabedMeters: 0,
      region: OPEN_SEA,
      cruising: false,
      underwater: false,
      noFloor: false,
    },
    panels: { map: false, passport: false, settings: false, home: false, character: false, dex: false, catch: false, chat: false },
    dexTab: 'sea',
    setDexTab: (dexTab) => set({ dexTab }),
    openDex: (dexTab) => {
      set({ dexTab });
      get().togglePanel('dex', true);
    },
    toasts: [],
    loadProgress: 0,
    setScreen: (screen) => set({ screen }),
    setProfile: (p) => {
      const profile = { ...get().profile, ...p };
      storage.setJSON(STORAGE_KEYS.profile, profile);
      set({ profile });
    },
    setSpawn: (spawn, spawnId) => set({ spawn, spawnId }),
    setHud: (h) => set({ hud: { ...get().hud, ...h } }),
    setLoadProgress: (loadProgress) => set({ loadProgress }),
    togglePanel: (k, open) => {
      const cur = get().panels;
      const next = open ?? !cur[k];
      // 모달 패널(map/settings/passport/home/character/dex/catch)은 동시에 하나만
      const base = k === 'chat' ? cur : { ...cur, map: false, passport: false, settings: false, home: false, character: false, dex: false, catch: false };
      set({ panels: { ...base, [k]: next } });
    },
    closePanels: () => set({ panels: { map: false, passport: false, settings: false, home: false, character: false, dex: false, catch: false, chat: false } }),
    pushToast: (t) => {
      const now = Date.now();
      if (t.key) {
        const last = recentToastKeys.get(t.key);
        if (last && now - last < 3000) return;
        recentToastKeys.set(t.key, now);
      }
      const toast: Toast = { id: toastSeq++, tone: 'normal', ttl: 4000, ...t };
      set({ toasts: [...get().toasts.slice(-2), toast] });
    },
    dismissToast: (id) => set({ toasts: get().toasts.filter((x) => x.id !== id) }),
  })),
);
