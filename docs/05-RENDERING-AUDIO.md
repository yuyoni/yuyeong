# 05. 렌더링 & 사운드

목표는 "포토리얼"이 아니라 **"진짜 바다 같다"는 체감**이다. 체감은 ① 파도의 움직임, ② 수중의 색, 안개, 빛, ③ 소리 전환이 결정한다. 이 세 가지를 최우선으로 다듬는다.

## 1. 렌더러 설정
```tsx
<Canvas
  dpr={preset.dpr}
  gl={{ antialias: false, powerPreference: 'high-performance', alpha: false }}
  camera={{ fov: 60, near: 0.1, far: 6000 }}
  onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 0.9; gl.outputColorSpace = THREE.SRGBColorSpace; }}
/>
```
- 안티앨리어싱은 postprocessing의 SMAA로 처리한다(낮음 프리셋은 끔).
- 그림자는 쓰지 않는다(성능). 대신 수중 코스틱과 앰비언트 오클루전 느낌의 정점 색으로 깊이감을 낸다.

## 2. 그래픽 프리셋
| 항목 | 낮음 | 보통 | 높음 |
|---|---|---|---|
| dpr | [1, 1] | [1, 1.5] | [1, 2] |
| 근거리 수면 그리드 | 128² | 256² | 384² |
| 지형 청크 반경 | 2 | 3 | 4 |
| Gerstner 파도 수 | 4 | 6 | 8 |
| 후처리 | 수중 효과만 | + SMAA, Bloom(약하게) | + SMAA, Bloom, 수중 색수차 |
| God rays | 끔 | 8개 | 14개 |
| 부유 입자 | 600 | 1500 | 3000 |
| 물고기 떼(선택) | 끔 | 3무리×40 | 5무리×60 |
| glass blur | 끔 | 켬 | 켬 |

- **자동**: drei `<PerformanceMonitor>`로 시작은 "보통", 평균 fps < 45가 3초 지속되면 한 단계 내리고, > 58이 10초 지속되면 한 단계 올린다(최대 "높음"). 전환은 세션당 최대 4회.
- 모바일(터치 + 화면 폭 < 900)은 "낮음"에서 시작한다.

## 3. 하늘과 조명 (`SkyDome.tsx`, `world/sun.ts`)
- `sun.ts`: 현재 UTC와 플레이어 위경도로 태양 고도와 방위를 계산한다(NOAA 간이식: 적위, 균시차, 시간각). 설정이 "항상 낮"이면 고도 45°, "노을"이면 4°, "밤"이면 -20°로 고정한다.
- drei `<Sky>`: `sunPosition`, `turbidity 6`, `rayleigh 1.2 + (1 - sunHeight)*1.5`, `mieCoefficient 0.005`, `mieDirectionalG 0.8`.
- 밤(태양 고도 < -6°): drei `<Stars radius={2000} depth={50} count={4000} fade />`. 달빛은 `DirectionalLight` 색 `#8FA8D8`, 강도 0.15.
- 조명: `DirectionalLight`(태양색: 고도에 따라 `#FFF4E0` → 노을 `#FF9E5E`) + `HemisphereLight`(하늘색 / `#0B2230`).
- 하늘 반사용 환경맵: 태양 위치가 1° 이상 바뀔 때마다 `PMREMGenerator`로 하늘만 렌더해서 `scene.environment`를 갱신한다(실제 시간 모드에서는 몇 분에 한 번).

## 4. 수면 (`ocean/`)

