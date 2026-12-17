import { describe, expect, it } from 'vitest';
import { isDexList, recordDex } from '@/src/store/dex';

describe('바다생물 도감 기록', () => {
  it('처음이면 추가, 다시 잡으면 횟수 +1과 최대 크기', () => {
    const a = recordDex([], 'anchovy', 9.34, 'catch', 1000);
    expect(a.isNew).toBe(true);
    expect(a.list).toEqual([{ id: 'anchovy', at: 1000, count: 1, best: 9.3, how: 'catch' }]);
    const b = recordDex(a.list, 'anchovy', 12, 'catch', 2000);
    expect(b.isNew).toBe(false);
    expect(b.isRecord).toBe(true);
    expect(b.list[0]).toMatchObject({ count: 2, best: 12, at: 1000 });
    const c = recordDex(b.list, 'anchovy', 8, 'catch', 3000);
    expect(c.isRecord).toBe(false);
    expect(c.list[0].best).toBe(12);
    // 원본은 바뀌지 않는다
    expect(a.list[0].count).toBe(1);
  });

  it('저장값 검증', () => {
    expect(isDexList([{ id: 'x', at: 1, count: 1, best: 3, how: 'encounter' }])).toBe(true);
    expect(isDexList([{ id: 'x', at: 1, count: 1, best: 3, how: 'eat' }])).toBe(false);
    expect(isDexList({})).toBe(false);
  });
});
