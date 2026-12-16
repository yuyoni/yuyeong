# 04. 지구 지도 데이터 파이프라인

목표: Natural Earth 벡터 데이터를 **한 번만 전처리**해서, 브라우저가 빠르게 샘플링할 수 있는 **래스터 타일 + 작은 JSON**으로 만든다. 결과물은 `public/world/`에 커밋한다. 런타임에는 DB나 API 없이 정적 파일만 쓴다.

## 1. 원본 데이터 (전부 퍼블릭 도메인)

GitHub `nvkelso/natural-earth-vector` 레포의 `geojson/` 폴더 raw URL:
`https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/<파일명>`

| 용도 | 파일명 |
|---|---|
| 육지 | `ne_10m_land.geojson`, `ne_10m_minor_islands.geojson` |
| 국가 | `ne_10m_admin_0_countries.geojson` (속성: `ADM0_A3`, `ISO_A2`, `NAME_KO`, `NAME_EN`) |
| 수심 | `ne_10m_bathymetry_L_0.geojson`, `K_200`, `J_1000`, `I_2000`, `H_3000`, `G_4000`, `F_5000`, `E_6000`, `D_7000`, `C_8000`, `B_9000`, `A_10000` (각각 "해당 깊이보다 깊은 영역" 폴리곤) |
| 해양 이름 | `ne_10m_geography_marine_polys.geojson` (속성: `name`, `name_ko`가 있으면 사용) |

- 스크립트는 다운로드 전에 `https://api.github.com/repos/nvkelso/natural-earth-vector/contents/geojson`으로 **실제 파일명을 확인**하고, 대소문자나 접미사가 다르면 가장 비슷한 이름으로 매칭한다.
- raw GeoJSON을 받을 수 없으면 대안으로 `https://naciscdn.org/naturalearth/10m/physical/<name>.zip`(셰이프파일)을 받아 `shapefile` npm 패키지로 읽는다.
- 원본은 `scripts/.cache/`에 저장하고 `.gitignore`에 넣는다.
- 출처 표기: 설정 > 정보, README에 "Made with Natural Earth. Free vector and raster map data @ naturalearthdata.com".

## 2. 래스터 사양

- 투영: **Equirectangular**(plate carrée). 전체 크기 **8192 × 4096 px**.
  - 1px = 0.0439° ≈ 4.9km ≈ 43.9u (위도 방향).
  - 픽셀 (px, py)의 중심 → `lon = -180 + (px + 0.5) * 360/8192`, `lat = 90 - (py + 0.5) * 180/4096`.
- 타일: **256 × 256 px**, 32열 × 16행 = 512장. 타일 하나가 11.25° × 11.25°.
  - 파일명: `public/world/tiles/t_{col}_{row}.png` (col 0 = 경도 -180°, row 0 = 위도 +90°)
  - **채널 인코딩 (RGB, 알파 없음, 8bit)**:
    | 채널 | 의미 | 인코딩 |
    |---|---|---|
    | R | 해안 부호 거리장(SDF) | `R = clamp(128 + d*2, 0, 255)`. `d` = 가장 가까운 해안까지의 거리(px). **바다는 양수, 육지는 음수**. 범위 ±63.5px(≈±310km). R=128이 해안선 |
    | G | 해저 깊이 | `G = round(255 * sqrt(depthMeters / 11000))`. 육지는 0 |
    | B | 국가 인덱스 | 육지: 그 땅의 국가. 바다: 200해리 근사 해역의 국가. 0 = 없음(공해 / 국가 없는 육지). 1~254 = `countries.json` 인덱스 |
  - PNG 인코딩은 `pngjs`로 raw RGB를 써서 색 관리나 감마 변환이 끼지 않게 한다.
  - 완전히 바다이면서 국가 0이고 깊이가 일정한 타일도 그대로 생성한다(단순성 우선).
- 저해상도 전체 지도: `public/world/world-lowres.png` 2048 × 1024, 같은 RGB 인코딩(SDF는 원본 픽셀 단위 기준 그대로, 다운샘플은 최근접). 미니맵과 원거리 샘플링, 첫 로딩 프리뷰에 쓴다.
- 표시용 지도: `public/world/world-map.png` 2048 × 1024. 사람이 보는 스타일 이미지다.
  - 바다: 깊이에 따라 `#0E6E86`(얕음) → `#031B2E`(깊음) 그라데이션
  - 해안 2px 밝은 선 `#5FD4D6` 40%
  - 육지: `#1E3A34`, 국경선 `#2C5249` 1px

