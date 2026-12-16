# 06. 실시간 멀티플레이 (DB 없음)

## 1. 원칙
- **아무것도 저장하지 않는다.** 위치, 채팅, 이모트는 전부 휘발성이다. 접속을 끊으면 사라진다.
- 기본 전송은 **P2P(WebRTC)**다. 피어 탐색(시그널링)만 공개 Nostr 릴레이를 쓰고, 실제 데이터는 브라우저끼리 직접 주고받는다(Trystero 기본 전략). 내가 운영하는 서버는 0개이고 계정이나 API 키도 없다.
- 선택 모드로 Cloudflare Workers + Durable Objects 서버 구현(`ws`)도 둔다(Phase 10). 둘 다 같은 `Transport` 인터페이스를 쓴다.
- 네트워크가 전부 실패해도 게임은 혼자 계속된다.

## 2. 공간 분할: 셀과 구독
- 셀 크기 `NET.cellDeg = 10°` → 36 × 18 = 648 셀.
- 셀 ID: `c_{ix}_{iy}`, `ix = floor((lon + 180) / 10) mod 36`, `iy = clamp(floor((lat + 90) / 10), 0, 17)`.
- **구독(수신)**: 플레이어가 셀 내부의 어느 사분면에 있는지에 따라 **2×2 셀**을 구독한다.
  - 예: 셀의 북동 사분면이면 `[현재, 동쪽, 북쪽, 북동]`. 경도는 wrap, 위도 끝은 중복을 제거한다(구독 셀이 2개일 수 있음).
  - 그래서 경계 근처의 이웃 셀 사람도 항상 보인다(최소 5° 거리까지 보장. 렌더 컬링 거리 400u ≈ 0.4°보다 훨씬 넉넉하다).
- **발행(송신)**: 내 **현재 셀 하나에만** 보낸다. 근처 사람은 2×2 구독으로 내 셀을 이미 듣고 있으므로 이것으로 충분하다. 이렇게 하면 트래픽이 4배로 늘지 않는다.
- 구독 집합이 바뀌면 새 셀에 join하고, 빠진 셀은 **3초 유예 후** leave한다(경계를 오갈 때 생기는 깜빡임 방지).
- `cells.ts`의 순수 함수: `cellOf(geo)`, `subscribeSet(geo): string[]`. 날짜변경선, 극지방 테스트를 작성한다.

## 3. Transport 인터페이스 (`net/Transport.ts`)
```ts
export type PeerId = string;   // 프로필 id(UUID). 트랜스포트 내부 id와 별개
export interface Transport {
  readonly mode: 'p2p' | 'ws' | 'off';
  setRooms(roomIds: string[], publishRoom: string): void;   // 멱등
  publish(msg: OutMsg): void;                               // publishRoom으로만
  onMessage(cb: (msg: InMsg, from: string /*transport peer id*/) => void): () => void;
  onPeerLeave(cb: (transportPeerId: string) => void): () => void;
  status(): 'connected' | 'searching' | 'offline';
  dispose(): void;
}
```
- 같은 피어가 여러 방에 동시에 있을 수 있으므로 **`PeerId`(프로필 id)로 중복을 제거**한다. 메시지마다 `seq`를 붙여 이미 처리한 seq 이하는 버린다.
- 한 피어의 모든 transport id가 leave되면 피어를 제거한다. 6초 동안 메시지가 없어도 제거한다.

## 4. P2P 구현 (`net/P2PTransport.ts`, trystero)
```ts
import { joinRoom } from 'trystero';                  // 기본 전략: Nostr
const config = { appId: process.env.NEXT_PUBLIC_APP_ID ?? 'yuyeong-v1' };
const room = joinRoom(config, roomId);
const [sendState, getState] = room.makeAction<StateMsg>('s');   // 액션 이름은 짧게(12바이트 제한)
const [sendChat,  getChat ] = room.makeAction<ChatMsg>('c');
const [sendEmote, getEmote] = room.makeAction<EmoteMsg>('e');
const [sendHello, getHello] = room.makeAction<HelloMsg>('h');
room.onPeerJoin(peerId => sendHello(myHello, peerId));         // 새로 온 사람에게 내 프로필 1:1 전송
room.onPeerLeave(peerId => ...);
```
- 설치된 trystero 버전의 실제 API(`makeAction` 반환 형태, 액션 이름 길이 제한, `selfId`)를 README와 타입으로 확인해서 맞춘다.
- 방마다 액션 세트를 만들고, `publish`는 `publishRoom`의 액션으로만 보낸다.
- 연결 상태: 아무 방에서든 피어가 1명 이상이면 `connected`. join 후 피어가 0명이면 `searching`(Nostr 릴레이 연결 자체가 실패하면 `offline`).
- **한계 (README에 명시)**: 풀 메시 구조라 한 셀에 수십 명이 몰리면 부하가 커진다. 그래서 4절 보조 규칙을 둔다:
  - 한 방에서 연결된 피어가 30명을 넘으면 그 방의 `s` 수신 처리를 가까운 24명으로 제한하고, 송신 주기를 4Hz로 낮춘다.
  - 기업망처럼 NAT가 엄격한 환경에서는 연결이 안 될 수 있다. 이 경우 혼자 헤엄친다(TURN 서버는 유료라서 쓰지 않음).

