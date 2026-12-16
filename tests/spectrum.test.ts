import { describe, expect, it } from 'vitest';
import {
  CPU_WAVES,
  MAX_CHOP,
  MAX_KA,
  AMP_WOBBLE,
  MOD_MAX,
  MOD_MIN,
  PHASE_WOBBLE,
  RATIO_MAX,
  RATIO_MIN,
  SLOTS,
  WAVE_COUNT,
  buildSpectrum,
  cos2Quantile,
  createWaveSet,
  modFactor,
  modNoise,
  modPhases,
  nearIntegerRatio,
  spectrumShape,
  swellWavelength,
  waveWobble,
  windChop,
} from '@/src/game/ocean/spectrum';
import { waveHeight, setWaveWeather, waveSet } from '@/src/game/ocean/gerstner';

const calm = { hs: 0.4, period: 6, wind: 2, waveDir: 0.3, windDir: 0.5 };
const normal = { hs: 1.5, period: 8.5, wind: 7, waveDir: 1, windDir: 1.2 };
const storm = { hs: 5, period: 12, wind: 18, waveDir: 2, windDir: 2.3 };
const TAU = Math.PI * 2;
const angDiff = (a: number, b: number) => {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return Math.abs(d);
};

describe('spectrum: 슬롯(고정 seed)', () => {
  it('16개, 파장비 0.15~2.5 로그 분포', () => {
    expect(SLOTS.length).toBe(WAVE_COUNT);
    const rs = SLOTS.map((s) => s.ratio).sort((a, b) => a - b);
    expect(rs[0]).toBeGreaterThanOrEqual(RATIO_MIN * 0.98);
    expect(rs[rs.length - 1]).toBeLessThanOrEqual(RATIO_MAX * 1.1);
    // 로그 간격이 대략 고르다(아래 1/4과 위 1/4에 각각 2개 이상)
    const mid = Math.sqrt(RATIO_MIN * RATIO_MAX);
    expect(rs.filter((r) => r < mid).length).toBeGreaterThanOrEqual(6);
    expect(rs.filter((r) => r > mid).length).toBeGreaterThanOrEqual(6);
  });

  it('어떤 두 파장도 정수비(±0.04)가 아니다', () => {
    for (let i = 0; i < SLOTS.length; i++)
      for (let j = i + 1; j < SLOTS.length; j++) expect(nearIntegerRatio(SLOTS[i].ratio, SLOTS[j].ratio)).toBe(false);
  });

  it('방향 오프셋은 cos² 분포(±90° 안, 중앙에 몰림)', () => {
    const sp = SLOTS.map((s) => Math.abs(s.spread));
    for (const v of sp) expect(v).toBeLessThan(Math.PI / 2);
    expect(sp.filter((v) => v < Math.PI / 4).length).toBeGreaterThan(sp.length / 2);
    expect(cos2Quantile(0.5)).toBeCloseTo(0, 6);
    expect(cos2Quantile(0)).toBeCloseTo(-Math.PI / 2, 4);
    // cos² 분포에서 |θ| < π/4 확률 = 1/2 + 1/π ≈ 0.818
    expect(cos2Quantile(0.5 + 0.818 / 2)).toBeCloseTo(Math.PI / 4, 2);
  });
});

describe('spectrum: 날씨 → 파', () => {
  it('JONSWAP은 피크(x=1)에서 최대, 감마가 피크를 키운다', () => {
    const peak = spectrumShape(1, 3.3);
    for (const x of [0.6, 0.8, 0.95, 1.05, 1.3, 2]) expect(spectrumShape(x, 3.3)).toBeLessThan(peak);
    expect(peak / spectrumShape(1, 1)).toBeCloseTo(3.3, 6);
  });

  it('진폭 합 = Hs × 0.6, 잔잔 < 보통 < 폭풍', () => {
    const sums = [calm, normal, storm].map((w) => buildSpectrum(w, createWaveSet()).sumA);
    expect(sums[0]).toBeCloseTo(calm.hs * 0.6, 6);
    expect(sums[1]).toBeCloseTo(normal.hs * 0.6, 6);
    expect(sums[0]).toBeLessThan(sums[1]);
    expect(sums[1]).toBeLessThan(sums[2]);
  });

  it('가장 큰 파는 피크 파장 근처, 너울 방향 근처', () => {
    for (const w of [calm, normal, storm]) {
      const ws = buildSpectrum(w, createWaveSet());
      const top = ws.order[0];
      const lambda = TAU / ws.k[top];
      const lp = swellWavelength(w.period);
      expect(lambda).toBeGreaterThan(lp * 0.6);
      expect(lambda).toBeLessThan(lp * 1.7);
      const dir = Math.atan2(-ws.dz[top], ws.dx[top]);
      expect(angDiff(dir, w.waveDir)).toBeLessThan(0.75);
    }
  });

  it('order는 진폭 내림차순 순열', () => {
    const ws = buildSpectrum(normal, createWaveSet());
    const seen = new Set<number>();
    for (let j = 0; j < WAVE_COUNT; j++) {
      seen.add(ws.order[j]);
      if (j > 0) expect(ws.a[ws.order[j]]).toBeLessThanOrEqual(ws.a[ws.order[j - 1]]);
    }
    expect(seen.size).toBe(WAVE_COUNT);
  });

  it('가파름: 파마다 k·a ≤ MAX_KA, 전체 Σ Q·k·a ≤ MAX_CHOP, 값은 유한', () => {
    for (const w of [calm, normal, storm, { ...storm, hs: 50, wind: 40 }]) {
      const ws = buildSpectrum(w, createWaveSet());
      let chop = 0;
      for (let i = 0; i < WAVE_COUNT; i++) {
        expect(Number.isFinite(ws.a[i])).toBe(true);
        expect(ws.k[i] * ws.a[i]).toBeLessThanOrEqual(MAX_KA + 1e-9);
        chop += ws.q[i] * ws.k[i] * ws.a[i];
      }
      expect(chop).toBeLessThanOrEqual(MAX_CHOP + 1e-9);
    }
  });

  it('바람이 세면 짧은 파의 방향이 풍향으로 기운다', () => {
    const w = { hs: 1.5, period: 10, wind: 14, waveDir: 0, windDir: 1.2 };
    const ws = buildSpectrum(w, createWaveSet());
    let shortest = 0;
    for (let i = 1; i < WAVE_COUNT; i++) if (ws.k[i] > ws.k[shortest]) shortest = i;
    const dir = Math.atan2(-ws.dz[shortest], ws.dx[shortest]);
    // 확산 ±90° 이내에서 풍향 쪽이 더 가깝다(오프셋 제외 기준 방향 비교)
    const base = dir - SLOTS[shortest].spread;
    expect(angDiff(base, w.windDir)).toBeLessThan(angDiff(base, w.waveDir));
  });

  it('결정적: 같은 날씨 → 같은 파', () => {
    const a = buildSpectrum(normal, createWaveSet());
    const b = buildSpectrum(normal, createWaveSet());
    expect(Array.from(a.a)).toEqual(Array.from(b.a));
    expect(Array.from(a.k)).toEqual(Array.from(b.k));
  });
});

