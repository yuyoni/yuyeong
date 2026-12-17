import { describe, expect, it } from 'vitest';
import { SpaceController, type SpaceControls } from '@/src/space/SpaceController';
import { SPACE, marsCenter, moonCenter, wakppuCenter, type Vec3 } from '@/src/space/spaceMath';
import { CONSTELLATIONS, fragmentPosition } from '@/src/space/constellations';
import { CRACK_MAX, CrackField, IMPACT, stepKind } from '@/src/space/wakppu/crackField';
import { DEFAULT_PROFILE, crackPlan, renderCrack, type CrackVoice } from '@/src/space/wakppu/crackSynth';
import { BALLS, CELL, HASH_K, WAKPPU_TYPES, buildBalls, cellGlsl, cellHash, tangentAxes, typeAt, typeIndex, wakppuCell } from '@/src/space/wakppu/wakppuTypes';
import { pickVoice } from '@/src/space/voice';
import { mulberry32 } from '@/src/game/player/appearance';
import { avgSpectrum, shareAbove, shortTonal } from './helpers/spectrum';

const v = (): Vec3 => ({ x: 0, y: 0, z: 0 });
const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(a.x, a.y, a.z);
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};
const idle: SpaceControls = { forward: 0, strafe: 0, up: 0, fast: false, camYaw: 0, camPitch: 0 };

describe('왁뿌 행성 위치', () => {
  it('달·화성·지구와 충분히 떨어져 있고 별자리 조각을 삼키지 않는다', () => {
    const w = wakppuCenter(v());
    expect(Math.hypot(w.x, w.y, w.z)).toBeCloseTo(SPACE.wakppuDist, 3);
    expect(dist(w, moonCenter(v()))).toBeGreaterThan(SPACE.wakppuR + SPACE.moonR + 800);
    expect(dist(w, marsCenter(v()))).toBeGreaterThan(SPACE.wakppuR + SPACE.marsR + 800);
    for (const c of CONSTELLATIONS) expect(dist(fragmentPosition(c, v()), w)).toBeGreaterThan(SPACE.wakppuR + 40);
  });
  it('내려앉으면 왁뿌 행성 걷기', () => {
    const c = new SpaceController();
    moonCenter(c.moon);
    marsCenter(c.mars);
    wakppuCenter(c.wakppu);
    const w = c.wakppu;
    const face = unit({ x: -w.x, y: -w.y, z: -w.z });
    const r = SPACE.wakppuR + 1.3;
    c.reset({ x: w.x + face.x * r, y: w.y + face.y * r, z: w.z + face.z * r });
    c.update(1 / 60, idle);
    expect(c.walking).toBe(true);
    expect(c.ground).toBe('wakppu');
    const ev: string[] = [];
    for (let i = 0; i < 120; i++) {
      c.update(1 / 60, { ...idle, forward: 1 });
      ev.push(...c.events);
    }
    expect(c.gap('wakppu')).toBeCloseTo(SPACE.walk.stand, 3);
    // 걸음 이벤트가 나와야 발밑이 갈라진다
    expect(ev.filter((e) => e === 'step').length).toBeGreaterThan(2);
  });
});

