/** 안전한 localStorage 래퍼: 사파리 프라이빗 모드 등에서 예외가 나도 앱이 멈추지 않게 한다. */
export const storage = {
  get(key: string): string | null {
    try {
      return typeof window === 'undefined' ? null : window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      if (typeof window !== 'undefined') window.localStorage.setItem(key, value);
    } catch {
      /* 저장 실패는 무시 */
    }
  },
  remove(key: string): void {
    try {
      if (typeof window !== 'undefined') window.localStorage.removeItem(key);
    } catch {
      /* 무시 */
    }
  },
  getJSON<T>(key: string, guard: (v: unknown) => v is T): T | null {
    const raw = storage.get(key);
    if (raw == null) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      return guard(parsed) ? parsed : null;
    } catch {
      return null;
    }
  },
  setJSON(key: string, value: unknown): void {
    try {
      storage.set(key, JSON.stringify(value));
    } catch {
      /* 무시 */
    }
  },
};

export const STORAGE_KEYS = {
  profile: 'yuyeong.profile',
  settings: 'yuyeong.settings',
  passport: 'yuyeong.passport',
  hintSeen: 'yuyeong.hintSeen',
  distance: 'yuyeong.distanceKm',
  starbook: 'yuyeong.starbook',
  dex: 'yuyeong.dex',
  rewards: 'yuyeong.rewards',
  rhythm: 'yuyeong.rhythm',
  lastPos: 'yuyeong.lastPos',
} as const;
