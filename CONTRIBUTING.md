# 유영(YUYEONG) 기여 가이드

친구들과 함께 만드는 프로젝트예요. 아래 규칙만 지키면 서로 덜 꼬이고, 서비스도 안전하게 운영할 수 있어요.

> 이 저장소는 **All rights reserved, 열람 전용**([LICENSE](LICENSE))이에요.
> **여러분이 기여한 코드·문서·디자인도 이 프로젝트의 라이선스를 따릅니다.** PR을 올리면 여기에 동의한 것으로 봐요.

## 1. 개발 환경 세팅

### 필요한 것

| 도구 | 버전 | 비고 |
|---|---|---|
| Node.js | **24.x** | `package.json`의 `engines` |
| pnpm | **11.23.0** | `package.json`의 `packageManager`. npm/yarn은 쓰지 않아요(lockfile은 `pnpm-lock.yaml` 하나) |
| Chrome | 아무 최신 버전 | 시각 검증 스크린샷(`pnpm run shots`)에만 필요 |

pnpm은 Node에 들어 있는 corepack으로 켜는 게 가장 간단해요.

```bash
corepack enable          # packageManager에 적힌 pnpm 버전을 자동으로 사용
pnpm install
pnpm run dev             # http://localhost:3000
```

### 지도 데이터(`pnpm run world`)는 필요 없어요

`public/world/`의 결과물이 이미 커밋되어 있어서 **처음 세팅할 때 실행할 필요가 없어요.** 지도 전처리 파이프라인(`scripts/build-world.mjs`)이나 이름 표기(`public/world/name-overrides.json`)를 바꿀 때만 실행하고, 결과물을 함께 커밋해요. Natural Earth 데이터를 내려받으므로 네트워크와 메모리(약 6GB)가 필요해요.

### 실시간 서버를 로컬에서 같이 띄우기(선택)

서버 없이도 P2P로 멀티플레이가 돼요. 릴레이 서버(Cloudflare Workers + Durable Objects)까지 확인하려면 터미널 두 개로:

```bash
pnpm run server:dev                                   # 터미널 1: http://localhost:8787 (wrangler dev)
NEXT_PUBLIC_WS_URL=ws://localhost:8787 pnpm run dev   # 터미널 2
```

로그인이나 Cloudflare 계정 없이 로컬에서만 돌아가요. 확인은 브라우저 창 두 개(또는 시크릿 창)로 접속해서 서로의 아바타가 보이는지 보면 돼요. `?netdebug=1`을 붙이면 네트워크 진단 패널이 떠요.

### 환경변수

[.env.example](.env.example)을 `.env.local`로 복사해서 필요한 것만 채워요. 전부 선택 사항이에요. `.env*` 파일은 git에 올라가지 않아요. **실제 키·토큰·배포 주소를 커밋하지 마세요.**

### 자주 쓰는 명령

| 명령 | 내용 |
|---|---|
| `pnpm run dev` | 개발 서버 |
| `pnpm run typecheck` | 타입 검사(앱 + 서버) |
| `pnpm run lint` | ESLint |
| `pnpm run test` | 단위·서버 통합 테스트(vitest) |
| `pnpm run build` | 정적 export → `out/` |
| `pnpm run shots` | 고정 장면 스크린샷 → `debug-shots/`(git 제외) |

디버그: `?debug=1`(FPS·좌표·타일, 채팅창 `/tp <lat> <lon>`, `/time <0-24>`, `/speed <n>`).

## 2. 브랜치 규칙

- **`main`에 직접 push하지 않아요.** 모든 변경은 브랜치 → PR → 리뷰 → merge로 들어가요.
- 브랜치 이름은 종류/짧은-설명(영어 소문자, 하이픈):

| 접두사 | 용도 | 예 |
|---|---|---|
| `feat/` | 새 기능 | `feat/creature-spawn` |
| `fix/` | 버그 수정 | `fix/compass-overlap` |
| `chore/` | 설정·빌드·의존성·정리 | `chore/collab-setup` |
| `docs/` | 문서만 | `docs/network-protocol` |

- 작업 전에 `main`을 최신으로 받고(`git pull`) 거기서 브랜치를 따요. 오래된 브랜치는 `main`을 rebase하거나 merge해서 충돌을 미리 풀어요.

## 3. 커밋 메시지

