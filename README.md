# 유영 (YUYEONG)

실제 지구 바다 지도 위를 3D로 헤엄치며 다른 사람들과 실시간으로 만나는 웹.
회원가입·DB·API 키 없이, 정적 파일만으로 동작한다.

> 스크린샷 자리: `npm run shots`(결과는 `debug-shots/`, gitignore)로 만들 수 있다.

## 실행

```bash
pnpm install          # 패키지 매니저는 pnpm만 사용(package.json의 packageManager)
npm run dev           # http://localhost:3000
```

| 명령 | 내용 |
|---|---|
| `npm run dev` | 개발 서버 |
| `npm run build` | 정적 export → `out/` |
| `npm run start` | `out/`을 로컬에서 서빙(`npx serve out`) |
| `npm run typecheck && npm run lint && npm run test` | 타입·린트·단위 테스트(서버 통합 테스트 포함) |
| `npm run world` | 지도 데이터 재생성(아래) |
| `npm run server:dev` / `npm run server:deploy` | 실시간 릴레이 서버 로컬 실행 / 배포 |

디버그: `?debug=1`(FPS·좌표·타일, 채팅창 `/tp <lat> <lon>`, `/time <0-24>`, `/speed <n>`), `?netdebug=1`(네트워크 진단 패널).

## 지도 데이터 재생성

`public/world/`의 결과물은 커밋되어 있어 빌드 때 네트워크가 필요 없다. 다시 만들 때만:

```bash
npm run world
```

Natural Earth(퍼블릭 도메인) 10m GeoJSON(육지, 작은 섬, 국가, 해양 이름, 수심 12단계)을 내려받아 래스터 타일·국가/해역 판정 데이터로 전처리한다. 이름 표기를 바꾸려면 `public/world/name-overrides.json`의 `marine`/`country`에 `"원래 이름": "바꿀 이름"`을 넣고 다시 실행한다.

## 사운드

기본은 Web Audio 합성(파일 0개). 실제 물소리 샘플을 쓰려면 `public/audio/`에 파일을 넣고 `public/audio/manifest.json`의 목록(`entry`, `pull`, `drip`, `kick`)에 경로를 적는다. 목록이 비어 있으면 합성음을 쓴다.

## 멀티플레이

| 모드 | 동작 | 필요한 것 |
|---|---|---|
| `ws`(기본) | Cloudflare Workers + Durable Objects 메모리 릴레이(`server/`) | Cloudflare 무료 계정, `NEXT_PUBLIC_WS_URL` |
| `p2p` | WebRTC(Trystero, 공개 Nostr 릴레이로 시그널링) | 없음 |

- `NEXT_PUBLIC_WS_URL`이 없으면 자동으로 p2p로 동작한다. 그래서 서버 없이 정적 호스팅만 해도 멀티플레이가 된다.
- ws 서버에 3회 연속 연결하지 못하면 "서버에 연결하지 못해 P2P로 전환했어요" 토스트와 함께 p2p로 바뀐다.
- **P2P 한계**: 엄격한 NAT(일부 회사망, LTE 이중 NAT)에서는 TURN 없이 연결이 안 될 수 있다. 풀 메시라 한 지역에 사람이 많이 몰리면 무거워진다. 그래서 배포 환경은 ws를 권장한다.

### 환경변수(빌드 시 반영)

| 이름 | 기본값 | 설명 |
|---|---|---|
| `NEXT_PUBLIC_NET_MODE` | `ws` | `ws` / `p2p` / `off` |
| `NEXT_PUBLIC_WS_URL` | (없음) | 예: `wss://yuyeong-relay.<계정>.workers.dev` |
| `NEXT_PUBLIC_APP_ID` | `yuyeong-v1` | P2P 네임스페이스 |
| `NEXT_PUBLIC_TURN_URLS` / `_USERNAME` / `_CREDENTIAL` | (없음) | (선택) P2P용 TURN. 무료 아님이 보통이라 기본은 비움 |
| `NEXT_PUBLIC_BASE_PATH` | (없음) | GitHub Pages처럼 하위 경로에 배포할 때 `/저장소이름` |

### 로컬에서 두 창으로 확인

```bash
npm run server:dev                                            # 터미널 1: ws://localhost:8787
NEXT_PUBLIC_WS_URL=ws://localhost:8787 npm run dev            # 터미널 2
```

