# 03. 아키텍처

## 1. 기술 스택

| 영역 | 선택 | 이유 |
|---|---|---|
| 프레임워크 | Next.js (App Router, 최신 안정) + `output: 'export'` | 정적 배포, 무료 호스팅 |
| 언어 | TypeScript strict | |
| 3D | three, @react-three/fiber v9, @react-three/drei v10, @react-three/postprocessing v3, postprocessing | |
| 상태 | zustand (+ `subscribeWithSelector`) | 프레임 루프 밖 transient 접근 |
| UI | Tailwind CSS v4, lucide-react | |
| P2P | trystero (기본 Nostr 전략) | 서버 0개, MIT |
| 지리 계산 | d3-geo (런타임: 해양 이름 판정) | |
| 테스트 | vitest | |
| 데이터 빌드 | Node 20+, d3-geo, @napi-rs/canvas, pngjs | 네이티브 빌드 없이 래스터화 |
| (선택) 서버 | Cloudflare Workers + Durable Objects (wrangler) | 무료 플랜 |

**쓰지 않는 것**: 물리 엔진(rapier, cannon), GLTF 모델, 외부 텍스처 다운로드, DB, 인증.

## 2. 폴더 구조

```
yuyeong/
├─ CLAUDE.md
├─ README.md
├─ docs/
├─ app/
│  ├─ layout.tsx            # Pretendard 링크, 메타데이터, <body class="bg-abyss">
│  ├─ page.tsx              # dynamic(() => import('@/src/App'), { ssr: false })
│  └─ globals.css           # Tailwind v4 @theme 토큰(02-DESIGN)
├─ src/
│  ├─ App.tsx               # 화면 상태 머신: start → loading → playing
│  ├─ game/
│  │  ├─ GameCanvas.tsx     # <Canvas> 설정(dpr, gl 옵션, frameloop)
│  │  ├─ World.tsx          # 씬 루트: Sky, Ocean, Seabed, Player, Peers, Effects
│  │  ├─ GameLoop.tsx       # 단일 useFrame 오케스트레이터(순서 보장)
│  │  ├─ player/
│  │  │  ├─ PlayerController.ts   # 순수 로직: 입력 → 속도 → 충돌 → 위치
│  │  │  ├─ Player.tsx            # 아바타 렌더 + 컨트롤러 연결
│  │  │  ├─ Swimmer.tsx           # 프로시저럴 사람 아바타(본인/타인 공용)
│  │  │  ├─ swimAnimation.ts      # 영법별 관절 각도 함수
│  │  │  └─ CameraRig.tsx         # 3인칭 카메라, 수면 클리핑 방지
│  │  ├─ ocean/
│  │  │  ├─ OceanSurface.tsx      # 근거리 고해상도 수면 메시
│  │  │  ├─ OceanHorizon.tsx      # 원거리 저해상도 링
│  │  │  └─ gerstner.ts           # CPU/GPU 공용 파도 파라미터 + CPU 계산
│  │  ├─ terrain/
│  │  │  ├─ Seabed.tsx            # 청크 매니저
│  │  │  ├─ chunkGeometry.ts      # 높이 샘플링 → BufferGeometry(워커에서도 사용)
│  │  │  └─ terrain.worker.ts     # 청크 지오메트리 생성 Web Worker
│  │  ├─ sky/SkyDome.tsx          # drei <Sky> + 별 + 태양/달 조명
│  │  ├─ underwater/
│  │  │  ├─ UnderwaterFog.tsx     # 깊이별 fog 업데이트
│  │  │  ├─ GodRays.tsx
│  │  │  ├─ Particles.tsx
│  │  │  ├─ Bubbles.tsx
│  │  │  └─ UnderwaterEffect.ts   # postprocessing 커스텀 Effect
│  │  ├─ peers/
│  │  │  ├─ Peers.tsx             # 원격 플레이어 렌더(최대 24)
│  │  │  └─ NameTag.tsx
│  │  ├─ fx/ SpeedLines.tsx, Splash.tsx, EmoteFx.tsx
│  │  ├─ fish/ FishSchools.tsx    # (Phase 9 선택)
│  │  └─ shaders/ water.ts, seabed.ts, underwater.ts, godrays.ts, common.ts
│  ├─ world/
│  │  ├─ geo.ts             # 좌표 변환, floating origin, 거리 계산
│  │  ├─ tiles.ts           # 타일 인덱스 계산, 로더(LRU), 디코딩
│  │  ├─ WorldData.ts       # 샘플러: sampleCoast/sampleDepth/sampleCountry
│  │  ├─ LocalField.ts      # 플레이어 주변 DataTexture(셰이더용)
│  │  ├─ regions.ts         # 국가/해양 이름 판정 + 디바운스
│  │  └─ sun.ts             # 실제 UTC + 위경도 → 태양 방향
│  ├─ audio/
│  │  ├─ AudioEngine.ts     # 컨텍스트, 버스(master/ambient/sfx), 경계 전환
│  │  ├─ synth/ noise.ts, surfaceWaves.ts, underwaterAmbience.ts, splash.ts, bubbles.ts, wind.ts
│  │  ├─ samples.ts         # manifest.json 있으면 샘플 모드
│  │  └─ params.ts          # 상태 → 오디오 파라미터(순수 함수, 테스트 대상)
│  ├─ net/
│  │  ├─ Transport.ts       # 인터페이스
│  │  ├─ P2PTransport.ts    # trystero 구현(기본)
│  │  ├─ WsTransport.ts     # Cloudflare 서버 구현(선택)
│  │  ├─ cells.ts           # 셀 ID, 2×2 구독 계산
│  │  ├─ protocol.ts        # 메시지 타입, 인코딩/디코딩, 검증
│  │  ├─ interpolation.ts   # 스냅샷 보간 버퍼
│  │  └─ NetSync.ts         # 송신 주기, 피어 테이블, 채팅/이모트
│  ├─ input/
│  │  ├─ keyboard.ts, pointer.ts, touch.ts
│  │  └─ useInput.ts        # 통합 입력 상태(ref)
│  ├─ store/
│  │  ├─ game.ts            # 화면 상태, 플레이어 프로필, 현재 해역, HUD 표시값
│  │  ├─ settings.ts        # 설정(persist → localStorage)
│  │  ├─ passport.ts        # 방문 기록(persist)
│  │  └─ net.ts             # 연결 상태, 피어 수, 채팅 로그
│  ├─ ui/
│  │  ├─ StartScreen.tsx, LoadingOverlay.tsx, Hud.tsx, LocationPanel.tsx,
│  │  ├─ TopRightBar.tsx, Toasts.tsx, ChatBox.tsx, Minimap.tsx, WorldMap.tsx,
│  │  ├─ Passport.tsx, Settings.tsx, ControlsHint.tsx, MobileControls.tsx,
│  │  ├─ DebugOverlay.tsx, WebGLUnsupported.tsx
│  │  └─ components/ GlassPanel.tsx, IconButton.tsx, Slider.tsx, Segmented.tsx, Modal.tsx
│  └─ lib/
│     ├─ constants.ts       # 아래 4절 상수 전부
│     ├─ math.ts            # damp, lerp, smoothstep, wrapLon, hash
│     ├─ flags.ts           # ISO A2 → 국기 이모지
│     ├─ nickname.ts        # 랜덤 닉네임, 정제
│     └─ storage.ts         # 안전한 localStorage 래퍼(try/catch)
├─ public/
│  ├─ world/                # 04-WORLD-DATA 산출물(커밋)
│  └─ audio/                # (선택) manifest.json + 샘플
├─ scripts/
│  ├─ build-world.mjs       # 데이터 파이프라인
│  └─ .cache/               # 원본 GeoJSON 캐시(.gitignore)
├─ server/                  # (선택, Phase 10) Cloudflare Worker
│  ├─ wrangler.toml
│  └─ src/index.ts
├─ tests/                   # vitest
├─ next.config.ts           # output: 'export', images.unoptimized: true
└─ package.json
```

