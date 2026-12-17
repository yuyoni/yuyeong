/**
 * 우주 사운드(Web Audio 합성, 샘플 파일 없음). 바다 AudioEngine과 같은 AudioContext를 쓰고 출력은 따로 둔다.
 *  - 음악: 느린 패드 화음(8초마다 바뀜) + 오르골 멜로디(5음계, 딜레이·리버브). 달토끼 근처에선 밝고 빠른 곡조
 *  - 환경: 우주 바람(대역 통과 노이즈가 천천히 흔들림), 속도에 따른 슈웅 소리
 *  - 효과음: 돌진, 점프(뿅), 착지, 발소리, 별자리 차임, 카메라 셔터, 카운트다운 삑, 토끼 찍찍
 * 볼륨: 설정의 전체 × (배경 = 음악·환경, 효과음 = 효과음)
 */
import type { SpaceSfx } from './spaceSfx';
import { crackPlan, renderCrack } from '../wakppu/crackSynth';
import { WAKPPU_TYPES } from '../wakppu/wakppuTypes';

/** C 장조 5음계(도레미솔라), MIDI */
const PENTA = [60, 62, 64, 67, 69];
/** 패드 진행(근음 MIDI): C – Am – F – G */
const PADS = [
  [48, 55, 64, 67],
  [45, 52, 60, 64],
  [41, 48, 57, 60],
  [43, 50, 59, 62],
];
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** 멜로디 다음 음(순수, 테스트 대상): 직전 음 근처로 걷는다. rng: [0,1) */
export function nextMelodyNote(prev: number, bright: boolean, rng: () => number): number {
  const scale = bright ? [72, 74, 76, 79, 81, 84] : [...PENTA.map((n) => n + 12), 84];
  let i = scale.indexOf(prev);
  if (i < 0) i = Math.floor(rng() * scale.length);
  const step = Math.floor(rng() * 5) - 2; // −2..+2
  i = Math.max(0, Math.min(scale.length - 1, i + step));
  return scale[i];
}

export class SpaceAudio {
  private out: GainNode;
  private music: GainNode;
  private sfx: GainNode;
  private wet: GainNode;
  private pads: { osc: OscillatorNode[]; gain: GainNode } | null = null;
  private windGain: GainNode;
  private windFilter: BiquadFilterNode;
  private whooshGain: GainNode;
  private whooshFilter: BiquadFilterNode;
  private noiseBuf: AudioBuffer;
  private sources: AudioScheduledSourceNode[] = [];
  private nextNoteAt = 0;
  private lastNote = 67;
  private padIndex = 0;
  private nextPadAt = 0;
  private disposed = false;

  constructor(private readonly ctx: AudioContext) {
    const t = ctx.currentTime;
    this.out = ctx.createGain();
    this.out.gain.setValueAtTime(0, t);
    this.out.gain.linearRampToValueAtTime(1, t + 2.5);
    this.out.connect(ctx.destination);
    this.music = ctx.createGain();
    this.sfx = ctx.createGain();
    this.music.connect(this.out);
    this.sfx.connect(this.out);
    // 리버브(만든 잔향 2.8초) + 딜레이
    const verb = ctx.createConvolver();
    verb.buffer = this.impulse(2.8);
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.55;
    this.wet.connect(verb);
    verb.connect(this.music);
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.38;
    const fb = ctx.createGain();
    fb.gain.value = 0.33;
    this.wet.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(this.music);
    // 노이즈 공용 버퍼
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // 우주 바람
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 420;
    this.windFilter.Q.value = 0.8;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.035;
    this.loopNoise(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.music);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoAmt = ctx.createGain();
    lfoAmt.gain.value = 260;
    lfo.connect(lfoAmt);
    lfoAmt.connect(this.windFilter.frequency);
    lfo.start();
    this.sources.push(lfo);
    // 속도 슈웅
    this.whooshFilter = ctx.createBiquadFilter();
    this.whooshFilter.type = 'lowpass';
    this.whooshFilter.frequency.value = 300;
    this.whooshGain = ctx.createGain();
    this.whooshGain.gain.value = 0;
    this.loopNoise(this.whooshFilter);
    this.whooshFilter.connect(this.whooshGain);
    this.whooshGain.connect(this.sfx);
    this.nextNoteAt = t + 1.2;
    this.nextPadAt = t + 0.1;
  }

