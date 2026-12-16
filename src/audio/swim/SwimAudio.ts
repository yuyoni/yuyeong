/**
 * ASMR 헤엄 소리(05 문서 9.6). Web Audio 합성, 파일 0개(샘플 모드는 선택).
 *
 * 가깝고 드라이하게: 리버브 없이(wet 0 ≤ 8%) 바로 귀 앞. 디테일은 1~5kHz 중심이라 저역·광대역인 파도와 분리된다.
 *
 *  [이벤트 그레인] ─┬─ surfaceSet ─┐
 *                   └─ underSet ───┼─▶ bus(ASMR +2dB) ─▶ dest(sfx 버스 또는 원격 PannerNode)
 *  [연속 레이어: 수중 활주 "우우웅", 물살 "촤아아"] ─┘
 */
import type { NoiseBuffers } from '../noise';
import type { SwimEvent } from './events';
import {
  SWIM_AUDIO,
  cruiseRush,
  glideLayer,
  grainMul,
  randInt,
  sampleKeyFor,
  setGains,
  sidePan,
  swimBusGain,
  vary,
  type SwimSampleKey,
} from './swimParams';

export interface SwimFrame {
  underT: number;
  speed: number;
  cruising: boolean;
  fast: boolean;
  asmr: boolean;
  /** 이벤트 세기 배율(swimIntensity) */
  intensity: number;
}

export class SwimAudio {
  private readonly bus: GainNode;
  private readonly surfaceSet: GainNode;
  private readonly underSet: GainNode;
  private readonly glideGain: GainNode;
  private readonly glideLp: BiquadFilterNode;
  private readonly rushGain: GainNode;
  private active = 0;
  private nextSpray = 0;
  private samples: Partial<Record<SwimSampleKey, AudioBuffer[]>> = {};
  private rnd: () => number = Math.random;

  constructor(
    private readonly ctx: AudioContext,
    private readonly noise: NoiseBuffers,
    dest: AudioNode,
    private readonly remote = false,
    /** 헤엄 이벤트 순간 파도 버스 덕킹(로컬만) */
    private readonly onDuck: (() => void) | null = null,
  ) {
    this.bus = ctx.createGain();
    this.bus.gain.value = swimBusGain(true, remote);
    this.bus.connect(dest);
    this.surfaceSet = ctx.createGain();
    this.surfaceSet.connect(this.bus);
    this.underSet = ctx.createGain();
    this.underSet.gain.value = 0;
    this.underSet.connect(this.bus);

    // 수중 활주 "우우웅": 브라운 → LP(속도 비례)
    this.glideLp = ctx.createBiquadFilter();
    this.glideLp.type = 'lowpass';
    this.glideLp.frequency.value = 200;
    this.glideGain = ctx.createGain();
    this.glideGain.gain.value = 0;
    this.loop(noise.brown).connect(this.glideLp).connect(this.glideGain).connect(this.underSet);

    // 물살 타기 "촤아아": 핑크 → 밴드패스 2.2kHz + 하이셸프 → 연속
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2200;
    bp.Q.value = 0.9;
    this.rushGain = ctx.createGain();
    this.rushGain.gain.value = 0;
    const trem = ctx.createGain();
    trem.gain.value = 0.75;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 7.3;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.25;
    lfo.connect(lfoG).connect(trem.gain);
    lfo.start();
    this.loop(noise.pink, 1.07).connect(bp).connect(trem).connect(this.rushGain).connect(this.surfaceSet);
  }

  private loop(buf: AudioBuffer, rate = 1): AudioBufferSourceNode {
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.playbackRate.value = rate;
    s.start(0, this.rnd() * buf.duration);
    return s;
  }

  /** 샘플 모드: 이벤트별 디코딩된 버퍼 */
  setSamples(s: Partial<Record<SwimSampleKey, AudioBuffer[]>>): void {
    this.samples = s;
  }

