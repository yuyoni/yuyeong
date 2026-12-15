import { describe, expect, it } from 'vitest';
import { computeAudioParams, type AudioInput } from '@/src/audio/params';
import { generateNoise } from '@/src/audio/noise';

const base: AudioInput = {
  underwaterT: 0,
  depth: 0,
  coastUnits: 5000,
  speed: 0,
  sunHeight: 0.8,
  cruising: false,
  waveHs: 0.5,
  wind: 2,
  rain: 0,
};

describe('audio params', () => {
  it('수면/수중 버스가 반대로 움직이고 수중이면 마스터 로우패스 900Hz', () => {
    const s = computeAudioParams(base);
    expect(s.surfaceGain).toBe(1);
    expect(s.underwaterGain).toBe(0);
    expect(s.masterCutoff).toBeCloseTo(20000);
    const u = computeAudioParams({ ...base, underwaterT: 1, depth: 30 });
    expect(u.surfaceGain).toBe(0);
    expect(u.underwaterGain).toBe(1);
    expect(u.masterCutoff).toBeCloseTo(900);
  });

  it('파고가 크면 파도 소리가 크고 밝다', () => {
    const calm = computeAudioParams({ ...base, waveHs: 0.3 });
    const rough = computeAudioParams({ ...base, waveHs: 5 });
    expect(rough.waveGain).toBeGreaterThan(calm.waveGain * 2);
    expect(rough.waveCutoff).toBeGreaterThan(calm.waveCutoff + 800);
  });

  it('바람: 0이면 거의 무음, 15 이상 최대', () => {
    expect(computeAudioParams({ ...base, wind: 0 }).windGain).toBeLessThan(0.01);
    const max = computeAudioParams({ ...base, wind: 15 }).windGain;
    expect(computeAudioParams({ ...base, wind: 25 }).windGain).toBeCloseTo(max);
    expect(max).toBeGreaterThan(0.8);
  });

  it('비: 수면 위에서 크게, 수중에서는 아주 작게', () => {
    const above = computeAudioParams({ ...base, rain: 1 });
    const below = computeAudioParams({ ...base, rain: 1, underwaterT: 1 });
    expect(above.rainGain).toBeGreaterThan(0.5);
    expect(below.rainGain).toBe(0);
    expect(below.rainUnderGain).toBeGreaterThan(0);
    expect(below.rainUnderGain).toBeLessThan(0.1);
  });

  it('해안 쇄파는 해안에 가까울수록 크다', () => {
    expect(computeAudioParams({ ...base, coastUnits: 500 }).breakerGain).toBe(0);
    expect(computeAudioParams({ ...base, coastUnits: 20 }).breakerGain).toBeGreaterThan(0.4);
  });

  it('럼블은 깊을수록 낮아지고, 이동할수록 거품이 잦다', () => {
    const a = computeAudioParams({ ...base, underwaterT: 1, depth: 5 });
    const b = computeAudioParams({ ...base, underwaterT: 1, depth: 300 });
    expect(b.rumbleFreq).toBeLessThan(a.rumbleFreq);
    expect(computeAudioParams({ ...base, speed: 16 }).bubbleInterval).toBeLessThan(
      computeAudioParams({ ...base, speed: 0 }).bubbleInterval,
    );
  });

  it('노이즈 생성기: 범위 안, 브라운은 화이트보다 저역(이웃 샘플 상관 큼)', () => {
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const k of ['white', 'pink', 'brown'] as const) {
      const n = generateNoise(k, 4096, rnd);
      for (const v of n) expect(Math.abs(v)).toBeLessThan(2);
    }
    const corr = (a: Float32Array) => {
      let s = 0;
      let s2 = 0;
      for (let i = 1; i < a.length; i++) {
        s += a[i] * a[i - 1];
        s2 += a[i] * a[i];
      }
      return s / s2;
    };
    expect(corr(generateNoise('brown', 4096, rnd))).toBeGreaterThan(corr(generateNoise('white', 4096, rnd)) + 0.5);
  });
});
