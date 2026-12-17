/**
 * Web Audio 합성 엔진(05 문서 9절). 파일 0개.
 *
 *  surfaceBus(파도·해안 쇄파·ASMR 해안 보이스·바람·빗소리) ─▶ surfaceDuck(헤엄 이벤트 때 −3dB 150ms) ─┐
 *  underwaterBus(먹먹한 앰비언스·거품·수중 빗소리) ┼─▶ ambientGain ─┐
 *  sfxBus(첨벙·헤엄 ASMR(swim/)·천둥·호흡) ────────▶ sfxGain ──────┼─▶ masterLowpass ─▶ masterGain ─▶ compressor ─▶ out
 */
import { makeNoiseBuffers, type NoiseBuffers } from './noise';
import type { AudioParams } from './params';
import { ShoreAsmr } from './shoreAsmr';
import { WaveScheduler, asmrMix, type AsmrMix } from './asmrParams';
import { BASE_PATH } from '@/src/lib/constants';
import { SwimAudio, type SwimFrame } from './swim/SwimAudio';
import { SWIM_AUDIO, dbToGain, parseSwimManifest, type SwimSampleKey } from './swim/swimParams';
import type { SwimEvent } from './swim/events';

const TC = 0.15;

export class AudioEngine {
  ctx: AudioContext | null = null;
  private noise!: NoiseBuffers;
  private master!: GainNode;
  private masterLp!: BiquadFilterNode;
  private masterLp2!: BiquadFilterNode;
  private ambient!: GainNode;
  private sfx!: GainNode;
  private surface!: GainNode;
  private under!: GainNode;
  private surfaceDuck!: GainNode;
  /** 내 헤엄 소리(swim/SwimAudio.ts) */
  swim: SwimAudio | null = null;
  private remoteSwims = new Set<SwimAudio>();
  private swimSamples: Partial<Record<SwimSampleKey, AudioBuffer[]>> = {};
  // 레이어
  private waveGain!: GainNode;
  private waveLp: BiquadFilterNode[] = [];
  private breakerBus!: GainNode;
  private windGain!: GainNode;
  private windBp!: BiquadFilterNode;
  private rainGain!: GainNode;
  private rainUnderGain!: GainNode;
  private rumble!: OscillatorNode;
  private rumbleGain!: GainNode;
  private cruiseGain!: GainNode;
  private params: AudioParams | null = null;
  private analyser: AnalyserNode | null = null;
  /** 메인 메뉴 전환용 페이드(마스터 뒤, 설정 볼륨과 독립) */
  private fadeGain: GainNode | null = null;
  private fadeTimer: ReturnType<typeof setTimeout> | null = null;
  /** 메인 메뉴로 나가 소리를 끈 상태(탭 복귀 시 resume하지 않음) */
  private parked = false;
  private nextBreaker = 3;
  /** 마지막 해안 위상 쇄파 시각(엔진 시간) */
  private lastShoreHit = -999;
  private nextBubble = 1;
  private nextRainTick = 0;
  private t = 0;
  // ASMR 해안 보이스(설정 > 사운드 > ASMR 모드)
  private shore: ShoreAsmr | null = null;
  private asmrOn = true;
  private waves = new WaveScheduler();
  private mix: AsmrMix = asmrMix(9999, 0, true);
  private pan = 0;

  get running(): boolean {
    return this.ctx?.state === 'running';
  }

