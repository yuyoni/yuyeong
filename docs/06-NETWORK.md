# 06. 실시간 멀티플레이 (DB 없음)

## 1. 원칙
- **아무것도 저장하지 않는다.** 위치, 채팅, 이모트는 전부 휘발성이다. 서버도 메모리 릴레이일 뿐이고 접속을 끊으면 사라진다.
- 전송은 두 가지이고 같은 `Transport` 인터페이스를 쓴다.
  - **`ws`(기본)**: Cloudflare Workers + Durable Objects 릴레이(`server/`). 무료 플랜, 메모리 전용, 회원가입 없이 쓰는 사람에게는 계정·키가 필요 없다.
  - **`p2p`(폴백)**: WebRTC(Trystero, Nostr 시그널링). 운영하는 서버 0개.
- 모드 결정(`src/net/config.ts`, 빌드 시 인라인):
  - `NEXT_PUBLIC_NET_MODE` 기본값 `ws`. `p2p`나 `off`도 받는다.
  - `ws`인데 `NEXT_PUBLIC_WS_URL`이 없거나 `ws://`·`wss://` 형식이 아니면 **p2p로 동작**한다. 그래서 서버를 배포하지 않은 정적 빌드도 그대로 멀티플레이가 된다(0번 원칙).
  - `ws` 연결이 **소켓 하나 기준으로 3회 연속**(백오프 1 → 2 → 4초) 한 번도 열리지 못하면 토스트 "서버에 연결하지 못해 P2P로 전환했어요"를 띄우고 p2p로 전환한다.
- 네트워크가 전부 실패해도 게임은 혼자 계속된다.

## 2. 공간 분할: 셀과 구독 (`net/cells.ts`)
- 셀 크기 `NET.cellDeg = 10°` → 36 × 18 = 648 셀. 셀 ID `c_{ix}_{iy}`, `ix = floor((lon + 180) / 10) mod 36`, `iy = clamp(floor((lat + 90) / 10), 0, 17)`.
- **구독(수신)**: 셀 내부의 사분면에 따라 **2×2 셀**을 구독한다. 예: 북동 사분면이면 `[현재, 동, 북, 북동]`. 경도는 wrap, 위도 끝은 중복 제거(2개일 수 있음).
- **발행(송신)**: **현재 셀 하나에만** 보낸다(`subscribeSet()`의 첫 원소).
- 구독에서 빠진 셀은 `RoomSet`이 **3초 유예 후** 나간다(경계 깜빡임 방지).
- 격리 테스트 방: `?netdebug=1&room=test`면 셀 대신 `yuyeong-test` 방 하나만 쓴다.

## 3. 식별자와 Transport 인터페이스
- **네트워크 식별 = `sessionId`**(`net/session.ts`): 탭을 열 때마다 `crypto.randomUUID()`로 새로 만들고 **메모리에만** 둔다. 같은 브라우저의 두 탭은 서로 다른 사람이다. 수신 측은 `id === 내 sessionId`인 메시지만 자기 것으로 보고 버린다.
- 프로필 id(localStorage)는 표시·외형용이고 네트워크에 보내지 않는다.

```ts
export interface Transport {
  readonly mode: 'ws' | 'p2p';
  setRooms(rooms: readonly string[], publishRoom: string): void;   // 멱등
  send(msg: NetMsg, to?: string): void;                             // publishRoom으로. to는 P2P 1:1
  onMessage(cb: (raw: unknown, from: string) => void): () => void;  // raw는 수신 측에서 검증
  onPeerLeave(cb: (from: string) => void): () => void;              // from = 경로(ws: 방 이름, p2p: `${room}:${peerId}`)
  status(): 'connected' | 'searching' | 'offline';
  rooms(): RoomDiag[];                                              // 진단 패널용
  extra(): Record<string, string>;
  dispose(): void;
}
```
- 같은 사람이 여러 경로(방)로 보일 수 있으므로 `PeerStore`는 sessionId로 합치고, 경로 집합이 비면 제거한다. 6초 동안 아무 메시지가 없어도 제거한다.

## 4. WS 구현 (`net/WsTransport.ts`)
- 구독 셀마다 소켓 하나: `${WS_URL}/cell/${room}?pub=0|1&id=${sessionId}`. 발행 셀만 `pub=1`이고 송신은 그 소켓으로만 한다. 발행 셀이 바뀌면 그 방 소켓을 `pub=1`로 다시 연다.
- 재연결 백오프 1, 2, 4, 8, 16, 30초(최대 30초). 열렸던 소켓이 끊기면 같은 백오프로 재연결한다.
- 발행 소켓이 열리기 전에 보낸 hello는 보관했다가 열리는 즉시 보낸다(첫 hello 유실 방지).

