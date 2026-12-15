/** 수면 런타임: 파도 uniform, LocalField, CPU 파도 높이 */
import { engine, onRebase } from '@/src/game/engine';
import { makeFieldTexture, shared } from '@/src/game/shaders/uniforms';
import { localToGeo, unitsPerDegLon, type Geo } from '@/src/world/geo';
import { LocalField } from '@/src/world/LocalField';
import { DEG } from '@/src/lib/constants';
import { wrapLon } from '@/src/lib/math';
import { foamThreshold, setPhases } from '@/src/weather/waveParams';
import { MAX_WAVES, ampAt, coastSteepness, moveAnchor, phaseTracker, rebaseAnchor, waveHeight, waveSet, waveState } from './gerstner';

export const field = new LocalField(256, 3000);
let fieldTex = makeFieldTexture(field.size, field.data);
const geo: Geo = { lon: 0, lat: 0 };

/** CPU 수면 높이: 셰이더와 같은 파도 수, 해안 계수·공간 변화·쇄파 가파름 포함 */
export function oceanHeightAt(x: number, z: number): number {
  localToGeo(x, z, engine.origin, geo);
  const coast = engine.world.sampleCoast(geo.lon, geo.lat) * 43.9453125;
  const amp = ampAt(x, z, coast);
  if (amp <= 0) return 0;
  return waveHeight(x, z, waveState.count, amp, coastSteepness(coast));
}

let installed = false;
export function installOcean(): () => void {
  if (installed) return () => {};
  installed = true;
  engine.waveHeightAt = oceanHeightAt;
  const off = onRebase((dx, dz) => {
    rebaseAnchor(dx, dz);
    field.shift(dx, dz);
    shared.uFieldOrigin.value.set(field.originX, field.originZ);
  });
  return () => {
    off();
    installed = false;
    engine.waveHeightAt = () => 0;
  };
}

const MOD = 25600;
const mod = (v: number) => ((v % MOD) + MOD) % MOD;

/** 현재 바람(포말 임계값용) — WeatherSystem이 갱신 */
export const oceanWeather = { wind: 3 };

/**
 * 매 프레임: 파도 위상(기준점=플레이어, 절대 시각 동기화) + uniform 갱신 + LocalField 단계 생성.
 * 파도 세트 자체는 WeatherSystem이 setWaveWeather()로 먼저 갱신한다.
 */
export function updateOcean(dt: number, px: number, pz: number, waveCount: number): void {
  shared.uTime.value = engine.time;
  waveState.count = waveCount;
  shared.uWaveCount.value = waveCount;

  // 기준점을 플레이어로 옮기며 위상 누적, 그다음 절대 시각 기준 적분/동기화
  moveAnchor(px, pz);
  const o = engine.origin;
  const gx = wrapLon(o.lon) * unitsPerDegLon(o.lat) + waveState.anchorX;
  const gz = -o.lat * DEG + waveState.anchorZ;
  const tAbs = Date.now() / 1000;
  phaseTracker.update(waveSet, dt, gx, gz, tAbs);
  setPhases(engine.originShift.x, engine.originShift.z, tAbs % 100000, waveState.setPhase);

  const u = shared;
  for (let i = 0; i < MAX_WAVES; i++) {
    u.uWaves.value[i].set(waveSet.dx[i], waveSet.dz[i], waveSet.k[i]);
    u.uWaveA.value[i] = waveSet.a[i];
    u.uWaveQ.value[i] = waveSet.q[i];
    u.uPhase.value[i] = phaseTracker.phase[i];
  }
  u.uWaveAnchor.value.set(waveState.anchorX, waveState.anchorZ);
  u.uSetPhase.value.set(waveState.setPhase[0], waveState.setPhase[1], waveState.setPhase[2]);
  u.uChopCap.value = waveState.chopCap;
  u.uMaxHeight.value = Math.max(0.05, waveSet.sumA);
  u.uFoamThreshold.value = foamThreshold(oceanWeather.wind);
  u.uNoiseOffset.value.set(mod(engine.originShift.x), mod(engine.originShift.z));

  field.maybeStart(px, pz, engine.origin, engine.world.version, dt);
  // 첫 생성은 한 번에, 이후에는 프레임당 32행
  if (field.step(engine.world, field.hasData ? 32 : field.size)) {
    fieldTex.dispose();
    fieldTex = makeFieldTexture(field.size, field.data);
    shared.uFieldTex.value = fieldTex;
    shared.uFieldOrigin.value.set(field.originX, field.originZ);
    shared.uFieldSize.value = field.extent;
  }
}
