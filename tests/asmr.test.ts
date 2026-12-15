import { describe, expect, it } from 'vitest';
import {
  ASMR,
  WaveScheduler,
  asmrMix,
  coastPan,
  dbToGain,
  fizzGrains,
  impulseResponse,
  pebbleClicks,
} from '@/src/audio/asmrParams';
import { DEFAULT_SETTINGS, sanitizeSettings } from '@/src/store/settings';

function lcg(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

describe('ASMR 믹스', () => {
  it('기본값 켜짐, 저장값 검증', () => {
    expect(DEFAULT_SETTINGS.asmr).toBe(true);
    expect(sanitizeSettings({ asmr: false }).asmr).toBe(false);
    expect(sanitizeSettings({ asmr: 'x' }).asmr).toBe(true);
  });
  it('해안 +3dB, 바람 −6dB', () => {
    const on = asmrMix(20, 0, true);
    const off = asmrMix(20, 0, false);
    expect(on.shore / off.shore).toBeCloseTo(dbToGain(3));
    expect(on.windMul).toBeCloseTo(0.501, 2);
    expect(off.windMul).toBe(1);
  });
  it('해안 거리: 가까울수록 크고 400u 밖은 무음, 해변 안쪽 깊이 들어가면 줄어든다', () => {
    expect(asmrMix(500, 0, true).shore).toBe(0);
    expect(asmrMix(10, 0, true).shore).toBeGreaterThan(asmrMix(200, 0, true).shore);
    expect(asmrMix(-30, 0, true).shore).toBeGreaterThan(1);
    expect(asmrMix(-200, 0, true).shore).toBe(0);
  });
  it('수중: 해안 레이어 대신 trickle', () => {
    const m = asmrMix(20, 1, true);
    expect(m.shore).toBe(0);
    expect(m.trickle).toBeGreaterThan(0.5);
    expect(asmrMix(20, 0, true).trickle).toBe(0);
  });
});

describe('해안 쪽 패닝', () => {
  it('해안이 정면이면 0, 오른쪽이면 +, 왼쪽이면 −', () => {
    // 바다 방향 g = +z(남쪽), 해안 = 북쪽(−z). yaw 0이면 정면이 −z
    expect(coastPan(0, 0, 1)).toBeCloseTo(0);
    // 해안이 +x(동쪽): g = (−1, 0). yaw 0이면 오른쪽 = +x
    expect(coastPan(0, -1, 0)).toBeCloseTo(0.8);
    expect(coastPan(0, 1, 0)).toBeCloseTo(-0.8);
    // 해안 쪽을 바라보도록 회전(yaw = atan2(gx, gz))하면 다시 정면
    expect(coastPan(Math.atan2(-1, 0), -1, 0)).toBeCloseTo(0);
    expect(coastPan(1, 0, 0)).toBe(0);
  });
});

describe('파도 스케줄러', () => {
  it('자동 파도 간격은 8~14초', () => {
    const s = new WaveScheduler(lcg(3));
    const times: number[] = [];
    for (let t = 0; t < 600; t += 0.05) if (s.tick(t, 1)) times.push(t);
    const gaps = times.slice(1).map((t, i) => t - times[i]);
    expect(gaps.length).toBeGreaterThan(40);
    for (const g of gaps) {
      expect(g).toBeGreaterThanOrEqual(ASMR.minGap - 0.06);
      expect(g).toBeLessThanOrEqual(ASMR.maxGap + 0.06);
    }
    // 불규칙: 간격이 한 값으로 몰리지 않는다
    const sd = Math.sqrt(gaps.reduce((a, g) => a + (g - 11) ** 2, 0) / gaps.length);
    expect(sd).toBeGreaterThan(1);
  });
  it('위상 동기 파도는 직전 파도에서 8초 이상일 때만 채택', () => {
    const s = new WaveScheduler(lcg(5));
    expect(s.offer(0, 1)).not.toBeNull();
    expect(s.offer(3, 1)).toBeNull();
    expect(s.offer(7.9, 1)).toBeNull();
    expect(s.offer(8.1, 1)?.lead).toBe(ASMR.lead);
  });
  it('가끔 큰 세트(2~3개 연속, 더 세게)', () => {
    const s = new WaveScheduler(lcg(11));
    let big = 0;
    let n = 0;
    let run = 0;
    let maxRun = 0;
    for (let t = 0; t < 6000; t += 0.05) {
      const e = s.tick(t, 1);
      if (!e) continue;
      n++;
      if (e.big) {
        big++;
        run++;
        maxRun = Math.max(maxRun, run);
        expect(e.power).toBeGreaterThan(1);
      } else run = 0;
    }
    expect(big / n).toBeGreaterThan(0.1);
    expect(big / n).toBeLessThan(0.5);
    expect(maxRun).toBeGreaterThanOrEqual(2);
  });
});

describe('그레인·자갈·IR', () => {
  it('쉬익 그레인: 2~8ms, 랜덤 팬, 뒤로 갈수록 성기게', () => {
    const g = fizzGrains(1, lcg(7));
    expect(g.length).toBeGreaterThan(60);
    for (const x of g) {
      expect(x.dur).toBeGreaterThanOrEqual(0.002);
      expect(x.dur).toBeLessThanOrEqual(0.008);
      expect(Math.abs(x.pan)).toBeLessThanOrEqual(1);
    }
    const early = g.filter((x) => x.at < 1).length;
    const late = g.filter((x) => x.at > 2.5).length;
    expect(early).toBeGreaterThan(late * 3);
    expect(new Set(g.map((x) => Math.sign(x.pan))).size).toBeGreaterThan(1);
  });
  it('자갈 클릭: 3~6kHz, 물이 빠지는 구간', () => {
    const c = pebbleClicks(1, lcg(9));
    expect(c.length).toBeGreaterThanOrEqual(10);
    for (const x of c) {
      expect(x.freq).toBeGreaterThanOrEqual(3000);
      expect(x.freq).toBeLessThanOrEqual(6000);
      expect(x.at).toBeGreaterThanOrEqual(1.5);
      expect(x.at).toBeLessThanOrEqual(5.5);
    }
  });
  it('IR: 2.5초, 좌우 무상관, 끝에서 −60dB 근처', () => {
    const sr = 8000;
    const [l, r] = impulseResponse(sr, ASMR.reverbSec, lcg(13));
    expect(l.length).toBe(sr * 2.5);
    const rms = (a: Float32Array, s: number, e: number) => {
      let x = 0;
      for (let i = s; i < e; i++) x += a[i] * a[i];
      return Math.sqrt(x / (e - s));
    };
    const head = rms(l, 80, 880);
    const tail = rms(l, l.length - 800, l.length);
    expect(20 * Math.log10(tail / head)).toBeLessThan(-40);
    let dot = 0;
    for (let i = 0; i < 4000; i++) dot += l[i] * r[i];
    const corr = dot / (rms(l, 0, 4000) * rms(r, 0, 4000) * 4000);
    expect(Math.abs(corr)).toBeLessThan(0.2);
  });
});
