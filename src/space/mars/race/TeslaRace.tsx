'use client';
/**
 * 테슬라 레이스 화면(DOM 오버레이 + 2D 캔버스 의사 3D). 화성 사막 3차선 도로를 사이버트럭으로 달린다.
 * ←/→ 또는 A/D(모바일: 화면 아래 ◀ ▶)로 차선을 바꿔 바위를 피하고 ⚡배터리를 줍는다.
 * 1000점을 넘는 순간 테슬라 수모, 8000점을 넘는 순간 테슬라 비키니(actions.recordRaceScore). Esc로 나가기.
 * 레이스 중 키 입력은 캡처 단계에서 가로채서 우주 조작·단축키로 새지 않게 한다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { TESLA_BIKINI_SCORE, TESLA_CAP_SCORE, useRewards } from '@/src/store/rewards';
import { useSettings } from '@/src/store/settings';
import { spaceSfx } from '../../audio/spaceSfx';
import { elonSpeak, endRace, recordRaceScore } from '../actions';
import { useElon } from '../elonState';
import { RACE, createRace, raceScore, stepRace, type RaceObj, type RaceState } from './raceLogic';

type Phase = 'count' | 'run' | 'over';

interface Result {
  score: number;
  best: number;
  newBest: boolean;
  gotCap: boolean;
  gotBikini: boolean;
}
type Banner = 'cap' | 'bikini' | null;
const fmt = (n: number) => n.toLocaleString('ko-KR');

/** 도로 반폭(m): x = ±1 */
const ROAD_W = 5;
/** 카메라: 높이, 차 뒤 거리(m) */
const CAM_H = 1.7;
const CAM_BACK = 5;
const FAR = 190;

