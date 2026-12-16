/**
 * 네트워크 식별자: 탭(페이지 로드)마다 새로 만드는 sessionId. 메모리 전용(저장하지 않음).
 * 같은 브라우저의 두 탭도 서로 다른 사람으로 보인다. 프로필 id(localStorage)는 표시·외형용으로만 쓴다.
 */
function newSessionId(): string {
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  // 오래된 브라우저 폴백(보안 용도 아님)
  let s = '';
  for (let i = 0; i < 32; i++) s += Math.floor(Math.random() * 16).toString(16);
  return s;
}

export const sessionId: string = newSessionId();
