/**
 * 리듬 게임 음악 연주(Web Audio 합성, 음악 파일 없음). song.ts의 악보를 그대로 연주한다.
 * 0.3초 앞까지 예약하는 스케줄러(50ms마다)라 화면이 잠깐 버벅여도 박자가 밀리지 않는다.
 * 판정 시계는 AudioContext.currentTime(음악과 같은 시계): songTime() = ctx.currentTime − t0.
 */
import { songEvents, SONG, type MusicEvent } from './song';

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

export class RhythmMusic {
  private out: GainNode;
  private sfx: GainNode;
  private comp: DynamicsCompressorNode;
  private noise: AudioBuffer;
  private events: MusicEvent[];
  private next = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private nodes: AudioScheduledSourceNode[] = [];
  /** 곡 시작(첫 박) 시각(ctx 시계) */
  t0 = 0;

  constructor(private readonly ctx: AudioContext, musicVol: number, sfxVol: number, bpm: number) {
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.ratio.value = 4;
    this.comp.connect(ctx.destination);
    this.out = ctx.createGain();
    this.out.gain.value = musicVol * 0.55;
    this.out.connect(this.comp);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = sfxVol * 0.5;
    this.sfx.connect(this.comp);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.events = songEvents(bpm);
  }

  /** 준비 시간(SONG.leadIn) 뒤에 첫 박 */
  start(): void {
    this.t0 = this.ctx.currentTime + SONG.leadIn;
    this.next = 0;
    this.pump();
    this.timer = setInterval(() => this.pump(), 50);
  }

  /** 곡 시간(초, 첫 박 = 0, 준비 중엔 음수) */
  songTime(): number {
    return this.ctx.currentTime - this.t0;
  }

  private pump(): void {
    const ahead = this.ctx.currentTime + 0.3;
    while (this.next < this.events.length && this.t0 + this.events[this.next].t < ahead) {
      const e = this.events[this.next++];
      this.play(e, Math.max(this.ctx.currentTime, this.t0 + e.t));
    }
    // 끝난 소리 노드 정리
    if (this.nodes.length > 400) this.nodes = this.nodes.slice(-200);
  }

  private env(at: number, a: number, peak: number, d: number, dest: AudioNode): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + a);
    g.gain.exponentialRampToValueAtTime(0.0001, at + a + d);
    g.connect(dest);
    return g;
  }

  private osc(type: OscillatorType, f: number, at: number, dur: number, dest: AudioNode, detune = 0): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, at);
    o.detune.value = detune;
    o.connect(dest);
    o.start(at);
    o.stop(at + dur + 0.05);
    this.nodes.push(o);
    return o;
  }

  private noiseHit(at: number, dur: number, type: BiquadFilterType, f: number, q: number, vol: number, dest: AudioNode = this.out): void {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const fl = this.ctx.createBiquadFilter();
    fl.type = type;
    fl.frequency.value = f;
    fl.Q.value = q;
    s.connect(fl);
    fl.connect(this.env(at, 0.001, vol, dur, dest));
    s.start(at, Math.random() * 0.5);
    s.stop(at + dur + 0.05);
    this.nodes.push(s);
  }

  private play(e: MusicEvent, at: number): void {
    const ctx = this.ctx;
    switch (e.inst) {
      case 'kick': {
        const o = this.osc('sine', 150, at, 0.35, this.env(at, 0.002, 0.9 * e.vel, 0.3, this.out));
        o.frequency.exponentialRampToValueAtTime(45, at + 0.12);
        this.noiseHit(at, 0.006, 'highpass', 3000, 0.7, 0.25);
        break;
      }
      case 'snare':
        this.noiseHit(at, 0.16, 'bandpass', 1900, 0.8, 0.55 * e.vel);
        this.osc('triangle', 190, at, 0.1, this.env(at, 0.002, 0.3 * e.vel, 0.08, this.out));
        break;
      case 'hat':
        this.noiseHit(at, 0.04, 'highpass', 7500, 0.7, 0.18 * e.vel);
        break;
      case 'bass': {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(900, at);
        lp.frequency.exponentialRampToValueAtTime(220, at + e.dur);
        lp.connect(this.env(at, 0.004, 0.35 * e.vel, e.dur, this.out));
        this.osc('sawtooth', midi(e.note), at, e.dur, lp);
        break;
      }
      case 'lead': {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 3200;
        lp.connect(this.env(at, 0.005, 0.16 * e.vel, e.dur + 0.12, this.out));
        this.osc('square', midi(e.note), at, e.dur + 0.12, lp);
        this.osc('sawtooth', midi(e.note), at, e.dur + 0.12, lp, 7);
        break;
      }
      case 'pad': {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1300;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(0.05 * e.vel, at + 0.25);
        g.gain.setValueAtTime(0.05 * e.vel, at + e.dur - 0.1);
        g.gain.linearRampToValueAtTime(0, at + e.dur + 0.15);
        lp.connect(g);
        g.connect(this.out);
        for (const dt of [-8, 8]) this.osc('triangle', midi(e.note), at, e.dur + 0.2, lp, dt);
        break;
      }
    }
  }

  /** 누를 때 딸깍(판정에 따라 밝기) */
  tap(good: boolean): void {
    const at = this.ctx.currentTime;
    this.noiseHit(at, good ? 0.03 : 0.02, 'bandpass', good ? 4200 : 2200, 2, good ? 0.35 : 0.15, this.sfx);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const t = this.ctx.currentTime;
    this.out.gain.setTargetAtTime(0, t, 0.05);
    for (const n of this.nodes) {
      try {
        n.stop(t + 0.3);
      } catch {
        /* 이미 끝남 */
      }
    }
    this.nodes = [];
    setTimeout(() => {
      this.out.disconnect();
      this.sfx.disconnect();
      this.comp.disconnect();
    }, 500);
  }
}