  /** 프레임마다(20Hz면 충분): 크로스페이드, 연속 레이어 */
  update(dt: number, f: SwimFrame): void {
    const now = this.ctx.currentTime;
    const g = setGains(f.underT);
    // 0.25초 크로스페이드(시정수 ≈ 길이/3)
    this.surfaceSet.gain.setTargetAtTime(g.surface, now, SWIM_AUDIO.crossfade / 3);
    this.underSet.gain.setTargetAtTime(g.under, now, SWIM_AUDIO.crossfade / 3);
    this.bus.gain.setTargetAtTime(swimBusGain(f.asmr, this.remote), now, 0.1);
    const gl = glideLayer(f.speed, f.underT);
    this.glideGain.gain.setTargetAtTime(gl.gain, now, 0.2);
    this.glideLp.frequency.setTargetAtTime(gl.cutoff, now, 0.2);
    const rush = cruiseRush(f.cruising, f.underT);
    this.rushGain.gain.setTargetAtTime(rush * 0.22, now, 0.25);
    // 물살 타기: 얼굴에 튀는 물보라 그레인
    if (rush > 0) {
      this.nextSpray -= dt;
      while (this.nextSpray <= 0) {
        this.nextSpray += 0.05 + this.rnd() * 0.12;
        this.droplet(this.surfaceSet, vary(this.rnd, 0.05, 0.4), (this.rnd() * 2 - 1) * 0.5, 0);
      }
    }
  }

  // ── 그레인 공용 ──

  /** 동시 그레인 64개 제한. 시작 가능하면 true(끝날 때 release 호출) */
  private acquire(): boolean {
    if (this.active >= SWIM_AUDIO.maxVoices) return false;
    this.active++;
    return true;
  }

  private release = (): void => {
    this.active = Math.max(0, this.active - 1);
  };

  private panner(pan: number, dest: AudioNode): AudioNode {
    if (pan === 0) return dest;
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(dest);
    return p;
  }

  private env(g: AudioParam, t0: number, peak: number, attack: number, release: number): void {
    g.setValueAtTime(0.0001, t0);
    g.linearRampToValueAtTime(Math.max(0.0002, peak), t0 + attack);
    g.exponentialRampToValueAtTime(0.0001, t0 + attack + release);
  }

