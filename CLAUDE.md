# CLAUDE.md — 유영(YUYEONG) 레포 작업 지침

이 레포는 **실제 지구 바다 지도 위를 3D로 헤엄치며 다른 사람들과 실시간으로 만나는 웹**이다.
너(Claude Code)는 `docs/`의 명세만 보고 빈 폴더에서 이 프로젝트를 **처음부터 끝까지 완성**해야 한다.

## 0. 반드시 지킬 원칙

1. **비용 0원**: 유료 서비스, DB, 회원가입, API 키가 필요한 것은 쓰지 않는다.
   - 저장이 필요하면 브라우저 `localStorage`만 쓴다.
   - 실시간 통신 기본값은 **P2P(WebRTC, Trystero/Nostr)**라서 서버가 필요 없다.
   - Cloudflare Durable Objects 서버 모드는 **선택 구현**(Phase 10)이고, 기본 빌드는 서버 없이 동작해야 한다.
2. **DB 금지**: Supabase, Firebase, Postgres, Redis, KV 등 영속 저장소를 쓰지 않는다.
3. **정적 배포**: 프론트엔드는 `next build`의 static export(`output: 'export'`) 결과물만으로 동작해야 한다. API Route와 Server Action은 쓰지 않는다.
4. **에셋 자급**: 3D 모델 파일을 외부에서 받지 않는다. 아바타, 물고기, 지형은 전부 코드(프로시저럴)로 만든다. 사운드도 기본은 Web Audio 합성으로 만든다(샘플 파일은 선택).
5. **지도 데이터**: Natural Earth(퍼블릭 도메인) GeoJSON만 쓴다. 빌드 스크립트로 전처리한 결과물을 `public/world/`에 **커밋**한다. 그래야 배포 빌드 때 네트워크가 필요 없다.

## 1. 문서 읽는 순서

| 순서 | 파일 | 내용 |
|---|---|---|
| 1 | `docs/01-PRD.md` | 무엇을 만드는가: 기능 명세, 범위, 수용 기준 |
| 2 | `docs/02-DESIGN.md` | 화면, UI, 컬러, 타이포, 카피, 모바일 |
| 3 | `docs/03-ARCHITECTURE.md` | 스택, 폴더 구조, 상태, 좌표계, 게임 루프 |
| 4 | `docs/04-WORLD-DATA.md` | 지구 지도 데이터 파이프라인, 타일, 샘플러, 국가 판정 |
| 5 | `docs/05-RENDERING-AUDIO.md` | 바다 셰이더, 수중 연출, 지형, 아바타, 사운드 |
| 6 | `docs/06-NETWORK.md` | DB 없는 실시간 멀티플레이 프로토콜 |
| 7 | `docs/07-IMPLEMENTATION-PLAN.md` | **단계별 작업 순서와 각 단계 완료 조건** ← 이 순서대로 작업 |

문서끼리 충돌하면 **번호가 큰 문서의 구체적인 수치가 우선**이다. 단, 0번 원칙은 어떤 경우에도 우선한다.

## 2. 작업 방식

- `docs/07-IMPLEMENTATION-PLAN.md`의 Phase를 **순서대로** 진행한다. Phase마다:
  1. 구현한다.
  2. `npm run typecheck && npm run lint && npm run test && npm run build`를 통과시킨다.
  3. 해당 Phase의 "완료 조건"을 하나씩 확인한다.
  4. git commit을 남긴다. 메시지는 `feat(phase-N): ...` 형식.
- 결정이 필요한데 문서에 없으면 **더 단순하고 무료인 쪽**을 고르고, `docs/DECISIONS.md`에 한 줄로 기록한 뒤 계속 진행한다. 사용자에게 묻느라 멈추지 않는다.
- 외부 패키지는 설치 시점의 최신 안정 버전을 쓴다. 메이저 버전 호환성은 아래를 지킨다.
  - React 19 ↔ `@react-three/fiber` v9 ↔ `@react-three/drei` v10 ↔ `@react-three/postprocessing` v3
- 패키지 API가 문서 기술과 다르면 **실제 설치된 패키지의 타입과 README를 기준**으로 맞춘다.

## 3. 코드 컨벤션

- TypeScript `strict: true`. `any`는 금지하고, 불가피하면 `unknown` 후 타입을 좁힌다.
- 3D 루프 안(`useFrame`)에서는 **할당 금지**: `new Vector3()` 등은 모듈 스코프나 `useMemo`로 재사용한다.
- 매 프레임 바뀌는 값(플레이어 위치 등)은 React state가 아니라 **ref 또는 zustand의 transient 값**(`getState()`)으로 다룬다. React 리렌더는 UI 표시용으로 초당 4~10회까지만 허용한다.
- 셰이더는 `src/game/shaders/*.ts`에 템플릿 문자열(`/* glsl */`)로 둔다. glslify나 별도 로더는 쓰지 않는다.
- UI는 Tailwind CSS v4와 `lucide-react` 아이콘을 쓴다. UI 문구는 전부 한국어다(`02-DESIGN.md`의 카피 표를 따른다).
- 파일명: 컴포넌트는 `PascalCase.tsx`, 그 외는 `camelCase.ts`.
- 순수 로직(좌표 변환, 샘플러, 셀 계산, 오디오 파라미터 계산, 네트워크 보간)은 `vitest` 단위 테스트를 반드시 작성한다.

## 4. 디버그 모드

`?debug=1`로 접속하면 아래가 켜져야 한다(Phase 2부터 계속 유지).
- 좌상단에 FPS, draw calls, 위경도, 로컬 좌표, 현재 타일, 수심 샘플값, 연결된 피어 수
- 채팅 입력창에 `/tp <lat> <lon>` 순간이동, `/time <0-24>` 시간 고정, `/speed <n>` 속도 배율 명령
- 렌더 결과를 육안으로 확인할 때 쓴다.

## 5. 최종 산출물 체크

- [ ] `npm run dev` → `http://localhost:3000`에서 시작 화면이 뜨고, 입수 후 헤엄칠 수 있다
- [ ] 부산 해운대에서 시작해 대한해협을 건너 일본 해역 진입 토스트를 볼 수 있다
- [ ] 브라우저 창 두 개(혹은 시크릿 창)로 접속하면 서로의 아바타가 보이고 채팅이 된다
- [ ] `npm run build` 결과물 `out/`을 정적 호스팅에 올리면 그대로 동작한다
- [ ] `README.md`에 실행, 데이터 재생성, 배포(Vercel / Cloudflare Pages / GitHub Pages) 방법이 정리되어 있다
- [ ] `docs/DECISIONS.md`에 문서와 다르게 결정한 사항이 기록되어 있다
