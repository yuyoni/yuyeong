/** 노이즈 버퍼(2초 루프): 화이트, 핑크(Paul Kellet), 브라운(적분 + 누설) */
export interface NoiseBuffers {
  white: AudioBuffer;
  pink: AudioBuffer;
  brown: AudioBuffer;
}

/** 순수 생성기(테스트 가능): 길이 n의 샘플 배열 */
export function generateNoise(kind: 'white' | 'pink' | 'brown', n: number, rnd: () => number = Math.random): Float32Array {
  const out = new Float32Array(n);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  let last = 0;
  for (let i = 0; i < n; i++) {
    const w = rnd() * 2 - 1;
    if (kind === 'white') out[i] = w;
    else if (kind === 'pink') {
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    } else {
      last = (last + 0.02 * w) / 1.02;
      out[i] = last * 3.5;
    }
  }
  return out;
}

export function makeNoiseBuffers(ctx: BaseAudioContext): NoiseBuffers {
  const n = Math.floor(ctx.sampleRate * 2);
  const make = (kind: 'white' | 'pink' | 'brown') => {
    const b = ctx.createBuffer(1, n, ctx.sampleRate);
    b.copyToChannel(generateNoise(kind, n) as Float32Array<ArrayBuffer>, 0);
    return b;
  };
  return { white: make('white'), pink: make('pink'), brown: make('brown') };
}
