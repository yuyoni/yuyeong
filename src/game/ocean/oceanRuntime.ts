/** 수면 런타임: 파도 uniform, LocalField, CPU 파도 높이 */
import { engine, onRebase } from '@/src/game/engine';
import { makeFieldTexture, shared } from '@/src/game/shaders/uniforms';
import { localToGeo, unitsPerDegLon, type Geo } from '@/src/world/geo';
import { LocalField } from '@/src/world/LocalField';
import { DEG } from '@/src/lib/constants';
import { wrapLon } from '@/src/lib/math';
import { foamThreshold, setPhases } from '@/src/weather/waveParams';
import { SLOTS, modPhases, waveWobble } from './spectrum';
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

/** 현재 바람(포말 임계값, 돌풍 패치·물마루 흐름용) — WeatherSystem이 갱신 */
export const oceanWeather = { wind: 3, windDir: 0.5 };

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
  modPhases(engine.originShift.x, engine.originShift.z, tAbs % 1000000, waveState.modPhase);
  waveWobble(tAbs, waveState.ampWob, waveState.phaseWob);

  const u = shared;
  // 진폭 내림차순으로 업로드: 낮은 프리셋은 앞쪽(큰 파)만, 수평선 링은 앞 2개
  for (let j = 0; j < MAX_WAVES; j++) {
    const i = waveSet.order[j];
    u.uWaves.value[j].set(waveSet.dx[i], waveSet.dz[i], waveSet.k[i]);
    u.uWaveA.value[j] = waveSet.a[i] * waveState.ampWob[i];
    u.uWaveQ.value[j] = waveSet.q[i];
    u.uPhase.value[j] = phaseTracker.phase[i] + waveState.phaseWob[i];
    u.uWaveMod.value[j].set(SLOTS[i].modA, SLOTS[i].modB);
  }
  const mp = waveState.modPhase;
  u.uModPhase.value.set(mp[0], mp[1], mp[2], mp[3]);
  // 바람 좌표계(풍하 방향, 직각) + 그 좌표계에서의 원점 이동량(배정밀도 → 25600 모듈러)
  const wdx = Math.cos(oceanWeather.windDir);
  const wdz = -Math.sin(oceanWeather.windDir);
  const sx = engine.originShift.x;
  const sz = engine.originShift.z;
  u.uWindFrame.value.set(wdx, wdz, mod(sx * wdx + sz * wdz), mod(-sx * wdz + sz * wdx));
  u.uWind.value = oceanWeather.wind;
  u.uWaveAnchor.value.set(waveState.anchorX, waveState.anchorZ);
  u.uSetPhase.value.set(waveState.setPhase[0], waveState.setPhase[1], waveState.setPhase[2]);
  u.uChopCap.value = waveState.chopCap;
  u.uMaxHeight.value = Math.max(0.05, waveSet.sumA);
  let s2 = 0;
  for (let j = 0; j < Math.min(waveCount, MAX_WAVES); j++) s2 += (waveSet.a[waveSet.order[j]] * waveState.ampWob[waveSet.order[j]]) ** 2;
  u.uHeightScale.value = Math.max(0.05, Math.sqrt(2 * s2));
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