  /** 사용자 제스처(입수하기 클릭) 안에서 호출 */
  async start(): Promise<void> {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const Ctor = window.AudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.build(this.ctx);
    }
    if (this.fadeTimer) clearTimeout(this.fadeTimer);
    this.fadeTimer = null;
    this.parked = false;
    if (this.ctx.state === 'suspended') await this.ctx.resume().catch(() => {});
    if (this.fadeGain) {
      const now = this.ctx.currentTime;
      this.fadeGain.gain.cancelScheduledValues(now);
      this.fadeGain.gain.setValueAtTime(this.fadeGain.gain.value, now);
      this.fadeGain.gain.linearRampToValueAtTime(1, now + 0.6);
    }
  }

  /** 메인 메뉴로: sec초 페이드아웃 후 일시정지. 다음 start()가 페이드인 */
  park(sec = 1): void {
    this.parked = true;
    const ctx = this.ctx;
    if (!ctx || !this.fadeGain) return;
    const now = ctx.currentTime;
    this.fadeGain.gain.cancelScheduledValues(now);
    this.fadeGain.gain.setValueAtTime(this.fadeGain.gain.value, now);
    this.fadeGain.gain.linearRampToValueAtTime(0, now + sec);
    if (this.fadeTimer) clearTimeout(this.fadeTimer);
    this.fadeTimer = setTimeout(() => {
      this.fadeTimer = null;
      if (this.parked) void ctx.suspend().catch(() => {});
    }, sec * 1000 + 50);
  }

  suspend(): void {
    void this.ctx?.suspend().catch(() => {});
  }

  resume(): void {
    if (this.parked) return;
    void this.ctx?.resume().catch(() => {});
  }

  /** 볼륨 0..1 */
  setVolumes(master: number, ambient: number, sfx: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(master, now, 0.05);
    this.ambient.gain.setTargetAtTime(ambient, now, 0.05);
    this.sfx.gain.setTargetAtTime(sfx, now, 0.05);
  }

  private loop(buf: AudioBuffer, rate = 1): AudioBufferSourceNode {
    const ctx = this.ctx as AudioContext;
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.playbackRate.value = rate;
    // 버퍼마다 다른 시작점 → 레이어끼리 규칙성 감소
    s.start(0, Math.random() * buf.duration);
    return s;
  }

  private lfo(freq: number, depth: number, target: AudioParam): void {
    const ctx = this.ctx as AudioContext;
    const o = ctx.createOscillator();
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = depth;
    o.connect(g).connect(target);
    o.start();
  }

  private build(ctx: AudioContext): void {
    this.noise = makeNoiseBuffers(ctx);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.fadeGain = ctx.createGain();
    this.fadeGain.connect(ctx.destination);
    comp.connect(this.fadeGain);
    // 측정용 탭(디버그/테스트: 출력 레벨과 스펙트럼 중심)
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    comp.connect(this.analyser);
    this.master = ctx.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(comp);
    // 로우패스 2단(24dB/oct): 수중에서 확실히 먹먹하게
    this.masterLp = ctx.createBiquadFilter();
    this.masterLp.type = 'lowpass';
    this.masterLp.frequency.value = 20000;
    this.masterLp2 = ctx.createBiquadFilter();
    this.masterLp2.type = 'lowpass';
    this.masterLp2.frequency.value = 20000;
    this.masterLp.connect(this.masterLp2).connect(this.master);
    this.ambient = ctx.createGain();
    this.ambient.connect(this.masterLp);
    this.sfx = ctx.createGain();
    this.sfx.connect(this.masterLp);
    this.surface = ctx.createGain();
    this.surfaceDuck = ctx.createGain();
    this.surface.connect(this.surfaceDuck).connect(this.ambient);
    this.under = ctx.createGain();
    this.under.gain.value = 0;
    this.under.connect(this.ambient);

    // 먼바다 파도: 핑크 → 로우패스(LFO 출렁) → 게인(LFO), 2레이어
    this.waveGain = ctx.createGain();
    this.waveGain.gain.value = 0.4;
    this.waveGain.connect(this.surface);
    for (const [lfoF, gainF, rate] of [
      [0.09, 0.1, 1],
      [0.13, 0.071, 0.93],
    ] as const) {
      const src = this.loop(this.noise.pink, rate);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      this.lfo(lfoF, 300, lp.frequency);
      const g = ctx.createGain();
      g.gain.value = 0.35;
      this.lfo(gainF, 0.25, g.gain);
      src.connect(lp).connect(g).connect(this.waveGain);
      this.waveLp.push(lp);
    }

    // 해안 쇄파 버스(트리거형)
    this.breakerBus = ctx.createGain();
    this.breakerBus.gain.value = 0;
    this.breakerBus.connect(this.surface);

    // 바람: 화이트 → 밴드패스(Q 0.7, 느리게 변화)
    this.windBp = ctx.createBiquadFilter();
    this.windBp.type = 'bandpass';
    this.windBp.Q.value = 0.7;
    this.windBp.frequency.value = 600;
    this.lfo(0.05, 150, this.windBp.frequency);
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.loop(this.noise.white).connect(this.windBp).connect(this.windGain).connect(this.surface);

    // 빗소리: 화이트 → 하이패스 2kHz (+ 랜덤 빗방울 틱은 update에서)
    const rainHp = ctx.createBiquadFilter();
    rainHp.type = 'highpass';
    rainHp.frequency.value = 2000;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    this.loop(this.noise.white, 0.97).connect(rainHp).connect(this.rainGain).connect(this.surface);
    // 수중 빗소리: 아주 작고 먹먹하게(로우패스 400Hz)
    const rainLp = ctx.createBiquadFilter();
    rainLp.type = 'lowpass';
    rainLp.frequency.value = 400;
    this.rainUnderGain = ctx.createGain();
    this.rainUnderGain.gain.value = 0;
    this.loop(this.noise.white, 1.03).connect(rainLp).connect(this.rainUnderGain).connect(this.under);

    // 물살 타기 루프: 핑크 → 밴드패스 1.2kHz Q1.5
    const cruiseBp = ctx.createBiquadFilter();
    cruiseBp.type = 'bandpass';
    cruiseBp.frequency.value = 1200;
    cruiseBp.Q.value = 1.5;
    this.cruiseGain = ctx.createGain();
    this.cruiseGain.gain.value = 0;
    this.loop(this.noise.pink, 1.1).connect(cruiseBp).connect(this.cruiseGain).connect(this.surface);

    // 수중 앰비언스: 브라운 → LP 350 + 사인 럼블 + 핑크 LP 150(압력감)
    const brownLp = ctx.createBiquadFilter();
    brownLp.type = 'lowpass';
    brownLp.frequency.value = 350;
    const brownG = ctx.createGain();
    brownG.gain.value = 0.22;
    this.loop(this.noise.brown).connect(brownLp).connect(brownG).connect(this.under);
    const pressLp = ctx.createBiquadFilter();
    pressLp.type = 'lowpass';
    pressLp.frequency.value = 150;
    const pressG = ctx.createGain();
    pressG.gain.value = 0.12;
    this.loop(this.noise.pink, 0.5).connect(pressLp).connect(pressG).connect(this.under);
    this.rumble = ctx.createOscillator();
    this.rumble.frequency.value = 55;
    this.rumbleGain = ctx.createGain();
    this.rumbleGain.gain.value = 0;
    this.rumble.connect(this.rumbleGain).connect(this.under);
    this.rumble.start();

    this.shore = new ShoreAsmr(ctx, this.noise, this.surface, this.under);
    this.swim = new SwimAudio(ctx, this.noise, this.sfx, false, () => this.duck());
    void this.loadSwimSamples(ctx);
  }

  /** 헤엄 이벤트 순간 파도(수면) 버스를 150ms 동안 −3dB(사이드체인 느낌) */
  private duck(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const g = this.surfaceDuck.gain;
    const t = ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(dbToGain(SWIM_AUDIO.duckDb), t + 0.02);
    g.setValueAtTime(dbToGain(SWIM_AUDIO.duckDb), t + SWIM_AUDIO.duckSec);
    g.linearRampToValueAtTime(1, t + SWIM_AUDIO.duckSec + 0.08);
  }

  /** 샘플 모드(선택): public/audio/manifest.json의 swim 항목이 있으면 그 이벤트만 샘플로 */
  private async loadSwimSamples(ctx: AudioContext): Promise<void> {
    try {
      const res = await fetch(`${BASE_PATH}/audio/manifest.json`);
      if (!res.ok) return;
      const lists = parseSwimManifest(await res.json());
      const out: Partial<Record<SwimSampleKey, AudioBuffer[]>> = {};
      for (const [k, files] of Object.entries(lists) as [SwimSampleKey, string[]][]) {
        const bufs = await Promise.all(
          files.map(async (f) => {
            const r = await fetch(`${BASE_PATH}/audio/${f}`);
            return r.ok ? ctx.decodeAudioData(await r.arrayBuffer()) : null;
          }),
        );
        const ok = bufs.filter((b): b is AudioBuffer => b !== null);
        if (ok.length > 0) out[k] = ok;
      }
      this.swimSamples = out;
      this.swim?.setSamples(out);
      for (const r of this.remoteSwims) r.setSamples(out);
    } catch {
      // 매니페스트가 없거나 깨졌으면 합성만 쓴다
    }
  }

  /** 내 헤엄 이벤트 */
  swimEvent(e: SwimEvent, intensity: number, fast: boolean): void {
    if (this.running) this.swim?.play(e, intensity, fast);
  }

  swimUpdate(dt: number, f: SwimFrame): void {
    if (this.running) this.swim?.update(dt, f);
  }

  /**
   * 원격 플레이어 헤엄 소리: HRTF PannerNode(refDistance 3, rolloff 1.5)로 위치에 배치, 내 소리보다 −6dB.
   * 반환된 panner의 positionX/Y/Z를 원격 아바타 위치로 갱신한다(리스너는 카메라).
   */
  createRemoteSwim(): { swim: SwimAudio; panner: PannerNode; dispose: () => void } | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = SWIM_AUDIO.refDistance;
    panner.rolloffFactor = SWIM_AUDIO.rolloff;
    panner.connect(this.sfx);
    const swim = new SwimAudio(ctx, this.noise, panner, true, null);
    swim.setSamples(this.swimSamples);
    this.remoteSwims.add(swim);
    return {
      swim,
      panner,
      dispose: () => {
        this.remoteSwims.delete(swim);
        swim.dispose();
        panner.disconnect();
      },
    };
  }

  /** 리스너(카메라) 위치·방향: 원격 헤엄 소리 공간화용 */
  setListener(x: number, y: number, z: number, fx: number, fy: number, fz: number): void {
    const l = this.ctx?.listener;
    if (!l || !this.ctx || !l.positionX) return;
    const t = this.ctx.currentTime;
    l.positionX.setTargetAtTime(x, t, 0.05);
    l.positionY.setTargetAtTime(y, t, 0.05);
    l.positionZ.setTargetAtTime(z, t, 0.05);
    l.forwardX.setTargetAtTime(fx, t, 0.05);
    l.forwardY.setTargetAtTime(fy, t, 0.05);
    l.forwardZ.setTargetAtTime(fz, t, 0.05);
  }

  /** ASMR 모드 켜기/끄기 */
  setAsmr(on: boolean): void {
    this.asmrOn = on;
  }

  get asmr(): boolean {
    return this.asmrOn;
  }

  /** 20Hz: 해안 거리(u, +바다), 수중 블렌드, 해안 쪽 팬(−1..1) */
  shoreUpdate(coastUnits: number, underwaterT: number, pan: number): void {
    asmrMix(coastUnits, underwaterT, this.asmrOn, this.mix);
    this.pan = pan;
  }

  /** 해안 위상에서 lead초 뒤 쇄파가 예정됨(ASMR 모드). power 0..1.3 */
  shoreOffer(power: number, lead: number): void {
    if (!this.asmrOn || !this.running || !this.shore?.audible) return;
    const ev = this.waves.offer(this.t, power, lead);
    if (ev) this.shore.wave(ev);
  }

  /** 20Hz로 호출: 파라미터를 부드럽게 반영하고 트리거형 소리를 스케줄 */
  update(dt: number, p: AudioParams): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    this.params = p;
    this.t += dt;
    const now = ctx.currentTime;
    this.surface.gain.setTargetAtTime(p.surfaceGain, now, 0.1);
    this.under.gain.setTargetAtTime(p.underwaterGain, now, 0.1);
    this.masterLp.frequency.setTargetAtTime(p.masterCutoff, now, 0.08);
    this.masterLp2.frequency.setTargetAtTime(p.masterCutoff * 1.2, now, 0.08);
    this.waveGain.gain.setTargetAtTime(p.waveGain * 0.9, now, TC);
    for (const lp of this.waveLp) lp.frequency.setTargetAtTime(p.waveCutoff, now, TC);
    this.breakerBus.gain.setTargetAtTime(p.breakerGain, now, 0.5);
    this.windGain.gain.setTargetAtTime(p.windGain * 0.12 * this.mix.windMul, now, 0.4);
    this.windBp.frequency.setTargetAtTime(p.windCenter, now, 1);
    this.rainGain.gain.setTargetAtTime(p.rainGain * 0.22, now, 0.4);
    this.rainUnderGain.gain.setTargetAtTime(p.rainUnderGain, now, 0.4);
    this.rumble.frequency.setTargetAtTime(p.rumbleFreq, now, TC);
    this.rumbleGain.gain.setTargetAtTime(p.rumbleGain * 0.1, now, TC);
    this.cruiseGain.gain.setTargetAtTime(p.cruiseGain * 0.15, now, 0.2);

    // 해안 쇄파: 기본은 shoreline.ts 위상에서 breakerHit()로 맞춰 울린다.
    // 위상 구동이 없을 때(오래 호출되지 않음)만 7~12초 랜덤 간격으로 대체
    // ASMR 모드면 ShoreAsmr가 대신한다(위상 동기 + 8~14초 불규칙 간격 + 큰 세트)
    if (this.shore) {
      this.shore.update(this.mix, this.pan, this.asmrOn);
      if (this.asmrOn && this.shore.audible) {
        const ev = this.waves.tick(this.t, 0.55 + 0.45 * p.waveGain);
        if (ev) this.shore.wave(ev);
      }
    }
    this.nextBreaker -= dt;
    if (this.nextBreaker <= 0) {
      this.nextBreaker = 7 + Math.random() * 5;
      if (!this.asmrOn && p.breakerGain > 0.02 && this.t - this.lastShoreHit > 20) this.breaker();
    }
    // 거품 방울: 수중에서 랜덤 간격
    this.nextBubble -= dt;
    if (this.nextBubble <= 0) {
      this.nextBubble = p.bubbleInterval * (0.5 + Math.random());
      if (p.underwaterGain > 0.5) this.bubble(0.12, this.under);
    }
    // 빗방울 틱
    if (p.rainGain > 0.02) {
      this.nextRainTick -= dt;
      while (this.nextRainTick <= 0) {
        this.nextRainTick += 0.02 + Math.random() * (0.25 - p.rainGain * 0.25);
        this.tick(p.rainGain * 0.18);
      }
    }
  }

  private env(g: AudioParam, t0: number, peak: number, attack: number, release: number): void {
    g.cancelScheduledValues(t0);
    g.setValueAtTime(0.0001, t0);
    g.linearRampToValueAtTime(peak, t0 + attack);
    g.exponentialRampToValueAtTime(0.0001, t0 + attack + release);
  }

  /** 해안 파면이 부서지는 순간(shoreline.ts 위상과 동기). power 0..1.3 */
  breakerHit(power: number): void {
    const ctx = this.ctx;
    this.lastShoreHit = this.t;
    if (!ctx || ctx.state !== 'running' || this.asmrOn || (this.params?.breakerGain ?? 0) <= 0.02) return;
    this.breaker(power);
  }

  /** 해안 쇄파: 핑크 → 밴드패스 800→400Hz 스윕, attack 1.2s, release 3.5s, 끝에 쏴아 꼬리 */
  private breaker(power = 1): void {
    const ctx = this.ctx as AudioContext;
    const t0 = ctx.currentTime;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(800, t0);
    bp.frequency.exponentialRampToValueAtTime(400, t0 + 4.5);
    const g = ctx.createGain();
    this.env(g.gain, t0, 0.9 * power, 1.2, 3.5);
    bp.connect(g).connect(this.breakerBus);
    const long = ctx.createBufferSource();
    long.buffer = this.noise.pink;
    long.loop = true;
    long.start(t0);
    long.stop(t0 + 5);
    long.connect(bp);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3000;
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, t0 + 1.8);
    g2.gain.linearRampToValueAtTime(0.25 * power, t0 + 2.4);
    g2.gain.exponentialRampToValueAtTime(0.0001, t0 + 4.4);
    const tail = ctx.createBufferSource();
    tail.buffer = this.noise.white;
    tail.loop = true;
    tail.start(t0 + 1.8);
    tail.stop(t0 + 4.5);
    tail.connect(hp).connect(g2).connect(this.breakerBus);
  }

  /** 거품 방울: 사인 600~1400Hz, 50ms 동안 +30% 상승, 엔벨로프 5ms/60ms */
  bubble(vol = 0.12, dest: AudioNode = this.sfx): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t0 = ctx.currentTime + Math.random() * 0.02;
    const f = 600 + Math.random() * 800;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(f, t0);
    o.frequency.exponentialRampToValueAtTime(f * 1.3, t0 + 0.05);
    const g = ctx.createGain();
    this.env(g.gain, t0, vol, 0.005, 0.06);
    o.connect(g).connect(dest);
    o.start(t0);
    o.stop(t0 + 0.1);
  }

  /** 빗방울 틱: 짧은 고역 클릭 */
  private tick(vol: number): void {
    const ctx = this.ctx as AudioContext;
    const t0 = ctx.currentTime + Math.random() * 0.05;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 3000 + Math.random() * 4000;
    bp.Q.value = 2;
    const g = ctx.createGain();
    this.env(g.gain, t0, vol * (0.4 + Math.random() * 0.6), 0.002, 0.03);
    const s = ctx.createBufferSource();
    s.buffer = this.noise.white;
    s.start(t0, Math.random() * 1.5, 0.05);
    s.connect(bp).connect(g).connect(this.surface);
  }

  private noiseBurst(buf: AudioBuffer, type: BiquadFilterType, freq: number, vol: number, attack: number, release: number, dest: AudioNode, delay = 0): void {
    const ctx = this.ctx as AudioContext;
    const t0 = ctx.currentTime + delay;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    this.env(g.gain, t0, vol, attack, release);
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.start(t0, Math.random());
    s.stop(t0 + attack + release + 0.05);
    s.connect(f).connect(g).connect(dest);
  }

  /** 첨벙(입수/점프): 저역 바디 + 고역 스프레이 + 물방울 6개. 수중으로 들어가면 "웅" */
  splash(power = 1, intoWater = false): void {
    if (!this.running) return;
    this.noiseBurst(this.noise.pink, 'lowpass', 300, 0.5 * power, 0.01, 0.35, this.sfx);
    this.noiseBurst(this.noise.white, 'highpass', 4000, 0.18 * power, 0.005, 0.25, this.sfx);
    for (let i = 0; i < 6; i++) setTimeout(() => this.bubble(0.06), i * 40 + Math.random() * 120);
    if (intoWater) this.noiseBurst(this.noise.brown, 'lowpass', 180, 0.6, 0.05, 0.5, this.sfx, 0.1);
  }

  /** 수면 복귀 "푸하": 노이즈 밴드패스 1kHz 0.4초 */
  breathe(): void {
    if (!this.running) return;
    this.noiseBurst(this.noise.pink, 'bandpass', 1000, 0.12, 0.04, 0.36, this.sfx);
  }

  /** 천둥: 저역 노이즈 버스트(우르릉), 수중이면 마스터 로우패스로 자연히 먹먹 */
  thunder(power = 1): void {
    if (!this.running) return;
    const p = this.params;
    const under = p ? p.underwaterGain : 0;
    this.noiseBurst(this.noise.brown, 'lowpass', 120, 0.9 * power * (1 - under * 0.6), 0.08, 3.2, this.sfx);
    this.noiseBurst(this.noise.pink, 'lowpass', 400, 0.35 * power * (1 - under * 0.8), 0.02, 1.2, this.sfx, 0.05);
  }

  /** 디버그: 현재 출력 RMS와 스펙트럼 중심(Hz) */
  measure(): { rms: number; centroid: number } {
    const a = this.analyser;
    const ctx = this.ctx;
    if (!a || !ctx) return { rms: 0, centroid: 0 };
    const td = new Float32Array(a.fftSize);
    a.getFloatTimeDomainData(td);
    let sum = 0;
    for (const v of td) sum += v * v;
    const fd = new Float32Array(a.frequencyBinCount);
    a.getFloatFrequencyData(fd);
    let num = 0;
    let den = 0;
    for (let i = 0; i < fd.length; i++) {
      const m = Math.pow(10, fd[i] / 10); // 파워 가중
      num += m * ((i * ctx.sampleRate) / a.fftSize);
      den += m;
    }
    return { rms: Math.sqrt(sum / td.length), centroid: den > 0 ? num / den : 0 };
  }

  /** UI 뽁 */
  pop(): void {
    this.bubble(0.15);
  }

  /** 잡기 미니게임 효과음(합성): 맞춤 띵 / 빗나감 둥 / 성공 3음 상승 / 실패 2음 하강 */
  catchSfx(kind: 'hit' | 'miss' | 'win' | 'lose'): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const NOTES: Record<typeof kind, readonly number[]> = { hit: [988], miss: [196], win: [659, 880, 1319], lose: [330, 247] };
    const notes = NOTES[kind];
    const t0 = ctx.currentTime + 0.01;
    for (let i = 0; i < notes.length; i++) {
      const t = t0 + i * 0.11;
      const o = ctx.createOscillator();
      o.type = kind === 'miss' || kind === 'lose' ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(notes[i], t);
      const g = ctx.createGain();
      this.env(g.gain, t, kind === 'win' ? 0.16 : 0.13, 0.006, kind === 'win' && i === notes.length - 1 ? 0.5 : 0.18);
      o.connect(g).connect(this.sfx);
      o.start(t);
      o.stop(t + 0.7);
    }
    this.bubble(0.08);
  }
}

export const audio = new AudioEngine();
