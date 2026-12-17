/**
 * 브라우저 음성 합성(SpeechSynthesis) 목소리 고르기. 음성 파일·외부 API 없이 기기에 있는 한국어 목소리를 쓴다.
 * 기기마다 목소리 목록이 다르다(브라우저 getVoices 기준):
 *  - macOS(크롬·사파리): 유나(여), Sandy·Shelley·Flo·Grandma(여), Eddy·Reed·Rocko·Grandpa(남)
 *  - 윈도우 엣지: InJoon·Hyunsu·BongJin·GookMin(남, Natural), SunHi·JiMin·SeoHyeon(여)
 *  - 안드로이드 구글 TTS: ko-kr-x-koc/kod(남), koa/kob(여)
 * 남자 목소리가 하나도 없는 기기(예: 윈도우 크롬은 여자 목소리만)에서는 가장 낮은 음높이로 대신한다.
 */
import { useSettings } from '@/src/store/settings';

export type VoiceKind = 'male' | 'female';

/** 이름으로 알 수 있는 남자 한국어 목소리(앞쪽일수록 우선: 자연스러운 것 먼저) */
const MALE = [/injoon/i, /hyunsu/i, /bongjin/i, /gookmin/i, /\breed\b/i, /\beddy\b/i, /\brocko\b/i, /minsu/i, /jian/i, /x-kod/i, /x-koc/i, /grandpa/i, /\bmale\b/i, /남성|남자/];
const FEMALE = [/sunhi/i, /jimin/i, /seohyeon/i, /yuna|유나/i, /sandy/i, /shelley/i, /\bflo\b/i, /heami/i, /google/i, /x-kob/i, /x-koa/i, /female|여성|여자/];

export interface VoiceLike {
  name: string;
  lang: string;
  voiceURI?: string;
}

const isKo = (v: VoiceLike) => v.lang.toLowerCase().replace('_', '-').startsWith('ko');
const rank = (v: VoiceLike, list: RegExp[]) => {
  const s = `${v.name} ${v.voiceURI ?? ''}`;
  const i = list.findIndex((re) => re.test(s));
  return i < 0 ? Infinity : i;
};

/**
 * 한국어 목소리 중 원하는 성별을 고른다(순수, 테스트 대상).
 * exact = 원하는 성별을 찾았는지(못 찾으면 다른 한국어 목소리를 돌려주고 false)
 */
export function pickVoice<T extends VoiceLike>(voices: readonly T[], kind: VoiceKind): { voice: T | null; exact: boolean } {
  const ko = voices.filter(isKo);
  const want = kind === 'male' ? MALE : FEMALE;
  const other = kind === 'male' ? FEMALE : MALE;
  let best: T | null = null;
  let bestRank = Infinity;
  for (const v of ko) {
    // 반대 성별로 확실한 이름은 건너뛴다(예: 'Google 한국의'는 여자)
    const r = rank(v, want);
    if (r < bestRank && !(r === Infinity && rank(v, other) < Infinity)) {
      best = v;
      bestRank = r;
    }
  }
  if (best && bestRank < Infinity) return { voice: best, exact: true };
  // 원하는 성별이 없다: 성별을 모르는 한국어 목소리 → 아무 한국어 목소리
  const unknown = ko.find((v) => rank(v, other) === Infinity);
  return { voice: unknown ?? ko[0] ?? null, exact: false };
}

/**
 * 말하기. kind의 목소리가 없으면 pitch를 더 낮추거나(남) 높여서(여) 비슷하게 들리게 한다.
 * pitch·rate는 원하는 목소리를 찾았을 때 값.
 */
export function speak(text: string, opts: { kind: VoiceKind; pitch: number; rate?: number; delayMs?: number }): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const st = useSettings.getState();
  const vol = (st.volMaster / 100) * (st.volSfx / 100);
  if (vol <= 0.01) return;
  window.setTimeout(() => {
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ko-KR';
      const { voice, exact } = pickVoice(window.speechSynthesis.getVoices(), opts.kind);
      if (voice) u.voice = voice;
      u.pitch = exact ? opts.pitch : opts.kind === 'male' ? Math.min(opts.pitch, 0.1) : Math.max(opts.pitch, 1.6);
      u.rate = opts.rate ?? 1;
      u.volume = Math.min(1, vol);
      window.speechSynthesis.speak(u);
    } catch {
      /* 음성 합성 실패는 무시 */
    }
  }, opts.delayMs ?? 0);
}

// 크롬은 목소리 목록을 비동기로 채운다: 미리 한 번 불러 두면 첫 대사부터 고른 목소리가 나온다
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  try {
    window.speechSynthesis.getVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', () => window.speechSynthesis.getVoices());
  } catch {
    /* 무시 */
  }
}