describe('왁뿌 종류·칸', () => {
  const R = SPACE.wakppuR;
  const face = unit({ x: 1, y: 0.3, z: -0.2 });
  it('종류가 16가지 이상이고 이름·색이 다 다르다', () => {
    expect(WAKPPU_TYPES.length).toBeGreaterThanOrEqual(16);
    expect(new Set(WAKPPU_TYPES.map((t) => t.id)).size).toBe(WAKPPU_TYPES.length);
    expect(new Set(WAKPPU_TYPES.map((t) => t.name)).size).toBe(WAKPPU_TYPES.length);
    expect(new Set(WAKPPU_TYPES.map((t) => t.pattern)).size).toBe(8);
  });
  it('칸 해시는 정수 범위 안, 셰이더 문자열이 같은 계수를 쓴다', () => {
    for (let x = -22; x <= 22; x += 7)
      for (let y = -22; y <= 22; y += 5) {
        const h = cellHash(x, y, -x - y, 0, 251);
        expect(Number.isInteger(h)).toBe(true);
        expect(h).toBeGreaterThanOrEqual(0);
        expect(h).toBeLessThan(251);
      }
    for (const k of HASH_K) expect(cellGlsl).toContain(`${k.toFixed(1)}`);
    expect(cellGlsl).toContain(`${CELL.toFixed(1)}`);
  });
  it('가장 가까운 칸 중심을 고른다(f1 ≤ f2)', () => {
    const r = mulberry32(3);
    for (let i = 0; i < 200; i++) {
      const d = unit({ x: r() - 0.5, y: r() - 0.5, z: r() - 0.5 });
      const c = wakppuCell(d.x * R, d.y * R, d.z * R);
      expect(c.f1).toBeLessThanOrEqual(c.f2);
      expect(Math.hypot(d.x * R - c.cx, d.y * R - c.cy, d.z * R - c.cz)).toBeCloseTo(c.f1, 6);
      expect(c.f1).toBeLessThan(CELL * 1.5);
      expect(typeAt(d, R)).toBe(c.type);
    }
  });
  it('칸이 작다: 행성 위 100u를 걸으면 서로 다른 칸을 여러 번 지난다', () => {
    const { right } = tangentAxes(face);
    const cells = new Set<string>();
    let changes = 0;
    let last = -1;
    for (let s = 0; s <= 100; s += 0.5) {
      const a = s / R;
      const d = unit({ x: face.x * Math.cos(a) + right.x * Math.sin(a), y: face.y * Math.cos(a) + right.y * Math.sin(a), z: face.z * Math.cos(a) + right.z * Math.sin(a) });
      const c = wakppuCell(d.x * R, d.y * R, d.z * R);
      cells.add(`${c.cx.toFixed(3)},${c.cy.toFixed(3)},${c.cz.toFixed(3)}`);
      if (c.type !== last) changes++;
      last = c.type;
    }
    expect(cells.size).toBeGreaterThanOrEqual(4);
    expect(changes).toBeGreaterThanOrEqual(4);
  });
  it('착륙 지점 반경 80u 안에 16종이 다 있다, 행성 전체로는 종류가 고르게', () => {
    const { right, fwd } = tangentAxes(face);
    const near = new Set<number>();
    for (let x = -80; x <= 80; x += 3)
      for (let z = -80; z <= 80; z += 3) {
        if (Math.hypot(x, z) > 80) continue;
        near.add(typeAt({ x: face.x * R + right.x * x + fwd.x * z, y: face.y * R + right.y * x + fwd.y * z, z: face.z * R + right.z * x + fwd.z * z }, R));
      }
    expect(near.size).toBe(WAKPPU_TYPES.length);
    const r = mulberry32(8);
    const count = new Array(WAKPPU_TYPES.length).fill(0);
    const N = 6000;
    for (let i = 0; i < N; i++) count[typeAt({ x: r() - 0.5, y: r() - 0.5, z: r() - 0.5 }, R)]++;
    for (const c of count) {
      expect(c / N).toBeGreaterThan(0.025);
      expect(c / N).toBeLessThan(0.11);
    }
  });
  it('커다란 왁뿌볼: 착륙 지점 둘레 16종 + 행성 전체(뒤쪽 반구에도), 겹치지 않고 착륙 지점은 비어 있다', () => {
    const balls = buildBalls(face, R);
    expect(balls.length).toBeGreaterThanOrEqual(BALLS.hub + 90);
    const hub = balls.slice(0, BALLS.hub);
    expect(new Set(hub.map((b) => b.type)).size).toBe(WAKPPU_TYPES.length);
    for (const b of hub) expect(Math.acos(Math.min(1, b.dir.x * face.x + b.dir.y * face.y + b.dir.z * face.z)) * R).toBeLessThan(50);
    expect(balls.filter((b) => b.dir.x * face.x + b.dir.y * face.y + b.dir.z * face.z < 0).length).toBeGreaterThan(35);
    expect(new Set(balls.map((b) => b.type)).size).toBe(WAKPPU_TYPES.length);
    const ang = (a: Vec3, b2: Vec3) => Math.acos(Math.min(1, a.x * b2.x + a.y * b2.y + a.z * b2.z)) * R;
    for (const b of balls) {
      expect(Math.hypot(b.dir.x, b.dir.y, b.dir.z)).toBeCloseTo(1, 6);
      expect(ang(b.dir, face)).toBeGreaterThan(6);
    }
    for (let i = 0; i < balls.length; i++)
      for (let j = i + 1; j < balls.length; j++) expect(ang(balls[i].dir, balls[j].dir)).toBeGreaterThan(balls[i].r + balls[j].r);
  });
});

