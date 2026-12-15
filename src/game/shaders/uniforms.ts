/**
 * 여러 머티리얼이 공유하는 uniform 객체(같은 참조를 넣어 한 번에 갱신).
 */
import { Color, DataTexture, HalfFloatType, LinearFilter, RGFormat, Vector2, Vector3, ClampToEdgeWrapping } from 'three';
import { DataUtils } from 'three';
import { MAX_WAVES, WAVE_PARAMS } from '@/src/game/ocean/gerstner';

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
  uUwFogDensity: { value: 0.018 },
  /** 카메라 수심(+수중) */
  uCamDepth: { value: 0 },
  /** 파도 */
  uWaves: { value: WAVE_PARAMS.map((w) => new Vector3(w.dx, w.dz, w.k)) },
  uWaveA: { value: WAVE_PARAMS.map((w) => w.a) },
  uWaveC: { value: WAVE_PARAMS.map((w) => w.c) },
  uPhase: { value: new Array<number>(MAX_WAVES).fill(0) },
  uWaveCount: { value: 6 },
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
