/** 수면 런타임: 파도 uniform, LocalField, CPU 파도 높이 */
import { engine, onRebase } from '@/src/game/engine';
import { makeFieldTexture, shared } from '@/src/game/shaders/uniforms';
import { localToGeo, type Geo } from '@/src/world/geo';
import { LocalField } from '@/src/world/LocalField';
import { accumulatePhase, coastDamping, waveHeight, waveState } from './gerstner';

export const field = new LocalField(256, 3000);
let fieldTex = makeFieldTexture(field.size, field.data);
const geo: Geo = { lon: 0, lat: 0 };

/** CPU 수면 높이: 셰이더와 같은 파도 수, 해안 감쇠 포함 */
export function oceanHeightAt(x: number, z: number): number {
  localToGeo(x, z, engine.origin, geo);
  const damp = coastDamping(engine.world.sampleCoast(geo.lon, geo.lat) * 43.9453125);
  if (damp <= 0) return 0;
  return waveHeight(x, z, shared.uTime.value, waveState.count, damp);
}

let installed = false;
export function installOcean(): () => void {
  if (installed) return () => {};
  installed = true;
  engine.waveHeightAt = oceanHeightAt;
  const off = onRebase((dx, dz) => {
    accumulatePhase(dx, dz);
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

/** 매 프레임: uniform 갱신 + LocalField 단계 생성 */
export function updateOcean(dt: number, px: number, pz: number, waveCount: number): void {
  shared.uTime.value = engine.time;
  waveState.count = waveCount;
  shared.uWaveCount.value = waveCount;
  const ph = shared.uPhase.value;
  for (let i = 0; i < ph.length; i++) ph[i] = waveState.phase[i];
  shared.uNoiseOffset.value.set(mod(engine.originShift.x), mod(engine.originShift.z));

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
