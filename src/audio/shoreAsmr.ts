/**
 * ASMR 해안 파도 보이스(05 문서 9.5). 전부 합성(파일 0개).
 *
 *  럼블(브라운 L/R 무상관, 60~200Hz) ─┐
 *  파도 이벤트(밀려옴·부서짐·쉬익 그레인·자갈·쓸려 나감) ─┼─▶ in ─▶ 해안 쪽 팬 ─▶ EQ(+100~300 / −3dB 2~5k / +8~12k)
 *                                                       ─▶ 소프트 컴프 ─┬─▶ dry ─▶ out
 *                                                                        └─▶ IR 2.5s 컨볼버 ─▶ wet ─▶ out
 *  수중 trickle(핑크 → 밴드패스, 느린 LFO) ─▶ underOut
 */
import type { NoiseBuffers } from './noise';
import { ASMR, fizzGrains, impulseResponse, pebbleClicks, type AsmrMix, type WaveEvent } from './asmrParams';

export class ShoreAsmr {
  private input: GainNode;
  private pan: StereoPannerNode;
  private dry: GainNode;
  private wet: GainNode;
  private rumbleGain: GainNode;
  private trickleGain: GainNode;
  private level = 0;

  constructor(
    private ctx: AudioContext,
    private noise: NoiseBuffers,
    out: AudioNode,
    underOut: AudioNode,
    private rng: () => number = Math.random,
  ) {
    this.input = ctx.createGain();
    this.input.gain.value = 0;
    this.pan = ctx.createStereoPanner();
    const low = this.peaking(180, 0.8, 3);
    const mid = this.peaking(3500, 0.6, -3);
    const high = this.peaking(10000, 0.8, 2.5);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -22;
    comp.knee.value = 18;
    comp.ratio.value = 2.5;
    comp.attack.value = 0.03;
    comp.release.value = 0.4;
    this.input.connect(this.pan).connect(low).connect(mid).connect(high).connect(comp);
    this.dry = ctx.createGain();
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.25;
    const conv = ctx.createConvolver();
    conv.buffer = this.makeIr();
    comp.connect(this.dry).connect(out);
    comp.connect(conv).connect(this.wet).connect(out);

    // 럼블: 좌우 다른 시작점의 브라운 노이즈(무상관) → 60~200Hz
    this.rumbleGain = ctx.createGain();
    this.rumbleGain.gain.value = 0.18;
    const hp = this.filter('highpass', ASMR.rumbleHz[0], 0.7);
    const lp = this.filter('lowpass', ASMR.rumbleHz[1], 0.7);
    this.stereoLoop(this.noise.brown, this.noise.brown).connect(hp).connect(lp).connect(this.rumbleGain).connect(this.input);
    this.lfo(0.07, 0.08, this.rumbleGain.gain);

    // 수중 trickle: 졸졸 흐르는 물(핑크 → 밴드패스 700Hz, 중심 LFO)
    const tb = this.filter('bandpass', 700, 1.2);
    this.lfo(0.23, 250, tb.frequency);
    this.trickleGain = ctx.createGain();
    this.trickleGain.gain.value = 0;
    this.stereoLoop(this.noise.pink, this.noise.pink).connect(tb).connect(this.trickleGain).connect(underOut);
  }

  private peaking(f: number, q: number, db: number): BiquadFilterNode {
    const b = this.ctx.createBiquadFilter();
    b.type = 'peaking';
    b.frequency.value = f;
    b.Q.value = q;
    b.gain.value = db;
    return b;
  }

  private filter(type: BiquadFilterType, f: number, q: number): BiquadFilterNode {
    const b = this.ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  }

  private lfo(freq: number, depth: number, target: AudioParam): void {
    const o = this.ctx.createOscillator();
    o.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.value = depth;
    o.connect(g).connect(target);
    o.start();
  }

  /** 좌우 채널에 서로 다른 시작점의 루프 → 무상관 스테레오 */
  private stereoLoop(l: AudioBuffer, r: AudioBuffer, when = 0, stop?: number): ChannelMergerNode {
    const m = this.ctx.createChannelMerger(2);
    [l, r].forEach((buf, ch) => {
      const s = this.ctx.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      s.playbackRate.value = 0.97 + this.rng() * 0.06;
      s.start(when, this.rng() * buf.duration);
      if (stop !== undefined) s.stop(stop);
      s.connect(m, 0, ch);
    });
    return m;
  }