### 4.1 Gerstner 파도 (`gerstner.ts`, CPU와 GPU가 같은 파라미터 사용)
```ts
interface Wave { dirDeg: number; wavelength: number; steepness: number; speedMul: number }
export const WAVES: Wave[] = [
  { dirDeg:  20, wavelength: 60,  steepness: 0.18, speedMul: 1.0 },
  { dirDeg: -15, wavelength: 31,  steepness: 0.16, speedMul: 1.0 },
  { dirDeg:  65, wavelength: 18,  steepness: 0.14, speedMul: 1.0 },
  { dirDeg: -50, wavelength: 11,  steepness: 0.12, speedMul: 1.0 },
  { dirDeg:  35, wavelength: 6.5, steepness: 0.10, speedMul: 1.0 },
  { dirDeg: -80, wavelength: 4.1, steepness: 0.08, speedMul: 1.0 },
  { dirDeg:  10, wavelength: 2.6, steepness: 0.06, speedMul: 1.0 },
  { dirDeg: 100, wavelength: 1.7, steepness: 0.05, speedMul: 1.0 },
];
// k = 2π/λ, c = sqrt(9.8/k) * speedMul, a = steepness / k
// P.x += D.x * a * cos(k*(D·xz) - c*t); P.y += a * sin(...); P.z += D.z * a * cos(...)
```
- **월드 위상 연속성**: 파도 위상은 로컬 xz가 아니라 `xz + uOriginOffset`으로 계산한다. `uOriginOffset`은 rebase 누적 이동량을 1000으로 모듈러한 값으로, rebase 때 파도가 튀지 않게 한다. 모든 파장이 1000의 약수가 아니므로 정확히 맞추려면 각 파도 위상을 rebase 때 CPU에서 `phase += k*(D·Δ)`로 누적해서 uniform 배열 `uPhase[i]`로 넘긴다(**이 방식을 쓴다**).
- 해안 감쇠: 해안 근처(coastUnits < 40)에서는 파고를 `smoothstep(0, 40, coastUnits)`로 줄이고, 대신 4.3의 포말을 늘린다.
- CPU: `waveHeight(x, z, t)`를 고정점 반복 2회로 근사한다(Gerstner는 수평 변위가 있어서). 플레이어 bob, 카메라 수면 판정, 수중 여부 판정에 쓴다.

### 4.2 메시
- `OceanSurface`: 300u × 300u 평면을 카메라 xz에 **그리드 간격 단위로 스냅**해서 따라가게 한다(스냅하지 않으면 정점이 미끄러져 보인다). 프리셋별 해상도.
- `OceanHorizon`: 반경 300 ~ 5500u의 링 메시(방사형 64 × 원주 128). 파도는 큰 파장 2개만, 노멀은 디테일 노멀맵 없이 처리한다. fog로 수평선에 녹아들게 한다.
- 둘 다 같은 `ShaderMaterial`을 쓰고 define으로 분기한다. `side: DoubleSide`(아래에서 올려다볼 때 필요).

### 4.3 수면 프래그먼트 셰이더 요소
1. **노멀**: Gerstner 해석 노멀 + 디테일 노멀(프로시저럴 노이즈 2레이어를 반대 방향으로 흘림, 스케일 0.15 / 0.37).
2. **프레넬**: Schlick, F0 = 0.02.
3. **반사**: `scene.environment`(하늘 PMREM)에서 반사 벡터로 샘플링한다. 태양 스펙큘러는 `pow(max(dot(R, sunDir), 0), 720) * 태양 강도`.
4. **굴절, 물색**: 깊은 색 `#04293A`, 얕은 색 `#0F7C8C`. 해안 거리(LocalField)가 가깝고 얕을수록 얕은 색과 청록 투명감을 섞는다. 파도 마루(높이 > 0.6 * 최대)에 서브서피스 산란으로 밝은 청록 `#2BB5B0`을 시선과 태양 역광 기준으로 더한다.
5. **포말**:
   - 파도 마루 포말: Gerstner의 Jacobian < 0.35인 곳 + 노이즈 마스크.
   - 해안 포말: `coastUnits < 25`에서 해안과 평행하게 밀려오는 띠 `sin(coastUnits*0.6 - t*1.4)`를 노이즈로 끊어 흰색 `#E6F7F9`.
6. **아래에서 본 수면(backface, `gl_FrontFacing == false`)**:
   - 스넬의 창: 시선과 수면 노멀의 각이 48.6° 이내면 하늘 색(밝게, 약간 왜곡), 바깥이면 전반사로 수중 안개색 `uDeepColor * 1.2`.
   - 창 경계에 얇은 밝은 링을 넣는다.
