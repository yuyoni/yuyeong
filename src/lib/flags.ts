/** ISO A2 → 국기 이모지. 없거나 형식이 다르면 🌐 */
export function flagEmoji(a2: string | undefined | null): string {
  if (!a2 || !/^[A-Za-z]{2}$/.test(a2)) return '🌐';
  const up = a2.toUpperCase();
  return String.fromCodePoint(0x1f1e6 + up.charCodeAt(0) - 65, 0x1f1e6 + up.charCodeAt(1) - 65);
}