## 5. P2P 구현 (`net/P2PTransport.ts`, trystero 0.27)
- `import('trystero')`(Nostr 전략, 동적 import). 방마다 `joinRoom({ appId, relayConfig: { urls, redundancy: 5 }, turnConfig? }, room)`, 액션 하나 `makeAction('m')`로 JSON 문자열을 주고받는다(수신 측이 같은 `parseMsg`로 검증).
- 릴레이는 명시 목록(damus, nos.lol, primal, nostr.mom, relay.nostr.net, offchain.pub)으로 시작한다. **모든 방에서 피어 0명이 15초 계속되면** trystero 기본 릴레이 목록으로 바꿔 다시 join한다(그다음엔 다시 명시 목록, 교대로).
- hello 요청(`r`)에 대한 응답처럼 1:1이 필요한 메시지는 `send(data, { target: peerId })`.
- TURN(선택): `NEXT_PUBLIC_TURN_URLS`(쉼표 구분 `turn:`/`turns:`), `NEXT_PUBLIC_TURN_USERNAME`, `NEXT_PUBLIC_TURN_CREDENTIAL`. 없으면 STUN만 쓰므로 엄격한 NAT(일부 회사망·LTE 이중 NAT)에서는 연결이 안 될 수 있다. 그래서 기본값이 ws다.
- 한계: 풀 메시라 한 셀에 수십 명이 몰리면 부하가 커진다. 렌더는 가까운 24명으로 제한한다.

## 6. 메시지 프로토콜 (`net/protocol.ts`)
JSON, 짧은 필드명, 512바이트 상한. `id`는 sessionId(8~40자 `[A-Za-z0-9_-]`).

```ts
interface HelloMsg    { t: 'h'; id; n: string; c: string; ap: number; v: 1 }  // 입장 시 + 10초마다 + 새 피어를 봤을 때(1초 간격 제한)
interface HelloReqMsg { t: 'r'; id; to: string }                                // hello 없이 state가 온 피어에게 "hello 다시 보내 줘"(피어당 2초 간격)
interface StateMsg    { t: 's'; id; q; lo; la; y; h; p; vx; vy; vz; a: 0|1|2|3|4 }
interface ChatMsg     { t: 'c'; id; q; m: string }                              // ≤ 80자
interface EmoteMsg    { t: 'e'; id; q; k: 'wave'|'jump'|'heart'|'bubbles' }
interface LeaveMsg    { t: 'l'; id; x?: 1 }                                     // x:1 = 서버가 소켓 종료로 만든 leave
```
- **`ap` 비트 패킹**(`appearance.ts`의 `LOOK_BITS`): 하위부터 체형 2 · 키 3 · 피부 3 · 머리 스타일 3 · 머리색 3 · 수영복 2 · 포인트 색 3 · 눈 2 · 입 2 · 눈썹 2 · 볼터치 1 · 물안경 1 · 수영모 1(합 28비트) + 상위 4비트 태그 `0xA`. 범위 밖 인덱스는 그 필드만 기본값. 태그가 없으면 예전 시드로 보고 같은 규칙(`lookFromSeed`)으로 해석. 프로토콜 버전 `v: 2`.
- 프로필(이름·색·외형)을 저장하면 hello를 즉시 다시 보낸다. 받는 쪽은 외형이 바뀌면 0.3초 전환(작아지기 0.15초 → 새 모습 커지기 0.15초 + 거품), 첫 hello(기본 외형 → 실제 외형)는 전환 없이 바로 바꾼다.
- `q`는 보낸 사람의 단일 증가 seq(state·chat·emote 공용). 이미 처리한 seq 이하는 버린다.
- **검증(수신 측, `parseMsg`)**: 타입·범위 전부 검사. `lo ∈ [-180,180]`, `la ∈ [-78,78]`, `|y| ≤ 200`, `|h| ≤ 10`, `|p| ≤ 4`, `|v*| ≤ 250`, `a ∈ 0..4`, `n` 2~12자, `m` 1~80자, 제어·제로폭·방향 제어 문자 제거, `c`는 8색 팔레트(아니면 기본색), `ap`가 잘못되면 메시지는 살리고 `hashString(id)`로 대체. 실패 이유(`json`·`size`·`shape`·`id`·`range`·`text`)별로 드롭 카운트.
- **hello 전에 온 state**: 기본 닉네임 "…"·`hashString(id)` 외형으로 **바로 렌더**하고 hello 요청(`r`)을 보낸다.
- **x:1 leave**: 그 경로(방 소켓)만 끊는다. 셀을 옮기는 중이라 다른 방으로도 보이는 사람은 유지된다. 본인이 보낸 leave(x 없음)는 즉시 제거.
- **스팸 방지(수신 측)**: 피어별 채팅 1초 1회, 이모트 0.5초 1회, 상태 15Hz 초과분 드롭.
- **텔레포트**: 두 상태의 거리가 (순항 속도 × 시간 × 1.5 + 5u)를 넘으면 보간하지 않고 옮기고 거품 연출.
- 렌더링 보안: 닉네임·채팅은 텍스트 노드로만 렌더(`dangerouslySetInnerHTML` 금지).

