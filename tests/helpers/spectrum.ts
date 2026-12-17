/** 테스트용 소리 분석(순수): 평균 파워 스펙트럼, 음높이 돌출도(물방울처럼 '음'이 있는지), 고역 비율 */

/** 1024점 프레임(한 칸씩 50% 겹침, 해닝 창) 평균 파워 스펙트럼(0..sr/2를 512칸) */
export function avgSpectrum(signals: Float32Array[], N = 1024): Float64Array {
  const half = N / 2;
  const acc = new Float64Array(half);
  const win = new Float64Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
  const cos = new Float64Array(N * half);
  const sin = new Float64Array(N * half);
  for (let k = 0; k < half; k++)
    for (let n = 0; n < N; n++) {
      cos[k * N + n] = Math.cos((2 * Math.PI * k * n) / N);
      sin[k * N + n] = Math.sin((2 * Math.PI * k * n) / N);
    }
  for (const x of signals) {
    for (let s = 0; s + N <= x.length; s += half) {
      let e = 0;
      for (let n = 0; n < N; n++) e += x[s + n] * x[s + n];
      if (e < 1e-6) continue;
      for (let k = 0; k < half; k++) {
        let re = 0;
        let im = 0;
        for (let n = 0; n < N; n++) {
          const v = x[s + n] * win[n];
          re += v * cos[k * N + n];
          im += v * sin[k * N + n];
        }
        acc[k] += re * re + im * im;
      }
    }
  }
  return acc;
}

/**
 * 음높이 돌출도: 스펙트럼을 ±12칸으로 고르게 편 것 대비 가장 튀어나온 칸의 비(1 근처 = 고른 잡음, 클수록 '음'이 있다).
 * 물방울·딸랑 같은 공명은 크게, 바삭한 마른 딸깍은 작게 나온다. 500Hz~16kHz만 본다.
 */
export function tonalPeak(spec: Float64Array, sr: number): number {
  const half = spec.length;
  const hz = sr / 2 / half;
  const lo = Math.floor(500 / hz);
  const hi = Math.min(half - 13, Math.floor(16000 / hz));
  let best = 0;
  for (let k = lo; k <= hi; k++) {
    let m = 0;
    let c = 0;
    for (let j = -12; j <= 12; j++) {
      if (Math.abs(j) < 3) continue;
      m += spec[k + j];
      c++;
    }
    m /= c;
    if (m > 0) best = Math.max(best, spec[k] / m);
  }
  return best;
}

/** f Hz 위 에너지 비율 */
export function shareAbove(spec: Float64Array, sr: number, f: number): number {
  const hz = sr / 2 / spec.length;
  let all = 0;
  let up = 0;
  for (let k = 0; k < spec.length; k++) {
    all += spec[k];
    if (k * hz >= f) up += spec[k];
  }
  return all > 0 ? up / all : 0;
}

/**
 * 짧은 구간(256점 ≈ 5ms) 음높이 돌출도의 평균: 조각 하나하나가 짧게 '음'을 내는지(물방울 똑똑) 본다.
 * 같은 방법으로 잰 백색 잡음과 비교한다. 에너지가 큰 프레임만(가장 큰 프레임의 5% 넘게).
 */
export function shortTonal(signals: Float32Array[], N = 256): number {
  const half = N / 2;
  const win = new Float64Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
  const frames: { e: number; p: number }[] = [];
  for (const x of signals) {
    for (let s = 0; s + N <= x.length; s += N / 2) {
      let e = 0;
      for (let n = 0; n < N; n++) e += x[s + n] * x[s + n];
      if (e < 1e-8) continue;
      const pw = new Float64Array(half);
      for (let k = 0; k < half; k++) {
        let re = 0;
        let im = 0;
        for (let n = 0; n < N; n++) {
          const v = x[s + n] * win[n];
          const a = (2 * Math.PI * k * n) / N;
          re += v * Math.cos(a);
          im += v * Math.sin(a);
        }
        pw[k] = re * re + im * im;
      }
      // 500Hz~16kHz(48kHz 기준 k 3..85)
      let best = 0;
      for (let k = 4; k < Math.min(half - 6, 85); k++) {
        let m = 0;
        let c = 0;
        for (let j = -6; j <= 6; j++) {
          if (Math.abs(j) < 2) continue;
          m += pw[k + j];
          c++;
        }
        m /= c;
        if (m > 0) best = Math.max(best, pw[k] / m);
      }
      frames.push({ e, p: best });
    }
  }
  const maxE = Math.max(...frames.map((f) => f.e));
  const big = frames.filter((f) => f.e > maxE * 0.05);
  return big.reduce((a, f) => a + f.p, 0) / Math.max(1, big.length);
}
