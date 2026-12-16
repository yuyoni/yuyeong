'use client';
import { useRealm } from './realm';

/** 바다 ↔ 우주 전환 때 화면을 검게 덮는다 */
export function RealmFade() {
  const fading = useRealm((s) => s.fading);
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-[60] bg-black transition-opacity duration-500"
      style={{ opacity: fading ? 1 : 0 }}
    />
  );
}