## 5. 메시지 프로토콜 (`net/protocol.ts`)
JSON을 쓴다(작고 디버깅이 쉬움). 필드명은 짧게 줄인다.

```ts
// 프로필(접속 시 1:1, 이후 30초마다 브로드캐스트)
interface HelloMsg { t: 'h'; id: string; n: string; c: string; ap?: number; v: 1 }   // ap: 아바타 외형 시드(32비트 부호 없는 정수)
// 상태(움직이는 중 6Hz, 정지 1Hz)
interface StateMsg {
  t: 's'; id: string; q: number;          // seq
  lo: number; la: number;                 // 소수 6자리로 반올림(≈0.1m)
  y: number;                              // 소수 2자리
  h: number; p: number;                   // yaw, pitch (라디안, 소수 3자리)
  vx: number; vy: number; vz: number;     // 로컬 속도(소수 2자리). 보간과 애니메이션용
  a: 0|1|2|3|4;                           // 영법 상태 tread/freestyle/dive/float/cruise
}
interface ChatMsg  { t: 'c'; id: string; q: number; m: string }               // ≤ 80자
interface EmoteMsg { t: 'e'; id: string; q: number; k: 'wave'|'jump'|'heart'|'bubbles' }
```
- **검증(수신 측)**: 타입 가드로 전부 검사한다. `lo ∈ [-180,180]`, `la ∈ [-78,78]`, `|y| ≤ 200`, `n` 2~12자, `c`는 8색 팔레트 중 하나(아니면 기본색), `m` 길이 ≤ 80, 제어문자 제거. 실패하면 무시한다.
- **`ap`(외형 시드)**: `0 ≤ ap ≤ 2^32−1` 정수만 받는다(`parseSeed`). 없거나 잘못된 값이면 메시지 전체를 버리지 않고 `hashString(id)`로 대체한다(옛 버전 클라이언트와 호환). 같은 시드는 모든 화면에서 같은 모습(`appearanceFromSeed`).
- **렌더링 보안**: 닉네임과 채팅은 항상 텍스트 노드로만 렌더링한다(`dangerouslySetInnerHTML` 금지).
- **스팸 방지(수신 측)**: 피어별로 채팅 1초 1회, 이모트 0.5초 1회, 상태 15Hz 초과분은 드롭한다.
- **텔레포트 방지 연출**: 연속된 두 상태의 거리가 (속도 상한 × 시간 × 1.5)를 넘으면 보간하지 않고 즉시 이동시키고, 거품 이펙트를 낸다(공유 링크 입수, 디버그 `/tp` 대응).

## 6. 송신 (`NetSync.ts`)
- 움직이는 중(속도 > 0.2 또는 회전 변화 > 0.05rad)이면 6Hz, 아니면 1Hz로 송신한다. 입력이 없어도 바람 표류로 위치가 변하고 있으면(표류 속도 > 0.15u/s) 3Hz.
- 탭이 백그라운드면 1Hz.
- 화면 상태가 `playing`일 때만 연결한다. 시작 화면에서는 선택적으로 "지금 바다에 약 N명"을 위해 출발 해변 셀에만 수신 전용으로 join한다(발행 없음).

## 7. 수신과 보간 (`interpolation.ts`)
- 피어별 스냅샷 링버퍼(최근 20개, 도착 시각 기준).
- 렌더 시각 = `now - NET.interpDelayMs(180ms)`. 두 스냅샷 사이를 선형 보간하고(yaw는 최단 각도 slerp), 지리 좌표 → 로컬 좌표는 **보간 후에** 변환한다.
- 스냅샷이 모자라면(패킷 손실) 마지막 속도로 최대 400ms까지 외삽하고, 그다음은 정지한다.
- 경도 보간은 wrap을 고려한다(179.9 ↔ -179.9).
- 피어 정렬: 매 0.5초 거리순으로 정렬해서 상위 24명만 렌더한다. 거리 > 400u는 숨기고, > 80u는 이름표를 숨긴다.

