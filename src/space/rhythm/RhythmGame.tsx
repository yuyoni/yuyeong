'use client';
/**
 * 리듬 게임 화면(DOM 오버레이 + 2D 캔버스). 4줄 노트가 위에서 내려오고 판정선에서 D F J K(모바일: 줄을 탭)로 친다.
 * 시계는 음악과 같은 AudioContext 시계(출력 지연만큼 보정). 키 입력은 캡처 단계에서 가로채 우주 조작으로 새지 않게 한다.
 * 끝나면 결과(점수·랭크·최대 콤보). 이번 기록으로 1등이 되면 "금메달 사진 찍기".
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { audio } from '@/src/audio/AudioEngine';
import { useSettings } from '@/src/store/settings';
import { spaceSfx } from '../audio/spaceSfx';
import { RhythmMusic } from './RhythmMusic';
import { SONG_LEN } from './song';
import { RHYTHM_MAX, accuracy, advance, createRhythm, finished, hit, rank, type Judgement, type RhythmState } from './judge';
import { iAmChampion, useRhythm } from './rhythmStore';
import { endRhythm, openBooth, recordRhythm, useRhythmUi } from './rhythmUi';

const KEYS = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'];
const KEY_LABEL = ['D', 'F', 'J', 'K'];
const LANE_COL = ['#ff5fa2', '#ffd27a', '#5fd4d6', '#9b6bff'];
const J_TEXT: Record<Judgement, string> = { perfect: 'PERFECT', great: 'GREAT', good: 'GOOD', miss: 'MISS' };
const J_COL: Record<Judgement, string> = { perfect: '#ffe27a', great: '#7fe0c4', good: '#9fc4ff', miss: '#ff7a7a' };
/** 노트가 판정선까지 내려오는 시간(초) */
const FALL = 1.35;

interface Result {
  score: number;
  rank: string;
  acc: number;
  maxCombo: number;
  counts: RhythmState['counts'];
  newBest: boolean;
  champion: boolean;
}

export function RhythmGame() {
  const open = useRhythmUi((s) => s.game);
  return open ? <GameScreen /> : null;
}

