/**
 * 여러 머티리얼이 공유하는 uniform 객체(같은 참조를 넣어 한 번에 갱신).
 */
import { Color, DataTexture, HalfFloatType, LinearFilter, RGFormat, Vector2, Vector3, Vector4, ClampToEdgeWrapping } from 'three';
import { DataUtils } from 'three';
import { MAX_WAVES } from '@/src/game/ocean/gerstner';

const emptyField = (() => {
  const d = new Uint16Array(2 * 2 * 2);
  for (let i = 0; i < 4; i++) {
    d[i * 2] = DataUtils.toHalfFloat(5000);
    d[i * 2 + 1] = DataUtils.toHalfFloat(0.4);
  }
  const t = new DataTexture(d, 2, 2, RGFormat, HalfFloatType);
  t.needsUpdate = true;
  return t;
})();

export function makeFieldTexture(size: number, data: Uint16Array): DataTexture {
  const t = new DataTexture(data, size, size, RGFormat, HalfFloatType);
  t.magFilter = LinearFilter;
  t.minFilter = LinearFilter;
  t.wrapS = ClampToEdgeWrapping;
  t.wrapT = ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

export const shared = {
  uTime: { value: 0 },
  uSunDir: { value: new Vector3(0.3, 0.7, -0.5).normalize() },
  uSunColor: { value: new Color('#FFF4E0') },
  uSunIntensity: { value: 1 },
  /** 0(낮) ~ 1(밤) */
  uNight: { value: 0 },
  uSkyZenith: { value: new Color('#3B7CC4') },
  uSkyHorizon: { value: new Color('#A9D3E6') },
  uFogColor: { value: new Color('#A9D3E6') },
  uFogDensity: { value: 0.00018 },
  uDeepColor: { value: new Color('#04293A') },
  uShallowColor: { value: new Color('#0F7C8C') },
  /** 수중 블렌드 0→1 */
  uUnderwater: { value: 0 },
  uUwFogColor: { value: new Color('#1A8A9A') },
  uUwFogDensity: { value: 0.0138 },
  /** 수중 안개 그라데이션: 위(밝은 청록)·아래(깊은 남색) 색(선형), 깊은 바다 계수, 낮 계수 */
  uUwFogUp: { value: new Color('#2A9DB0') },
  uUwFogDown: { value: new Color('#0A3550') },
  uUwDeep: { value: 0 },
  uUwSun: { value: 1 },
  /** 카메라 수심(+수중) */
  uCamDepth: { value: 0 },
  /** 파도(날씨에서 매 프레임 갱신): dx, dz, k */
  uWaves: { value: Array.from({ length: MAX_WAVES }, () => new Vector3(1, 0, 0.1)) },
  uWaveA: { value: new Array<number>(MAX_WAVES).fill(0) },
  /** Gerstner 수평 변위 배율 */
  uWaveQ: { value: new Array<number>(MAX_WAVES).fill(1) },
  uPhase: { value: new Array<number>(MAX_WAVES).fill(0) },
  uWaveCount: { value: 12 },
  /** 파별 공간 변조 계수(modA, modB) */
  uWaveMod: { value: Array.from({ length: MAX_WAVES }, () => new Vector2(1, 0)) },
  /** 공간 변조 노이즈 위상 4개 */
  uModPhase: { value: new Vector4(0, 0, 0, 0) },
  /** 바람 좌표계: 풍하 방향(x,z), 그 좌표계에서의 원점 이동량 mod 25600(풍하, 직각) */
  uWindFrame: { value: new Vector4(1, 0, 0, 0) },
  /** 풍속 m/s */
  uWind: { value: 3 },
  /** 근거리 수면 정점 간격(u, 프리셋) */
  uGridStep: { value: 300 / 256 },
  /** 근거리 수면 메시 중심(로컬): 정점 변위 대역 제한 거리 기준 */
  uOceanCenter: { value: new Vector2(0, 0) },
  /** 디테일 노멀 층 수(프리셋 2~4) */
  uDetailLayers: { value: 4 },
  /** 위상 기준점(로컬) */
  uWaveAnchor: { value: new Vector2(0, 0) },
  /** 세트파 위상 3개 */
  uSetPhase: { value: new Vector3(0, 0, 0) },
  uChopCap: { value: 1 },
  /** 진폭 합(높이 정규화) */
  uMaxHeight: { value: 1 },
  /** 마루/골 색 정규화: 사용 중인 파의 √(2Σa²) ≈ 2σ */
  uHeightScale: { value: 1 },
  /** 마루 포말 Jacobian 임계값(바람이 세면 올라감) */
  uFoamThreshold: { value: 0.35 },
  /** 날씨: 비 0..1, 구름 0..1, 번개 플래시 0..1 */
  uRain: { value: 0 },
  uCloud: { value: 0 },
  uLightning: { value: 0 },
  /** rebase 누적 이동량 mod 25600 (노이즈 연속성) */
  uNoiseOffset: { value: new Vector2(0, 0) },
  /** 지리 좌표 기반 코스틱 UV 오프셋 */
  uGeoOffset: { value: new Vector2(0, 0) },
  /** LocalField */
  uFieldTex: { value: emptyField },
  uFieldOrigin: { value: new Vector2(-1500, -1500) },
  uFieldSize: { value: 3000 },
  /** 코스틱 강도(태양) */
  uCaustics: { value: 1 },
};