## 3. 빌드 단계 (`scripts/build-world.mjs`)

모든 래스터는 전체 해상도 메모리 배열(`Uint8Array(8192*4096)`, `Float32Array` 등)로 처리한다. 노드 옵션 `--max-old-space-size=6144`.

1. **다운로드와 캐시**: 1절 파일들.
2. **국가 래스터화** → `countryLand: Uint8Array`
   - `countries.json` 인덱스 부여: `admin_0_countries`에서 **해안선이 있는 국가만**(바다 SDF 래스터와 인접한 국가) 1부터 순서대로. 254개를 넘으면 면적이 작은 순으로 제외한다.
   - `@napi-rs/canvas` 8192×4096 캔버스, `imageSmoothingEnabled=false`, **안티앨리어싱 없이** 국가마다 `fillStyle = rgb(index, 0, 0)`로 채운다. `d3-geo`의 `geoEquirectangular().scale(8192 / (2*Math.PI)).translate([4096, 2048])`과 `geoPath(projection, ctx)`를 쓰면 날짜변경선 처리는 d3가 해준다.
   - 캔버스 안티앨리어싱을 끌 수 없으면 픽셀값 반올림 후, 인덱스가 아닌 값(경계 혼색)은 최빈 이웃값으로 교정한다.
3. **육지 마스크** → `land: Uint8Array(0|1)` = `ne_10m_land ∪ minor_islands ∪ (countryLand > 0)`.
4. **부호 거리장**: 정확한 유클리드 거리 변환(Felzenszwalb & Huttenlocher 1D 2-pass 알고리즘)을 바다→육지, 육지→바다 양쪽으로 계산해서 `d = distToLand - distToSea`. 경도 방향은 **좌우가 이어지게**(wrap) 처리한다. 가장 쉬운 방법은 좌우로 256px씩 패딩한 배열에서 계산한 뒤 잘라내는 것이다.
   - 위도에 따른 경도 방향 거리 왜곡은 v1에서 무시한다(px 단위 그대로 사용).
5. **수심**:
   - 캔버스에 `L_0`(값 0) → `K_200` → `J_1000` → … → `A_10000` 순서로 각 폴리곤을 해당 깊이 값으로 덮어 그린다. 결과는 계단식 깊이 `stepDepth`.
   - 해안 근처 200m 이하 구간 보간: `stepDepth == 0`이고 바다인 픽셀은 `depth = min(200, 8 + seaDist_px * 18)` (해안에서 멀어질수록 깊어지는 대륙붕).
   - 계단 완화: 바다 픽셀에 대해 반경 4px 가우시안 블러(육지는 마스크 처리해서 블러 영향 제외), 블러 후 다시 `max(depth, 해안 보간값)`.
   - 결과를 G 채널로 인코딩한다.
6. **바다의 국가 해역(EEZ 근사)**: 육지 국가 픽셀(해안에 접한 것)을 시드로 하는 **다중 시드 BFS**(4방향 + 대각, wrap)를 바다 픽셀로 확장한다. 거리 75px(≈370km)까지만 확장하고, 먼저 도달한 국가가 해당 픽셀을 차지한다. 결과를 B 채널에 쓴다.
   - BFS 거리 대신 4단계 SDF의 바다 쪽 거리를 함께 써서 "해안에서 75px 이내"를 강제한다.
