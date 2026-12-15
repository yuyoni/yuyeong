/** 디버그 채팅 명령 파서(순수 함수) */
export type DebugCommand =
  | { kind: 'tp'; lat: number; lon: number }
  | { kind: 'time'; hour: number | null }
  | { kind: 'speed'; mul: number }
  | { kind: 'error'; message: string };

export function parseCommand(text: string): DebugCommand | null {
  const t = text.trim();
  if (!t.startsWith('/')) return null;
  const [cmd, ...args] = t.slice(1).split(/\s+/);
  const nums = args.map(Number);
  switch (cmd) {
    case 'tp': {
      const [lat, lon] = nums;
      if (args.length < 2 || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
        return { kind: 'error', message: '사용법: /tp <lat> <lon>' };
      return { kind: 'tp', lat, lon };
    }
    case 'time': {
      if (args[0] === 'off' || args[0] === 'real') return { kind: 'time', hour: null };
      const [h] = nums;
      if (!Number.isFinite(h) || h < 0 || h > 24) return { kind: 'error', message: '사용법: /time <0-24>' };
      return { kind: 'time', hour: h };
    }
    case 'speed': {
      const [n] = nums;
      if (!Number.isFinite(n) || n <= 0 || n > 1000) return { kind: 'error', message: '사용법: /speed <n>' };
      return { kind: 'speed', mul: n };
    }
    default:
      return { kind: 'error', message: `알 수 없는 명령: /${cmd ?? ''}` };
  }
}