describe('균열', () => {
  it('최근 CRACK_MAX개만 남는다(오래된 것부터 덮어씀), 방향은 단위 벡터', () => {
    const f = new CrackField();
    for (let i = 0; i < CRACK_MAX + 5; i++) f.add({ x: 3, y: 4, z: 0 }, 1 + i, i, 0.5);
    expect(f.count).toBe(CRACK_MAX);
    // 0번 칸은 CRACK_MAX번째(=시각 CRACK_MAX) 충격으로 바뀌었다
    expect(f.a[3]).toBe(CRACK_MAX);
    expect(Math.hypot(f.a[0], f.a[1], f.a[2])).toBeCloseTo(1, 6);
    expect(f.b[0]).toBe(CRACK_MAX + 1);
  });
  it('빨리 걸을수록 큰 금, 점프 착지가 가장 크다', () => {
    expect(stepKind(3)).toBe('step');
    expect(stepKind(7)).toBe('run');
    expect(stepKind(15)).toBe('sprint');
    expect(IMPACT.step.r).toBeLessThan(IMPACT.run.r);
    expect(IMPACT.run.r).toBeLessThan(IMPACT.sprint.r);
    expect(IMPACT.sprint.r).toBeLessThan(IMPACT.jump.r);
    expect(IMPACT.remote.loud).toBe(0);
  });
});

