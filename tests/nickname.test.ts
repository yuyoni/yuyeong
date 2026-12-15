import { describe, expect, it } from 'vitest';
import { randomNickname, sanitizeNickname } from '@/src/lib/nickname';

describe('nickname', () => {
  it('정제', () => {
    expect(sanitizeNickname('  해파리  ')).toBe('해파리');
    expect(sanitizeNickname('<b>고래</b>')).toBe('고래');
    expect(sanitizeNickname('a')).toBeNull();
    expect(sanitizeNickname('')).toBeNull();
    expect(sanitizeNickname('가나다라마바사아자차카타파하')).toBe('가나다라마바사아자차카타');
  });
  it('랜덤 닉네임은 형용사+바다생물', () => {
    expect(randomNickname(() => 0)).toBe('졸린 해파리');
    expect(sanitizeNickname(randomNickname())).not.toBeNull();
  });
});
