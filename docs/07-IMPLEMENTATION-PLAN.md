# 07. 구현 계획 (이 순서대로 진행)

각 Phase가 끝날 때마다 `typecheck / lint / test / build`를 통과시키고 커밋한다. 완료 조건을 모두 만족하기 전에는 다음 Phase로 넘어가지 않는다. 각 Phase는 이전 Phase 위에서 **항상 실행 가능한 상태**를 유지한다.

---

## Phase 0. 스캐폴딩
**작업**
- `create-next-app`으로 생성한다(TypeScript, App Router, ESLint, Tailwind, `--src-dir` 옵션 없이). 라우트는 루트 `app/`에 두고, 게임 코드는 별도 `src/` 폴더에 03 문서 구조대로 만든다. 패키지 매니저는 npm.
- `next.config.ts`: `output: 'export'`, `images: { unoptimized: true }`, `basePath`/`assetPrefix` ← `NEXT_PUBLIC_BASE_PATH`, `reactStrictMode: true`.
- 의존성: `three @react-three/fiber @react-three/drei @react-three/postprocessing postprocessing zustand trystero d3-geo lucide-react`
- 개발 의존성: `@types/three @types/d3-geo vitest @napi-rs/canvas pngjs @types/pngjs`
- tsconfig 경로 별칭 `@/*` → 루트.
- `app/globals.css`에 02-DESIGN 토큰을 Tailwind v4 `@theme`로 정의(`--color-abyss` 등).
- `app/page.tsx`에서 `src/App.tsx`를 `ssr:false` dynamic import.
- `src/lib/storage.ts`, `constants.ts`, `math.ts` 작성.
- `docs/DECISIONS.md` 생성(빈 표).
- `.gitignore`: `scripts/.cache/`, `out/`, `.next/`, `server/.wrangler/`.

**완료 조건**
- [ ] `npm run dev`에서 빈 `abyss` 배경 화면과 "유영" 텍스트가 보인다
- [ ] `npm run build`로 `out/index.html`이 생성된다
- [ ] vitest 샘플 테스트 1개 통과

---

## Phase 1. 지도 데이터 파이프라인 + WorldData
**작업**
- `scripts/build-world.mjs`를 04 문서 3절 그대로 구현(다운로드 → 래스터화 → SDF → 수심 → EEZ 근사 → 타일 → JSON → 자체 검증).
- 실행 후 `public/world/`를 커밋.
- `src/world/geo.ts`, `tiles.ts`, `WorldData.ts`, `regions.ts` 구현 + 단위 테스트.
- 브라우저 디버그 페이지 대신 vitest에서 `pngjs`로 실제 생성 타일을 읽어 검증하는 테스트(`tests/world-data.test.ts`): 04 문서 3절 9의 좌표표를 런타임 샘플러로도 확인.

**완료 조건**
- [ ] `npm run world`가 에러 없이 끝나고 자체 검증 8개가 모두 통과한다
- [ ] `public/world/` 총 용량 < 15MB
- [ ] 런타임 샘플러 테스트(경계 보간, wrap, lowres 폴백) 통과
- [ ] `countries.json`에 KOR/JPN/CHN/USA/FRA/AUS/BRA/ZAF/MDV가 포함되어 있고 `ko` 이름이 한국어다

---

## Phase 2. 씬 골격 + 플레이어 이동 + 카메라 + 디버그
**작업**
- `GameCanvas`, `World`, `GameLoop`(03 문서 5.2 순서), `useInput`(키보드, 포인터).
- 임시 수면: 평평한 반투명 파란 평면 y=0. 임시 해저: Phase 4 전까지 `WorldData`로 높이를 샘플링한 저해상도 단일 메시.
- `PlayerController`: 속도, 관성, 부력, 수면 클램프, 해저 클램프, **육지 충돌**(SDF 기울기 방향으로 밀어내기와 미끄러짐), 위도 ±78 제한, 경도 wrap, rebase.
- 플레이어는 임시 캡슐.
- `CameraRig` 3인칭.
- `DebugOverlay`와 `/tp`, `/speed` 명령(임시 입력창).
- 화면 상태 머신(`start`는 임시 버튼 하나).