  private impulse(sec: number): AudioBuffer {
    const len = Math.floor(this.ctx.sampleRate * sec);
    const b = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    return b;
  }

  private loopNoise(dest: AudioNode): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    src.connect(dest);
    src.start();
    this.sources.push(src);
  }

  /** 리듬 게임 중엔 배경 음악을 줄인다(1 = 그대로, 0 = 끔) */
  private duck = 1;
  private lastMusic = 0;

  setVolumes(master: number, music: number, sfx: number): void {
    const t = this.ctx.currentTime;
    this.lastMusic = master * music * 0.9;
    this.music.gain.setTargetAtTime(this.lastMusic * this.duck, t, 0.1);
    this.sfx.gain.setTargetAtTime(master * sfx, t, 0.1);
  }

  /** 매 프레임: 음악 예약(0.2초 앞까지), 속도 소리. near: 달토끼 근처 */
  update(speed: number, near: boolean): void {
    if (this.disposed) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    // 속도 슈웅: 부스트~돌진에서 커진다
    const k = Math.min(1, Math.max(0, (speed - 20) / 400));
    this.whooshGain.gain.setTargetAtTime(k * 0.16, now, 0.15);
    this.whooshFilter.frequency.setTargetAtTime(300 + k * 2600, now, 0.15);
    // 패드: 8초마다 다음 화음으로 크로스페이드
    if (now + 0.2 >= this.nextPadAt) {
      this.playPad(PADS[this.padIndex % PADS.length], this.nextPadAt);
      this.padIndex++;
      this.nextPadAt += 8;
    }
    // 멜로디
    while (now + 0.2 >= this.nextNoteAt) {
      const at = this.nextNoteAt;
      if (Math.random() < (near ? 0.85 : 0.6)) {
        this.lastNote = nextMelodyNote(this.lastNote, near, Math.random);
        this.musicBox(midi(this.lastNote), at, near ? 0.11 : 0.08);
      }
      this.nextNoteAt += near ? 0.26 + Math.random() * 0.2 : 0.42 + Math.random() * 0.5;
    }
  }

  private playPad(notes: number[], at: number): void {
    const ctx = this.ctx;
    const prev = this.pads;
    if (prev) {
      prev.gain.gain.setTargetAtTime(0, at, 1.2);
      for (const o of prev.osc) o.stop(at + 6);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.045, at + 3);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    lp.connect(g);
    g.connect(this.music);
    g.connect(this.wet);
    const osc = notes.flatMap((n, i) =>
      [-6, 6].map((cents) => {
        const o = ctx.createOscillator();
        o.type = i === 0 ? 'sine' : 'triangle';
        o.frequency.value = midi(n);
        o.detune.value = cents;
        o.connect(lp);
        o.start(at);
        return o;
      }),
    );
    this.pads = { osc, gain: g };
  }

  /** 오르골 한 음: 사인 + 2배음, 빠른 어택·긴 감쇠 */
  private musicBox(freq: number, at: number, vol: number): void {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 1.6);
    g.connect(this.music);
    g.connect(this.wet);
    for (const [mul, amp] of [
      [1, 1],
      [2, 0.35],
      [3.01, 0.12],
    ]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq * mul;
      const og = ctx.createGain();
      og.gain.value = amp;
      o.connect(og);
      og.connect(g);
      o.start(at);
      o.stop(at + 1.7);
    }
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, at = this.ctx.currentTime, wet = false): void {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g);
    g.connect(this.sfx);
    if (wet) g.connect(this.wet);
    o.start(at);
    o.stop(at + dur + 0.05);
  }

  private noise(dur: number, vol: number, type: BiquadFilterType, f0: number, f1: number, at = this.ctx.currentTime): void {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(f0, at);
    f.frequency.exponentialRampToValueAtTime(f1, at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfx);
    src.start(at, Math.random());
    src.stop(at + dur + 0.05);
  }

  /**
   * 왁뿌 껍질 소리: 파형을 샘플 단위로 그린 버퍼(crackSynth)를 겹쳐 튼다. 마른 소리만(저역 출렁임 없음).
   * 180Hz 아래는 잘라 쿵 울림·물기를 없앤다.
   */
  private crack(kind: 'step' | 'big' | 'snap' | 'pop', loud: number, type?: number): void {
    const ctx = this.ctx;
    const at = ctx.currentTime + 0.005;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 180;
    hp.connect(this.sfx);
    // 종류마다 소리 성격이 다르다(wakppuTypes.sound). 종류를 모르면 기본
    const prof = type !== undefined ? WAKPPU_TYPES[type]?.sound : undefined;
    for (const l of crackPlan(kind, loud, Math.random, prof)) {
      const data = renderCrack(l.voice, l.intensity, ctx.sampleRate, Math.random);
      const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
      buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      // 매번 조금씩 다른 높이(같은 소리 반복 느낌 줄이기)
      src.playbackRate.value = l.rate * (0.94 + Math.random() * 0.12);
      const g = ctx.createGain();
      g.gain.value = l.vol * 0.42;
      src.connect(g);
      g.connect(hp);
      src.start(at + l.delay);
    }
  }

  play(e: SpaceSfx, v = 0.5, kind?: number): void {
    if (this.disposed) return;
    const t = this.ctx.currentTime;
    switch (e) {
      case 'cruiseOn':
      case 'autoOn':
        this.noise(0.9, 0.35, 'bandpass', 300, 3200);
        this.tone('sawtooth', 70, 140, 0.6, 0.08);
        break;
      case 'cruiseOff':
      case 'autoCancel':
      case 'autoArrive':
      case 'cruiseMoon':
      case 'cruiseMars':
      case 'cruiseWakppu':
      case 'cruiseRhythm':
        this.noise(0.6, 0.18, 'lowpass', 2400, 200);
        break;
      case 'musicDuck':
        this.duck = Math.max(0, Math.min(1, v));
        this.music.gain.setTargetAtTime(this.lastMusic * this.duck, this.ctx.currentTime, 0.25);
        break;
      case 'crack':
        this.crack('step', v, kind);
        break;
      case 'crackBig':
        this.crack('big', v, kind);
        break;
      case 'snap':
        this.crack('snap', v, kind);
        break;
      case 'pop':
        // 커다란 왁뿌볼이 다 깨짐: 빠삭! + 긴 빠자작
        this.crack('pop', v, kind);
        break;
      case 'crash':
        // 쾅(레이스에서 바위에 부딪힘)
        this.noise(0.5, 0.5, 'lowpass', 1800, 120);
        this.tone('square', 180, 55, 0.35, 0.1);
        break;
      case 'sprintOn':
        this.tone('sine', 400, 900, 0.18, 0.16);
        this.noise(0.4, 0.14, 'bandpass', 600, 2400);
        break;
      case 'sprintOff':
        this.tone('sine', 700, 350, 0.18, 0.12);
        break;
      case 'jump':
        // 뿅
        this.tone('sine', 320, 760, 0.22, 0.22);
        break;
      case 'liftoff':
        this.tone('sine', 300, 1200, 0.7, 0.18, t, true);
        this.noise(0.8, 0.12, 'bandpass', 500, 2500);
        break;
      case 'land':
      case 'touchdown':
        this.tone('sine', 110, 45, 0.35, 0.35);
        this.noise(0.25, 0.12, 'lowpass', 900, 150);
        break;
      case 'step':
        this.noise(0.09, 0.07, 'lowpass', 700, 200);
        break;
      case 'star':
        [72, 76, 79, 84, 88].forEach((n, i) => this.tone('sine', midi(n), midi(n), 0.9, 0.12, t + i * 0.09, true));
        break;
      case 'starAll':
        [60, 64, 67, 72, 76, 79, 84].forEach((n, i) => this.tone('triangle', midi(n), midi(n), 1.4, 0.12, t + i * 0.12, true));
        break;
      case 'squeak':
        this.tone('sine', 900, 1500, 0.12, 0.12);
        this.tone('sine', 1100, 1700, 0.12, 0.1, t + 0.16);
        break;
      case 'beep':
        this.tone('sine', 880, 880, 0.14, 0.18);
        break;
      case 'beepHigh':
        this.tone('sine', 1320, 1320, 0.3, 0.2);
        break;
      case 'shutter':
        this.noise(0.05, 0.4, 'highpass', 2500, 4000);
        this.noise(0.07, 0.3, 'highpass', 1800, 3000, t + 0.09);
        break;
      case 'launch':
        this.tone('sine', 220, 880, 1.2, 0.12, t, true);
        break;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setTargetAtTime(0, t, 0.25);
    const stopAt = t + 1.5;
    for (const s of this.sources) s.stop(stopAt);
    for (const o of this.pads?.osc ?? []) o.stop(stopAt);
    setTimeout(() => this.out.disconnect(), 1700);
  }
}