## 7. 송신 (`net/NetClient.ts`, `NetSync.tsx`)
- 상태: 움직이는 중(속도 > 0.2 또는 회전 > 0.05rad) **6Hz**, 표류 중(표류 속도 > 0.15u/s) **3Hz**, 정지 **1Hz**, 백그라운드 탭 1Hz. 속도에는 표류 벡터를 포함한다.
- 백그라운드 탭은 rAF가 멈추므로 4Hz 타이머가 상태 송신을 대신한다(브라우저가 1Hz로 줄여도 6초 만료보다 짧다).
- 새 피어가 보이면 hello와 상태를 바로 보낸다(정지 1Hz를 기다리지 않음).
- 화면이 `playing`일 때만 연결한다. 메인 메뉴로 나가거나 `pagehide`/`beforeunload`면 leave를 보내고 끊는다.

## 8. 수신과 보간 (`net/interpolation.ts`, `game/peers/RemotePlayers.tsx`)
- 피어별 스냅샷 링버퍼 20개(도착 시각 기준). 렌더 시각 = `now − 180ms`. 선형 보간(yaw 최단 각도, 경도 wrap). 지리 → 로컬 변환은 보간 후.
- 스냅샷이 모자라면 마지막 속도로 **최대 400ms 외삽** 후 정지.
- 0.5초마다 거리순 정렬해 **가까운 24명**만 렌더. 400u 밖은 숨김, 80u 밖은 이름표 숨김. 6초 무응답이면 제거.
- 원격 아바타는 내 아바타와 같은 Swimmer 모델·`SwimAnimator`·자세 규칙을 쓰고, 이름표·말풍선·이모트·헤엄 소리(HRTF 패너, 로컬 대비 −6dB, 25u 안 가까운 4명)를 붙인다.

## 9. 채팅과 이모트 UX
- Enter로 입력창 열기, Enter로 전송, Esc로 취소. 보내기 제한 1초 1회.
- 내 메시지는 즉시 로컬 말풍선·로그에 표시(낙관적 반영).
- **근거리 필터(수신 측)**: 보낸 사람의 보간된 로컬 위치와 내 위치의 거리가 `CHAT.radius = 60u` 이하일 때만 표시.
- **위치를 아직 모르는 피어의 채팅**: 2초 보류한다. 그사이 상태가 오면 그 위치로 반경을 재판정하고, 2초가 지나도 위치가 없으면 버린다.
- 로그 표기 `해파리 (12m): 안녕하세요`, 말풍선 사람당 2개, 6초 + 페이드 0.8초. 로그는 메모리에 최근 30개.
- 디버그 명령(`/tp`, `/time`, `/speed`)은 전송하지 않는다.

## 10. HUD와 진단
- HUD: "주변 N명" + 상태 점(초록 = 연결·피어 있음 / 노랑 = 연결 중·찾는 중 / 회색 = 오프라인).
- `?netdebug=1` 진단 패널(`ui/NetDebugPanel.tsx`): 모드(요청·실제·사유), 서버 URL, APP_ID, sessionId, 프로필 id, 방 목록(발행 표시·상태·방별 피어 수), 전송 계층 상세(ws: 실패 횟수·마지막 오류 / p2p: 릴레이 소켓 상태, 피어 연결·ICE 상태, 후보 종류 host/srflx/relay), 피어 목록(hello 여부·스냅샷 수·마지막 수신), 보류 채팅 수, 드롭 이유별 카운트, 최근 송수신 20개. 콘솔에는 `[net]` 접두어로 로그.
- `?netdebug=1`이면 `window.__yy.net`(NetClient)도 열린다.