describe('왁뿌 소리(빠삭·빠자작·뽀드득)', () => {
  const SR = 48000;
  const energy = (x: Float32Array, from = 0, to = x.length) => {
    let e = 0;
    for (let i = from; i < to; i++) e += x[i] * x[i];
    return e;
  };
  /** 300Hz 아래(물기·출렁임) 에너지 비율: 1극 저역 통과 */
  const lowRatio = (x: Float32Array) => {
    const a = Math.exp((-2 * Math.PI * 300) / SR);
    let y = 0;
    let el = 0;
    for (let i = 0; i < x.length; i++) {
      y = a * y + (1 - a) * x[i];
      el += y * y;
    }
    return el / energy(x);
  };
  /** 영점 교차율(높을수록 밝고 마른 소리) */
  const zcr = (x: Float32Array) => {
    let n = 0;
    let c = 0;
    for (let i = 1; i < x.length; i++) {
      if (Math.abs(x[i]) < 1e-4) continue;
      c++;
      if (Math.sign(x[i]) !== Math.sign(x[i - 1])) n++;
    }
    return n / c;
  };
  const voices: CrackVoice[] = ['snap', 'crackle', 'crunch', 'shell'];
  it('세 목소리 모두: 값이 유한, 최대 1, 물기(300Hz 아래) 거의 없음, 밝고 마른 소리', () => {
    for (const v of voices)
      for (const k of [0, 0.5, 1]) {
        const x = renderCrack(v, k, SR, mulberry32(11));
        expect(x.every(Number.isFinite)).toBe(true);
        expect(Math.max(...x.map(Math.abs))).toBeCloseTo(1, 5);
        expect(lowRatio(x)).toBeLessThan(0.05);
        expect(zcr(x)).toBeGreaterThan(0.12);
      }
  });
  it('빠삭!: 소리 대부분이 처음 40ms 안(짧고 날카롭다), 첫 3ms가 가장 세다', () => {
    const x = renderCrack('snap', 0.8, SR, mulberry32(3));
    expect(energy(x, 0, SR * 0.04) / energy(x)).toBeGreaterThan(0.8);
    const first = Math.max(...x.slice(0, SR * 0.003).map(Math.abs));
    expect(first).toBeCloseTo(1, 5);
  });
  it('빠자작: 세게 밟을수록 길고, 뒤쪽에도 딸깍이 남아 있다', () => {
    const soft = renderCrack('crackle', 0.1, SR, mulberry32(5));
    const hard = renderCrack('crackle', 1, SR, mulberry32(5));
    expect(hard.length).toBeGreaterThan(soft.length * 1.8);
    expect(energy(hard, Math.floor(hard.length / 2)) / energy(hard)).toBeGreaterThan(0.02);
  });
  it('뽀드득: 알갱이가 0.1초 넘게 이어지고(눈 밟는 길이), 처음 40ms에 다 몰리지 않는다', () => {
    const x = renderCrack('crunch', 0.6, SR, mulberry32(9));
    expect(x.length / SR).toBeGreaterThan(0.12);
    expect(energy(x, Math.floor(SR * 0.04)) / energy(x)).toBeGreaterThan(0.3);
  });
  it('바삭(달걀껍질): 뽀드득보다 밝고, 첫 파열이 가장 세고, 뒤에 부스러기가 남는다', () => {
    const sh = renderCrack('shell', 0.6, SR, mulberry32(4));
    const cr = renderCrack('crunch', 0.6, SR, mulberry32(4));
    expect(zcr(sh)).toBeGreaterThan(zcr(cr));
    expect(Math.max(...sh.slice(0, SR * 0.004).map(Math.abs))).toBeCloseTo(1, 5);
    expect(energy(sh, Math.floor(SR * 0.05))).toBeGreaterThan(0);
  });
  it('물방울처럼 "음"이 나지 않는다: 짧은 구간 음높이 돌출도가 백색 잡음보다 작다(딸랑만 예외)', () => {
    const r0 = mulberry32(9);
    const white = new Float32Array(SR);
    for (let i = 0; i < white.length; i++) white[i] = (r0() * 2 - 1) * Math.exp(-i / 4000);
    const base = shortTonal([white]);
    for (const v of ['shell', 'snap', 'crackle', 'crunch'] as CrackVoice[]) {
      const r = mulberry32(5);
      const sig = [0.3, 0.6, 1].map((k) => renderCrack(v, k, SR, r));
      expect(shortTonal(sig)).toBeLessThan(base * 0.85);
    }
    // 톡은 낮은 대역이라 측정 범위 가장자리가 튀어 보이지만 백색 잡음보다는 작다(사인 울림 없음)
    expect(shortTonal([0.3, 0.6, 1].map((k) => renderCrack('tok', k, SR, mulberry32(6))))).toBeLessThan(base);
    // 비교: 딸랑은 일부러 유리처럼 맑은 음
    expect(shortTonal([renderCrack('tinkle', 0.6, SR, mulberry32(5))])).toBeGreaterThan(base * 3);
  });
  it('바삭함 = 높고 넓은 파열음: 바삭·빠삭은 5kHz 위가 절반 넘고, 12kHz 위(치익)는 절반 안. 뽀드득은 더 낮게', () => {
    const band = (v: CrackVoice) => {
      const r = mulberry32(5);
      const sp = avgSpectrum([0.3, 0.6, 1].map((k) => renderCrack(v, k, SR, r)));
      return { above5: shareAbove(sp, SR, 5000), above12: shareAbove(sp, SR, 12000), above2: shareAbove(sp, SR, 2000) };
    };
    for (const v of ['shell', 'snap'] as CrackVoice[]) {
      const b = band(v);
      expect(b.above5).toBeGreaterThan(0.55);
      expect(b.above12).toBeLessThan(0.5);
      expect(b.above2).toBeGreaterThan(0.9);
    }
    expect(band('crunch').above5).toBeLessThan(band('shell').above5);
  });
  it('사박사박(부순 비스킷): 음이 없고, 바삭보다 낮고 부드럽고, 0.15초 넘게 이어지고, 앞이 부드럽게 커진다', () => {
    const r0 = mulberry32(9);
    const white = new Float32Array(SR);
    for (let i = 0; i < white.length; i++) white[i] = (r0() * 2 - 1) * Math.exp(-i / 4000);
    const r = mulberry32(5);
    const sig = [0.3, 0.6, 1].map((k) => renderCrack('crumble', k, SR, r));
    expect(sig.every((x) => x.every(Number.isFinite))).toBe(true);
    expect(shortTonal(sig)).toBeLessThan(shortTonal([white]) * 0.85);
    const rs = mulberry32(5);
    const shellSp = avgSpectrum([0.3, 0.6, 1].map((k) => renderCrack('shell', k, SR, rs)));
    expect(shareAbove(avgSpectrum(sig), SR, 5000)).toBeLessThan(shareAbove(shellSp, SR, 5000) - 0.2);
    for (const x of sig) {
      expect(x.length / SR).toBeGreaterThan(0.15);
      // 처음 10ms는 가장 큰 곳보다 작다(눌리며 커짐)
      expect(Math.max(...x.slice(0, SR * 0.01).map(Math.abs))).toBeLessThan(0.7);
    }
  });
  it('오로라: 솜사탕처럼 사박사박 바탕이지만 똑같지 않다(조금 높고, 바삭이 더 섞이고, 딸랑 없음)', () => {
    const au = WAKPPU_TYPES[typeIndex('aurora')].sound;
    const cc = WAKPPU_TYPES[typeIndex('cottoncandy')].sound;
    expect(JSON.stringify(au)).not.toBe(JSON.stringify(cc));
    expect(au.pitch).toBeGreaterThan(cc.pitch);
    expect(au.shell).toBeGreaterThan(cc.shell);
    for (const kind of ['step', 'big', 'snap', 'pop'] as const) {
      const plan = crackPlan(kind, 0.5, mulberry32(4), au);
      expect(plan.some((l) => l.voice === 'tinkle')).toBe(false);
      expect(plan.some((l) => l.voice === 'crumble')).toBe(true);
    }
    const step = crackPlan('step', 0.5, mulberry32(4), au);
    const vol = (v: CrackVoice) => step.filter((l) => l.voice === v).reduce((x, l) => x + l.vol, 0);
    expect(vol('crumble')).toBeGreaterThan(vol('shell'));
  });
  it('솜사탕: 유리 같은 딸랑 없이 사박사박 위주, 높이는 그대로', () => {
    const cc = WAKPPU_TYPES[typeIndex('cottoncandy')].sound;
    for (const kind of ['step', 'big', 'snap', 'pop'] as const) {
      const plan = crackPlan(kind, 0.5, mulberry32(4), cc);
      expect(plan.some((l) => l.voice === 'tinkle')).toBe(false);
      expect(plan.some((l) => l.voice === 'crumble')).toBe(true);
      const vol = (v: CrackVoice) => plan.filter((l) => l.voice === v).reduce((x, l) => x + l.vol, 0);
      if (kind === 'step') expect(vol('crumble')).toBeGreaterThan(vol('shell') + vol('snap'));
      for (const l of plan) expect(l.rate).toBeLessThan(1.05);
    }
  });
  it('딸랑은 밝고, 톡은 짧다(40ms 안에 거의 다 끝남 = 물기 없음)', () => {
    const tk = renderCrack('tinkle', 0.6, SR, mulberry32(2));
    expect(tk.every(Number.isFinite)).toBe(true);
    expect(zcr(tk)).toBeGreaterThan(0.2);
    const tok = renderCrack('tok', 0.6, SR, mulberry32(2));
    expect(tok.every(Number.isFinite)).toBe(true);
    expect(energy(tok, 0, Math.floor(SR * 0.04)) / energy(tok)).toBeGreaterThan(0.95);
    expect(tok.length / SR).toBeLessThan(0.07);
  });
  it('종류마다 소리 성격이 다르다(16가지 모두 다름)', () => {
    const sig = WAKPPU_TYPES.map((t) => JSON.stringify(t.sound));
    expect(new Set(sig).size).toBe(WAKPPU_TYPES.length);
    for (const t of WAKPPU_TYPES) expect(t.sound.pitch).toBeGreaterThan(0.5);
  });
  it('종류별 구성 차이: 초코는 낮고 톡, 바다소금은 뽀드득 위주, 무지개는 딸랑, 레몬은 초코보다 높다', () => {
    const plan = (id: string) => crackPlan('step', 0.5, mulberry32(3), WAKPPU_TYPES[typeIndex(id)].sound);
    const vol = (ls: ReturnType<typeof plan>, v: CrackVoice) => ls.filter((l) => l.voice === v).reduce((a, l) => a + l.vol, 0);
    const choco = plan('choco');
    expect(choco.some((l) => l.voice === 'tok')).toBe(true);
    expect(choco[0].rate).toBeLessThan(0.8);
    const salt = plan('seasalt');
    expect(vol(salt, 'crunch')).toBeGreaterThan(vol(salt, 'shell'));
    expect(plan('rainbow').some((l) => l.voice === 'tinkle')).toBe(true);
    expect(plan('lemon')[0].rate).toBeGreaterThan(choco[0].rate + 0.4);
    // 기본(종류 모름)은 예전 구성 그대로
    expect(crackPlan('snap', 0.5, mulberry32(1), DEFAULT_PROFILE).map((l) => l.voice)).toEqual(['snap', 'shell']);
  });
  it('상황별 구성: 걸음·금·와장창 모두 바사삭이 바탕, 착지는 네 소리 다', () => {
    const rng = mulberry32(1);
    for (let i = 0; i < 20; i++) {
      const step = crackPlan('step', 0.3, rng);
      expect(step[0].voice).toBe('shell');
      expect(step.some((l) => l.voice === 'crunch')).toBe(true);
    }
    expect(crackPlan('step', 0.7, rng).map((l) => l.voice)).toContain('snap');
    expect(new Set(crackPlan('big', 1, rng).map((l) => l.voice))).toEqual(new Set(['snap', 'shell', 'crackle', 'crunch']));
    expect(crackPlan('pop', 1, rng).map((l) => l.voice)).toEqual(expect.arrayContaining(['snap', 'shell', 'crackle']));
    expect(crackPlan('snap', 0.5, rng).map((l) => l.voice)).toEqual(['snap', 'shell']);
  });
});

