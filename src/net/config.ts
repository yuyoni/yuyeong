/**
 * 네트워크 설정(빌드 시 NEXT_PUBLIC_* 인라인). 06 문서 1·9절.
 *  - NEXT_PUBLIC_NET_MODE: 'ws'(기본) | 'p2p' | 'off'
 *  - NEXT_PUBLIC_WS_URL: Cloudflare 릴레이 주소(wss://…workers.dev). 없으면 ws 모드여도 p2p로 자동 폴백
 *  - NEXT_PUBLIC_APP_ID: P2P 네임스페이스(기본 'yuyeong-v1')
 *  - NEXT_PUBLIC_TURN_URLS / _USERNAME / _CREDENTIAL: (선택) P2P용 TURN. 없으면 STUN만
 */
export type NetMode = 'ws' | 'p2p' | 'off';

export interface NetEnv {
  mode?: string;
  wsUrl?: string;
  appId?: string;
  turnUrls?: string;
  turnUser?: string;
  turnCred?: string;
}

export interface NetConfig {
  /** 실제로 쓸 모드 */
  mode: NetMode;
  /** 빌드에 박힌 요청 모드(진단용) */
  requested: string;
  wsUrl: string;
  appId: string;
  turn: { urls: string[]; username?: string; credential?: string } | null;
  /** 요청과 다른 모드가 된 이유(진단용) */
  note: string;
}

/** 순수: 환경값 → 설정. 기본 ws, WS_URL이 없거나 형식이 틀리면 p2p */
export function resolveNetConfig(env: NetEnv): NetConfig {
  const requested = (env.mode ?? '').trim() || 'ws';
  const wsUrl = (env.wsUrl ?? '').trim().replace(/\/+$/, '');
  const appId = (env.appId ?? '').trim() || 'yuyeong-v1';
  const turnUrls = (env.turnUrls ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^turns?:/.test(s));
  const turn = turnUrls.length > 0 ? { urls: turnUrls, username: env.turnUser || undefined, credential: env.turnCred || undefined } : null;
  let mode: NetMode;
  let note = '';
  if (requested === 'off') mode = 'off';
  else if (requested === 'p2p') mode = 'p2p';
  else {
    if (requested !== 'ws') note = `알 수 없는 NET_MODE "${requested}" → ws로 처리`;
    if (/^wss?:\/\/[^\s/]+/.test(wsUrl)) mode = 'ws';
    else {
      mode = 'p2p';
      note = wsUrl ? `WS_URL 형식 오류(${wsUrl}) → p2p` : 'WS_URL 없음 → p2p';
    }
  }
  return { mode, requested, wsUrl, appId, turn, note };
}

/** 빌드 값. Next가 인라인하도록 process.env.NEXT_PUBLIC_*를 리터럴로 참조한다 */
export const netConfig: NetConfig = resolveNetConfig({
  mode: process.env.NEXT_PUBLIC_NET_MODE,
  wsUrl: process.env.NEXT_PUBLIC_WS_URL,
  appId: process.env.NEXT_PUBLIC_APP_ID,
  turnUrls: process.env.NEXT_PUBLIC_TURN_URLS,
  turnUser: process.env.NEXT_PUBLIC_TURN_USERNAME,
  turnCred: process.env.NEXT_PUBLIC_TURN_CREDENTIAL,
});