interface Dust {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

/** id로 정해지는 바위 모양(꼭짓점 반지름 배율 7개) */
function rockShape(id: number): number[] {
  const out: number[] = [];
  let h = (id * 2654435761) >>> 0;
  for (let i = 0; i < 7; i++) {
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    out.push(0.72 + (h / 4294967296) * 0.38);
  }
  return out;
}
const shapes = new Map<number, number[]>();
const shapeOf = (id: number) => {
  let s = shapes.get(id);
  if (!s) {
    s = rockShape(id);
    shapes.set(id, s);
    if (shapes.size > 200) shapes.delete(shapes.keys().next().value as number);
  }
  return s;
};

function draw(g: CanvasRenderingContext2D, s: RaceState, W: number, H: number, time: number, steer: number, shake: number, dust: Dust[]): void {
  const hy = H * 0.38;
  const cx = W / 2;
  const f = H * 0.95;
  const carX = s.x * ROAD_W;
  const camX = carX * 0.55;
  const proj = (xw: number, z: number) => {
    const depth = Math.max(0.5, z + CAM_BACK);
    const k = f / depth;
    return { x: cx + (xw - camX) * k, y: hy + CAM_H * k, k };
  };
  g.save();
  if (shake > 0) g.translate((Math.random() - 0.5) * shake * 18, (Math.random() - 0.5) * shake * 12);
  // ── 하늘: 화성의 황혼(위 보라 → 지평선 버터스카치) ──
  const sky = g.createLinearGradient(0, 0, 0, hy);
  sky.addColorStop(0, '#24152b');
  sky.addColorStop(0.55, '#7a3b3a');
  sky.addColorStop(1, '#e09a62');
  g.fillStyle = sky;
  g.fillRect(-20, -20, W + 40, hy + 21);
  // 작은 푸른 해(화성의 노을은 파랗다)와 파란 점 지구
  const sunX = W * 0.22 - camX * 0.4;
  const sunGlow = g.createRadialGradient(sunX, hy * 0.62, 0, sunX, hy * 0.62, H * 0.12);
  sunGlow.addColorStop(0, 'rgba(220,240,255,0.95)');
  sunGlow.addColorStop(0.12, 'rgba(150,200,255,0.6)');
  sunGlow.addColorStop(1, 'rgba(120,170,255,0)');
  g.fillStyle = sunGlow;
  g.fillRect(sunX - H * 0.12, hy * 0.62 - H * 0.12, H * 0.24, H * 0.24);
  const ex = W * 0.8 - camX * 0.3;
  const ey = hy * 0.25;
  g.fillStyle = 'rgba(120,180,255,0.25)';
  g.beginPath();
  g.arc(ex, ey, H * 0.018, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#7fc4ff';
  g.beginPath();
  g.arc(ex, ey, H * 0.007, 0, Math.PI * 2);
  g.fill();
  // ── 먼 산(두 겹, 패럴랙스) ──
  for (const [layer, col, amp, par] of [
    [0, '#8a4a36', 0.07, 0.15],
    [1, '#6b3526', 0.045, 0.35],
  ] as const) {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(-20, hy + 1);
    for (let x = -20; x <= W + 20; x += 12) {
      const u = (x + camX * 40 * par + layer * 300) / W;
      const y = hy - H * amp * (0.55 + 0.45 * Math.sin(u * 7.1 + layer) * Math.sin(u * 2.3 + 1.7 * layer) + 0.15 * Math.sin(u * 23));
      g.lineTo(x, y);
    }
    g.lineTo(W + 20, hy + 1);
    g.closePath();
    g.fill();
  }
  // ── 땅 ──
  const ground = g.createLinearGradient(0, hy, 0, H);
  ground.addColorStop(0, '#b4583a');
  ground.addColorStop(1, '#7c3320');
  g.fillStyle = ground;
  g.fillRect(-20, hy, W + 40, H - hy + 20);
  // ── 도로: 먼 곳부터 띠 단위로(z 간격은 가까울수록 촘촘) ──
  const N = 70;
  let prev: { l: { x: number; y: number }; r: { x: number; y: number }; z: number } | null = null;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    // 가장 가까운 띠는 카메라 바로 앞(깊이 0.6m)까지: 도로가 화면 아래 끝까지 이어진다
    const z = (FAR + CAM_BACK - 0.6) * (1 - t) ** 2.2 - (CAM_BACK - 0.6);
    const l = proj(-ROAD_W, z);
    const r = proj(ROAD_W, z);
    if (prev) {
      const band = Math.floor((z + s.dist) / 7) % 2 === 0;
      // 갓길(빨강/흰 줄무늬)
      const e0 = proj(-ROAD_W * 1.1, prev.z);
      const e1 = proj(-ROAD_W * 1.1, z);
      const e2 = proj(ROAD_W * 1.1, prev.z);
      const e3 = proj(ROAD_W * 1.1, z);
      g.fillStyle = band ? '#f2ede6' : '#d23a2a';
      g.beginPath();
      g.moveTo(e0.x, e0.y);
      g.lineTo(e2.x, e2.y);
      g.lineTo(e3.x, e3.y);
      g.lineTo(e1.x, e1.y);
      g.fill();
      g.fillStyle = band ? '#3a3a40' : '#34343a';
      g.beginPath();
      g.moveTo(prev.l.x, prev.l.y);
      g.lineTo(prev.r.x, prev.r.y);
      g.lineTo(r.x, r.y);
      g.lineTo(l.x, l.y);
      g.fill();
      // 차선 점선
      if (band) {
        g.fillStyle = 'rgba(255,255,255,0.85)';
        for (const lx of [-0.31, 0.31]) {
          const a0 = proj(lx * ROAD_W - 0.08, prev.z);
          const a1 = proj(lx * ROAD_W + 0.08, prev.z);
          const b0 = proj(lx * ROAD_W - 0.08, z);
          const b1 = proj(lx * ROAD_W + 0.08, z);
          g.beginPath();
          g.moveTo(a0.x, a0.y);
          g.lineTo(a1.x, a1.y);
          g.lineTo(b1.x, b1.y);
          g.lineTo(b0.x, b0.y);
          g.fill();
        }
      }
    }
    prev = { l, r, z };
  }
  // ── 물체(먼 것부터) ──
  const objs: RaceObj[] = s.objs.filter((o) => !o.done && o.z > -3 && o.z < FAR).sort((a, b) => b.z - a.z);
  for (const o of objs) {
    const p = proj(o.x * ROAD_W, o.z);
    const fade = Math.min(1, (FAR - o.z) / 30);
    g.globalAlpha = fade;
    if (o.kind === 'rock') {
      const rw = 1.5 * p.k;
      const rh = 1.1 * p.k;
      // 그림자
      g.fillStyle = 'rgba(0,0,0,0.28)';
      g.beginPath();
      g.ellipse(p.x, p.y, rw * 0.62, rh * 0.14, 0, 0, Math.PI * 2);
      g.fill();
      const sh = shapeOf(o.id);
      g.beginPath();
      for (let i = 0; i < 7; i++) {
        const a = Math.PI + (i / 6) * Math.PI;
        const px = p.x + Math.cos(a) * rw * 0.55 * sh[i];
        const py = p.y + Math.sin(a) * rh * sh[i];
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      const rg = g.createLinearGradient(p.x - rw * 0.4, p.y - rh, p.x + rw * 0.4, p.y);
      rg.addColorStop(0, '#8d5a44');
      rg.addColorStop(1, '#4a2619');
      g.fillStyle = rg;
      g.fill();
    } else {
      const bw = 0.75 * p.k;
      const bh = 1.05 * p.k;
      const bob = Math.sin(time * 5 + o.id) * 0.12 * p.k;
      const y = p.y - bh - 0.25 * p.k + bob;
      const glow = g.createRadialGradient(p.x, y + bh / 2, 0, p.x, y + bh / 2, bh * 1.2);
      glow.addColorStop(0, 'rgba(120,255,160,0.55)');
      glow.addColorStop(1, 'rgba(120,255,160,0)');
      g.fillStyle = glow;
      g.fillRect(p.x - bh * 1.2, y - bh * 0.7, bh * 2.4, bh * 2.4);
      g.fillStyle = '#1e3a2a';
      g.beginPath();
      g.roundRect(p.x - bw / 2, y, bw, bh, bw * 0.18);
      g.fill();
      g.fillStyle = '#58e08a';
      g.beginPath();
      g.roundRect(p.x - bw / 2 + bw * 0.1, y + bh * 0.1, bw * 0.8, bh * 0.82, bw * 0.12);
      g.fill();
      g.fillStyle = '#1e3a2a';
      g.fillRect(p.x - bw * 0.18, y - bh * 0.1, bw * 0.36, bh * 0.12);
      // 번개
      g.fillStyle = '#fffbe0';
      g.beginPath();
      g.moveTo(p.x + bw * 0.08, y + bh * 0.18);
      g.lineTo(p.x - bw * 0.2, y + bh * 0.56);
      g.lineTo(p.x - bw * 0.01, y + bh * 0.56);
      g.lineTo(p.x - bw * 0.1, y + bh * 0.86);
      g.lineTo(p.x + bw * 0.22, y + bh * 0.44);
      g.lineTo(p.x + bw * 0.02, y + bh * 0.44);
      g.closePath();
      g.fill();
    }
    g.globalAlpha = 1;
  }
  // ── 먼지 ──
  for (const d of dust) {
    g.fillStyle = `rgba(214,140,100,${Math.max(0, d.life) * 0.5})`;
    g.beginPath();
    g.arc(d.x, d.y, (1.4 - d.life) * H * 0.03, 0, Math.PI * 2);
    g.fill();
  }
  // ── 내 차: 사이버트럭 뒷모습 ──
  const c = proj(carX, 0);
  const blink = s.invuln > 0 && Math.floor(time * 12) % 2 === 0;
  if (!blink) {
    g.save();
    g.translate(c.x, c.y);
    g.rotate(steer * 0.06);
    const w = 2.1 * c.k;
    const h = 1.35 * c.k;
    // 그림자
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.beginPath();
    g.ellipse(0, 0, w * 0.6, h * 0.1, 0, 0, Math.PI * 2);
    g.fill();
    // 바퀴
    g.fillStyle = '#111';
    g.fillRect(-w * 0.5, -h * 0.3, w * 0.2, h * 0.3);
    g.fillRect(w * 0.3, -h * 0.3, w * 0.2, h * 0.3);
    // 차체(위가 좁은 사다리꼴)
    const body = g.createLinearGradient(0, -h, 0, 0);
    body.addColorStop(0, '#e4e7ea');
    body.addColorStop(0.6, '#a9aeb4');
    body.addColorStop(1, '#7d8288');
    g.fillStyle = body;
    g.beginPath();
    g.moveTo(-w * 0.5, -h * 0.18);
    g.lineTo(-w * 0.48, -h * 0.66);
    g.lineTo(-w * 0.2, -h);
    g.lineTo(w * 0.2, -h);
    g.lineTo(w * 0.48, -h * 0.66);
    g.lineTo(w * 0.5, -h * 0.18);
    g.closePath();
    g.fill();
    // 뒷유리
    g.fillStyle = '#1a1f27';
    g.beginPath();
    g.moveTo(-w * 0.36, -h * 0.72);
    g.lineTo(-w * 0.17, -h * 0.94);
    g.lineTo(w * 0.17, -h * 0.94);
    g.lineTo(w * 0.36, -h * 0.72);
    g.closePath();
    g.fill();
    // 빨간 라이트 바(가로 한 줄) + 불빛
    g.shadowColor = '#ff2a2a';
    g.shadowBlur = h * 0.25;
    g.fillStyle = '#ff3b3b';
    g.fillRect(-w * 0.47, -h * 0.6, w * 0.94, h * 0.045);
    g.shadowBlur = 0;
    // 범퍼
    g.fillStyle = '#5c6066';
    g.fillRect(-w * 0.5, -h * 0.24, w, h * 0.08);
    g.restore();
  }
  g.restore();
}

export function TeslaRace() {
  const open = useElon((s) => s.race);
  return open ? <RaceScreen /> : null;
}

function RaceScreen() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scoreEl = useRef<HTMLSpanElement>(null);
  const speedEl = useRef<HTMLSpanElement>(null);
  const barEl = useRef<HTMLDivElement>(null);
  // 시드는 카운트다운을 시작할 때 새로 정한다(렌더 중 Math.random 금지)
  const race = useRef<RaceState>(createRace(1));
  const phaseRef = useRef<Phase>('count');
  const [phase, setPhase] = useState<Phase>('count');
  const [count, setCount] = useState(3);
  const [lives, setLives] = useState<number>(RACE.lives);
  const [result, setResult] = useState<Result | null>(null);
  const [banner, setBanner] = useState<Banner>(null);
  const best = useRewards((s) => s.raceBest);
  const hasCap = useRewards((s) => s.teslaCap);
  const hasBikini = useRewards((s) => s.teslaBikini);
  const keys = useRef({ left: false, right: false, touchL: false, touchR: false });
  const gotCap = useRef(false);
  const gotBikini = useRef(false);
  /** 이번 판의 다음 목표 점수(1000 → 8000) */
  const goalRef = useRef<number>(TESLA_CAP_SCORE);
  const timers = useRef<number[]>([]);

  const go = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  }, []);

  /** 새 판 + 3·2·1 카운트다운(상태 변경은 타이머 안에서만) */
  const countdown = useCallback(() => {
    for (const t of timers.current) window.clearTimeout(t);
    timers.current = [];
    race.current = createRace((Math.random() * 4294967296) >>> 0);
    gotCap.current = false;
    gotBikini.current = false;
    goalRef.current = TESLA_CAP_SCORE;
    spaceSfx.emit('beep');
    for (let i = 1; i <= 3; i++) {
      timers.current.push(
        window.setTimeout(() => {
          if (i < 3) {
            setCount(3 - i);
            spaceSfx.emit('beep');
          } else {
            spaceSfx.emit('beepHigh');
            elonSpeak('출발~!');
            go('run');
          }
        }, i * 800),
      );
    }
  }, [go]);

  /** 다시 하기 */
  const start = useCallback(() => {
    setResult(null);
    setBanner(null);
    setLives(RACE.lives);
    setCount(3);
    go('count');
    countdown();
  }, [go, countdown]);

  const quit = useCallback(() => {
    for (const t of timers.current) window.clearTimeout(t);
    // 달리던 중에 나가도 점수는 기록(최고 점수·보상)
    if (phaseRef.current === 'run') recordRaceScore(raceScore(race.current));
    endRace();
  }, []);

  // 시작 카운트다운
  useEffect(() => {
    countdown();
    return () => {
      for (const id of timers.current) window.clearTimeout(id);
    };
  }, [countdown]);

  // 키 입력: 캡처 단계에서 모두 가로챈다(우주 조작·R·E 등으로 새지 않게)
  useEffect(() => {
    const set = (e: KeyboardEvent, down: boolean) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const k = keys.current;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') k.left = down;
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') k.right = down;
      else if (down && !e.repeat && e.code === 'Escape') quit();
      else if (down && !e.repeat && (e.code === 'Space' || e.code === 'Enter') && phaseRef.current === 'over') start();
    };
    const kd = (e: KeyboardEvent) => set(e, true);
    const ku = (e: KeyboardEvent) => set(e, false);
    window.addEventListener('keydown', kd, true);
    window.addEventListener('keyup', ku, true);
    return () => {
      window.removeEventListener('keydown', kd, true);
      window.removeEventListener('keyup', ku, true);
    };
  }, [quit, start]);

  // 게임 루프
  useEffect(() => {
    const cv = canvas.current;
    const g = cv?.getContext('2d');
    if (!cv || !g) return;
    let raf = 0;
    let last = performance.now();
    let steerS = 0;
    let shake = 0;
    const dust: Dust[] = [];
    let dustAcc = 0;
    const reduce = useSettings.getState().reduceMotion;
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(cv.clientWidth * dpr);
      cv.height = Math.round(cv.clientHeight * dpr);
    };
    resize();
    window.addEventListener('resize', resize);
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = race.current;
      const k = keys.current;
      const steer = (k.right || k.touchR ? 1 : 0) - (k.left || k.touchL ? 1 : 0);
      steerS += (steer - steerS) * (1 - Math.exp(-12 * dt));
      if (phaseRef.current === 'run') {
        stepRace(s, dt, steer, goalRef.current);
        for (const e of s.events) {
          if (e === 'crash') {
            spaceSfx.emit('crash');
            shake = reduce ? 0 : 1;
            setLives(s.lives);
          } else if (e === 'battery') spaceSfx.emit('star');
          else if (e === 'goal') {
            const r = recordRaceScore(raceScore(s));
            if (goalRef.current === TESLA_CAP_SCORE) goalRef.current = TESLA_BIKINI_SCORE;
            if (r.newCap) gotCap.current = true;
            if (r.newBikini) gotBikini.current = true;
            if (r.newCap || r.newBikini) {
              setBanner(r.newBikini ? 'bikini' : 'cap');
              spaceSfx.emit('starAll');
              timers.current.push(window.setTimeout(() => setBanner(null), r.newBikini ? 5000 : 3500));
            }
          } else if (e === 'over') {
            const score = raceScore(s);
            const prevBest = useRewards.getState().raceBest;
            const r = recordRaceScore(score);
            setResult({ score, best: Math.max(prevBest, score), newBest: r.newBest, gotCap: gotCap.current || r.newCap, gotBikini: gotBikini.current || r.newBikini });
            go('over');
          }
        }
      }
      shake = Math.max(0, shake - dt * 2.5);
      // 먼지: 달리는 중 뒷바퀴에서
      const W = cv.width;
      const H = cv.height;
      if (phaseRef.current === 'run') {
        dustAcc += dt;
        while (dustAcc > 0.04) {
          dustAcc -= 0.04;
          const cx = W / 2 + (s.x * ROAD_W - s.x * ROAD_W * 0.55) * ((H * 0.95) / CAM_BACK);
          for (const side of [-1, 1]) dust.push({ x: cx + side * H * 0.17, y: H * 0.38 + CAM_H * ((H * 0.95) / CAM_BACK), vx: side * H * 0.05 - steerS * H * 0.1, vy: -H * 0.04, life: 1 });
        }
      }
      for (const d of dust) {
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.life -= dt * 1.6;
      }
      while (dust.length && dust[0].life <= 0) dust.shift();
      draw(g, s, W, H, now / 1000, steerS, shake, dust);
      // HUD(리렌더 없이 직접)
      const score = raceScore(s);
      if (scoreEl.current) scoreEl.current.textContent = score.toLocaleString('ko-KR');
      if (speedEl.current) speedEl.current.textContent = `${Math.round(s.speed * 3.6)}`;
      // 목표 막대: 수모 전엔 1000점까지, 그다음엔 8000점까지
      const target = !useRewards.getState().teslaCap && score < TESLA_CAP_SCORE ? TESLA_CAP_SCORE : TESLA_BIKINI_SCORE;
      if (barEl.current) barEl.current.style.width = `${Math.min(100, (score / target) * 100)}%`;
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [go]);

  const touch = (side: 'touchL' | 'touchR', down: boolean) => () => {
    keys.current[side] = down;
  };

  return (
    <div className="fixed inset-0 z-40 select-none bg-black" role="dialog" aria-label="테슬라 레이스">
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
      {/* 위: 점수 · 목표 · 목숨 · 속도 · 나가기 */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-4">
        <div className="glass px-4 py-2 text-foam tabular">
          <div className="text-caption text-mist">점수</div>
          <div className="text-title font-extrabold">
            <span ref={scoreEl}>0</span>
          </div>
          <div className="text-caption text-mist">최고 {best.toLocaleString('ko-KR')}</div>
        </div>
        <div className="glass flex-1 px-4 py-2 text-caption text-foam sm:max-w-md">
          <div className="mb-1 font-bold">
            {hasBikini
              ? '🏆 테슬라 수모·비키니 모두 획득! 최고 기록에 도전해요'
              : hasCap
                ? `👙 ${fmt(TESLA_BIKINI_SCORE)}점 넘기면 테슬라 비키니!`
                : `🎁 ${fmt(TESLA_CAP_SCORE)}점 테슬라 수모 · ${fmt(TESLA_BIKINI_SCORE)}점 테슬라 비키니`}
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-foam/15">
            <div ref={barEl} className="h-full rounded-full bg-[#E31937]" style={{ width: '0%' }} />
          </div>
        </div>
        <div className="flex items-start gap-2">
          <div className="glass px-3 py-2 text-right text-foam tabular">
            <div aria-label={`목숨 ${lives}`}>{'❤️'.repeat(Math.max(0, lives)) || '💥'}</div>
            <div className="text-caption text-mist">
              <span ref={speedEl}>0</span> km/h
            </div>
          </div>
          <button type="button" onClick={quit} aria-label="나가기 (Esc)" className="glass pointer-events-auto flex h-10 w-10 items-center justify-center !rounded-full text-foam hover:bg-ocean/60">
            <X size={18} />
          </button>
        </div>
      </div>
      {phase === 'count' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="text-[96px] font-black text-foam drop-shadow-[0_4px_16px_rgba(0,0,0,0.6)]">{count}</div>
        </div>
      )}
      {banner && (
        <div className="pointer-events-none absolute inset-x-0 top-28 flex justify-center">
          <div className="rounded-2xl bg-[#E31937] px-6 py-3 text-body font-extrabold text-white shadow-lg">
            {banner === 'bikini' ? '👙 테슬라 비키니 획득! 지금 입었어요' : `🎁 테슬라 수모 획득! ${fmt(TESLA_BIKINI_SCORE)}점이면 테슬라 비키니`}
          </div>
        </div>
      )}
      {phase === 'over' && result && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/40">
          <div className="glass w-[min(92vw,380px)] px-6 py-5 text-center text-foam">
            <div className="text-title font-extrabold">🏁 레이스 끝!</div>
            <div className="mt-2 text-[40px] font-black tabular">{result.score.toLocaleString('ko-KR')}점</div>
            <div className="text-caption text-mist">
              최고 {result.best.toLocaleString('ko-KR')}점{result.newBest ? ' · 🎉 새 기록!' : ''}
            </div>
            <div className="mt-3 text-body">
              {result.gotBikini
                ? '👙 테슬라 비키니를 받았어요! 지금 입고 있어요(캐릭터 → 수영복에서 바꾸기)'
                : result.gotCap
                  ? `🎁 테슬라 수모를 받았어요! 지금 쓰고 있어요. 다음은 ${fmt(TESLA_BIKINI_SCORE)}점 테슬라 비키니`
                  : hasBikini
                    ? '🏆 테슬라 수모·비키니는 이미 받았어요'
                    : hasCap
                      ? `테슬라 비키니(${fmt(TESLA_BIKINI_SCORE)}점)까지 ${fmt(Math.max(0, TESLA_BIKINI_SCORE - result.score))}점 남았어요`
                      : `${fmt(TESLA_CAP_SCORE)}점까지 ${fmt(Math.max(0, TESLA_CAP_SCORE - result.score))}점 남았어요`}
            </div>
            <div className="mt-4 flex justify-center gap-2">
              <button type="button" onClick={start} className="h-11 rounded-xl bg-[#E31937] px-5 text-body font-bold text-white hover:brightness-110">
                다시 하기 (Space)
              </button>
              <button type="button" onClick={quit} className="glass h-11 !rounded-xl px-5 text-body font-semibold text-foam hover:bg-ocean/60">
                나가기 (Esc)
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 조작: 모바일 버튼(누르고 있는 동안), 데스크톱 안내 */}
      {phase !== 'over' && (
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between p-5">
          {(['touchL', 'touchR'] as const).map((side) => (
            <button
              key={side}
              type="button"
              aria-label={side === 'touchL' ? '왼쪽' : '오른쪽'}
              onPointerDown={touch(side, true)}
              onPointerUp={touch(side, false)}
              onPointerLeave={touch(side, false)}
              onPointerCancel={touch(side, false)}
              className="glass flex h-20 w-20 items-center justify-center !rounded-full text-[32px] text-foam active:bg-ocean/60"
            >
              {side === 'touchL' ? '◀' : '▶'}
            </button>
          ))}
          <div className="pointer-events-none absolute inset-x-0 bottom-6 hidden justify-center sm:flex">
            <div className="glass px-4 py-2 text-caption text-mist">← → 또는 A D 핸들 · 🪨 바위 피하기 · ⚡ 배터리 +{RACE.battery} · Esc 나가기</div>
          </div>
        </div>
      )}
    </div>
  );
}