describe('TTS 목소리 고르기', () => {
  const mac = ['유나', 'Eddy (한국어(대한민국))', 'Flo (한국어(대한민국))', 'Grandma (한국어(대한민국))', 'Grandpa (한국어(대한민국))', 'Reed (한국어(대한민국))', 'Rocko (한국어(대한민국))', 'Sandy (한국어(대한민국))', 'Shelley (한국어(대한민국))'].map((name) => ({ name, lang: 'ko-KR' }));
  it('macOS 크롬: 남자 = Reed, 여자 = 유나(목록 첫 번째가 유나여도)', () => {
    expect(pickVoice([{ name: 'Samantha', lang: 'en-US' }, ...mac], 'male')).toMatchObject({ voice: { name: 'Reed (한국어(대한민국))' }, exact: true });
    expect(pickVoice(mac, 'female')).toMatchObject({ voice: { name: '유나' }, exact: true });
  });
  it('엣지: 자연스러운 남자 목소리 InJoon', () => {
    const edge = ['Microsoft SunHi Online (Natural) - Korean (Korea)', 'Microsoft InJoon Online (Natural) - Korean (Korea)', 'Microsoft Hyunsu Online (Natural) - Korean (Korea)'].map((name) => ({ name, lang: 'ko-KR' }));
    expect(pickVoice(edge, 'male').voice?.name).toContain('InJoon');
    expect(pickVoice(edge, 'female').voice?.name).toContain('SunHi');
  });
  it('안드로이드 구글 TTS: 이름 대신 voiceURI로 성별 구분', () => {
    const android = ['ko-kr-x-kob-local', 'ko-kr-x-koc-local', 'ko-kr-x-kod-network'].map((n) => ({ name: n, lang: 'ko_KR', voiceURI: n }));
    expect(pickVoice(android, 'male').voice?.name).toBe('ko-kr-x-kod-network');
  });
  it('남자 목소리가 없으면(윈도우 크롬) exact = false로 알려 음높이를 낮춘다', () => {
    const win = [{ name: 'Google 한국의', lang: 'ko-KR' }, { name: 'Microsoft Heami - Korean (Korean)', lang: 'ko-KR' }];
    const r = pickVoice(win, 'male');
    expect(r.exact).toBe(false);
    expect(r.voice).not.toBeNull();
    expect(pickVoice([{ name: 'Alex', lang: 'en-US' }], 'male')).toEqual({ voice: null, exact: false });
  });
});