### package.json 스크립트
```json
{
  "dev": "next dev",
  "build": "next build",
  "start": "npx serve out",
  "typecheck": "tsc --noEmit",
  "lint": "eslint .",
  "test": "vitest run",
  "world": "node --max-old-space-size=6144 scripts/build-world.mjs",
  "server:dev": "cd server && wrangler dev",
  "server:deploy": "cd server && wrangler deploy"
}
```

## 3. 좌표계 (가장 중요)

### 3.1 세 가지 좌표
1. **지리 좌표(Geo)**: `lon ∈ [-180, 180)`, `lat ∈ [-90, 90]`, float64(JS number). 플레이어의 "진짜" 위치. 네트워크 전송과 해역 판정에 쓴다.
2. **월드 축척**: 위도 1° = `DEG = 1000` 유닛. 경도 1° = `1000 * cos(lat)` 유닛.
   - 1 유닛 ≈ 111m(수평). 대한해협(약 200km) ≈ 1,800u. 기본 속도로 약 5분, 물살 타기로 약 13초.
   - 수직은 1u = 1m로 표시한다(플레이어 잠수 깊이). 해저 깊이는 별도의 비선형 매핑을 쓴다(04 문서).
3. **로컬 좌표(three.js)**: floating origin `(originLon, originLat)` 기준의 평면.
   - `+X = 동쪽`, `-Z = 북쪽`, `+Y = 위`, 해수면 `y = 0`.
   - `x = wrapLon(lon - originLon) * DEG * cos(originLat°)`
   - `z = -(lat - originLat) * DEG`
   - 역변환: `lon = wrapLon(originLon + x / (DEG * cos(originLat°)))`, `lat = originLat - z / DEG`