7. **타일 분할과 PNG 저장**, `world-lowres.png`, `world-map.png` 생성.
8. **메타데이터 JSON**:
   - `public/world/countries.json`
     ```json
     [{ "i": 1, "a3": "KOR", "a2": "KR", "ko": "대한민국", "en": "South Korea" }, ...]
     ```
     `NAME_KO`가 비어 있으면 `NAME_EN`을 쓴다. `a2`가 `-99`이면 `ISO_A2_EH`나 `WB_A2`로 대체하고, 그래도 없으면 빈 문자열(국기 없이 🌐).
   - `public/world/marine.json`: 해양 폴리곤을 단순화(Visvalingam, 대략 원본 정점의 5%; `topojson-simplify`나 직접 구현)한 GeoJSON. 피처마다 `{ ko, en, bbox }`를 넣는다. 목표 크기는 < 400KB.
   - `public/world/name-overrides.json`: 해양/국가 이름 덮어쓰기 표. 예: `{ "marine": { "Sea of Japan": "동해" }, "country": {} }`. **기본값은 빈 객체**로 두고, README에 "표기를 바꾸고 싶으면 여기를 수정"이라고 안내한다.
   - `public/world/spawns.json`: 01-PRD F9 목록. 각 좌표의 SDF를 검사해서 육지(R<136, 해안 4px 이내 포함)면 바다 방향으로 이동해 R≥140인 첫 픽셀로 보정한다.
   - `public/world/meta.json`: `{ version, width, height, tileSize, cols, rows, generatedAt, source: "Natural Earth 5.x" }`.
9. **자체 검증**(실패하면 스크립트 exit 1):
   | 좌표 (lat, lon) | 기대 |
   |---|---|
   | 37.56, 126.97 (서울) | 육지, KOR |
   | 35.10, 129.30 (부산 앞바다) | 바다, KOR 해역, 깊이 < 300m |
   | 34.20, 129.60 (대한해협 남동쪽) | 바다, KOR 또는 JPN |
   | 33.00, 131.50 (규슈 동쪽 바다) | 바다, JPN |
   | 0.0, -150.0 (태평양) | 바다, 깊이 > 3000m, 국가 0 또는 KIR |
   | 11.35, 142.20 (마리아나 해구 부근) | 깊이 > 7000m |
   | 48.85, 2.35 (파리) | 육지, FRA |
   | 30.0, 179.95 / 30.0, -179.95 | 둘 다 바다, SDF 차이 < 4 |
   - 결과 요약(국가 수, 타일 수, 총 용량)을 출력한다. 총 용량 목표는 < 15MB.

## 4. 런타임 로딩 (`src/world/tiles.ts`, `WorldData.ts`)

### 4.1 타일 로드
```ts
async function loadTile(col: number, row: number): Promise<Uint8ClampedArray /* RGBA 256*256*4 */> {
  const res = await fetch(`${BASE}/world/tiles/t_${col}_${row}.png`);
  const blob = await res.blob();
  const bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const cv = new OffscreenCanvas(256, 256);   // 미지원이면 document.createElement('canvas')
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  return ctx.getImageData(0, 0, 256, 256).data;
}
```
- LRU 캐시는 최대 64장. 로드 중인 Promise도 캐시해서 중복 요청을 막는다.
- 스트리밍: 매 프레임 플레이어가 속한 타일 + 8방향 이웃(경도 wrap, 위도는 클램프)을 보장한다. 물살 타기 중에는 진행 방향으로 2칸 앞까지 선로딩한다.
- 타일이 아직 없으면 `world-lowres.png`(처음 로딩 시 1장 받아둠)로 폴백 샘플링한다. 그래서 **샘플러는 절대 실패하지 않는다**.

### 4.2 샘플러 API
```ts
interface WorldSample {
  coastPx: number;       // SDF 픽셀 거리(+바다/-육지), 이중선형 보간
  coastUnits: number;    // coastPx * 43.9 (위도 방향 기준 근사)
  isLand: boolean;       // coastPx < 0
  depthM: number;        // 실제 미터, 이중선형 보간(G 디코딩: (G/255)^2 * 11000)
  seabedY: number;       // 게임 y (아래 4.3)
  countryIndex: number;  // 최근접 샘플(보간 안 함)
}
class WorldData {
  sample(lon: number, lat: number, out: WorldSample): void; // 할당 없음
  sampleCoast(lon: number, lat: number): number;
  sampleSeabedY(lon: number, lat: number): number;
  isReady(lon: number, lat: number): boolean;               // 고해상도 타일 로드 여부
  preload(center: Geo, radiusTiles: number): Promise<void>;
}
```
- 이중선형 보간은 **타일 경계에서 이웃 타일 픽셀을 참조**해야 한다(이웃 타일이 없으면 lowres 폴백).
- 단위 테스트: 가짜 타일 데이터로 경계 보간 연속성, wrap, 폴백 동작을 검증한다.