  private makeIr(): AudioBuffer {
    const [l, r] = impulseResponse(this.ctx.sampleRate, ASMR.reverbSec, this.rng);
    const b = this.ctx.createBuffer(2, l.length, this.ctx.sampleRate);
    b.copyToChannel(l, 0);
    b.copyToChannel(r, 1);
    return b;
  }

  /** 20Hz: 해안 거리 믹스와 팬 */
  update(mix: AsmrMix, pan: number, enabled: boolean): void {
    const now = this.ctx.currentTime;
    this.level = enabled ? mix.shore : 0;
    this.input.gain.setTargetAtTime(this.level, now, 0.4);
    this.trickleGain.gain.setTargetAtTime(enabled ? mix.trickle * 0.12 : 0, now, 0.4);
    this.pan.pan.setTargetAtTime(pan, now, 0.5);
    this.wet.gain.setTargetAtTime(mix.wet, now, 0.5);
    this.dry.gain.setTargetAtTime(1 - mix.wet * 0.5, now, 0.5);
  }

  get audible(): boolean {
    return this.level > 0.01;
  }

  /** 파도 한 번: 지금부터 lead초 동안 밀려오고, lead초 뒤 부서진다 */
  wave(ev: WaveEvent): void {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + 0.02;
    const tb = t0 + ev.lead;
    const p = ev.power;

    // 1) 밀려옴(wash-in): 브라운+핑크 무상관 스테레오, 로우패스가 열리며 2~3초 어택
    const washLp = this.filter('lowpass', 300, 0.5);
    washLp.frequency.setValueAtTime(300, t0);
    washLp.frequency.exponentialRampToValueAtTime(1400 + 500 * Math.min(1, p), tb);
    washLp.frequency.exponentialRampToValueAtTime(450, tb + 3.5);
    const washG = ctx.createGain();
    washG.gain.setValueAtTime(0.0001, t0);
    washG.gain.linearRampToValueAtTime(0.55 * p, tb);
    washG.gain.exponentialRampToValueAtTime(0.0001, tb + 4);
    const end = tb + 4.1;
    this.stereoLoop(this.noise.brown, this.noise.pink, t0, end).connect(washLp).connect(washG).connect(this.input);
    this.stereoLoop(this.noise.pink, this.noise.brown, t0, end).connect(washLp);

    // 럼블이 함께 부푼다
    const rg = this.rumbleGain.gain;
    rg.setTargetAtTime(0.18 + 0.3 * p, t0 + ev.lead * 0.5, ev.lead * 0.4);
    rg.setTargetAtTime(0.18, tb + 0.5, 1.5);

    // 2) 부서짐(break burst): 해안 위상의 쇄파 순간
    this.burst(this.noise.pink, 'bandpass', 900, 0.7, 0.5 * p, tb, 0.08, 1.3);
    this.burst(this.noise.white, 'highpass', 2500, 0.7, 0.16 * p, tb + 0.02, 0.02, 0.6);

    // 3) 쉬익 거품(granular fizz)
    for (const g of fizzGrains(p, this.rng)) this.grain(tb + g.at, g.dur, g.freq, 'highpass', 0.7, g.gain * 0.12, g.pan);

    // 4) 쓸려 나감(backwash) + 자갈 클릭
    this.burst(this.noise.pink, 'highpass', 1400, 0.5, 0.1 * p, tb + 1.5, 0.8, 3.2);
    for (const c of pebbleClicks(p, this.rng)) this.grain(tb + c.at, c.dur, c.freq, 'bandpass', 8, c.gain * 0.5, c.pan);
  }

  private burst(buf: AudioBuffer, type: BiquadFilterType, f: number, q: number, vol: number, t0: number, attack: number, release: number): void {
    const flt = this.filter(type, f, q);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, vol), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + release);
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.start(t0, this.rng() * buf.duration);
    s.stop(t0 + attack + release + 0.05);
    s.connect(flt).connect(g).connect(this.input);
  }

  private grain(t0: number, dur: number, f: number, type: BiquadFilterType, q: number, vol: number, pan: number): void {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise.white;
    const flt = this.filter(type, f, q);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, vol), t0 + Math.min(0.001, dur * 0.3));
    g.gain.linearRampToValueAtTime(0, t0 + dur);
    const pn = this.ctx.createStereoPanner();
    pn.pan.value = pan;
    s.start(t0, this.rng() * (this.noise.white.duration - 0.05), dur + 0.005);
    s.connect(flt).connect(g).connect(pn).connect(this.input);
  }
}
