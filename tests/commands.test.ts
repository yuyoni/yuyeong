import { describe, expect, it } from 'vitest';
import { parseCommand } from '@/src/lib/commands';

describe('parseCommand', () => {
  it('일반 문장은 명령이 아니다', () => expect(parseCommand('안녕')).toBeNull());
  it('/tp', () => {
    expect(parseCommand('/tp 30 179.9')).toEqual({ kind: 'tp', lat: 30, lon: 179.9 });
    expect(parseCommand('/tp 30')?.kind).toBe('error');
    expect(parseCommand('/tp 95 0')?.kind).toBe('error');
  });
  it('/time, /speed', () => {
    expect(parseCommand('/time 19')).toEqual({ kind: 'time', hour: 19 });
    expect(parseCommand('/time off')).toEqual({ kind: 'time', hour: null });
    expect(parseCommand('/speed 25')).toEqual({ kind: 'speed', mul: 25 });
    expect(parseCommand('/speed -1')?.kind).toBe('error');
  });
});

describe('weather 명령', () => {
  it('/weather 모드 파싱', () => {
    expect(parseCommand('/weather storm')).toEqual({ kind: 'weather', mode: 'storm' });
    expect(parseCommand('/weather auto')).toEqual({ kind: 'weather', mode: 'auto' });
    expect(parseCommand('/weather snow')?.kind).toBe('error');
  });
});