  /** 노이즈 그레인: 버퍼 풀(2초 노이즈)에서 랜덤 오프셋으로 짧게 잘라 쓴다 */
  private noiseGrain(
    buf: AudioBuffer,
    type: BiquadFilterType,
    freq: number,
    q: number,
    vol: number,
    attack: number,
    release: number,
    pan: number,
    dest: AudioNode,
    delay = 0,
    sweepTo = 0,
  ): void {
    if (!this.acquire()) return;
    const t0 = this.ctx.currentTime + delay;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t0);
    if (sweepTo > 0) f.frequency.exponentialRampToValueAtTime(sweepTo, t0 + attack + release);
    f.Q.value = q;
    const g = this.ctx.createGain();
    this.env(g.gain, t0, vol, attack, release);
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = vary(this.rnd, 1, SWIM_AUDIO.pitchVar);
    const dur = attack + release + 0.03;
    s.start(t0, this.rnd() * (buf.duration - dur - 0.05), dur);
    s.onended = this.release;
    s.connect(f).connect(g).connect(this.panner(pan, dest));
  }

  /** 사인 그레인(물방울·블립): f0 → f1 스윕 */
  private toneGrain(f0: number, f1: number, vol: number, attack: number, release: number, pan: number, dest: AudioNode, delay = 0, type: OscillatorType = 'sine'): void {
    if (!this.acquire()) return;
    const t0 = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + attack + release);
    const g = this.ctx.createGain();
    this.env(g.gain, t0, vol, attack, release);
    o.onended = this.release;
    o.connect(g).connect(this.panner(pan, dest));
    o.start(t0);
    o.stop(t0 + attack + release + 0.02);
  }

  /** 샘플 모드 재생. 샘플이 있으면 true */
  private playSample(key: SwimSampleKey | null, vol: number, pan: number, dest: AudioNode): boolean {
    if (!key) return false;
    const list = this.samples[key];
    if (!list || list.length === 0 || !this.acquire()) return false;
    const s = this.ctx.createBufferSource();
    s.buffer = list[Math.floor(this.rnd() * list.length)];
    s.playbackRate.value = vary(this.rnd, 1, SWIM_AUDIO.pitchVar);
    const g = this.ctx.createGain();
    g.gain.value = vol;
    s.onended = this.release;
    s.connect(g).connect(this.panner(pan, dest));
    s.start();
    return true;
  }

  // ── 레시피 ──

  /** 작은 물방울 "똑": 짧은 사인 상승 스윕 */
  private droplet(dest: AudioNode, vol: number, pan: number, delay: number): void {
    const f = 1500 + this.rnd() * 2500;
    this.toneGrain(f, f * vary(this.rnd, 1.5, 0.2), vol, 0.002, 0.013, pan, dest, delay);
  }

  /** 거품 그레인: 600~1400Hz 공명 사인 +30% 상승 */
  private bubbleGrain(dest: AudioNode, vol: number, pan: number, delay: number): void {
    const f = 600 + this.rnd() * 800;
    this.toneGrain(f, f * 1.3, vol, 0.004, vary(this.rnd, 0.05, 0.3), pan, dest, delay);
  }

  /** 이벤트 하나 재생. intensity: 속도 연동 세기 */
  play(e: SwimEvent, intensity: number, fast: boolean): void {
    const r = this.rnd;
    const vol = vary(r, e.strength * intensity, SWIM_AUDIO.volVar);
    const pan = sidePan(e.side);
    const S = this.surfaceSet;
    const U = this.underSet;
    switch (e.type) {
      case 'handEntry': {
        // "퐁/찰방": 공명 물방울(800~1400Hz → ×0.6, 60ms) + bandpass 1.5kHz 노이즈 30ms + 거품 3~6개
        if (!this.playSample('entry', vol * 0.5, pan, S)) {
          const f = vary(r, 800 + r() * 600, SWIM_AUDIO.pitchVar);
          this.toneGrain(f, f * 0.6, 0.16 * vol, 0.003, 0.06, pan, S);
          this.noiseGrain(this.noise.white, 'bandpass', vary(r, 1500, 0.15), 1.4, 0.22 * vol, 0.002, 0.03, pan, S);
        }
        const n = Math.round(randInt(r, 3, 6) * grainMul(fast));
        for (let i = 0; i < n; i++) this.bubbleGrain(S, 0.05 * vol * (0.5 + r()), pan + (r() - 0.5) * 0.2, 0.02 + r() * 0.12);
        if (fast) this.noiseGrain(this.noise.white, 'highpass', 3500, 0.7, 0.08 * vol, 0.003, 0.14, pan, S, 0.01);
        this.onDuck?.();
        break;
      }
      case 'pull': {
        // "쏴아-": 핑크 → bandpass 400→900Hz 스윕 + 15~25Hz 트레몰로(꿀렁임)
        const len = Math.max(0.2, e.span * 1.1);
        if (this.playSample('pull', vol * 0.4, pan, S)) break;
        if (!this.acquire()) break;
        const t0 = this.ctx.currentTime;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 1.1;
        bp.frequency.setValueAtTime(vary(r, 400, 0.1), t0);
        bp.frequency.exponentialRampToValueAtTime(vary(r, 900, 0.1), t0 + len);
        const g = this.ctx.createGain();
        this.env(g.gain, t0, 0.2 * vol, len * 0.35, len * 0.65);
        const trem = this.ctx.createGain();
        trem.gain.value = 0.7;
        const lfo = this.ctx.createOscillator();
        lfo.frequency.value = 15 + r() * 10;
        const lg = this.ctx.createGain();
        lg.gain.value = 0.3;
        lfo.connect(lg).connect(trem.gain);
        lfo.start(t0);
        lfo.stop(t0 + len + 0.05);
        const s = this.ctx.createBufferSource();
        s.buffer = this.noise.pink;
        s.playbackRate.value = vary(r, 1, SWIM_AUDIO.pitchVar);
        s.start(t0, r() * 1.2, len + 0.05);
        s.onended = this.release;
        s.connect(bp).connect(trem).connect(g).connect(this.panner(pan, S));
        break;
      }
      case 'recovery': {
        // "또르륵": 20~80ms 간격 물방울 6~12개 + 아주 작은 하이패스 틱
        if (this.playSample('drip', vol * 0.4, pan, S)) break;
        const n = Math.round(randInt(r, 6, 12) * grainMul(fast));
        let t = 0.05;
        for (let i = 0; i < n; i++) {
          t += 0.02 + r() * 0.06;
          this.droplet(S, 0.035 * vol * (0.4 + r() * 0.8), pan + (r() - 0.5) * 0.25, t);
          if (r() < 0.3) this.noiseGrain(this.noise.white, 'highpass', 6000, 0.7, 0.015 * vol, 0.001, 0.008, pan, S, t);
        }
        break;
      }
      case 'kick': {
        // "찰박": 화이트 → bandpass 2~5kHz, 5ms/90ms, 좌우 교대. 가운데 아래쪽 느낌으로 살짝 lowpass
        if (this.playSample('kick', vol * 0.3, pan * 0.3, S)) break;
        const big = e.strength > 0.6 || r() < 0.12;
        const k = (big ? 1 : 0.45) * (fast ? 1.5 : 1);
        this.noiseGrain(this.noise.white, 'bandpass', vary(r, 2000 + r() * 3000, 0.1), 1.2, 0.07 * vol * k, 0.005, 0.09, e.side * 0.15, S, 0, 0);
        if (big) this.bubbleGrain(S, 0.03 * vol, e.side * 0.15, 0.03);
        break;
      }
      case 'breath': {
        // "후-읍": 노이즈 bandpass 1kHz 0.35초 + 입가 물 튀는 블립
        this.noiseGrain(this.noise.pink, 'bandpass', vary(r, 1000, 0.1), 1.0, 0.1 * vol, 0.06, 0.29, pan * 0.6, S);
        this.droplet(S, 0.04 * vol, pan * 0.6, 0.3 + r() * 0.05);
        break;
      }
      case 'tread': {
        // "찰랑": 손바닥이 물을 미는 slosh(lowpass 1.2kHz, attack 120ms, release 400ms) + 가끔 물방울
        if (r() < 0.3) break; // 2~3초 주기로 드문드문
        this.noiseGrain(this.noise.pink, 'lowpass', vary(r, 1200, 0.15), 0.8, 0.18 * vol, 0.12, 0.4, pan, S);
        if (r() < 0.5) this.droplet(S, 0.03 * vol, pan, 0.25 + r() * 0.2);
        break;
      }
      case 'uwPull': {
        // 수중 손 젓기 먹먹한 "웅-": lowpass 600Hz 노이즈 엔벨로프
        const len = Math.max(0.25, e.span);
        this.noiseGrain(this.noise.pink, 'lowpass', vary(r, 600, 0.1), 0.7, 0.3 * vol, len * 0.4, len * 0.8, pan, U);
        break;
      }
      case 'uwKick': {
        // 돌핀킥 "둥": sine 70~90Hz 120ms
        const f = 70 + r() * 20;
        this.toneGrain(f, f * 0.8, 0.35 * vol, 0.01, 0.11, 0, U);
        break;
      }
    }
  }

  /** 수중 기포 "보글보글": 3~8개 연달아, 피치 랜덤 */
  exhale(vol = 1): void {
    const r = this.rnd;
    const n = randInt(r, SWIM_AUDIO.exhaleCountMin, SWIM_AUDIO.exhaleCountMax);
    let t = 0;
    for (let i = 0; i < n; i++) {
      t += 0.03 + r() * 0.09;
      this.bubbleGrain(this.underSet, 0.06 * vol * (0.5 + r() * 0.7), (r() - 0.5) * 0.3, t);
    }
  }

  /** 표류(정지) 중 몸 주변 아주 작은 찰랑임 */
  lap(): void {
    const r = this.rnd;
    const pan = (r() * 2 - 1) * 0.6;
    this.noiseGrain(this.noise.pink, 'lowpass', vary(r, 900, 0.2), 0.7, 0.07, 0.18, 0.5, pan, this.surfaceSet);
    if (r() < 0.6) this.droplet(this.surfaceSet, 0.015, pan, 0.2 + r() * 0.3);
  }

  dispose(): void {
    this.bus.disconnect();
  }

  /** 디버그: 활성 그레인 수 */
  get voices(): number {
    return this.active;
  }

  /** 샘플 이벤트 키(테스트·디버그용) */
  static sampleKey = sampleKeyFor;
}