**완료 조건**
- [ ] 해운대에서 시작해 WASD로 움직이고 Space/C로 오르내린다
- [ ] 해안 쪽으로 가면 육지에 막히고 해안을 따라 미끄러진다
- [ ] `/tp 30 179.9` 후 동쪽으로 이동하면 경도가 -179.x로 넘어가고 끊김이 없다
- [ ] rebase가 일어나도(디버그 오버레이에 origin 표시) 화면이 튀지 않는다
- [ ] `PlayerController` 단위 테스트(육지 밀어내기, 극지 제한, 관성 수렴)

---

## Phase 3. 하늘 + 수면 셰이더
**작업**
- `world/sun.ts`(+테스트: 서울 하지 정오 태양 고도 ≈ 76°, 오차 ±2°), `SkyDome`, 환경맵 갱신.
- `gerstner.ts`(CPU) + `shaders/water.ts`(GPU) 동일 파라미터, 위상 누적 방식의 rebase 대응.
- `OceanSurface`(스냅 그리드), `OceanHorizon`.
- 프레넬, 반사, 태양 스펙큘러, 서브서피스, 파도 마루 포말.
- `LocalField` 텍스처와 해안 포말, 해안 파고 감쇠.
- 플레이어 bob을 CPU 파도 높이에 연동.
- `/time` 디버그 명령.

**완료 조건**
- [ ] 수면이 부드럽게 출렁이고, 플레이어가 파도를 타고 오르내린다
- [ ] 해운대 해안선을 따라 흰 포말이 밀려오는 것이 보인다
- [ ] `/time 6`, `/time 12`, `/time 19`, `/time 23`에서 하늘과 물색이 그럴듯하게 바뀐다(밤에는 별)
- [ ] rebase 순간 파도가 튀지 않는다
- [ ] "보통"에서 60fps(디버그 FPS 기준, 개발 머신)

---

## Phase 4. 해저 & 해안 지형 청크
**작업**
- `terrain.worker.ts`, `chunkGeometry.ts`(04 문서 5절), `Seabed.tsx` 청크 매니저(생성 큐, 프레임당 2개 반영, 반경 밖 dispose).
- `shaders/seabed.ts`: 색 램프, 모래 물결 노멀, (코스틱 자리 비워두기).
- 육지 배경 언덕, 해변.
- 임시 해저 메시 제거.

**완료 조건**
- [ ] 해운대 앞바다는 얕은 모래 바닥, 동해 쪽으로 가면 깊어진다
- [ ] 청크 경계에 이음새나 틈이 없다
- [ ] 물살 타기 속도(디버그 `/speed 25`)로 이동해도 프레임 드랍이 심하지 않다(50fps 이상) 
- [ ] 메모리: 10분 이동 후에도 지오메트리 수가 일정하다(`gl.info.memory.geometries`)

---

## Phase 5. 수중 연출
**작업**
- 수중 판정과 0.25초 블렌드, 수중 fog와 배경색, `UnderwaterEffect`(postprocessing), 코스틱(해저와 아바타), `GodRays`, `Particles`, `Bubbles`, 수면 backface 스넬의 창, 수면 복귀 물방울 오버레이.
- 그래픽 프리셋 시스템(05 문서 2절)과 `PerformanceMonitor` 자동 조정.

**완료 조건**
- [ ] 잠수하면 청록 안개, 빛줄기, 부유 입자가 보이고, 해저에 빛무늬가 일렁인다
- [ ] 수면을 올려다보면 밝은 원형 창과 바깥쪽 전반사가 보인다
- [ ] 깊이 100 이상에서는 충분히 어둡고 빛줄기가 사라진다
- [ ] 수면 위로 나오면 물방울 오버레이가 흘러내린다
- [ ] 프리셋 4종 전환이 즉시 반영된다

---

## Phase 6. 아바타 & 애니메이션 & 카메라 다듬기
**작업**
- `Swimmer.tsx` 프로시저럴 모델, `swimAnimation.ts` 영법 5종과 크로스페이드, 이모트 4종 애니메이션.
- 카메라: 수면 경계 클램프, 지형 충돌, FOV 변화, bob.
- 물살 타기 모드(Q): 수면 조건, 해안 자동 해제, `SpeedLines`, 물보라 `Splash`.
- 모바일 터치 입력(`touch.ts`, `MobileControls.tsx`)의 기본 동작.