[Conventional Commits](https://www.conventionalcommits.org/ko/) 형식이고, **설명은 한국어**로 써요. 기존 커밋 스타일을 따라요.

```
<타입>(<범위, 선택>): <무엇을 했는지>

feat: 나침반(카메라 기준 회전 다이얼, 클릭 시 0.6초 북쪽 회전)
fix: 말풍선을 꼬리 없는 작은 라벨로
feat(phase-9): 실시간 멀티플레이 구현(ws 릴레이 기본 + P2P 폴백)
chore: 협업 환경 세팅(CI, PR 템플릿, CONTRIBUTING)
docs: 06 네트워크 문서에 비콘 프로토콜 추가
```

- 타입: `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `perf`
- 한 커밋에는 한 가지 일만. 괄호 안에 핵심 수치나 동작을 짧게 붙이면 리뷰가 쉬워요.

## 4. PR 규칙

- **작게 나눠요.** 리뷰어가 한 번에 읽을 수 있는 크기(대략 400줄 이하)가 좋아요. 큰 기능은 데이터 → 로직 → UI처럼 나눠서 올려요.
- PR 템플릿의 항목을 채워요. **화면이 바뀌는 변경(UI, 3D, 셰이더, 애니메이션)은 스크린샷이나 영상이 필수**예요. 전/후를 같이 올려 주세요.
- CI(`ci`: install → typecheck → lint → test → build)가 초록색이어야 merge할 수 있어요. 로컬에서 먼저 돌려 보세요.

  ```bash
  pnpm run typecheck && pnpm run lint && pnpm run test && pnpm run build
  ```

- **리뷰어(코드 오너 @yuyoni) 승인 후 squash merge**해요. merge된 브랜치는 자동으로 지워져요.
- 순수 로직(좌표 변환, 샘플러, 네트워크 보간, 오디오 파라미터 등)을 바꾸면 vitest 테스트를 같이 올려요.
- 문서(`docs/`)와 다르게 결정한 게 있으면 `docs/DECISIONS.md`에 한 줄로 남겨요.

## 5. 프로젝트 원칙(꼭 지켜야 하는 것)

자세한 건 [CLAUDE.md](CLAUDE.md) 0절이에요. 요약하면:

- **비용 0원**: 유료 서비스, DB, 회원가입, API 키가 필요한 것은 쓰지 않아요. 저장은 `localStorage`만.
- **정적 배포**: `output: 'export'` 결과물만으로 동작해야 해요. API Route, Server Action 금지.
- **에셋 자급**: 3D 모델·텍스처를 외부에서 받지 않아요. 전부 코드로 만들어요.
- UI 문구는 한국어, 아이콘은 `lucide-react`, 스타일은 Tailwind CSS v4.
- TypeScript strict, `any` 금지. `useFrame` 안에서 객체 할당 금지.

## 6. Claude Code(또는 다른 AI 코딩 도구)를 쓰는 경우

- 작업을 시키기 전에 **[CLAUDE.md](CLAUDE.md)와 `docs/`(01~07, DECISIONS)를 먼저 읽게** 하세요. 예: "CLAUDE.md와 docs/를 먼저 읽고, 관련 문서 절을 따라서 작업해줘."
- `.claude/settings.json`은 팀 공용 설정이라 커밋돼요. 개인 권한 허용은 `.claude/settings.local.json`에 두세요(git에서 제외돼요).
- AI가 만든 코드도 사람이 만든 코드와 똑같이 리뷰받아요. 스크린샷 확인, CI 통과 규칙도 같아요.
- AI에게 `main` push, 배포(`server:deploy`, `wrangler deploy`), 비밀값 읽기를 시키지 마세요.

## 7. 배포는 레포 소유자만

- **프론트엔드(Vercel)와 실시간 서버(Cloudflare Workers)의 배포·환경변수·도메인 설정은 레포 소유자(@yuyoni)만 해요.**
- 기여자는 `pnpm run server:deploy`나 `wrangler deploy`를 실행하지 않아요. 서버 코드(`server/`)를 바꿨다면 PR 설명에 "서버 재배포 필요"라고 적어 주세요.
- PR을 올리면 Vercel이 미리보기 배포를 만들 수 있어요. 미리보기 주소로 확인하는 건 자유예요.
- 서비스가 운영 중이에요. 저장 형식(`localStorage` 키)이나 네트워크 프로토콜(`docs/06-NETWORK.md`)을 바꾸는 PR은 **예전 버전과의 호환**을 꼭 설명해 주세요.

## 8. 이슈

버그 리포트·기능 제안 템플릿을 써 주세요. 버그는 `?debug=1` 오버레이(좌표, 타일, FPS)가 보이는 스크린샷이 있으면 훨씬 빨리 고칠 수 있어요.