7. **fog**: 수면 위에서는 three 기본 fog(하늘 지평선 색, Exp2 0.00018), 수중에서는 아래 5절의 수중 fog를 셰이더에서 동일하게 적용한다.

## 5. 수중 (`underwater/`)

카메라 y < `waveHeight(camera.xz)` - 0.05 이면 **수중 모드**다. 전환은 0.25초 블렌드(`uUnderwater` 0→1).

| 요소 | 사양 |
|---|---|
| 안개 | `FogExp2`. 색 = `mix(#1A8A9A, #02121F, smoothstep(0, 120, depth))` × 태양 고도 계수(밤 0.25). 밀도 = 0.018 + depth*0.00012 (최대 0.04) |
| 배경색 | 수중일 때 `scene.background`를 안개색으로 바꾼다(하늘이 보이지 않게) |
| 코스틱 | 해저 셰이더에서 처리. 보로노이 기반 패턴 2레이어를 서로 다른 방향과 속도로 흘려 `min` 합성 → `pow(…, 3)`. 강도 = `sunIntensity * exp(-depth/25)`. 지리 좌표 기반 UV(rebase 무관). 플레이어 아바타 위에도 약하게(머티리얼 `onBeforeCompile`) |
| 빛줄기(God rays) | 수면 바로 아래 카메라 주변 반경 40u에 세로로 긴 원뿔 메시 N개. 태양 방향으로 기울인다. Additive, 노이즈로 흔들리는 alpha. 깊이 30 이상이면 페이드아웃, 밤에는 끔 |
| 부유 입자 | `Points` N개. 카메라 중심 40u 박스 안에서 wrap되고, 느리게 떠다닌다. 크기 감쇠, 수중에서만 보임 |
| 거품 | 플레이어 입수, 하강, 빠르게 헤엄칠 때 입과 손에서 방출. 인스턴스 구 60개 풀, 위로 가속하며 흔들림, 수면에서 소멸 |
| 화면 효과 (`UnderwaterEffect`, postprocessing `Effect`) | (1) 사인 기반 UV 왜곡 진폭 0.0025, (2) 깊이에 따른 채도 감소와 청록 틴트, (3) 비네트 0.35, (4) (높음) 색수차 0.0015. "흔들림 줄이기"면 (1)을 끈다 |
| 수면 경계 | 카메라가 수면을 가로지르는 순간 화면에 물방울이 흘러내리는 오버레이 0.8초(수면 위로 나올 때만). 노이즈 셰이더로 구현 |

## 6. 해저와 육지 셰이더 (`shaders/seabed.ts`)
- attribute: `depthM`, `coastUnits`, `isLand`.
- 색 램프:
  - 육지: 해변 모래 `#D8C79A`(coastUnits > -15) → 풀 `#4E6B3A` → 바위 `#5B5B52`(높이 > 25, 경사 큰 곳)
  - 바다 바닥: 모래 `#C9B98A`(< 30m) → `#8C8A70`(< 200m) → 진흙 `#3A4A4A`(< 2000m) → `#1B2429`
- 해저 표면 노이즈 노멀(모래 물결 무늬: 해안과 평행한 sin 패턴 + 노이즈)
- 코스틱(5절), 수중 fog 적용
- 수면 위에서 보는 얕은 해저는 수면 셰이더 굴절 색과 자연스럽게 섞인다(수면 알파 대신 색 혼합으로 처리하고, 투명 렌더링은 피한다).

