const ADJ = ['졸린', '신난', '수줍은', '용감한', '느긋한', '반짝이는', '배고픈', '조용한', '명랑한', '꿈꾸는', '헤엄치는', '다정한'];
const SEA = ['해파리', '고래', '돌고래', '거북이', '해달', '문어', '물범', '가오리', '해마', '불가사리', '산호', '정어리'];

export function randomNickname(rand: () => number = Math.random): string {
  return `${ADJ[Math.floor(rand() * ADJ.length)]} ${SEA[Math.floor(rand() * SEA.length)]}`;
}

// 제어문자, 제로폭 문자, 양방향 제어문자
const CONTROL_RE = new RegExp('[\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2066-\\u2069]', 'g');

/** 제어문자 제거 */
export function stripControl(s: string): string {
  return s.replace(CONTROL_RE, '');
}

/** 앞뒤 공백 제거, HTML 태그 제거, 2~12자. 유효하지 않으면 null */
export function sanitizeNickname(raw: string): string | null {
  const s = stripControl(raw.replace(/<[^>]*>/g, ''))
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const chars = Array.from(s);
  if (chars.length < 2) return null;
  return chars.slice(0, 12).join('');
}