**완료 조건**
- [ ] 수면에서 자유형, 정지 시 입영, 수중에서 돌핀킥이 자연스럽게 전환된다
- [ ] Q로 물살 타기 시작 → 해운대에서 대마도 근처까지 1분 이내 도착 → 해안 접근 시 자동 해제와 토스트
- [ ] 1~4 이모트가 동작한다
- [ ] 크롬 개발자도구 모바일 에뮬레이션에서 조이스틱으로 이동할 수 있다

---

## Phase X. 조작·파도·날씨 개선 (Phase 6 다음에 추가)
**작업**
- 조작: 방향키 4방향을 카메라 기준 앞·뒤(카메라 쪽)·좌·우로(대각선 정규화, 후진 0.4배와 스트레이프 사양 삭제), 몸은 이동 방향으로 약 0.25초 회전. 수면은 수평만, 수중 ↑는 피치 반영. 좌클릭 드래그 회전(포인터 락 없음, grab 커서, 우클릭 메뉴 차단), 휠 거리 damp, 모바일 핀치.
- 수중 속도 ×1.3(`SPEED.underwaterMul`, 깊이 0~2 smoothstep, 물살 타기 제외).
- 우측 상단 세계 미니맵(200×100 / 모바일 140×70) + 그 아래 버튼 줄, 날씨 칩.
- 결정적 랜덤 날씨(`randomWeather.ts`), 날씨 → 파도(`waveParams.ts`), 해안 계수·세트파, 절대 시각 위상.
- 날씨 연출(구름층, 비, 번개, 수중 어둡게), 사운드 연동(파고·풍속·비·천둥). 오디오 엔진 합성 코어는 이 단계에서 먼저 만든다.
- 설정 `weather` 값과 `/weather` 디버그 명령. (설정 모달의 하늘 탭 세그먼트 UI는 Phase 8에서 모달과 함께)

**완료 조건**
- [ ] 방향키 ↑↓←→가 카메라 기준 앞·뒤(카메라 쪽)·좌·우로 이동하고, 캐릭터가 이동 방향을 향해 돈다
- [ ] 휠로 거리 조절, 좌클릭 드래그로 카메라가 360° 회전하고 놓아도 그 방향이 유지된다
- [ ] 잠수 시 체감되게 빨라지고 경계에서 튀지 않는다
- [ ] 우측 상단 세계 미니맵에 내 위치와 다른 플레이어가 표시되고, 날짜변경선을 넘어도 정상이다
- [ ] 수면/수중 사운드가 확실히 다르고, 파고·풍속·비에 따라 소리가 바뀐다
- [ ] 같은 날씨에서도 외해 > 해협·만 안쪽 순으로 파도가 다르고, 해안에서 쇄파·포말이 보인다
- [ ] 창 두 개를 같은 위치에 열면 같은 날씨가 보인다
- [ ] /weather clear ↔ storm 전환이 부드럽고, 셀 경계를 지나도 날씨가 튀지 않는다
- [ ] typecheck / lint / test / build 통과 후 커밋

---

## Phase 7. 사운드
**작업**
- `AudioEngine`, 노이즈 버퍼, 합성 레시피 전부(05 문서 9.2), 경계 전환(9.3), `params.ts`(+테스트), 샘플 모드 로더(9.4), 볼륨 설정 연동, 탭 백그라운드 suspend.

**완료 조건**
- [ ] "입수하기" 전에는 무음
- [ ] 수면에서는 파도와 바람, 해안에 다가가면 부서지는 파도가 점점 커진다
- [ ] 잠수하는 순간 먹먹하게 바뀌고 첨벙과 "웅"이 나고, 수면 복귀 때 "푸하"
- [ ] 수영 동작과 물보라 소리가 동기화된다
- [ ] 콘솔에 오디오 에러가 없다(manifest 없음이 정상 경로)

---