## 11. Cloudflare 릴레이 서버 — `server/`
무료 플랜에서 Durable Objects를 쓸 수 있다. SQLite 백엔드 클래스로 만들지만(`new_sqlite_classes`) **저장 API는 호출하지 않는다** = 메모리 전용 릴레이.

```
Worker fetch
  GET /health                              → "yuyeong-relay ok"
  GET /cell/:cellId?pub=0|1&id=<sessionId> (Upgrade: websocket)
      셀 ID·sessionId 형식, Origin(ALLOWED_ORIGINS) 검사 → env.CELLS.idFromName(cellId)
OceanCell (Durable Object, Hibernation WebSocket API)
  - ctx.acceptWebSocket(ws), serializeAttachment({ id, pub }), 셀당 200 소켓 초과면 close 1013
  - webSocketMessage: 레이트 리밋(소켓당 1초 10개) → 판정(바이너리·512바이트 초과·pub=0 송신·JSON 오류·모양·id 사칭·x 필드) → 같은 셀의 다른 소켓에 그대로 브로드캐스트
  - webSocketClose / webSocketError: { t:'l', id, x:1 } 브로드캐스트
```
- `ALLOWED_ORIGINS`(쉼표 구분, `https://*.vercel.app` 같은 와일드카드 서브도메인 허용, 빈 값이면 전부 거절). 기본값은 `server/wrangler.toml`의 `[vars]`.
- 배포: `npm run server:deploy` → 프론트 환경변수 `NEXT_PUBLIC_NET_MODE=ws`, `NEXT_PUBLIC_WS_URL=wss://yuyeong-relay.<계정>.workers.dev`.
- 무료 한도: 수신 WebSocket 메시지는 20:1로 요청 수에 반영된다. 움직이는 플레이어 1명 ≈ 6msg/s ≈ 21,600msg/h ≈ 1,080요청/h → 일일 무료 요청 10만 기준 하루 약 90 플레이어·시간(정지 시간이 많으면 더 늘어남). 한도를 넘으면 연결이 실패하고 클라이언트가 자동으로 p2p로 폴백한다.

## 12. 테스트
- `tests/net.test.ts`: 셀 계산·2×2 사분면·날짜변경선 wrap·극지방 중복 제거·3초 유예, 메시지 검증(정상/드롭 이유)·makeState 반올림, 송신 주기, 보간·yaw 최단각·경도 wrap·외삽 400ms 한계·텔레포트, sessionId 자기 필터링, hello 없는 피어 즉시 렌더 + hello 요청, seq·채팅 레이트, 채팅 보류 후 재판정/만료, x:1 leave, 6초 만료, 15Hz 제한, 설정 해석, 백오프, 가까운 24명 선택.
- `tests/server.test.ts`: relay 순수 로직(Origin 와일드카드, 셀 ID, 레이트 리밋, 메시지 판정) + **Miniflare 통합**(esbuild로 `server/src/index.ts` 번들 → workerd에서 DO 실행): 같은 셀 브로드캐스트(자기·다른 셀 제외), 잘못된 메시지·사칭·읽기 전용 드롭, 15개 중 10개만 전달, 소켓 종료 시 x:1 leave, Origin·셀·id 거절.
- 수동(2026-12-16 확인): `npm run server:dev` + `NEXT_PUBLIC_WS_URL=ws://localhost:8787 npm run dev`
  - 같은 브라우저 두 탭 + 시크릿 창: 마지막 입수 후 0.3초 안에 서로 보임(hello·위치 포함), 채팅·이모트 전달, 닫은 탭은 0.3초 안에 사라짐(leave). leave가 유실돼도 6초 만료.
  - 릴레이를 끈 상태: 약 3초 뒤 P2P 전환 토스트, 두 창이 P2P로 약 5.5초 만에 연결(host 후보).

## 바다·하늘 / 우주 분리
- 바다와 하늘은 같은 10° 셀 방(내 위치 2×2 구독, 현재 셀 발행)을 쓴다.
- 우주는 `SPACE_ROOM` 하나만 구독·발행한다(`cells.realmRooms`). 바다 셀과 섞지 않는다.
- 세계를 옮길 때(`NetClient.setRealm`): 지금 방에 leave를 보내고, 내 화면의 사람 목록을 비운 뒤, 유예 없이 새 방으로 옮겨 hello를 보낸다.
- 옮기는 순간 늦게 도착한 다른 세계의 상태 메시지(바다 `s` / 우주 `S`)는 버린다(`stateFitsRealm`, 진단 drop 사유 `realm`).
- HUD 인원: 바다·하늘 `주변 N명`, 우주 `우주 N명`.