describe('spectrum: 공간 변조', () => {
  it('파별 배율은 0.6~1.3, 위치에 따라 달라진다', () => {
    const ph = modPhases(12345.6, -7890.1, 4321, new Float64Array(4));
    const n = { n1: 0, n2: 0 };
    let lo = 9;
    let hi = -9;
    for (let x = -3000; x < 3000; x += 37) {
      modNoise(x, x * 0.7, ph, n);
      for (let i = 0; i < WAVE_COUNT; i++) {
        const m = modFactor(i, n.n1, n.n2);
        expect(m).toBeGreaterThanOrEqual(MOD_MIN);
        expect(m).toBeLessThanOrEqual(MOD_MAX);
        lo = Math.min(lo, m);
        hi = Math.max(hi, m);
      }
    }
    expect(hi - lo).toBeGreaterThan(0.4);
  });

  it('원점 이동(rebase)과 무관하게 같은 지리 위치는 같은 노이즈', () => {
    const a = modPhases(1000, 2000, 50, new Float64Array(4));
    const b = modPhases(1000 + 640, 2000 - 128, 50, new Float64Array(4));
    const na = { n1: 0, n2: 0 };
    const nb = { n1: 0, n2: 0 };
    modNoise(700, -50, a, na);
    modNoise(700 - 640, -50 + 128, b, nb);
    expect(nb.n1).toBeCloseTo(na.n1, 9);
    expect(nb.n2).toBeCloseTo(na.n2, 9);
  });

  it('CPU 높이는 큰 파 6개만 쓴다(count가 커도 같음)', () => {
    setWaveWeather(normal);
    expect(CPU_WAVES).toBe(6);
    for (let i = 0; i < 20; i++) expect(waveHeight(i * 13.1, i * -7.7, 16)).toBe(waveHeight(i * 13.1, i * -7.7, 6));
    expect(waveSet.sumA).toBeGreaterThan(0);
  });

  it('바람이 셀수록 마루가 뾰족(Q 증가, 접힘 상한 유지)', () => {
    expect(windChop(2)).toBeCloseTo(0.55, 6);
    expect(windChop(15)).toBeCloseTo(1, 6);
    expect(windChop(8)).toBeGreaterThan(windChop(4));
    const a = buildSpectrum(calm, createWaveSet());
    const b = buildSpectrum({ ...calm, wind: 12 }, createWaveSet());
    expect(b.q[0]).toBeGreaterThan(a.q[0]);
  });

  it('시간 흔들림: 범위 안, 결정적, 30초 동안 반복 없이 변한다', () => {
    const a1 = new Float64Array(WAVE_COUNT);
    const p1 = new Float64Array(WAVE_COUNT);
    const a2 = new Float64Array(WAVE_COUNT);
    const p2 = new Float64Array(WAVE_COUNT);
    const t0 = 1_780_000_000;
    waveWobble(t0, a1, p1);
    waveWobble(t0, a2, p2);
    expect(Array.from(a2)).toEqual(Array.from(a1));
    for (let i = 0; i < WAVE_COUNT; i++) {
      expect(Math.abs(a1[i] - 1)).toBeLessThanOrEqual(AMP_WOBBLE + 1e-9);
      expect(Math.abs(p1[i])).toBeLessThanOrEqual(PHASE_WOBBLE + 1e-9);
    }
    const seen: string[] = [];
    for (let k = 0; k < 6; k++) {
      waveWobble(t0 + k * 6, a2, p2);
      seen.push(Array.from(a2, (v) => v.toFixed(3)).join(','));
    }
    expect(new Set(seen).size).toBe(6);
  });
});