## 7. 아바타 (`Swimmer.tsx`, `swimAnimation.ts`)
- 프로시저럴 사람: 머리(구 r=0.22) + 수영모(반구, 플레이어 색) + 고글(얇은 토러스 2개, 어두운 색) + 몸통(캡슐) + 위팔·아래팔·허벅지·종아리(캡슐) + 손·발(작은 납작 박스). 전체 길이 약 1.8.
- 머티리얼: `MeshStandardMaterial`(피부 `#E8C4A0` 계열 3톤 중 랜덤, id 해시로 결정), 수영복은 플레이어 색을 어둡게.
- 계층 구조: `root → pelvis → spine → (head, shoulderL/R → elbow → hand), hipL/R → knee → foot`.
- 영법(상태에 따라 블렌드, 0.3초 크로스페이드):
  | 상태 | 조건 | 동작 |
  |---|---|---|
  | `tread` | 수면, 속도 < 0.5 | 몸 수직, 팔을 수평으로 젓고 다리는 자전거 |
  | `freestyle` | 수면, 이동 중 | 몸 수평, 팔 교대 회전(주기 = 1.2s / 속도배율), 6비트 킥, 몸통 롤 ±25°, 호흡 시 머리 회전 |
  | `dive` | 수중, 이동 중 | 평영식 팔 + 돌핀킥(몸 웨이브) |
  | `float` | 수중, 정지 | 느린 개헤엄 |
  | `cruise` | 물살 타기 | 팔은 앞으로 쭉 뻗은 유선형, 다리는 작은 킥 |
- 이모트: `wave`(한 팔 들어 흔들기), `jump`(돌고래처럼 수면 위로 포물선 점프 1.2초 + 첨벙), `heart`(머리 위 하트 파티클), `bubbles`(거품 폭발).
- 진행 방향: 몸통이 속도 벡터를 향해 slerp로 회전한다(수평 수영 시 피치 포함).
- 원격 플레이어도 같은 컴포넌트를 쓴다. 상태와 속도는 보간된 스냅샷에서 계산한다.

## 8. 카메라 (`CameraRig.tsx`)
- 3인칭 궤도: yaw/pitch(−70°~+60°), 거리 3~14(휠), 대상은 플레이어 머리 + (0, 0.4, 0).
- 스프링 추적(`damp`, λ=8). 빠르게 헤엄칠 때 FOV +6°, 물살 타기 때 +12°와 스피드 라인.
- **수면 경계 처리**: 카메라와 플레이어가 수면을 사이에 두면(한쪽 위, 한쪽 아래) 화면이 반반 갈리는 게 어색하다. 플레이어가 수중이면 카메라 y를 `waveHeight - 0.3` 이하로, 수면 위면 `waveHeight + 0.3` 이상으로 클램프한다. 수면에서 헤엄칠 때는 수면 위 시점을 유지한다.
- 지형 충돌: 카메라가 해저나 육지 아래로 내려가면 거리를 줄인다(샘플러 사용).
- 흔들림(bob): 수면에서 파도 높이 변화의 30%를 반영한다("흔들림 줄이기"면 0).

## 9. 사운드 (`audio/`)

### 9.1 그래프
```
                 ┌─ surfaceBus (파도, 해안 파도, 바람) ─┐
 sources ───────▶├─ underwaterBus (먹먹한 앰비언스, 거품) ┼─▶ ambientGain ─┐
                 └─ sfxBus (첨벙, 손젓기, 이모트, UI) ────────▶ sfxGain ───┼─▶ masterGain ─▶ DynamicsCompressor ─▶ destination
 원격 플레이어 ─▶ PannerNode(HRTF) ─▶ worldLowpass(수중이면 800Hz) ─▶ sfxGain
```
- `AudioContext`는 "입수하기" 클릭 때 생성하거나 `resume()`한다.
- `params.ts`(순수 함수): `(underwaterT, depth, coastUnits, speed, sunHeight, cruising) → { surfaceGain, underwaterGain, waveCutoff, breakerGain, windGain, rumbleFreq, ... }`. 단위 테스트 대상이다.
- `audio.update()`는 20Hz로 실행하고, 파라미터 변경은 `setTargetAtTime(v, now, 0.15)`로 부드럽게 한다.

### 9.2 합성 레시피 (기본 모드, 파일 0개)
노이즈 소스: 2초 길이 버퍼를 루프 재생한다. 화이트, 핑크(Paul Kellet 필터), 브라운(적분 + 누설) 세 가지를 미리 생성한다.