### 3.2 Floating origin 재설정(rebase)
- 플레이어 로컬 `|x|` 또는 `|z|`가 `REBASE_DIST = 1500`을 넘으면 origin을 플레이어 현재 지리 좌표로 옮긴다.
- rebase 이벤트(`world.onRebase(dx, dz)`)를 구독하는 모든 시스템(카메라, 피어, 파티클, 지형 청크, LocalField, 수면 메시)이 위치를 보정하거나 재생성한다.
- 지형 청크는 **지리 좌표 기준 청크 키**로 관리하고, 로컬 위치는 origin에서 매번 계산한다. 그래서 rebase 시에는 `position`만 갱신하고 지오메트리는 재사용한다.
- 고위도 왜곡: 청크 크기를 경도 방향에서 `cos(lat)`로 보정하므로 생기는 이음새는 청크 경계 정점을 지리 좌표로 샘플링해 해결한다(04 문서 5절).
- 위도 ±78° 바깥은 진입 불가이므로 극점 특이점은 생기지 않는다.

### 3.3 헬퍼 시그니처 (`src/world/geo.ts`)
```ts
export const DEG = 1000;
export interface Geo { lon: number; lat: number }
export function wrapLon(lon: number): number;              // [-180,180)
export function geoToLocal(g: Geo, origin: Geo, out: {x:number; z:number}): void;
export function localToGeo(x: number, z: number, origin: Geo, out: Geo): void;
export function haversineKm(a: Geo, b: Geo): number;       // 실제 km(여권 누적 거리)
export function unitsPerDegLon(lat: number): number;       // DEG * cos
```
**테스트**: 왕복 변환 오차 < 1e-9, 날짜변경선 근처(179.99 ↔ -179.99) 연속성, rebase 전후 플레이어 지리 좌표 불변.

## 4. 상수 (`src/lib/constants.ts`)
```ts
export const DEG = 1000;
export const REBASE_DIST = 1500;
export const LAT_LIMIT = 78;
export const SPEED = { base: 6, fast: 16, cruise: 140, backFactor: 0.4, buoyancy: 0.8 };
export const ACCEL = { k: 3, stopK: 2 };
export const CRUISE = { maxDepth: 3, coastStopUnits: 30 };
export const PLAYER = { radius: 0.6, maxAboveSurface: 2, jumpAboveSurface: 4, seabedClearance: 1.2 };
export const CAMERA = { minDist: 3, maxDist: 14, defaultDist: 7, fov: 60, fastFovAdd: 6 };
export const NET = { cellDeg: 10, sendHzMoving: 6, sendHzIdle: 1, interpDelayMs: 180, maxVisible: 24, tagHideDist: 80, cullDist: 400 };
export const CHAT = { maxLen: 80, bubbleMs: 6000, rateMs: 1000, logSize: 30 };
export const REGION = { toastDebounceMs: 5000, checkIntervalMs: 500 };
export const TILE = { size: 256, cols: 32, rows: 16, degPerTile: 11.25, lruMax: 64 };
```

## 5. 런타임 구조