## Phase 8. UI 전체
**작업**
- 02-DESIGN의 모든 화면: `StartScreen`(배경 씬 오토 회전, 닉네임, 색, 출발지, 공유 링크 파라미터), `LoadingOverlay`(진행률 = 필수 타일 + 셰이더 워밍업), `Hud`, `LocationPanel`, `TopRightBar`, `Toasts`, `ControlsHint`, `Minimap`(캔버스 2D + `world-map.png`), `WorldMap`(줌/팬, 방문국 하이라이트), `Passport`, `Settings`(5탭, persist), `WebGLUnsupported`.
- `regions.ts` 연동: 해역 토스트, 디바운스, 여권 기록, 누적 유영 거리(haversine).
- 위치 공유 버튼.
- 접근성(aria, 포커스 트랩, 흔들림 줄이기).

**완료 조건**
- [ ] 시작 → 로딩 → 입수 흐름이 02 문서 그대로 동작한다
- [ ] 해운대 → 대한해협 → 일본 해역 진입 시 첫 방문 토스트와 여권 도장 +1
- [ ] 해역 경계를 왔다 갔다 해도 토스트가 반복되지 않는다
- [ ] 공유 링크로 새 탭을 열면 같은 위치에서 시작한다
- [ ] 새로고침 후에도 닉네임, 색, 설정, 여권이 유지된다
- [ ] 모바일 레이아웃(세로/가로)이 깨지지 않는다

---

## Phase 9. 멀티플레이 (P2P) + 생물(선택)
**작업**
- `cells.ts`, `protocol.ts`, `interpolation.ts`(+테스트), `Transport`, `P2PTransport`, `NetSync`, `store/net.ts`.
- `Peers.tsx`(Swimmer 재사용, 최대 24, 컬링), `NameTag`, 말풍선, 원격 이모트, 원격 물보라 위치 오디오.
- `ChatBox` 실제 연결, 레이트 리밋, 연결 상태 점, `주변 N명`.
- 시작 화면 "지금 바다에 약 N명"(수신 전용 join).
- (선택, 시간이 남으면) `FishSchools`: 수심 5~60m의 얕은 바다에서만, 인스턴스 메시 + 간단 boids, 플레이어를 피함.

**완료 조건**
- [ ] 일반 창과 시크릿 창으로 같은 공유 링크 접속 → 10초 안에 서로 보인다
- [ ] 상대 이동이 부드럽고(보간), 영법 애니메이션이 맞게 재생된다
- [ ] 채팅이 말풍선과 로그에 표시되고, 이모트가 상대 화면에 보인다
- [ ] 한쪽 창을 닫으면 6초 안에 상대 화면에서 사라진다
- [ ] 셀 경계(예: 경도 130°)를 사이에 두고 있어도 서로 보인다
- [ ] `NEXT_PUBLIC_NET_MODE=off`이면 네트워크 코드가 아무것도 하지 않는다

---

## Phase 10. (선택) Cloudflare 서버 모드
**작업**
- `server/` Worker + `OceanCell` DO(06 문서 9절), `WsTransport`, 실패 시 P2P 자동 폴백.
- `wrangler dev`로 로컬 테스트.

**완료 조건**
- [ ] `NEXT_PUBLIC_NET_MODE=ws` + 로컬 wrangler로 두 창 동기화가 된다
- [ ] 서버를 끄면 3회 재시도 후 P2P로 전환되고 토스트가 뜬다

---

## Phase 11. 마감
**작업**
- 성능 점검(05 문서 10절), 번들 분석(`@next/bundle-analyzer` 임시 사용 후 제거 가능), 큰 의존성은 동적 import(trystero, d3-geo).
- `README.md`: 소개, 스크린샷 자리, 실행, `npm run world`, 환경변수, 배포 3종(Vercel, Cloudflare Pages, GitHub Pages + basePath), 사운드 샘플 넣는 법, 이름 표기 덮어쓰기(`name-overrides.json`), 데이터 출처와 라이선스, P2P 한계.
- `docs/DECISIONS.md` 정리.
- 01-PRD 6절 최종 수용 기준을 전부 다시 점검.

**완료 조건**
- [ ] `npm run build && npx serve out`에서 모든 기능이 동작한다
- [ ] 01-PRD 6절 수용 기준 7개 통과
- [ ] CLAUDE.md 5절 최종 체크리스트 통과