### 4.3 해저와 육지 높이 매핑 (게임 y)
- **바다**: `seabedY = -(6 + 110 * (1 - exp(-depthM / 2200)))` (최대 약 −116. 예전 `-(8 + 160(1 − e^(−d/1800)))`은 대륙붕 밖이 너무 깊어 바닥이 안 보이는 구간이 길었다. HUD 수심은 실제 depthM)
  - 해안(0m) → -6, 200m → -15.6, 1000m → -46, 4000m → -98, 11000m → -115
  - 해안 근처 얕은 바다를 자연스럽게 만들기 위해 `coastUnits < 60`이면 `seabedY = mix(-1.5, seabedY, smoothstep(0, 60, coastUnits))` → 해변처럼 완만하게 올라온다.
- **육지(배경용)**: `landY = min(45, 2 + (-coastPx) * 6) + fbm 노이즈(진폭 6)` → 해안에서 완만한 해변을 거쳐 언덕과 절벽이 된다.
- **디테일 노이즈**: 해저에는 2D fbm(4옥타브, 주기 40u, 진폭 = `min(6, 0.04 * |seabedY|)`)을 더한다. 노이즈 시드는 **지리 좌표 기반**으로 해서 rebase와 무관하게 결정적이게 한다.
- 플레이어 수심 표시: `잠수 = max(0, -playerY)` m, `해저 = depthM` m (실제 데이터값).

### 4.4 해역 판정 (`src/world/regions.ts`)
- 500ms마다 플레이어 위치에서 실행한다.
  - 국가: `countryIndex` → `countries.json` → `{flag, ko}`. 0이면 공해.
  - 해양 이름: `marine.json` 피처 중 bbox에 들어가는 것만 `d3.geoContains`로 검사한다. 여러 개가 겹치면 **면적이 가장 작은** 피처(대한해협 > 태평양)를 고른다. 없으면 대양 기본값(경위도 범위로 태평양/대서양/인도양/남극해/북극해 판정).
  - `name-overrides.json`을 적용한다.
- 국가가 바뀌면 `REGION.toastDebounceMs` 동안 새 국가가 유지될 때만 토스트를 띄우고 여권에 기록한다.

### 4.5 LocalField 텍스처 (`src/world/LocalField.ts`)
셰이더(수면 해안 포말, 해저 색)에서 해안 거리를 쓰기 위한 플레이어 주변 텍스처.
- 256×256 `DataTexture`(RG, `FloatType` 또는 `HalfFloatType`), 로컬 영역 **3000u × 3000u**를 덮는다(텍셀 ≈ 11.7u).
- R = coastUnits, G = depthM / 11000.
- origin rebase 때, 또는 3×3 타일 중 새 타일이 로드됐을 때 재생성한다(65k 샘플, 메인 스레드에서 ~5ms. 넘으면 워커로).
- uniform: `uFieldTex`, `uFieldOrigin`(로컬 xz 최소 좌표), `uFieldSize`(3000).

## 5. 지형 청크 (`src/game/terrain`)

- 청크 키: 지리 격자 기준 `(floor(lon / 0.2), floor(lat / 0.2))`. 0.2°는 위도 방향 200u.
- 청크 정점: 65×65 그리드. **정점마다 지리 좌표 → 샘플 → 로컬 좌표**로 계산한다. 이웃 청크와 경계 정점이 같은 지리 좌표를 공유하므로 이음새가 생기지 않는다.
- 로컬 위치는 origin이 바뀔 때마다 지오메트리 전체를 다시 만들지 않는다. 청크 기준점(남서 모서리) 로컬 좌표로 `mesh.position`만 옮기고, 정점은 **청크 기준점 상대 좌표**로 저장한다. 경도 축척 `cos(lat)`는 청크 생성 시점의 origin 위도와 거의 같으므로 rebase 후에도 오차가 무시할 수준이다. 단, origin 위도가 청크 생성 시점보다 2° 이상 달라지면 해당 청크를 재생성한다.
- 시야 반경: 프리셋별 청크 반경 r(낮음 2 / 보통 3 / 높음 4) → (2r+1)² 청크.
- 정점 색: 깊이와 고도에 따라(05 문서 해저 셰이더에서 처리하므로 attribute로 `depthM`, `coastUnits`를 넘긴다).
- LOD(선택): 반경 바깥 링은 33×33 정점 청크로 만든다.