function GameScreen() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scoreEl = useRef<HTMLSpanElement>(null);
  const comboEl = useRef<HTMLDivElement>(null);
  const barEl = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [run, setRun] = useState(0);
  const best = useRhythm((s) => s.best);
  const champ = useRhythm((s) => s.champ);
  const amChamp = useRhythm((s) => iAmChampion(s));
  const press = useRef([0, 0, 0, 0]);
  const flash = useRef<{ lane: number; j: Judgement; at: number }[]>([]);
  const game = useRef<{ s: RhythmState; music: RhythmMusic | null; t0: number; done: boolean } | null>(null);

  const quit = useCallback(() => {
    const g = game.current;
    if (g && !g.done && g.s.score > 0) recordRhythm(g.s.score);
    endRhythm();
  }, []);

  // 한 판: 음악 + 판정 상태
  useEffect(() => {
    const ctx = audio.ctx;
    const st = useSettings.getState();
    audio.resume();
    const music = ctx ? new RhythmMusic(ctx, (st.volMaster / 100) * (st.volAmbient / 100), (st.volMaster / 100) * (st.volSfx / 100)) : null;
    music?.start();
    // 오디오가 없으면(음소거 기기 등) 화면 시계로라도 진행
    const t0 = performance.now() / 1000 + 2.4;
    game.current = { s: createRhythm(), music, t0, done: false };
    spaceSfx.emit('musicDuck', 0);
    return () => {
      music?.stop();
      spaceSfx.emit('musicDuck', 1);
      game.current = null;
    };
  }, [run]);

  const now = () => {
    const g = game.current;
    if (!g) return -9;
    if (g.music && audio.ctx) {
      const lat = (audio.ctx as AudioContext & { outputLatency?: number }).outputLatency ?? audio.ctx.baseLatency ?? 0;
      return g.music.songTime() - lat;
    }
    return performance.now() / 1000 - g.t0;
  };

  const tapLane = useCallback((lane: number) => {
    const g = game.current;
    if (!g || g.done) return;
    press.current[lane] = performance.now();
    const j = hit(g.s, lane, now());
    g.music?.tap(j === 'perfect' || j === 'great');
    if (j) flash.current.push({ lane, j, at: performance.now() });
  }, []);

  // 키: 캡처 단계에서 모두 가로챈다
  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      const lane = KEYS.indexOf(e.code);
      if (lane >= 0) tapLane(lane);
      else if (e.code === 'Escape') quit();
      else if ((e.code === 'Space' || e.code === 'Enter') && result) {
        setResult(null);
        setRun((r) => r + 1);
      }
    };
    const ku = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', kd, true);
    window.addEventListener('keyup', ku, true);
    return () => {
      window.removeEventListener('keydown', kd, true);
      window.removeEventListener('keyup', ku, true);
    };
  }, [tapLane, quit, result]);

  // 그리기 + 진행
  useEffect(() => {
    const cv = canvas.current;
    const g2 = cv?.getContext('2d');
    if (!cv || !g2) return;
    let raf = 0;
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(cv.clientWidth * dpr);
      cv.height = Math.round(cv.clientHeight * dpr);
    };
    resize();
    window.addEventListener('resize', resize);
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const g = game.current;
      if (!g) return;
      const t = now();
      if (!g.done) {
        advance(g.s, t);
        for (const e of g.s.events) if (e.j === 'miss') flash.current.push({ lane: e.lane, j: 'miss', at: performance.now() });
        if (finished(g.s) && t > SONG_LEN + 0.6) {
          g.done = true;
          const acc = accuracy(g.s);
          const r = recordRhythm(g.s.score);
          setResult({ score: g.s.score, rank: rank(acc, g.s.counts.miss), acc, maxCombo: g.s.maxCombo, counts: { ...g.s.counts }, newBest: r.newBest, champion: r.champion });
        }
      }
      const W = cv.width;
      const H = cv.height;
      const lw = Math.min(W * 0.2, H * 0.13);
      const x0 = W / 2 - lw * 2;
      const jy = H * 0.82;
      const pxs = jy / FALL;
      g2.clearRect(0, 0, W, H);
      // 줄 바탕
      for (let l = 0; l < 4; l++) {
        const x = x0 + l * lw;
        const pr = Math.max(0, 1 - (performance.now() - press.current[l]) / 160);
        const grad = g2.createLinearGradient(0, 0, 0, jy);
        grad.addColorStop(0, 'rgba(10,8,30,0.2)');
        grad.addColorStop(1, `rgba(${l % 2 ? '40,30,90' : '30,24,70'},${0.75 + pr * 0.2})`);
        g2.fillStyle = grad;
        g2.fillRect(x, 0, lw, H);
        if (pr > 0) {
          g2.fillStyle = LANE_COL[l] + Math.round(pr * 80).toString(16).padStart(2, '0');
          g2.fillRect(x, jy - H * 0.35, lw, H * 0.35);
        }
        g2.strokeStyle = 'rgba(255,255,255,0.08)';
        g2.strokeRect(x, 0, lw, H);
      }
      // 판정선
      g2.fillStyle = 'rgba(255,255,255,0.85)';
      g2.fillRect(x0, jy - 2, lw * 4, 4);
      // 노트
      for (let i = g.s.head; i < g.s.notes.length; i++) {
        const n = g.s.notes[i];
        const dy = (n.t - t) * pxs;
        if (dy > jy + 40) break;
        if (n.j) continue;
        const y = jy - dy;
        const x = x0 + n.lane * lw;
        g2.fillStyle = LANE_COL[n.lane];
        g2.shadowColor = LANE_COL[n.lane];
        g2.shadowBlur = 14;
        g2.beginPath();
        g2.roundRect(x + lw * 0.08, y - lw * 0.13, lw * 0.84, lw * 0.26, lw * 0.1);
        g2.fill();
        g2.shadowBlur = 0;
        g2.fillStyle = 'rgba(255,255,255,0.6)';
        g2.fillRect(x + lw * 0.16, y - lw * 0.07, lw * 0.68, lw * 0.04);
      }
      // 키 표시
      g2.font = `800 ${Math.round(lw * 0.28)}px Pretendard, sans-serif`;
      g2.textAlign = 'center';
      g2.textBaseline = 'middle';
      for (let l = 0; l < 4; l++) {
        g2.fillStyle = 'rgba(255,255,255,0.55)';
        g2.fillText(KEY_LABEL[l], x0 + l * lw + lw / 2, jy + lw * 0.45);
      }
      // 판정 글자·터지는 빛
      const nowMs = performance.now();
      flash.current = flash.current.filter((f) => nowMs - f.at < 450);
      for (const f of flash.current) {
        const k = (nowMs - f.at) / 450;
        const x = x0 + f.lane * lw + lw / 2;
        if (f.j !== 'miss') {
          g2.strokeStyle = LANE_COL[f.lane];
          g2.globalAlpha = 1 - k;
          g2.lineWidth = 4;
          g2.beginPath();
          g2.arc(x, jy, lw * (0.2 + k * 0.5), 0, Math.PI * 2);
          g2.stroke();
        }
        g2.globalAlpha = 1 - k;
        g2.fillStyle = J_COL[f.j];
        g2.font = `900 ${Math.round(lw * 0.22)}px Pretendard, sans-serif`;
        g2.fillText(J_TEXT[f.j], x, jy - lw * (0.6 + k * 0.4));
        g2.globalAlpha = 1;
      }
      // 준비 카운트
      if (t < 0) {
        g2.fillStyle = '#ffffff';
        g2.font = `900 ${Math.round(H * 0.12)}px Pretendard, sans-serif`;
        g2.fillText(String(Math.ceil(-t)), W / 2, H * 0.4);
      }
      if (scoreEl.current) scoreEl.current.textContent = g.s.score.toLocaleString('ko-KR');
      if (comboEl.current) {
        comboEl.current.textContent = g.s.combo >= 5 ? `${g.s.combo} COMBO` : '';
      }
      if (barEl.current) barEl.current.style.width = `${Math.max(0, Math.min(100, (t / SONG_LEN) * 100))}%`;
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [run]);

  // 터치: 화면을 4등분한 줄
  const onPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cv = canvas.current;
    if (!cv) return;
    const r = cv.getBoundingClientRect();
    const W = r.width;
    const lw = Math.min(W * 0.2, r.height * 0.13);
    const x0 = W / 2 - lw * 2;
    const lane = Math.floor((e.clientX - r.left - x0) / lw);
    if (lane >= 0 && lane < 4) tapLane(lane);
  };

  return (
    <div className="fixed inset-0 z-40 select-none bg-[#07051a]/95" role="dialog" aria-label="리듬 게임">
      <canvas ref={canvas} onPointerDown={onPointer} className="absolute inset-0 h-full w-full touch-none" />
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-4">
        <div className="glass px-4 py-2 text-foam tabular">
          <div className="text-caption text-mist">점수</div>
          <div className="text-title font-extrabold">
            <span ref={scoreEl}>0</span>
          </div>
          <div className="text-caption text-mist">최고 {best.toLocaleString('ko-KR')}</div>
        </div>
        <div className="glass flex-1 px-4 py-2 text-caption text-foam sm:max-w-md">
          <div className="mb-1 font-bold">🏆 1등: {champ ? `${champ.who === 'me' ? '나' : champ.name} · ${champ.score.toLocaleString('ko-KR')}점` : '아직 없어요'}</div>
          <div className="h-2 overflow-hidden rounded-full bg-foam/15">
            <div ref={barEl} className="h-full rounded-full bg-[#9b6bff]" style={{ width: '0%' }} />
          </div>
        </div>
        <button type="button" onClick={quit} aria-label="나가기 (Esc)" className="glass pointer-events-auto flex h-10 w-10 items-center justify-center !rounded-full text-foam hover:bg-ocean/60">
          <X size={18} />
        </button>
      </div>
      <div ref={comboEl} className="pointer-events-none absolute inset-x-0 top-[38%] text-center text-[40px] font-black text-white/80 drop-shadow-[0_0_12px_#9b6bff]" />
      {!result && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 hidden justify-center sm:flex">
          <div className="glass px-4 py-2 text-caption text-mist">D F J K 로 치기 · 모바일은 줄을 탭 · Esc 나가기 · 최고 {RHYTHM_MAX.toLocaleString('ko-KR')}점</div>
        </div>
      )}
      {result && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/50">
          <div className="glass w-[min(92vw,400px)] px-6 py-5 text-center text-foam">
            <div className="text-title font-extrabold">🎵 결과</div>
            <div className="mt-1 text-[56px] font-black leading-none" style={{ color: result.rank === 'S' ? '#ffe27a' : '#e6f7f9' }}>
              {result.rank}
            </div>
            <div className="mt-1 text-[32px] font-black tabular">{result.score.toLocaleString('ko-KR')}점</div>
            <div className="text-caption text-mist">
              정확도 {(result.acc * 100).toFixed(1)}% · 최대 콤보 {result.maxCombo} · 최고 {best.toLocaleString('ko-KR')}
              {result.newBest ? ' · 🎉 새 기록!' : ''}
            </div>
            <div className="mt-1 text-caption text-mist tabular">
              PERFECT {result.counts.perfect} · GREAT {result.counts.great} · GOOD {result.counts.good} · MISS {result.counts.miss}
            </div>
            {(result.champion || amChamp) && (
              <div className="mt-3 rounded-xl bg-[#ffc83a]/20 px-3 py-2 text-body font-bold text-[#ffe27a]">
                🥇 {result.champion ? '리듬 행성 1등이 됐어요! 전광판에 내 이름이 떠요' : '지금 1등이에요'}
              </div>
            )}
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {amChamp && (
                <button type="button" onClick={openBooth} className="h-11 rounded-xl bg-[#ffc83a] px-4 text-body font-bold text-abyss hover:brightness-110">
                  🥇 금메달 사진 찍기
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  setRun((r) => r + 1);
                }}
                className="h-11 rounded-xl bg-[#9b6bff] px-4 text-body font-bold text-white hover:brightness-110"
              >
                다시 하기 (Space)
              </button>
              <button type="button" onClick={endRhythm} className="glass h-11 !rounded-xl px-4 text-body font-semibold text-foam hover:bg-ocean/60">
                나가기 (Esc)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