| 소리 | 레시피 |
|---|---|
| **먼바다 파도(surface swell)** | 핑크 노이즈 → Lowpass(600~1400Hz, LFO 0.08~0.15Hz로 출렁) → Gain(LFO 0.1Hz, 0.4~1.0). 서로 다른 LFO 주기로 2레이어를 겹쳐서 규칙성을 없앤다 |
| **해안 부서지는 파도(breaker)** | 7~12초 랜덤 간격으로 트리거. 핑크 노이즈 → Bandpass(800Hz → 400Hz 스윕) → 엔벨로프(attack 1.2s, peak, release 3.5s, 끝에 화이트 노이즈 Highpass 3kHz "쏴아" 꼬리 2s). 볼륨 = `smoothstep(400, 20, coastUnits)` |
| **바람** | 화이트 노이즈 → Bandpass(Q 0.7, 400~900Hz 느리게 변화) → 매우 작은 볼륨. 수면 위에서만, 물살 타기 때 증가 |
| **수중 앰비언스** | 브라운 노이즈 → Lowpass 350Hz → Gain. + 사인 45~60Hz 럼블(깊이에 따라 낮아짐, 아주 작게). + 피치가 매우 낮은 핑크 노이즈 Lowpass 150Hz 레이어(압력감) |
| **거품 방울** | 사인 오실레이터, 주파수 600~1400Hz에서 50ms 동안 +30% 상승 스윕, 엔벨로프 5ms/60ms. 수중에서 랜덤 간격(0.3~2s), 이동할수록 자주 |
| **손젓기 물보라(stroke)** | 영법 사이클에 동기화. 화이트 노이즈 → Bandpass 1.5~3kHz → 엔벨로프 10ms/180ms. 수면 freestyle일 때만 |
| **첨벙(splash, 입수/점프)** | 노이즈 버스트 2레이어(저역 300Hz 바디 + 고역 4kHz 스프레이) + 랜덤 물방울 거품 6개. 수중으로 들어갈 때는 뒤에 수중 "웅" 0.5초 |
| **물살 타기 루프** | 핑크 노이즈 → Bandpass 1.2kHz(Q 1.5) + 바람 증폭 |
| **UI 뽁** | 거품 방울 레시피, 볼륨 0.15 |

### 9.3 수면 경계 전환
- 수중 진입: `surfaceBus` 볼륨을 0.3초 안에 0으로, `underwaterBus`는 0.3초 안에 1로. 동시에 마스터 체인의 Lowpass를 20kHz → 900Hz로 0.25초 스윕하고, 첨벙과 "웅"을 재생한다.
- 수면 복귀: 반대로 전환하고 "푸하" 호흡음(노이즈 Bandpass 1kHz, 0.4초)을 낸다.

### 9.4 샘플 모드 (선택)
- `public/audio/manifest.json`이 있으면 로드한다:
  ```json
  { "surfaceLoop": "surface.ogg", "breakers": ["break1.ogg","break2.ogg"], "underwaterLoop": "under.ogg", "splash": ["splash1.ogg"] }
  ```
- 있는 항목만 합성음을 대체한다. 없거나 로드에 실패하면 합성음을 그대로 쓴다.
- README에 "Freesound에서 CC0 라이선스로 `ocean waves`, `underwater ambience`, `splash` 검색 → ogg 변환 후 넣기" 안내를 쓴다. **레포에는 오디오 파일을 포함하지 않는다.**

## 10. 성능 체크리스트
- 머티리얼과 지오메트리 공유: 원격 아바타 24명이 같은 지오메트리와 머티리얼 인스턴스를 공유한다(색만 uniform/instance color).
- 청크 생성은 워커에서 하고, 메인 스레드에서는 프레임당 최대 2개만 `BufferGeometry`로 반영한다.
- `useFrame` 안에서 할당 금지, `Vector3`는 재사용한다.
- draw call 목표 < 150(보통). 디버그 오버레이에 `gl.info.render.calls`를 표시한다.
- 탭이 백그라운드로 가면 `frameloop="never"`, 오디오는 suspend, 네트워크 송신은 1Hz로.
