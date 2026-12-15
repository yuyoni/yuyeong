# 결정 기록

| 날짜 | 결정 | 이유 |
|---|---|---|
| 2026-12-16 | `@types/node`를 ^24로 설치 | vitest 5의 peer 의존성(`^22 \|\| >=24`) 충족 |
| 2026-12-16 | create-next-app 기본값의 `cacheComponents`/`partialPrefetching` 제거 | 정적 export 전용 SPA라 불필요, 단순성 우선 |
