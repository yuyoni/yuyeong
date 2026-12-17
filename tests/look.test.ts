import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LOOK, LOOK_BITS, LOOK_RANGES, appearanceFromAp, appearanceFromSeed, heightFromStep, isPackedLook, lookFromSeed, lookToAppearance,
  packLook, sanitizeLook, unpackLook, type Look,
} from '@/src/game/player/appearance';
import { hotkeyAction } from '@/src/ui/panelControl';

vi.mock('@/src/lib/storage', () => ({ storage: { getJSON: () => null, setJSON: () => {}, get: () => null, set: () => {} }, STORAGE_KEYS: { profile: 'p' } }));
const { migrateProfile } = await import('@/src/store/game');

describe('외형 비트 패킹', () => {
  it('비트폭 합계 28 + 태그 4 = 32, 모든 범위가 비트폭 안', () => {
    expect(LOOK_BITS.reduce((a, [, b]) => a + b, 0)).toBe(28);
    for (const [k, bits] of LOOK_BITS) if (k in LOOK_RANGES) expect(LOOK_RANGES[k as keyof typeof LOOK_RANGES]).toBeLessThanOrEqual(2 ** bits);
  });
  it('왕복: unpack(pack(x)) = x, 태그 0xA', () => {
    for (let s = 1; s < 500; s++) {
      const l = lookFromSeed(s * 2654435761);
      const ap = packLook(l);
      expect(ap).toBeGreaterThanOrEqual(0);
      expect(ap).toBeLessThan(2 ** 32);
      expect(isPackedLook(ap)).toBe(true);
      expect(unpackLook(ap)).toEqual(l);
    }
  });
  it('범위 밖 인덱스는 그 필드만 기본값', () => {
    // body 비트(0..1)를 3으로, 머리 스타일(8..10)을 7로
    const ap = (packLook({ ...DEFAULT_LOOK, skin: 4 }) | 0b11 | (0b111 << 8)) >>> 0;
    const l = unpackLook(ap);
    expect(l.body).toBe(DEFAULT_LOOK.body);
    expect(l.hairStyle).toBe(DEFAULT_LOOK.hairStyle);
    expect(l.skin).toBe(4);
  });
  it('태그 없는 값은 예전 시드: 같은 모습(키는 8단계로 반올림)', () => {
    for (const seed of [1, 42, 123456789, 0x9fffffff]) {
      const old = appearanceFromSeed(seed);
      const now = appearanceFromAp(seed);
      // 예전 시드엔 수영모 로고가 없다(null)
      expect({ ...now, height: 0 }).toEqual({ ...old, height: 0, capLogo: null });
      expect(Math.abs(now.height - old.height)).toBeLessThanOrEqual(0.16 / 14 + 1e-9);
    }
  });
  it('저장값 검증: 잘못된 필드는 기본값, 객체가 아니면 null', () => {
    expect(sanitizeLook('x')).toBeNull();
    const l = sanitizeLook({ body: 9, skin: 2, hairColor: 1.5, cap: 'yes', goggles: false }) as Look;
    expect(l.body).toBe(DEFAULT_LOOK.body);
    expect(l.skin).toBe(2);
    expect(l.hairColor).toBe(DEFAULT_LOOK.hairColor);
    expect(l.cap).toBe(DEFAULT_LOOK.cap);
    expect(l.goggles).toBe(false);
  });
  it('lookToAppearance: 인덱스 → 값', () => {
    const a = lookToAppearance({ ...DEFAULT_LOOK, hairColor: 7, height: 7, cap: true });
    expect(a.hairColor).toBe('#FF9CC8');
    expect(a.height).toBeCloseTo(heightFromStep(7));
    expect(a.swimCap).toBe(true);
  });
});

describe('프로필 마이그레이션', () => {
  const id = () => 'new-id';
  it('예전 ap 시드 → 같은 모습의 look, 다시 저장', () => {
    const { profile, changed } = migrateProfile({ id: 'a', name: '고래', color: '#FF7A6B', ap: 42 } as never, id);
    expect(profile.look).toEqual(lookFromSeed(42));
    expect(changed).toBe(true);
    expect('ap' in profile).toBe(false);
  });
  it('look이 있으면 그대로, 저장 안 함', () => {
    const look = { ...DEFAULT_LOOK, skin: 5 };
    const { profile, changed } = migrateProfile({ id: 'a', name: '고래', color: '#FF7A6B', look }, id);
    // 로고 필드가 없던 저장값은 0으로 채워진다(외형 키는 같다)
    expect(profile.look).toEqual({ ...look, capLogo: 0 });
    expect(changed).toBe(false);
  });
  it('저장값 없음 → 새 프로필', () => {
    const { profile, changed } = migrateProfile(null, id);
    expect(profile.id).toBe('new-id');
    expect(changed).toBe(true);
  });
});

it('K = 캐릭터 패널', () => {
  expect(hotkeyAction('KeyK', { map: false, passport: false, settings: false, home: false, character: false, dex: false, catch: false, chat: false })).toEqual({ kind: 'toggle', panel: 'character' });
});