일반 창과 시크릿 창(또는 같은 브라우저 탭 두 개)으로 `http://localhost:3000/?netdebug=1` 접속 → 입수하면 몇 초 안에 서로 보인다.

### 릴레이 서버 배포(Cloudflare, 무료)

1. https://dash.cloudflare.com/sign-up 에서 무료 가입(결제 수단 불필요).
2. 터미널에서 로그인: `cd server && npx wrangler login`(브라우저가 열리면 허용).
3. 배포: 저장소 루트에서 `npm run server:deploy`. 출력의 `https://yuyeong-relay.<계정>.workers.dev` 주소를 기록한다.
   - 처음이면 workers.dev 서브도메인 이름을 정하라는 안내가 나올 수 있다.
   - 확인: 브라우저에서 `https://yuyeong-relay.<계정>.workers.dev/health` → `yuyeong-relay ok`.
4. (권장) 허용 Origin 좁히기: `server/wrangler.toml`의 `ALLOWED_ORIGINS`에 실제 도메인(예: `https://yuyeong.vercel.app`)을 넣고 다시 배포. 기본값은 localhost와 `https://*.vercel.app`.

무료 한도: WebSocket 수신 메시지는 20개당 요청 1건으로 계산된다. 움직이는 사람 1명 ≈ 시간당 1,080요청 → 일일 무료 요청 10만 기준 하루 약 90 플레이어·시간. 넘으면 그날은 연결이 실패하고 클라이언트가 자동으로 p2p로 폴백한다. 서버는 아무것도 저장하지 않는다.

## 프론트엔드 배포

빌드 결과물은 `out/` 폴더 하나다(정적 파일).

### Vercel
1. GitHub 저장소를 Vercel에 Import(프레임워크 Next.js 자동 인식, 빌드 명령 그대로).
2. Project → **Settings → Environment Variables**에 추가(Production·Preview 둘 다 체크):
   - `NEXT_PUBLIC_NET_MODE` = `ws`
   - `NEXT_PUBLIC_WS_URL` = `wss://yuyeong-relay.<계정>.workers.dev`(`https`가 아니라 `wss`)
3. **Deployments → 최신 배포 ⋯ → Redeploy**. `NEXT_PUBLIC_*`는 빌드 때 코드에 박히므로 값을 바꾼 뒤에는 반드시 다시 배포해야 한다.

### Cloudflare Pages
빌드 명령 `npm run build`, 출력 폴더 `out`. 환경변수는 Settings → Environment variables에 위와 같이. Pages 도메인(`https://<프로젝트>.pages.dev`)을 `ALLOWED_ORIGINS`에 추가하고 서버를 다시 배포한다.

### GitHub Pages
`NEXT_PUBLIC_BASE_PATH=/<저장소이름> npm run build` 후 `out/`을 Pages로 올린다(`out/.nojekyll` 파일을 함께). `https://<아이디>.github.io`를 `ALLOWED_ORIGINS`에 추가한다.

### 배포 후 확인(PC Wi-Fi + 휴대폰 LTE)
1. PC에서 `https://<배포 주소>/?netdebug=1` → 입수 → 진단 패널 상단이 `ws · connected`인지 확인.
2. 휴대폰은 **Wi-Fi를 끄고 LTE로** 같은 주소 접속 → 입수. 같은 지역(기본 출발지 해운대)에서 시작.
3. 몇 초 안에 양쪽 우측 상단 "주변 1명"(초록 점)과 상대 아바타·이름표가 보이면 성공. 채팅(Enter)과 이모트(1~4)도 확인.
4. 휴대폰 탭을 닫으면 PC에서 6초 안에 아바타가 사라진다.
5. 안 되면 진단 패널을 본다: `WS_URL 없음 → p2p`면 환경변수 누락이나 재배포 안 함, `fails 3/3`·`lastError close … 1006`이면 서버 주소 오류나 Origin 거절(→ `ALLOWED_ORIGINS`).

## 데이터 출처와 라이선스

- 지도: [Natural Earth](https://www.naturalearthdata.com/) 10m(퍼블릭 도메인).
- 3D 모델·사운드: 전부 코드로 생성(외부 파일 없음).
- 설계 문서: `docs/01`~`07`, 결정 기록: `docs/DECISIONS.md`.
- 이 저장소: **All rights reserved, 열람 전용**([LICENSE](LICENSE)). 기여 방법은 [CONTRIBUTING.md](CONTRIBUTING.md).