### 5.1 화면 상태 머신 (`App.tsx`)
```
'start' ──(입수하기)──▶ 'loading' ──(필수 타일 9개 + 셰이더 워밍업 완료)──▶ 'playing'
```
- `<GameCanvas>`는 'start'부터 마운트해서 시작 화면 배경으로 쓴다. 이렇게 하면 로딩 때 셰이더 컴파일을 앞당길 수 있다.
- 'start'에서는 카메라 자동 회전, 입력 비활성, 네트워크 미연결 상태다.
- 'loading'에서는 `WorldData.preload(spawnGeo, radiusTiles=1)`와 `gl.compile(scene, camera)`를 실행하고, 오디오 컨텍스트 `resume()`.

### 5.2 단일 게임 루프 (`GameLoop.tsx`)
`useFrame`을 여러 컴포넌트에 흩뿌리지 않는다. 순서를 보장하기 위해 **한 곳에서 시스템 업데이트를 순서대로 호출**한다(각 시스템은 `update(dt, ctx)`를 가진 객체).
```
1. input.poll()
2. player.update(dt)            // 이동, 충돌(WorldData 샘플), 파도 높이 반영
3. world.maybeRebase()
4. world.streamTiles()          // 필요 타일 비동기 요청
5. terrain.update()             // 청크 생성/해제 큐 처리(프레임당 최대 2개 반영)
6. ocean.update(time, origin)   // uniform 갱신
7. underwater.update(cameraDepth)
8. camera.update(dt)
9. net.update(dt)               // 송신 타이밍, 피어 보간
10. peers.update(dt)
11. audio.update(state)         // 20Hz로 제한
12. hud.maybePublish()          // 8Hz로 zustand HUD 값 갱신
```
`dt`는 `Math.min(delta, 0.05)`로 클램프한다.

### 5.3 상태 스토어 요약
```ts
// store/game.ts
type Screen = 'start' | 'loading' | 'playing';
interface GameState {
  screen: Screen;
  profile: { id: string; name: string; color: string };   // id: crypto.randomUUID(), localStorage
  spawn: Geo;
  hud: { geo: Geo; diveDepth: number; seabedMeters: number; region: RegionInfo; cruising: boolean; underwater: boolean };
  panels: { map: boolean; passport: boolean; settings: boolean; chat: boolean };
  toasts: Toast[];
}
// 플레이어 실시간 상태(매 프레임)는 store가 아니라 src/game/player/playerState.ts의 모듈 싱글톤 ref에 둔다.
```

### 5.4 Web Worker
- `terrain.worker.ts`: 청크 지오메트리(position/normal/color Float32Array)를 생성해서 transferable로 반환한다.
- 워커도 타일 데이터가 필요하므로 메인 스레드가 디코딩한 타일 `Uint8ClampedArray`의 **복사본**을 워커로 보낸다(타일당 1회, 워커 쪽 LRU).
- 워커 생성: `new Worker(new URL('./terrain.worker.ts', import.meta.url), { type: 'module' })` (Next.js 지원 방식).

## 6. 에러 처리 원칙
- 타일 fetch 실패: 지수 백오프(0.5s, 1s, 2s). 그래도 실패하면 해당 타일을 "깊은 바다(4000m)"로 가정하고, 토스트 `error.tiles`를 1회 띄운다.
- WebGL context lost: 오버레이로 "화면을 다시 그리는 중…"을 띄우고 restore 이벤트 때 재초기화한다.
- 네트워크: 모든 수신 메시지는 `protocol.ts`의 검증기를 통과해야 한다(타입, 범위, 길이). 실패하면 무시한다.

## 7. 배포
- `npm run build` → `out/` 폴더를 Vercel(Hobby), Cloudflare Pages, GitHub Pages 중 하나에 올린다.
- GitHub Pages처럼 하위 경로에 배포한다면 `NEXT_PUBLIC_BASE_PATH` 환경변수를 `basePath`/`assetPrefix`와 타일 fetch 경로에 반영한다.
- 환경변수:
  - `NEXT_PUBLIC_NET_MODE=p2p|ws|off` (기본 `p2p`)
  - `NEXT_PUBLIC_WS_URL=wss://...` (ws 모드에서만)
  - `NEXT_PUBLIC_APP_ID=yuyeong-v1` (P2P 네임스페이스. 버전을 올리면 구버전 클라이언트와 분리된다)