## 8. 채팅과 이모트 UX
- Enter로 입력창 열기, Enter로 전송, Esc로 취소. 입력 중에는 이동 키를 막는다.
- 내 메시지도 즉시 로컬 말풍선과 로그에 표시한다(낙관적 반영). 내 메시지는 거리와 무관하게 항상 보인다.
- **근거리 필터(수신 측, `net/chatProximity.ts`)**: 채팅은 셀 단위로 브로드캐스트되지만, 받은 쪽은 보낸 사람의 **보간된 로컬 위치**와 내 위치의 3D 거리가 `CHAT.radius = 60`m 이하일 때만 로그·말풍선에 표시한다(`receiveChat(peerId, name, color, text, senderPos)`). 아직 상태를 한 번도 받지 못한 피어(위치 모름)의 채팅은 버린다. 서버·추가 메시지 없이 수신 측 판정만으로 끝난다.
- 로그 표기: `해파리 (12m): 안녕하세요`(거리는 받은 순간 기준, 반올림).
- 말풍선: 사람당 최대 2개, 6초 + 페이드 1초(`BubbleStacks`).
- 로그는 메모리에만 최근 30개. 새로고침하면 사라진다(DB 없음).
- 디버그 명령(`?debug=1`): `/tp lat lon`, `/time h`, `/speed n`은 전송하지 않고 로컬에서 처리한다.

## 9. (선택) Cloudflare 서버 모드 — `server/`

무료 플랜에서 Durable Objects를 쓸 수 있다(SQLite 백엔드 클래스로 생성해야 하지만 **저장 API는 호출하지 않는다** = 메모리 전용 릴레이). 웹소켓 수신 메시지는 과금 계산 시 20:1 비율로 요청 수에 반영되고, 무료 플랜 일일 요청 한도를 넘으면 그날은 요청이 실패한다.

### 9.1 구조
```
Worker (fetch)
  GET /cell/:cellId  (Upgrade: websocket)  →  env.CELLS.idFromName(cellId) → OceanCell DO
OceanCell (Durable Object, Hibernation WebSocket API)
  - ctx.acceptWebSocket(ws), ws.serializeAttachment({ id, name, color, canPublish })
  - webSocketMessage(ws, data): 검증 → 같은 셀의 다른 소켓에 브로드캐스트
  - webSocketClose / webSocketError: { t:'l', id } 브로드캐스트
```
- 클라이언트는 구독하는 2×2 셀마다 WebSocket을 하나씩 연다. **발행 셀 소켓으로만 송신**하고, 나머지는 수신 전용이다(쿼리 `?pub=0`이면 서버도 그 소켓의 송신을 무시).
- `wrangler.toml`:
  ```toml
  name = "yuyeong-relay"
  main = "src/index.ts"
  compatibility_date = "<생성 시점 날짜>"
  [[durable_objects.bindings]]
  name = "CELLS"
  class_name = "OceanCell"
  [[migrations]]
  tag = "v1"
  new_sqlite_classes = ["OceanCell"]
  ```
- 서버 측 제한: 소켓당 초당 메시지 10개 초과분 드롭, 메시지 크기 512바이트 초과면 드롭, 셀당 동시 접속 200 초과면 거절(close 1013).
- Origin 검사: 환경변수 `ALLOWED_ORIGINS`(쉼표 구분)에 없는 Origin이면 거절.
- 배포: `npm run server:deploy` → 프론트에 `NEXT_PUBLIC_NET_MODE=ws`, `NEXT_PUBLIC_WS_URL=wss://yuyeong-relay.<계정>.workers.dev`.
- README에 무료 한도 계산을 적는다: 움직이는 플레이어 1명 ≈ 6msg/s ≈ 21,600msg/h. 20:1 비율이면 시간당 약 1,080요청이므로, 일일 무료 요청 한도 기준으로 하루 약 90 플레이어·시간 규모다(정지 시간이 많으면 더 늘어남). 한도를 넘으면 자동으로 P2P 폴백한다(`WsTransport`가 연결 실패 3회 시 `P2PTransport`로 전환).

## 10. 테스트
- `cells.test.ts`: 셀 계산, 사분면별 2×2, wrap, 극지방 중복 제거.
- `protocol.test.ts`: 정상/비정상 메시지 검증, 문자열 정제.
- `interpolation.test.ts`: 보간, 외삽 한계, 경도 wrap 보간.
- `chatProximity.test.ts`: 반경 필터(60m 경계, 위치 모름, NaN), 로그 표기, 말풍선 스택(2개)과 만료(6초+1초).
- 수동: 같은 브라우저의 일반 창 + 시크릿 창 두 개로 `/?lat=35.156&lon=129.165&debug=1` 접속 → 10초 안에 서로 보여야 한다.
